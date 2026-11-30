import { vectorOf, type Direction, type Vec3 } from "@/game/core/direction";
import type { Ball } from "@/game/core/step";

// Placeholder values until they are tuned with lil-gui in M4.
const CAMERA_DISTANCE = 4;
const CAMERA_HEIGHT = 3;
const CAMERA_LOOK_AHEAD = 1;

export type CameraPose = {
  position: Vec3;
  target: Vec3;
  /** The ball's up, so that it is up on screen. */
  up: Vec3;
};

/** Blocks are unit cubes centred on their grid position, so a face lies half a unit out. */
export function ballCenter(ball: Ball, radius: number): Vec3 {
  return along(ball.pos, ball.up, 0.5 + radius);
}

/** Behind and above the ball, measured along the ball's own forward and up. */
export function cameraPose(ball: Ball, center: Vec3): CameraPose {
  const behind = along(center, ball.forward, -CAMERA_DISTANCE);
  return {
    position: along(behind, ball.up, CAMERA_HEIGHT),
    target: along(center, ball.forward, CAMERA_LOOK_AHEAD),
    up: vectorOf(ball.up),
  };
}

function along(point: Vec3, direction: Direction, distance: number): Vec3 {
  const [dx, dy, dz] = vectorOf(direction);
  const [x, y, z] = point;
  return [x + dx * distance, y + dy * distance, z + dz * distance];
}
