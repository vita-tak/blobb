import type { BlockSet } from "@/game/core/blocks";
import { vectorOf, type Vec3 } from "@/game/core/direction";
import type { Ball } from "@/game/core/step";
import { isClear } from "./lineOfSight";

export type CameraTuning = {
  cameraDistance: number;
  cameraHeight: number;
  cameraLookAhead: number;
  /** Degrees the camera swings around the ball when looking fully left or right. */
  lookSideways: number;
  /** Degrees above the ball's floor the camera rises to when looking fully up. */
  lookUpElevation: number;
  /** Degrees above the ball's floor the camera sinks to when looking fully down. */
  lookDownElevation: number;
  /** Extra tiles ahead the camera aims at when looking fully down. */
  lookDownAhead: number;
  /** How close a block may come to the line from the camera to the ball. */
  sightMargin: number;
};

/** How far the player is looking around, each from -1 to 1. Positive is left and up. */
export type Look = { sideways: number; vertical: number };

const AHEAD: Look = { sideways: 0, vertical: 0 };

/** The ball's up and forward. They are vectors, since they turn smoothly during a move. */
export type FrameVectors = { up: Vec3; forward: Vec3 };

export type CameraPose = {
  position: Vec3;
  target: Vec3;
  /** The ball's up, so that it is up on screen. */
  up: Vec3;
};

/** Blocks are unit cubes centred on their grid position, so a face lies half a unit out. */
export function ballCenter(ball: Ball, radius: number): Vec3 {
  return along(ball.pos, vectorOf(ball.up), 0.5 + radius);
}

/** Behind and above the ball, measured along the ball's own forward and up. */
export function cameraPose(
  frame: FrameVectors,
  center: Vec3,
  tuning: CameraTuning,
  look: Look = AHEAD,
): CameraPose {
  return poseAt(viewFor(frame, tuning, look), frame.up, center);
}

// The highest the camera is lifted when a block hides the ball. Short of straight above,
// so that the view direction never lines up with the ball's up.
const MAX_LIFT = degrees(85);
const LIFT_STEP = degrees(5);
// When lifting is not enough, in a low space such as a corridor one tile high, the camera
// is lowered towards the ball's height in these steps, keeping its distance behind.
const LOWER_STEP = 0.05;
// When neither is enough, the camera moves in this far at most, in steps.
const MIN_DISTANCE = 1;
const CLOSER_STEP = 0.25;

/**
 * Like `cameraPose`, but moved so that no block hides the ball: first lifted over the ball
 * step by step; if that is not enough, lowered towards the ball's height while staying the
 * usual distance behind; and if that is not enough either, lifted again and moved closer.
 */
export function clearCameraPose(
  frame: FrameVectors,
  center: Vec3,
  tuning: CameraTuning,
  look: Look,
  blocks: BlockSet,
): CameraPose {
  const isVisible = (view: View) =>
    isClear(
      blocks,
      poseAt(view, frame.up, center).position,
      center,
      tuning.sightMargin,
    );
  const resting = viewFor(frame, tuning, look);

  let lifted = resting;
  while (!isVisible(lifted) && lifted.elevation < MAX_LIFT) {
    lifted = {
      ...lifted,
      elevation: Math.min(lifted.elevation + LIFT_STEP, MAX_LIFT),
    };
  }
  if (isVisible(lifted)) return poseAt(lifted, frame.up, center);

  for (let height = tuning.cameraHeight; height >= 0; height -= LOWER_STEP) {
    const lowered = {
      ...resting,
      distance: Math.hypot(tuning.cameraDistance, height),
      elevation: Math.atan2(height, tuning.cameraDistance),
    };
    if (isVisible(lowered)) return poseAt(lowered, frame.up, center);
  }

  let closer = lifted;
  while (!isVisible(closer) && closer.distance > MIN_DISTANCE) {
    closer = {
      ...closer,
      distance: Math.max(closer.distance - CLOSER_STEP, MIN_DISTANCE),
    };
  }
  return poseAt(closer, frame.up, center);
}

type View = {
  forward: Vec3;
  distance: number;
  /** Radians above the ball's floor. */
  elevation: number;
  lookAhead: number;
};

function viewFor(frame: FrameVectors, tuning: CameraTuning, look: Look): View {
  // Looking sideways turns the view around the ball's up, as a turn would.
  const forward = rotate(
    frame.forward,
    frame.up,
    degrees(look.sideways * tuning.lookSideways),
  );
  // Distance and elevation describe the same place as "distance behind" and "height above",
  // but let looking up swing the camera over the ball at a steady distance.
  const resting = Math.atan2(tuning.cameraHeight, tuning.cameraDistance);
  const limit =
    look.vertical > 0 ? tuning.lookUpElevation : tuning.lookDownElevation;
  return {
    forward,
    distance: Math.hypot(tuning.cameraDistance, tuning.cameraHeight),
    elevation: resting + Math.abs(look.vertical) * (degrees(limit) - resting),
    lookAhead:
      tuning.cameraLookAhead +
      Math.max(-look.vertical, 0) * tuning.lookDownAhead,
  };
}

function poseAt(view: View, up: Vec3, center: Vec3): CameraPose {
  const { forward, distance, elevation, lookAhead } = view;
  const behind = along(center, forward, -distance * Math.cos(elevation));
  return {
    position: along(behind, up, distance * Math.sin(elevation)),
    target: along(center, forward, lookAhead),
    up,
  };
}

/** Rotates `vector` by `angle` radians around the unit vector `axis` (Rodrigues' formula). */
function rotate(vector: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const [ax, ay, az] = axis;
  const [vx, vy, vz] = vector;
  const keep = (ax * vx + ay * vy + az * vz) * (1 - cos);
  return [
    vx * cos + (ay * vz - az * vy) * sin + ax * keep,
    vy * cos + (az * vx - ax * vz) * sin + ay * keep,
    vz * cos + (ax * vy - ay * vx) * sin + az * keep,
  ];
}

function degrees(value: number): number {
  return (value * Math.PI) / 180;
}

function along(point: Vec3, direction: Vec3, distance: number): Vec3 {
  const [dx, dy, dz] = direction;
  const [x, y, z] = point;
  return [x + dx * distance, y + dy * distance, z + dz * distance];
}

/**
 * The share of the remaining distance to cover this frame. Exponential, so the camera
 * follows the same way whatever the frame rate, and a higher `rate` follows more tightly.
 */
export function followFactor(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function damp(
  current: number,
  target: number,
  rate: number,
  dt: number,
): number {
  return current + (target - current) * followFactor(rate, dt);
}

/**
 * One frame of the camera following `desired`: a damped step, shortened when needed so the
 * camera never moves more than `maxSpeed` faster than the ball itself (`ballSpeed`). It
 * keeps up with a fast ball, but when the wanted place jumps (for example on the way out of
 * a corridor) it glides over instead of sweeping across.
 */
export function followStep(
  current: Vec3,
  desired: Vec3,
  rate: number,
  maxSpeed: number,
  dt: number,
  ballSpeed = 0,
): Vec3 {
  const share = followFactor(rate, dt);
  const step = [0, 1, 2].map((i) => (desired[i] - current[i]) * share);
  const length = Math.hypot(...step);
  const limit = (maxSpeed + ballSpeed) * dt;
  const scale = length > limit ? limit / length : 1;
  return [
    current[0] + step[0] * scale,
    current[1] + step[1] * scale,
    current[2] + step[2] * scale,
  ];
}
