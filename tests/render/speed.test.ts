import { describe, expect, it } from "vitest";
import { advance, type Progress } from "@/game/render/speed";

const TUNING = { topSpeed: 4, acceleration: 12, braking: 12 };
const AT_REST: Progress = { distance: 0, speed: 0, committed: false };

describe("advance", () => {
  it("should speed up from rest", () => {
    const result = advance(AT_REST, 1, 0.1, "continue", TUNING);

    expect(result.progress.speed).toBeCloseTo(1.2);
    expect(result.progress.distance).toBeGreaterThan(0);
  });

  it("should not go faster than the top speed", () => {
    const fast: Progress = { distance: 0, speed: 3.9, committed: false };

    const result = advance(fast, 10, 0.1, "continue", TUNING);

    expect(result.progress.speed).toBe(4);
  });

  it("should come to rest exactly at the end of a move when not continuing", () => {
    let progress = AT_REST;
    let finished = false;
    let frames = 0;
    while (!finished && frames < 1000) {
      const result = advance(progress, 1, 1 / 60, "brake", TUNING);
      progress = result.progress;
      finished = result.finished;
      frames++;
    }

    expect(finished).toBe(true);
    expect(progress.distance).toBe(1);
    expect(progress.speed).toBe(0);
  });

  it("should carry its speed into the next move when continuing", () => {
    const cruising: Progress = { distance: 0.95, speed: 4, committed: false };

    const result = advance(cruising, 1, 0.025, "continue", TUNING);

    expect(result.finished).toBe(true);
    expect(result.progress.speed).toBe(4);
    expect(result.leftover).toBeCloseTo(0.05);
  });

  it("should keep going once it is too late to brake", () => {
    // At 4 tiles/s the ball needs 4² / (2 · 12) ≈ 0.67 tiles to stop, so from 0.5 it cannot.
    let progress: Progress = { distance: 0.3, speed: 4, committed: false };
    const speeds: number[] = [];
    let result = advance(progress, 1, 1 / 60, "continue", TUNING);
    while (!result.finished) {
      progress = result.progress;
      speeds.push(progress.speed);
      const wantsToContinue = progress.distance < 0.5;
      result = advance(
        progress,
        1,
        1 / 60,
        wantsToContinue ? "continue" : "brake",
        TUNING,
      );
    }

    expect(Math.min(...speeds)).toBe(4);
    expect(result.progress.speed).toBe(4);
  });

  it("should speed up again without stopping when asked to continue while braking", () => {
    let progress = AT_REST;
    let brakingSpeed = 0;
    let result = advance(progress, 1, 1 / 60, "brake", TUNING);
    while (!result.finished) {
      const slowingDown = result.progress.speed < progress.speed;
      progress = result.progress;
      // Ask to continue as soon as the ball has started to brake.
      if (slowingDown && brakingSpeed === 0) brakingSpeed = progress.speed;
      result = advance(
        progress,
        1,
        1 / 60,
        brakingSpeed > 0 ? "continue" : "brake",
        TUNING,
      );
    }

    expect(brakingSpeed).toBeGreaterThan(0);
    expect(result.progress.speed).toBeGreaterThan(brakingSpeed);
  });

  it("should keep its speed and carry it into the next move when holding", () => {
    let progress: Progress = { distance: 0.2, speed: 2.5, committed: false };
    let result = advance(progress, 1, 1 / 60, "hold", TUNING);
    const speeds = [result.progress.speed];
    while (!result.finished) {
      progress = result.progress;
      result = advance(progress, 1, 1 / 60, "hold", TUNING);
      speeds.push(result.progress.speed);
    }

    // Neither faster nor slower, all the way into the next move.
    expect(new Set(speeds)).toEqual(new Set([2.5]));
    expect(result.leftover).toBeGreaterThanOrEqual(0);
  });
});
