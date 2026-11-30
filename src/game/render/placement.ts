import { vectorOf, type Vec3 } from "@/game/core/direction";
import type { Ball } from "@/game/core/step";

export type CameraTuning = {
  cameraDistance: number;
  cameraHeight: number;
  cameraLookAhead: number;
};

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
): CameraPose {
  const behind = along(center, frame.forward, -tuning.cameraDistance);
  return {
    position: along(behind, frame.up, tuning.cameraHeight),
    target: along(center, frame.forward, tuning.cameraLookAhead),
    up: frame.up,
  };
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
