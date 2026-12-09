import type { CameraTuning } from "./placement";
import type { PlayerTuning } from "./player";

export type Tuning = PlayerTuning &
  CameraTuning & {
    /** How tightly the camera follows: the share of the gap closed grows with this. */
    cameraFollow: number;
    /** The fastest the camera may move, in tiles per second, so it glides rather than sweeps. */
    cameraMaxSpeed: number;
    /** How quickly the view glides when an arrow key is pressed or released. */
    lookFollow: number;
  };

// Starting values for playtesting. They can be changed live in the tuning panel (dev only).
export const DEFAULT_TUNING: Tuning = {
  topSpeed: 4,
  acceleration: 12,
  braking: 12,
  holdTime: 0.15,
  turnDuration: 0.25,
  turnSoftness: 1,
  jumpDuration: 0.5,
  jumpHeight: 1,
  fallDuration: 1,
  jumpComboWindow: 0.1,
  runningJumpMin: 0.3,
  runningJumpMax: 0.8,
  lateJumpMargin: 0.1,
  crumbleDelay: 2,
  cameraDistance: 4,
  cameraHeight: 3,
  cameraLookAhead: 1,
  cameraFollow: 8,
  cameraMaxSpeed: 20,
  lookSideways: 90,
  lookUpElevation: 80,
  lookDownElevation: 10,
  lookDownAhead: 2,
  lookFollow: 6,
  sightMargin: 0.25,
};
