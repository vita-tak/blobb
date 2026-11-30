import type { CameraTuning } from "./placement";
import type { PlayerTuning } from "./player";

export type Tuning = PlayerTuning &
  CameraTuning & {
    /** How tightly the camera follows: the share of the gap closed grows with this. */
    cameraFollow: number;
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
  cameraDistance: 4,
  cameraHeight: 3,
  cameraLookAhead: 1,
  cameraFollow: 8,
  lookSideways: 90,
  lookUpElevation: 80,
  lookDownElevation: 10,
  lookDownAhead: 2,
  lookFollow: 6,
  sightMargin: 0.25,
};
