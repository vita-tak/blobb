export type SpeedTuning = {
  /** Tiles per second. */
  topSpeed: number;
  /** Tiles per second, per second. */
  acceleration: number;
  braking: number;
};

export type Progress = {
  distance: number;
  speed: number;
  committed: boolean;
};

/**
 * What the ball should do this frame: speed up towards the top speed and carry on into the
 * next move, keep its speed and carry on, or brake to stop at the end of the move.
 */
export type Intent = "continue" | "hold" | "brake";

export type Advance = {
  progress: Progress;
  finished: boolean;
  leftover: number;
};

export function advance(
  progress: Progress,
  length: number,
  dt: number,
  intent: Intent,
  tuning: SpeedTuning,
): Advance {
  const wantsToContinue = intent !== "brake";
  // The fastest the ball can go and still stop smoothly at the end of the move.
  const brakingLimit = Math.sqrt(
    2 * tuning.braking * Math.max(length - progress.distance, 0),
  );
  // Once the ball has passed the point where it could still stop, wanting to continue
  // becomes a promise: letting go of W then must not make the speed drop with a jerk.
  const committed =
    progress.committed || (wantsToContinue && progress.speed > brakingLimit);
  const continuing = committed || wantsToContinue;
  const speed =
    intent === "hold"
      ? progress.speed
      : Math.min(
          progress.speed + tuning.acceleration * dt,
          tuning.topSpeed,
          continuing ? Infinity : brakingLimit,
        );
  const distance = progress.distance + speed * dt;

  if (distance >= length) {
    if (continuing) {
      return {
        progress: { distance: length, speed, committed },
        finished: true,
        leftover: distance - length,
      };
    }
    return {
      progress: { distance: length, speed: 0, committed: false },
      finished: true,
      leftover: 0,
    };
  }
  return {
    progress: { distance, speed, committed },
    finished: false,
    leftover: 0,
  };
}
