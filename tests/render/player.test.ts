import { describe, expect, it } from "vitest";
import { createBlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";
import type { Command } from "@/game/core/step";
import { createControls } from "@/game/input/controls";
import { createPlayer, type PlayerTuning } from "@/game/render/player";

const DEFAULTS: PlayerTuning = {
  topSpeed: 4,
  acceleration: 12,
  braking: 12,
  holdTime: 0.15,
  turnDuration: 0.25,
  turnSoftness: 1,
};
const FRAME = 1 / 60;

// A 10 x 10 floor, with the ball starting in a corner facing +x.
function floor() {
  const blocks: Vec3[] = [];
  for (let x = 0; x < 10; x++) {
    for (let z = 0; z < 10; z++) blocks.push([x, 0, z]);
  }
  return {
    ball: { pos: [0, 0, 0], up: "+y", forward: "+x" } as const,
    blocks: createBlockSet(blocks),
  };
}

type KeyEvent = { at: number; press?: Command; release?: Command };

/** Plays `seconds` of frames, pressing and releasing keys at the given times. */
function play(tuning: PlayerTuning, keys: KeyEvent[], seconds: number) {
  const controls = createControls(tuning);
  const player = createPlayer(floor(), controls, tuning, 0.4);
  const samples: { time: number; speed: number; pos: Vec3 }[] = [];
  const pending = [...keys];

  for (let frame = 1; frame * FRAME <= seconds; frame++) {
    const time = frame * FRAME;
    while (pending.length > 0 && pending[0].at <= time) {
      const key = pending.shift()!;
      if (key.press) controls.press(key.press, key.at);
      if (key.release) controls.release(key.release);
    }
    player.update(FRAME, time);
    samples.push({ time, speed: player.speed, pos: player.state.ball.pos });
  }
  return { player, samples };
}

describe("player", () => {
  it("should roll exactly one tile for a short tap, even with a very high top speed and acceleration", () => {
    const extreme = {
      ...DEFAULTS,
      topSpeed: 30,
      acceleration: 500,
      braking: 500,
    };

    const { player } = play(
      extreme,
      [
        { at: 0, press: "forward" },
        { at: 0.08, release: "forward" },
      ],
      2,
    );

    expect(player.state.ball.pos).toEqual([1, 0, 0]);
    expect(player.speed).toBe(0);
  });

  it("should keep rolling without slowing down between tiles while W is held", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 1.5, release: "forward" },
      ],
      3,
    );

    // From when it reaches top speed until W is let go, it never slows down.
    const cruising = samples.filter((s) => s.time > 0.5 && s.time < 1.5);
    expect(Math.min(...cruising.map((s) => s.speed))).toBe(DEFAULTS.topSpeed);
    // It passed several tiles on the way.
    expect(cruising.at(-1)!.pos[0]).toBeGreaterThanOrEqual(4);
  });

  it("should roll one more tile without stopping when W is tapped while braking", () => {
    // With the default values the ball starts braking about 0.3 s after a tap.
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 0.35, press: "forward" },
        { at: 0.4, release: "forward" },
      ],
      2,
    );

    const firstStop = samples.find((s) => s.time > 0.02 && s.speed === 0);
    expect(firstStop?.pos).toEqual([2, 0, 0]);
    expect(player.state.ball.pos).toEqual([2, 0, 0]);
  });

  it("should brake, turn and roll on when a turn is pressed while W is held", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.8, press: "turnRight" },
        { at: 0.85, release: "turnRight" },
      ],
      2.5,
    );

    const stop = samples.find((s) => s.time > 0.8 && s.speed === 0);
    expect(stop).toBeDefined();
    // It turned where it stopped and rolled on to the right (+z).
    expect(player.state.ball.forward).toBe("+z");
    expect(player.state.ball.pos[0]).toBe(stop!.pos[0]);
    expect(player.state.ball.pos[2]).toBeGreaterThan(1);
  });

  it("should stop looking when the ball starts rolling, but not on each new tile", () => {
    const controls = createControls(DEFAULTS);
    const player = createPlayer(floor(), controls, DEFAULTS, 0.4);
    const run = (from: number, to: number) => {
      for (let time = from; time < to; time += FRAME)
        player.update(FRAME, time);
    };

    controls.pressLook("left");
    controls.press("forward", 0);
    run(0, 0.1);
    expect(controls.look().sideways).toBe(0);

    // Looking again while W is held and the ball rolls on over several tiles.
    controls.pressLook("left");
    run(0.1, 1.2);
    expect(player.state.ball.pos[0]).toBeGreaterThan(2);
    expect(controls.look().sideways).toBe(1);
  });
});
