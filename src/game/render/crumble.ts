import { DROP_ACCELERATION } from "./motion";

// The look of a crumbling block the ball has reached: a warning that grows until it falls,
// then a fall that fades out. Kept apart from the rendering so it can be tested.

/** Tiles the block shakes at most, just before it falls. */
const MAX_SHAKE = 0.06;
/** Seconds the block takes to fall and fade out. */
const FALL_SECONDS = 1;

export type CrumbleLook = {
  /** How far the cracks have spread, from 0 to 1. */
  cracks: number;
  /** How far the block shakes from its place, in tiles. */
  shake: number;
  /** How far it has fallen, in tiles, away from the face the ball first reached. */
  drop: number;
  opacity: number;
  gone: boolean;
};

/** `elapsed` is the time since the ball reached the block; it falls after `delay`. */
export function crumbleLook(elapsed: number, delay: number): CrumbleLook {
  if (elapsed < delay) {
    const warning = elapsed / delay;
    // Grows slowly at first, so the last moments stand out.
    return {
      cracks: warning,
      shake: MAX_SHAKE * warning ** 2,
      drop: 0,
      opacity: 1,
      gone: false,
    };
  }
  const falling = elapsed - delay;
  return {
    cracks: 1,
    shake: 0,
    drop: (DROP_ACCELERATION * falling ** 2) / 2,
    opacity: Math.max(1 - falling / FALL_SECONDS, 0),
    gone: falling >= FALL_SECONDS,
  };
}
