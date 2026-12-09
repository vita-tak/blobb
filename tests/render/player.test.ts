import { describe, expect, it } from "vitest";
import { createBlockSet, type BlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";
import type { Face } from "@/game/core/items";
import type { Command, GameState } from "@/game/core/step";
import { createControls } from "@/game/input/controls";
import { crumbleLook } from "@/game/render/crumble";
import { DROP_ACCELERATION } from "@/game/render/motion";
import { createPlayer, type PlayerTuning } from "@/game/render/player";

const DEFAULTS: PlayerTuning = {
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

type KeyEvent = {
  at: number;
  press?: Command;
  release?: Command;
  pause?: true;
  resume?: true;
  restart?: true;
};

/**
 * Plays `seconds` of frames, pressing and releasing keys at the given times. Like the game,
 * it runs the player on a clock that stands still while paused; while paused it passes the
 * test's own time, which keeps going, to show that the player ignores it.
 */
function play(
  tuning: PlayerTuning,
  keys: KeyEvent[],
  seconds: number,
  start: GameState = floor(),
) {
  const controls = createControls(tuning);
  const player = createPlayer(start, controls, tuning, 0.4);
  const samples: {
    time: number;
    speed: number;
    pos: Vec3;
    height: number;
    center: Vec3;
    up: string;
    /** Keys left where the ball has actually got to, which is what the player sees. */
    keysLeft: number;
    hit: boolean;
    falling: boolean;
    paused: boolean;
    restarted: boolean;
    arrivedPos: Vec3;
    /** The blocks as the rules see them, without any crumbling block that has fallen. */
    blocks: BlockSet;
  }[] = [];
  const pending = [...keys];
  let pausedFrames = 0;

  for (let frame = 1; frame * FRAME <= seconds; frame++) {
    const time = frame * FRAME;
    while (pending.length > 0 && pending[0].at <= time) {
      const key = pending.shift()!;
      if (key.pause) player.pause();
      if (key.resume) player.resume();
      if (key.restart) player.restart();
      if (key.press) controls.press(key.press, key.at - pausedFrames * FRAME);
      if (key.release) controls.release(key.release);
    }
    if (player.paused) pausedFrames++;
    const gameTime = (frame - pausedFrames) * FRAME;
    player.update(FRAME, player.paused ? time : gameTime);
    const view = player.view();
    samples.push({
      time,
      speed: player.speed,
      pos: player.state.ball.pos,
      height: view.center.y,
      center: view.center.toArray(),
      up: player.state.ball.up,
      keysLeft: player.arrived.keysLeft?.length ?? 0,
      hit: view.hit,
      falling: view.falling,
      paused: view.paused,
      restarted: view.restarted,
      arrivedPos: player.arrived.ball.pos,
      blocks: player.state.blocks,
    });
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

  describe("jumping", () => {
    it("should jump without stopping when Space is pressed during a roll", () => {
      const { player, samples } = play(
        DEFAULTS,
        [
          { at: 0, press: "forward" },
          { at: 0.8, press: "jump" },
          { at: 0.85, release: "jump" },
          { at: 0.9, release: "forward" },
        ],
        3,
      );

      const jumpFrame = samples.findIndex(
        (s, i) => i > 0 && s.pos[0] - samples[i - 1].pos[0] === 2,
      );
      expect(jumpFrame).toBeGreaterThan(0);
      // No standstill anywhere between the roll and the jump.
      const beforeJump = samples.slice(1, jumpFrame + 1);
      expect(Math.min(...beforeJump.map((s) => s.speed))).toBeGreaterThan(0);
      // It landed two tiles beyond the tile it jumped from, and stayed there.
      expect(player.state.ball.pos).toEqual(samples[jumpFrame].pos);
    });

    it("should move forward as fast in the air as on the ground", () => {
      // At 3 tiles/s a fixed half-second jump would move at 4 tiles/s instead.
      const slower = { ...DEFAULTS, topSpeed: 3 };
      const { samples } = play(
        slower,
        [
          { at: 0, press: "forward" },
          { at: 0.9, press: "jump" },
          { at: 0.95, release: "jump" },
          { at: 1, release: "forward" },
        ],
        3,
      );

      const jumpFrame = samples.findIndex(
        (s, i) => i > 0 && s.pos[0] - samples[i - 1].pos[0] === 2,
      );
      expect(samples[jumpFrame - 1].speed).toBeCloseTo(3);
      expect(samples[jumpFrame].speed).toBeCloseTo(3);
    });

    it("should roll on without stopping after landing while W is held", () => {
      const { samples } = play(
        DEFAULTS,
        [
          { at: 0, press: "forward" },
          { at: 0.8, press: "jump" },
          { at: 0.85, release: "jump" },
          { at: 2.5, release: "forward" },
        ],
        3,
      );

      // From the start of the roll until W is let go, the ball never stands still.
      const whileHeld = samples.filter((s) => s.time > 0.05 && s.time < 2.4);
      expect(Math.min(...whileHeld.map((s) => s.speed))).toBeGreaterThan(0);
    });

    it("should roll on after landing while W is held", () => {
      const { samples } = play(
        DEFAULTS,
        [
          { at: 0, press: "forward" },
          { at: 0.3, press: "jump" },
          { at: 0.35, release: "jump" },
          { at: 2.5, release: "forward" },
        ],
        3.5,
      );

      const jumpFrame = samples.findIndex(
        (s, i) => i > 0 && s.pos[0] - samples[i - 1].pos[0] === 2,
      );
      expect(jumpFrame).toBeGreaterThan(0);
      expect(samples.at(-1)!.pos[0]).toBeGreaterThan(samples[jumpFrame].pos[0]);
    });
  });

  describe("falling", () => {
    // Two tiles in a row: roll one tile, then jump off the far end into nothing.
    const shortRow: GameState = {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([
        [0, 0, 0],
        [1, 0, 0],
      ]),
    };
    // A jump forward from standing still takes W and Space pressed together.
    const rollThenJumpOff: KeyEvent[] = [
      { at: 0, press: "forward" },
      { at: 0.05, release: "forward" },
      { at: 1, press: "forward" },
      { at: 1.02, press: "jump" },
      { at: 1.05, release: "forward" },
      { at: 1.07, release: "jump" },
    ];

    it("should restart the level after the ball has fallen", () => {
      const { player, samples } = play(DEFAULTS, rollThenJumpOff, 3, shortRow);

      // Still where it jumped from while it falls...
      const falling = samples.find((s) => s.time > 1.5);
      expect(falling?.pos).toEqual([1, 0, 0]);
      // ...then back at the start once the fall is over.
      expect(player.state.ball).toEqual(shortRow.ball);
    });

    it("should ignore moves pressed during a fall", () => {
      const { player } = play(
        DEFAULTS,
        [
          ...rollThenJumpOff,
          { at: 1.4, press: "turnRight" },
          { at: 1.45, release: "turnRight" },
          { at: 1.6, press: "jump" },
          { at: 1.65, release: "jump" },
        ],
        3.5,
        shortRow,
      );

      // At the start, facing the way it started, and not moving.
      expect(player.state.ball).toEqual(shortRow.ball);
      expect(player.speed).toBe(0);
    });

    it("should not count a W held through the restart until it is pressed again", () => {
      const { player, samples } = play(
        DEFAULTS,
        [
          ...rollThenJumpOff,
          // Pressed during the fall and held through the restart (about 2 s).
          { at: 1.5, press: "forward" },
          { at: 3, release: "forward" },
          { at: 3.2, press: "forward" },
          { at: 3.25, release: "forward" },
        ],
        4.5,
        shortRow,
      );

      const heldThroughRestart = samples.filter(
        (s) => s.time > 2.2 && s.time < 3.2,
      );
      expect(heldThroughRestart.every((s) => s.pos[0] === 0)).toBe(true);
      // Pressed again: it rolls.
      expect(player.state.ball.pos).toEqual([1, 0, 0]);
    });
  });
});

describe("player jumping straight up or forward", () => {
  const rose = (samples: { height: number }[]) =>
    Math.max(...samples.map((s) => s.height)) > 0.9 + 0.5;

  it("should jump straight up and land on the same tile when Space is pressed standing still", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "jump" },
        { at: 0.05, release: "jump" },
      ],
      1.5,
    );

    expect(rose(samples)).toBe(true);
    expect(player.state.ball).toEqual(floor().ball);
  });

  it("should start rolling at once when W is pressed, without waiting for Space", () => {
    const { samples } = play(DEFAULTS, [{ at: 0, press: "forward" }], 0.1);

    // Moving from the very first frame.
    expect(samples[0].speed).toBeGreaterThan(0);
  });

  it("should jump forward from the start tile when W and then Space come within the window", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, press: "jump" },
        { at: 0.08, release: "forward" },
        { at: 0.1, release: "jump" },
      ],
      1.5,
    );

    // Two tiles ahead of the start, without rolling a tile first.
    expect(player.state.ball.pos).toEqual([2, 0, 0]);
    expect(samples.some((s) => s.pos[0] === 3)).toBe(false);
  });

  it("should jump forward from the start tile when Space and then W come within the window", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "jump" },
        { at: 0.05, press: "forward" },
        { at: 0.08, release: "jump" },
        { at: 0.1, release: "forward" },
      ],
      1.5,
    );

    expect(player.state.ball.pos).toEqual([2, 0, 0]);
    expect(samples.some((s) => s.pos[0] === 3)).toBe(false);
  });

  it("should attach to a ceiling straight above when Space is pressed standing still", () => {
    const underCeiling: GameState = {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([
        [0, 0, 0],
        [1, 0, 0],
        [0, 2, 0],
      ]),
    };

    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "jump" },
        { at: 0.05, release: "jump" },
      ],
      1.5,
      underCeiling,
    );

    expect(player.state.ball).toEqual({
      pos: [0, 2, 0],
      up: "-y",
      forward: "+x",
    });
  });

  it("should roll first and then jump forward from the next tile when Space comes after the window", () => {
    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 0.3, press: "jump" },
        { at: 0.35, release: "jump" },
      ],
      2,
    );

    // One tile rolled, then two jumped.
    expect(player.state.ball.pos).toEqual([3, 0, 0]);
  });

  it("should jump straight up after a turn when W is up as the jump starts", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "turnRight" },
        { at: 0.05, release: "turnRight" },
        { at: 0.1, press: "jump" },
        { at: 0.15, release: "jump" },
      ],
      1.5,
    );

    expect(rose(samples)).toBe(true);
    expect(player.state.ball).toEqual({
      pos: [0, 0, 0],
      up: "+y",
      forward: "+z",
    });
  });

  it("should decide a jump queued in the air when the ball lands", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "jump" },
        { at: 0.05, release: "jump" },
        { at: 0.3, press: "jump" },
        { at: 0.35, release: "jump" },
      ],
      2,
    );

    // Two jumps straight up: still on the start tile, having risen twice.
    expect(player.state.ball).toEqual(floor().ball);
    const risesAfterLanding = samples.filter(
      (s) => s.time > 0.55 && s.height > 1.4,
    );
    expect(risesAfterLanding.length).toBeGreaterThan(0);
  });

  it("should jump straight up after a restart even with W held through it", () => {
    // A single tile, so a jump forward goes off into nothing.
    const shortRow: GameState = {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([[0, 0, 0]]),
    };
    const { player, samples } = play(
      DEFAULTS,
      [
        // W and Space together: jump forward off the end.
        { at: 0, press: "forward" },
        { at: 0.02, press: "jump" },
        { at: 0.07, release: "jump" },
        // W stays down through the restart (about 1 s after the jump).
        { at: 1.5, press: "jump" },
        { at: 1.55, release: "jump" },
      ],
      2.5,
      shortRow,
    );

    expect(player.state.ball).toEqual(shortRow.ball);
    expect(samples.some((s) => s.time > 1.5 && s.height > 1.4)).toBe(true);
  });

  describe("Space and then W: the jump stays queued", () => {
    it("should keep a jump pressed during a roll, go forward and roll on while W is held", () => {
      const { player, samples } = play(
        DEFAULTS,
        [
          { at: 0, press: "forward" },
          { at: 0.05, release: "forward" },
          { at: 0.3, press: "jump" },
          { at: 0.35, release: "jump" },
          { at: 0.4, press: "forward" },
          { at: 2.5, release: "forward" },
        ],
        3.5,
      );

      // Rolled to tile 1, jumped forward to tile 3, then rolled on.
      expect(samples.some((s) => s.pos[0] === 3)).toBe(true);
      expect(samples.some((s) => s.pos[0] === 2)).toBe(false);
      expect(player.state.ball.pos[0]).toBeGreaterThan(3);
    });

    it("should keep a jump pressed during a turn and go forward when W is down as it starts", () => {
      const { player, samples } = play(
        DEFAULTS,
        [
          { at: 0, press: "turnRight" },
          { at: 0.05, release: "turnRight" },
          { at: 0.1, press: "jump" },
          { at: 0.15, release: "jump" },
          { at: 0.2, press: "forward" },
          { at: 2, release: "forward" },
        ],
        3,
      );

      // Jumped forward to z = 2, then rolled on.
      expect(samples.some((s) => s.pos[2] === 2)).toBe(true);
      expect(samples.some((s) => s.pos[2] === 1)).toBe(false);
      expect(player.state.ball.pos[2]).toBeGreaterThan(2);
    });

    it("should keep a jump pressed in the air and go forward when W is down as it starts", () => {
      const { player, samples } = play(
        DEFAULTS,
        [
          { at: 0, press: "jump" },
          { at: 0.05, release: "jump" },
          { at: 0.3, press: "jump" },
          { at: 0.35, release: "jump" },
          { at: 0.4, press: "forward" },
          { at: 2.5, release: "forward" },
        ],
        3.5,
      );

      // Straight up, then forward to x = 2 on landing, then rolled on.
      expect(samples.some((s) => s.pos[0] === 2)).toBe(true);
      expect(samples.some((s) => s.pos[0] === 1)).toBe(false);
      expect(player.state.ball.pos[0]).toBeGreaterThan(2);
    });
  });
});

describe("player: a late Space during a roll", () => {
  // When the ball, rolling with W held, passes the middle of tile `x` (along +x).
  function timePassing(x: number, tuning = DEFAULTS) {
    const { samples } = play(tuning, [{ at: 0, press: "forward" }], 3);
    return samples.find((s) => s.pos[0] === x + 1)!.time;
  }
  const neverBack = (samples: { center: Vec3 }[]) =>
    samples.every(
      (s, i) => i === 0 || s.center[0] >= samples[i - 1].center[0] - 1e-9,
    );

  it("should count a late Space from the tile just passed, without moving the ball back", () => {
    const passed = timePassing(2);
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.05, press: "jump" },
        { at: passed + 0.1, release: "jump" },
        { at: passed + 0.15, release: "forward" },
      ],
      3,
    );

    expect(player.state.ball.pos).toEqual([4, 0, 0]);
    expect(neverBack(samples)).toBe(true);
  });

  it("should jump from the next tile when Space comes after the margin", () => {
    // At 3 tiles/s, 0.13 s after the middle the ball is only 0.39 of a tile on, so only the
    // time margin (0.1 s) decides.
    const slower = { ...DEFAULTS, topSpeed: 3 };
    const passed = timePassing(2, slower);
    const { player } = play(
      slower,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.13, press: "jump" },
        { at: passed + 0.18, release: "jump" },
        { at: passed + 0.2, release: "forward" },
      ],
      3,
    );

    expect(player.state.ball.pos).toEqual([5, 0, 0]);
  });

  it("should never count a late Space from more than half a tile back", () => {
    // At 7 tiles/s the press is handled 5 frames (0.083 s) after the middle: still within the
    // time margin, but 0.58 of a tile on, so only the half-tile limit decides.
    const fast = { ...DEFAULTS, topSpeed: 7, acceleration: 500, braking: 500 };
    const passed = timePassing(2, fast);
    const { player } = play(
      fast,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.075, press: "jump" },
        { at: passed + 0.1, release: "jump" },
        { at: passed + 0.11, release: "forward" },
      ],
      2,
    );

    expect(player.state.ball.pos).toEqual([5, 0, 0]);
  });

  it("should never move the ball back on a late Space, even at the highest top speed", () => {
    const fastest = {
      ...DEFAULTS,
      topSpeed: 30,
      acceleration: 500,
      braking: 500,
    };
    const passed = timePassing(2, fastest);
    // 0.05 s at 30 tiles/s is 1.5 tiles: the ball is already past the next middle.
    const { player, samples } = play(
      fastest,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.05, press: "jump" },
        { at: passed + 0.07, release: "jump" },
        { at: passed + 0.09, release: "forward" },
      ],
      2,
    );

    expect(player.state.ball.pos[0]).toBeGreaterThanOrEqual(5);
    expect(neverBack(samples)).toBe(true);
  });
});

describe("player: no stop before a jump", () => {
  it("should keep its speed after a short W press and Space", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        // After the W + Space window: a jump from the next tile, at the speed it has.
        { at: 0.2, press: "jump" },
        { at: 0.25, release: "jump" },
      ],
      2,
    );

    const jumpFrame = samples.findIndex(
      (s, i) => i > 0 && s.pos[0] - samples[i - 1].pos[0] === 2,
    );
    const fromPress = samples.filter((s, i) => s.time >= 0.2 && i < jumpFrame);
    // Never slower than the frame before, all the way to the jump.
    expect(
      fromPress.every((s, i) => i === 0 || s.speed >= fromPress[i - 1].speed),
    ).toBe(true);
    expect(player.state.ball.pos).toEqual([3, 0, 0]);
  });

  it("should start a W and Space jump from where the ball is, without moving it back", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, press: "jump" },
        { at: 0.08, release: "forward" },
        { at: 0.1, release: "jump" },
      ],
      1.5,
    );

    expect(player.state.ball.pos).toEqual([2, 0, 0]);
    expect(
      samples.every(
        (s, i) => i === 0 || s.center[0] >= samples[i - 1].center[0] - 1e-9,
      ),
    ).toBe(true);
  });
});

describe("player: a Space while rolling towards an edge", () => {
  // Tiles x = 0 to 3, a gap at x = 4 and a tile at x = 5 to land on.
  const gapRow: GameState = {
    ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
    blocks: createBlockSet([
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
      [3, 0, 0],
      [5, 0, 0],
    ]),
  };
  // When the ball, rolling with W held, passes the middle of the last tile before the edge.
  const passedLast = () => {
    const { samples } = play(
      DEFAULTS,
      [{ at: 0, press: "forward" }],
      3,
      gapRow,
    );
    // The roll over the edge starts there: the ball stays on tile 3, but its up turns to +x.
    return samples.find((s) => s.up === "+x")!.time;
  };

  it("should jump from the last tile before an edge until the ball has started over it", () => {
    const passed = passedLast();
    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        // After the 0.1 s margin, before the edge (0.125 s at 4 tiles/s).
        { at: passed + 0.11, press: "jump" },
        { at: passed + 0.12, release: "jump" },
        { at: passed + 0.13, release: "forward" },
      ],
      3,
      gapRow,
    );

    // Over the gap and onto the tile beyond it.
    expect(player.state.ball).toEqual({
      pos: [5, 0, 0],
      up: "+y",
      forward: "+x",
    });
  });

  it("should jump from the side once the ball is rolling over the edge", () => {
    const passed = passedLast();
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.2, press: "jump" },
        { at: passed + 0.22, release: "jump" },
        { at: passed + 0.23, release: "forward" },
      ],
      2.5,
      gapRow,
    );

    // It jumps "forward" down the side of tile 3, which the rules say is a fall.
    const falling = samples.find((s) => s.time > passed + 0.6);
    expect(falling?.pos).toEqual([3, 0, 0]);
    expect(samples.at(-1)?.pos).toEqual([0, 0, 0]);
  });
});

describe("player: a late Space at an inner corner", () => {
  // Tiles x = 0 to 4, with a wall standing on x = 4 that is `height` blocks high.
  const wallRow = (height: number): GameState => ({
    ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
    blocks: createBlockSet([
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
      [3, 0, 0],
      [4, 0, 0],
      ...Array.from({ length: height }, (_, i): Vec3 => [4, i + 1, 0]),
    ]),
  });
  // When the ball, rolling with W held, passes the middle of tile 3 and heads into the corner.
  const passedTile3 = (tuning: PlayerTuning, start: GameState) => {
    const { samples } = play(tuning, [{ at: 0, press: "forward" }], 3, start);
    return samples.find((s) => s.up === "-x")!.time;
  };

  it("should count a late Space at a two block wall from the tile in front of it for the whole margin, carrying the ball on up to the second block", () => {
    const start = wallRow(2);
    const passed = passedTile3(DEFAULTS, start);
    // 0.08 s after the middle, at 4 tiles/s the ball is already climbing the wall.
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.08, press: "jump" },
        { at: passed + 0.09, release: "jump" },
        { at: passed + 0.1, release: "forward" },
      ],
      2.5,
      start,
    );

    expect(player.state.ball).toEqual({
      pos: [4, 2, 0],
      up: "-x",
      forward: "+y",
    });
    // Never back and never down: x and then y only ever grow.
    const climb = samples.filter((s) => s.time >= passed);
    expect(
      climb.every(
        (s, i) =>
          i === 0 ||
          (s.center[0] >= climb[i - 1].center[0] - 1e-9 &&
            s.center[1] >= climb[i - 1].center[1] - 1e-9),
      ),
    ).toBe(true);
  });

  it("should end the late margin at a one block wall when the ball touches it", () => {
    const slow = { ...DEFAULTS, topSpeed: 2 };
    const start = wallRow(1);
    const passed = passedTile3(slow, start);
    const pressAt = (late: number): KeyEvent[] => [
      { at: 0, press: "forward" },
      { at: passed + late, press: "jump" },
      { at: passed + late + 0.01, release: "jump" },
      { at: passed + late + 0.02, release: "forward" },
    ];

    // Before the wall: from tile 3 (case 7), so the ball stays on the wall.
    const before = play(slow, pressAt(0.02), 3.5, start);
    expect(before.player.state.ball).toEqual({
      pos: [4, 1, 0],
      up: "-x",
      forward: "+y",
    });

    // After touching it: from the wall tile, with nothing two tiles up, so a fall.
    const after = play(slow, pressAt(0.08), 3.5, start);
    expect(after.player.state.ball).toEqual(start.ball);
  });
});

describe("player: keys and the exit", () => {
  const key = (x: number): Face => ({ pos: [x, 0, 0], face: "+y" });
  const withItems = (keysLeft: Face[], exit?: Face): GameState => ({
    ...floor(),
    keysLeft,
    exit,
  });

  it("should take a key when the ball reaches the middle of its tile, not when the roll starts", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
      ],
      1,
      withItems([key(1)]),
    );

    const taken = samples.findIndex((s) => s.keysLeft === 0);
    expect(taken).toBeGreaterThan(0);
    expect(samples[taken].center[0]).toBeCloseTo(1);
    expect(samples[taken - 1].center[0]).toBeLessThan(1);
  });

  it("should take a key it lands on after a jump from a roll, and leave one it jumps over", () => {
    const keys = Array.from({ length: 9 }, (_, i) => key(i + 1));
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.8, press: "jump" },
        { at: 0.85, release: "jump" },
        { at: 0.9, release: "forward" },
      ],
      3,
      withItems(keys),
    );

    const jumpFrame = samples.findIndex(
      (s, i) => i > 0 && s.pos[0] - samples[i - 1].pos[0] === 2,
    );
    const from = samples[jumpFrame - 1].pos[0];
    expect(player.arrived.ball.pos).toEqual([from + 2, 0, 0]);
    expect(player.arrived.keysLeft).toContainEqual(key(from + 1));
    expect(player.arrived.keysLeft).not.toContainEqual(key(from + 2));
  });

  it("should leave the key on the next tile when a late Space jumps from the tile before it", () => {
    const keys = Array.from({ length: 9 }, (_, i) => key(i + 1));
    // When the ball, rolling with W held, passes the middle of tile 2 on its way to tile 3.
    const passed = play(
      DEFAULTS,
      [{ at: 0, press: "forward" }],
      2,
      withItems(keys),
    ).samples.find((s) => s.pos[0] === 3)!.time;

    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.05, press: "jump" },
        { at: passed + 0.06, release: "jump" },
        { at: passed + 0.07, release: "forward" },
      ],
      3,
      withItems(keys),
    );

    // From tile 2 over tile 3 onto tile 4.
    expect(player.arrived.ball.pos).toEqual([4, 0, 0]);
    expect(player.arrived.keysLeft).toContainEqual(key(3));
    expect(player.arrived.keysLeft).not.toContainEqual(key(4));
  });

  it("should brake smoothly and stop on the open exit even while W is held", () => {
    const { player, samples } = play(
      DEFAULTS,
      [{ at: 0, press: "forward" }],
      3,
      withItems([], key(3)),
    );

    expect(player.arrived.ball.pos).toEqual([3, 0, 0]);
    expect(samples.at(-1)!.center[0]).toBeCloseTo(3);
    expect(player.speed).toBe(0);
    // No more abrupt than an ordinary stop when W is let go after a few tiles.
    const largestDrop = (list: { speed: number }[]) =>
      Math.max(
        ...list.map((s, i) => (i === 0 ? 0 : list[i - 1].speed - s.speed)),
      );
    const ordinary = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.6, release: "forward" },
      ],
      3,
    ).samples;
    expect(largestDrop(samples)).toBeLessThanOrEqual(
      largestDrop(ordinary) + 1e-9,
    );
  });

  it("should not roll on after landing on the open exit while W is held", () => {
    // W and Space together from standing still: a jump forward onto tile 2.
    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.02, press: "jump" },
        { at: 0.05, release: "jump" },
      ],
      2,
      withItems([], key(2)),
    );

    expect(player.arrived.ball.pos).toEqual([2, 0, 0]);
    expect(player.speed).toBe(0);
  });

  it("should take no more moves once the level is complete", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 1, press: "turnLeft" },
        { at: 1.05, release: "turnLeft" },
        { at: 1.3, press: "jump" },
        { at: 1.35, release: "jump" },
        { at: 1.6, press: "forward" },
        { at: 2.5, release: "forward" },
      ],
      3,
      withItems([], key(1)),
    );

    const completed = { pos: [1, 0, 0], up: "+y", forward: "+x" };
    expect(player.arrived.ball).toEqual(completed);
    expect(player.state.ball).toEqual(completed);
    // Standing still on the exit from the moment it got there.
    const after = samples.filter((s) => s.time > 0.9);
    expect(
      after.every((s) => s.speed === 0 && s.center[1] === after[0].center[1]),
    ).toBe(true);
  });

  it("should bring the keys back when the level restarts after a fall", () => {
    // Two tiles in a row with a key on the second one: roll onto it, then jump off the end.
    const shortRow: GameState = {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([
        [0, 0, 0],
        [1, 0, 0],
      ]),
      keysLeft: [key(1)],
    };

    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 1, press: "forward" },
        { at: 1.02, press: "jump" },
        { at: 1.05, release: "forward" },
        { at: 1.07, release: "jump" },
      ],
      3,
      shortRow,
    );

    expect(samples.some((s) => s.keysLeft === 0)).toBe(true);
    expect(player.arrived.keysLeft).toEqual([key(1)]);
    expect(samples.at(-1)!.keysLeft).toBe(1);
  });
});

describe("player: spikes", () => {
  const spikesAt = (x: number): Face => ({ pos: [x, 0, 0], face: "+y" });
  const withSpikes = (...faces: Face[]): GameState => ({
    ...floor(),
    spikes: faces,
  });

  it("should brake smoothly and stop in the middle of the spike tile even while W is held", () => {
    const { samples } = play(
      DEFAULTS,
      [{ at: 0, press: "forward" }],
      2,
      withSpikes(spikesAt(3)),
    );

    const hitAt = samples.findIndex((s) => s.hit);
    expect(hitAt).toBeGreaterThan(0);
    expect(samples[hitAt].center[0]).toBeCloseTo(3);
    expect(samples[hitAt].speed).toBe(0);
    // No more abrupt than an ordinary stop when W is let go after a few tiles.
    const largestDrop = (list: { speed: number }[]) =>
      Math.max(
        ...list.map((s, i) => (i === 0 ? 0 : list[i - 1].speed - s.speed)),
      );
    const ordinary = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.6, release: "forward" },
      ],
      3,
    ).samples;
    expect(largestDrop(samples.slice(0, hitAt + 1))).toBeLessThanOrEqual(
      largestDrop(ordinary) + 1e-9,
    );
  });

  it("should restart the level one fall duration after the hit, with the keys back", () => {
    const key: Face = { pos: [1, 0, 0], face: "+y" };
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 1.5, release: "forward" },
      ],
      3,
      { ...withSpikes(spikesAt(2)), keysLeft: [key] },
    );

    const hitAt = samples.findIndex((s) => s.hit);
    const backAt = samples.findIndex((s, i) => i > hitAt && !s.hit);
    expect(samples[hitAt - 1].keysLeft).toBe(0);
    expect(samples[backAt].time - samples[hitAt].time).toBeCloseTo(
      DEFAULTS.fallDuration,
      1,
    );
    expect(samples[backAt].pos).toEqual([0, 0, 0]);
    expect(samples[backAt].keysLeft).toBe(1);
    // W was held through the restart, so it does not count until pressed again.
    expect(player.arrived.ball.pos).toEqual([0, 0, 0]);
  });

  it("should ignore a Space queued for the spike tile", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        // After the W and Space window and the late margin, so it is queued for tile 1.
        { at: 0.3, press: "jump" },
        { at: 0.35, release: "jump" },
      ],
      1.5,
      withSpikes(spikesAt(1)),
    );

    const hitAt = samples.findIndex((s) => s.hit);
    expect(samples[hitAt].pos).toEqual([1, 0, 0]);
    expect(samples.slice(hitAt).every((s) => s.hit && s.speed === 0)).toBe(
      true,
    );
  });

  it("should jump over the spikes on a late Space from the tile before them", () => {
    // When the ball, rolling with W held, passes the middle of tile 2 on its way to tile 3.
    const passed = play(
      DEFAULTS,
      [{ at: 0, press: "forward" }],
      2,
    ).samples.find((s) => s.pos[0] === 3)!.time;

    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.05, press: "jump" },
        { at: passed + 0.06, release: "jump" },
        { at: passed + 0.07, release: "forward" },
      ],
      3,
      withSpikes(spikesAt(3)),
    );

    expect(samples.some((s) => s.hit)).toBe(false);
    expect(player.arrived.ball.pos).toEqual([4, 0, 0]);
  });
});

describe("player: crumbling blocks", () => {
  const withCrumbling = (...positions: Vec3[]): GameState => ({
    ...floor(),
    crumbling: createBlockSet(positions),
  });
  const onTile = (x: number) => (s: { arrivedPos: Vec3 }) =>
    s.arrivedPos[0] === x;
  const fallen = (x: number) => (s: { blocks: BlockSet }) =>
    !s.blocks.has([x, 0, 0]);

  it("should drop the block the crumble delay after the ball reaches its middle, and the ball with it", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
      ],
      3.5,
      withCrumbling([1, 0, 0]),
    );

    const arrived = samples.find(onTile(1))!;
    const fell = samples.findIndex(fallen(1));
    expect(samples[fell].time - arrived.time).toBeCloseTo(
      DEFAULTS.crumbleDelay,
      1,
    );
    expect(samples[fell].falling).toBe(true);
    expect(samples[fell + 10].center[1]).toBeLessThan(samples[fell].center[1]);
  });

  it("should keep the timer running while the ball turns and jumps straight up on the block", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 0.9, press: "turnLeft" },
        { at: 0.95, release: "turnLeft" },
        { at: 1.3, press: "jump" },
        { at: 1.35, release: "jump" },
      ],
      3.5,
      withCrumbling([1, 0, 0]),
    );

    const arrived = samples.find(onTile(1))!;
    const fell = samples.find(fallen(1))!;
    expect(fell.time - arrived.time).toBeCloseTo(DEFAULTS.crumbleDelay, 1);
    expect(fell.falling).toBe(true);
  });

  it("should leave the ball safe once it has rolled away, and drop the block anyway", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 1, press: "forward" },
        { at: 1.05, release: "forward" },
      ],
      4,
      withCrumbling([1, 0, 0]),
    );

    expect(samples.some(fallen(1))).toBe(true);
    expect(samples.some((s) => s.falling)).toBe(false);
    expect(player.arrived.ball.pos).toEqual([2, 0, 0]);
  });

  it("should roll around an outer edge where the block has fallen", () => {
    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: 1, press: "forward" },
        { at: 1.05, release: "forward" },
        { at: 3.5, press: "turnAround" },
        { at: 3.55, release: "turnAround" },
        { at: 4, press: "forward" },
        { at: 4.05, release: "forward" },
      ],
      5,
      withCrumbling([1, 0, 0]),
    );

    expect(player.arrived.ball).toEqual({
      pos: [2, 0, 0],
      up: "-x",
      forward: "-y",
    });
  });

  it("should make the ball fall when the block falls during a jump straight up from it", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
      ],
      1,
      withCrumbling([1, 0, 0]),
    );
    const arrived = samples.find(onTile(1))!.time;
    const jumpAt = arrived + DEFAULTS.crumbleDelay - 0.2;

    const result = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: jumpAt, press: "jump" },
        { at: jumpAt + 0.05, release: "jump" },
      ],
      jumpAt + 0.9,
      withCrumbling([1, 0, 0]),
    ).samples;

    const fell = result.findIndex(fallen(1));
    expect(result[fell].falling).toBe(true);
    // Carries on down past where it would have landed.
    expect(result.at(-1)!.center[1]).toBeLessThan(0.9);
  });

  it("should not start a timer when the ball jumps over the block", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.02, press: "jump" },
        { at: 0.05, release: "jump" },
        { at: 0.06, release: "forward" },
      ],
      4,
      withCrumbling([1, 0, 0]),
    );

    expect(samples.at(-1)!.arrivedPos).toEqual([2, 0, 0]);
    expect(samples.some(fallen(1))).toBe(false);
  });

  it("should bring the block back and restart its timer on a restart", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        // After the restart: onto the block again.
        { at: 4, press: "forward" },
        { at: 4.05, release: "forward" },
      ],
      7.5,
      withCrumbling([1, 0, 0]),
    );

    const firstFall = samples.findIndex(fallen(1));
    const back = samples.findIndex(
      (s, i) => i > firstFall && s.blocks.has([1, 0, 0]),
    );
    expect(back).toBeGreaterThan(firstFall);
    const secondArrival = samples.find((s) => s.time > 4 && onTile(1)(s))!;
    const secondFall = samples.find((s) => s.time > 4 && fallen(1)(s))!;
    expect(secondFall.time - secondArrival.time).toBeCloseTo(
      DEFAULTS.crumbleDelay,
      1,
    );
  });

  it("should let the block fall away from the face the ball first reached", () => {
    // A crumbling wall block in front of the ball: it climbs onto the wall's -x face.
    const start: GameState = {
      ...withCrumbling([1, 1, 0]),
      blocks: createBlockSet([
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
      ]),
    };
    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
      ],
      1,
      start,
    );

    expect(player.view().crumbling).toEqual([
      expect.objectContaining({ pos: [1, 1, 0], away: "+x" }),
    ]);
  });

  it("should not jump from a fallen block on W and Space together, but from the next tile", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
      ],
      1,
      withCrumbling([1, 0, 0]),
    );
    // W just before the block falls, and Space just after, within the W and Space window.
    const falls = samples.find(onTile(1))!.time + DEFAULTS.crumbleDelay;

    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.05, release: "forward" },
        { at: falls - 0.04, press: "forward" },
        { at: falls - 0.02, release: "forward" },
        { at: falls + 0.03, press: "jump" },
        { at: falls + 0.05, release: "jump" },
      ],
      // A queued jump keeps the slow speed of a roll just started, so it takes a while.
      falls + 4,
      withCrumbling([1, 0, 0]),
    );

    expect(player.arrived.ball.pos).toEqual([4, 0, 0]);
  });

  it("should not jump from a fallen block on a late Space, but from the next tile", () => {
    // A short delay, so the block falls while the ball rolls on from it with W held.
    const tuning = { ...DEFAULTS, crumbleDelay: 0.03 };
    const passed = play(
      tuning,
      [{ at: 0, press: "forward" }],
      2,
      withCrumbling([2, 0, 0]),
    ).samples.find(onTile(2))!.time;

    const { player, samples } = play(
      tuning,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.05, press: "jump" },
        { at: passed + 0.06, release: "jump" },
        { at: passed + 0.07, release: "forward" },
      ],
      passed + 2,
      withCrumbling([2, 0, 0]),
    );

    expect(
      samples.find((s) => s.time >= passed + 0.05)!.blocks.has([2, 0, 0]),
    ).toBe(false);
    // From tile 3 onto tile 5, not from the fallen tile 2 onto tile 4.
    expect(player.arrived.ball.pos).toEqual([5, 0, 0]);
  });
});

describe("player: landing under a crumbling block (M7b)", () => {
  // The 10 x 10 floor with a crumbling block at [1, 0, 0] and a block one level below it.
  const withBlockBelow = (below: Vec3 = [1, -1, 0]): GameState => {
    const { ball } = floor();
    const positions: Vec3[] = [below];
    for (let x = 0; x < 10; x++) {
      for (let z = 0; z < 10; z++) positions.push([x, 0, z]);
    }
    return {
      ball,
      blocks: createBlockSet(positions),
      crumbling: createBlockSet([[1, 0, 0]]),
    };
  };
  const tapOnto: KeyEvent[] = [
    { at: 0, press: "forward" },
    { at: 0.05, release: "forward" },
  ];

  it("should land the ball on the block below when the block it stands on falls, without a restart", () => {
    const { player, samples } = play(DEFAULTS, tapOnto, 4, withBlockBelow());

    expect(samples.some((s) => s.falling)).toBe(false);
    expect(player.arrived.ball).toEqual({
      pos: [1, -1, 0],
      up: "+y",
      forward: "+x",
    });
  });

  it("should drop with the falling block, taking as long as the block takes to fall one level, without passing through any block", () => {
    const tuning = DEFAULTS;
    const start = withBlockBelow();
    const controls = createControls(tuning);
    const player = createPlayer(start, controls, tuning, 0.4);
    controls.press("forward", 0);
    let fellAt: number | undefined;
    let landedAt: number | undefined;
    let previousY = Infinity;
    for (let frame = 1; frame * FRAME <= 4; frame++) {
      const time = frame * FRAME;
      if (time >= 0.05) controls.release("forward");
      player.update(FRAME, time);
      const view = player.view();
      const center = view.center.toArray();
      const crumbling = view.crumbling.find((c) => c.pos[0] === 1);
      const look =
        crumbling && crumbleLook(crumbling.elapsed, tuning.crumbleDelay);
      if (fellAt === undefined && look && look.drop > 0) fellAt = time;
      if (landedAt === undefined && player.arrived.ball.pos[1] === -1)
        landedAt = time;

      // The solid blocks this frame: the floor and the block below, and the crumbling block
      // where it has fallen to while it is still visible.
      const solid: Vec3[] = [
        [0, 0, 0],
        [2, 0, 0],
        [1, -1, 0],
      ];
      if (look && !look.gone) solid.push([1, -look.drop, 0]);
      for (const cube of solid) {
        expect(sphereOverlapsCube(center, 0.4, cube)).toBe(false);
      }
      // Once the block falls the ball only ever moves down, never jumps there.
      if (fellAt !== undefined && landedAt === undefined) {
        expect(center[1]).toBeLessThanOrEqual(previousY + 1e-9);
        expect(previousY - center[1]).toBeLessThan(0.5);
      }
      previousY = center[1];
    }

    expect(fellAt).toBeDefined();
    // About as long as the block itself takes to fall one level.
    let blockOneLevel = 0;
    while (
      crumbleLook(tuning.crumbleDelay + blockOneLevel, tuning.crumbleDelay)
        .drop < 1
    ) {
      blockOneLevel += 0.01;
    }
    expect(landedAt! - fellAt!).toBeCloseTo(blockOneLevel, 1);
  });

  /** When the crumbling block at [1, 0, 0] falls, after one tap onto it. */
  const fallTime = (start: GameState) => {
    const { samples } = play(DEFAULTS, tapOnto, 1, start);
    return (
      samples.find((s) => s.arrivedPos[0] === 1)!.time + DEFAULTS.crumbleDelay
    );
  };

  it("should stand still after the drop, and start a new roll from rest when W is held", () => {
    const falls = fallTime(withBlockBelow());
    const { samples } = play(
      DEFAULTS,
      [...tapOnto, { at: falls + 0.05, press: "forward" }],
      falls + 2,
      withBlockBelow(),
    );

    const landed = samples.findIndex((s) => s.arrivedPos[1] === -1);
    expect(samples[landed].speed).toBe(0);
    // A new roll from rest: the speed builds up from nothing, not from the drop.
    const rolling = samples.slice(landed).find((s) => s.speed > 0)!;
    expect(rolling.speed).toBeLessThanOrEqual(
      DEFAULTS.acceleration * FRAME * 2,
    );
    // It rolls into the wall of the floor level ahead: the inner corner up onto [2, 0, 0].
    expect(samples.at(-1)!.arrivedPos).not.toEqual([1, -1, 0]);
  });

  it("should land on the block below when the block falls while the ball is in the air above it", () => {
    const falls = fallTime(withBlockBelow());
    const jumpAt = falls - 0.2;
    const { player, samples } = play(
      DEFAULTS,
      [
        ...tapOnto,
        { at: jumpAt, press: "jump" },
        { at: jumpAt + 0.05, release: "jump" },
      ],
      falls + 1.5,
      withBlockBelow(),
    );

    // Resting on a block at level 0, the centre is at 0.5 + radius.
    const resting = 0.5 + 0.4;
    expect(samples.find((s) => s.time >= falls)!.height).toBeGreaterThan(
      resting + 0.05,
    );
    expect(samples.some((s) => s.falling)).toBe(false);
    expect(player.arrived.ball.pos).toEqual([1, -1, 0]);
  });

  it("should start the timer of a crumbling block below when the ball lands on it", () => {
    const start = {
      ...withBlockBelow(),
      crumbling: createBlockSet([
        [1, 0, 0],
        [1, -1, 0],
      ]),
    };
    const falls = fallTime(start);
    const { samples } = play(DEFAULTS, tapOnto, falls + 3.5, start);

    const landed = samples.find((s) => s.arrivedPos[1] === -1)!;
    const lowerFell = samples.find((s) => !s.blocks.has([1, -1, 0]))!;
    expect(lowerFell.time - landed.time).toBeCloseTo(DEFAULTS.crumbleDelay, 1);
    // Nothing below the lower block: this time the ball falls and the level restarts.
    expect(lowerFell.falling).toBe(true);
  });

  it.each([2, 3, 5])(
    "should ride the falling block %i levels down, taking as long as the block takes to fall that far, without passing through it",
    (depth) => {
      const below: Vec3 = [1, -depth, 0];
      const controls = createControls(DEFAULTS);
      const player = createPlayer(
        withBlockBelow(below),
        controls,
        DEFAULTS,
        0.4,
      );
      controls.press("forward", 0);
      let fellAt: number | undefined;
      let landedAt: number | undefined;
      for (let frame = 1; frame * FRAME <= 5; frame++) {
        const time = frame * FRAME;
        if (time >= 0.05) controls.release("forward");
        player.update(FRAME, time);
        const view = player.view();
        const crumbling = view.crumbling.find((c) => c.pos[0] === 1);
        const look =
          crumbling && crumbleLook(crumbling.elapsed, DEFAULTS.crumbleDelay);
        if (fellAt === undefined && look && look.drop > 0)
          fellAt = time - FRAME;
        if (landedAt === undefined && player.arrived.ball.pos[1] === -depth) {
          landedAt = time;
        }
        const solid: Vec3[] = [below, [0, 0, 0], [2, 0, 0]];
        if (look && !look.gone) solid.push([1, -look.drop, 0]);
        for (const cube of solid) {
          expect(sphereOverlapsCube(view.center.toArray(), 0.4, cube)).toBe(
            false,
          );
        }
      }

      expect(fellAt).toBeDefined();
      expect(landedAt! - fellAt!).toBeCloseTo(
        Math.sqrt((2 * depth) / DROP_ACCELERATION),
        1,
      );
      expect(player.arrived.ball.pos).toEqual(below);
    },
  );

  it("should take a key and hit spikes on a block several levels down when it lands there", () => {
    const face: Face = { pos: [1, -3, 0], face: "+y" };
    const withKey = play(DEFAULTS, tapOnto, 4, {
      ...withBlockBelow([1, -3, 0]),
      keysLeft: [face],
    }).samples;
    const taken = withKey.findIndex((s) => s.keysLeft === 0);
    expect(withKey[taken].arrivedPos).toEqual([1, -3, 0]);
    expect(withKey[taken - 1].arrivedPos).toEqual([1, 0, 0]);

    const withSpikes = play(DEFAULTS, tapOnto, 5.5, {
      ...withBlockBelow([1, -3, 0]),
      spikes: [face],
    }).samples;
    expect(withSpikes.find((s) => s.hit)!.arrivedPos).toEqual([1, -3, 0]);
    expect(withSpikes.at(-1)!.pos).toEqual([0, 0, 0]);
  });

  it("should land the ball on the block two levels down, without a restart", () => {
    const { player, samples } = play(
      DEFAULTS,
      tapOnto,
      4.5,
      withBlockBelow([1, -2, 0]),
    );

    expect(samples.some((s) => s.falling)).toBe(false);
    expect(player.arrived.ball.pos).toEqual([1, -2, 0]);
  });

  it("should hit spikes on the block below when it lands there, and restart", () => {
    const start = {
      ...withBlockBelow(),
      spikes: [{ pos: [1, -1, 0] as Vec3, face: "+y" as const }],
    };
    const { samples } = play(DEFAULTS, tapOnto, 5, start);

    const hitAt = samples.findIndex((s) => s.hit);
    expect(samples[hitAt].arrivedPos).toEqual([1, -1, 0]);
    expect(samples.at(-1)!.pos).toEqual([0, 0, 0]);
  });

  it("should take a key on the block below when it lands there, not before", () => {
    const start = {
      ...withBlockBelow(),
      keysLeft: [{ pos: [1, -1, 0] as Vec3, face: "+y" as const }],
    };
    const { samples } = play(DEFAULTS, tapOnto, 4, start);

    const taken = samples.findIndex((s) => s.keysLeft === 0);
    expect(samples[taken].arrivedPos).toEqual([1, -1, 0]);
    expect(samples[taken - 1].arrivedPos).toEqual([1, 0, 0]);
  });

  it("should not jump from the block below on a late Space, but from the next tile", () => {
    // As in M7: a short delay, so the block falls while the ball rolls on from it with W held.
    const tuning = { ...DEFAULTS, crumbleDelay: 0.03 };
    const start: GameState = {
      ...floor(),
      blocks: createBlockSet([
        [2, -1, 0],
        ...Array.from({ length: 10 }, (_, x) => [x, 0, 0] as Vec3),
      ]),
      crumbling: createBlockSet([[2, 0, 0]]),
    };
    const passed = play(
      tuning,
      [{ at: 0, press: "forward" }],
      2,
      start,
    ).samples.find((s) => s.arrivedPos[0] === 2)!.time;

    const { player } = play(
      tuning,
      [
        { at: 0, press: "forward" },
        { at: passed + 0.05, press: "jump" },
        { at: passed + 0.06, release: "jump" },
        { at: passed + 0.07, release: "forward" },
      ],
      passed + 2,
      start,
    );

    expect(player.arrived.ball.pos).toEqual([5, 0, 0]);
  });

  it("should not pass through any block when the block ahead falls while the ball rolls onto it", () => {
    // Onto the crumbling block, on to [2, 0, 0], and back, so that it falls mid-roll.
    const falls = fallTime(withBlockBelow());
    const keys: KeyEvent[] = [
      ...tapOnto,
      { at: 0.7, press: "forward" },
      { at: 0.75, release: "forward" },
      { at: 1.4, press: "turnAround" },
      { at: 1.45, release: "turnAround" },
    ];
    const rollBackAt = falls - 0.3;
    keys.push(
      { at: rollBackAt, press: "forward" },
      { at: rollBackAt + 0.05, release: "forward" },
    );
    const tuning = DEFAULTS;
    const controls = createControls(tuning);
    const player = createPlayer(withBlockBelow(), controls, tuning, 0.4);
    const pending = [...keys];
    let dropped = false;
    for (let frame = 1; frame * FRAME <= falls + 1.5; frame++) {
      const time = frame * FRAME;
      while (pending.length > 0 && pending[0].at <= time) {
        const key = pending.shift()!;
        if (key.press) controls.press(key.press, key.at);
        if (key.release) controls.release(key.release);
      }
      player.update(FRAME, time);
      const view = player.view();
      const center = view.center.toArray();
      const crumbling = view.crumbling.find((c) => c.pos[0] === 1);
      const look =
        crumbling && crumbleLook(crumbling.elapsed, tuning.crumbleDelay);
      const solid: Vec3[] = [
        [0, 0, 0],
        [2, 0, 0],
        [1, -1, 0],
        [1, 0, 1],
        [2, 0, 1],
      ];
      if (look && !look.gone) solid.push([1, -look.drop, 0]);
      for (const cube of solid) {
        expect(sphereOverlapsCube(center, 0.4, cube)).toBe(false);
      }
      dropped ||= look !== undefined && look.drop > 0 && view.center.x < 2;
    }

    expect(dropped).toBe(true);
    expect(player.arrived.ball.pos).toEqual([1, -1, 0]);
  });
});

describe("player: jumping one level lower (M7b)", () => {
  // A row along +x with a gap at x = 5 and a block one level down at x = 6.
  const stepDown = (): GameState => ({
    ...floor(),
    blocks: createBlockSet([
      ...Array.from({ length: 5 }, (_, x) => [x, 0, 0] as Vec3),
      [6, -1, 0],
    ]),
  });

  it("should land one level lower after a jump from a roll", () => {
    const { player } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.6, press: "jump" },
        { at: 0.65, release: "jump" },
        { at: 0.7, release: "forward" },
      ],
      3,
      { ...stepDown(), ball: { pos: [2, 0, 0], up: "+y", forward: "+x" } },
    );

    expect(player.arrived.ball.pos).toEqual([6, -1, 0]);
  });

  it("should land two levels lower when the block two tiles ahead is two levels down", () => {
    const start: GameState = {
      ...floor(),
      ball: { pos: [4, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([
        ...Array.from({ length: 5 }, (_, x) => [x, 0, 0] as Vec3),
        [6, -2, 0],
      ]),
    };
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        { at: 0.02, press: "jump" },
        { at: 0.05, release: "jump" },
        { at: 0.06, release: "forward" },
      ],
      2.5,
      start,
    );

    expect(samples.some((s) => s.falling)).toBe(false);
    expect(samples.at(-1)!.pos).toEqual([6, -2, 0]);
  });
});

describe("player: landing several levels lower", () => {
  // A row along +x ending at x = 4, and a shaft two tiles ahead with its floor `depth` levels
  // down. Blocks line both sides of the shaft, so a ball that cuts a corner would touch them.
  const shaft = (depth: number) => {
    const positions: Vec3[] = Array.from({ length: 5 }, (_, x) => [x, 0, 0]);
    positions.push([6, -depth, 0]);
    for (let h = 1; h <= depth; h++) positions.push([5, -h, 0], [7, -h + 1, 0]);
    const start: GameState = {
      ball: { pos: [4, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet(positions),
    };
    return { start, positions };
  };
  const jumpFromStanding: KeyEvent[] = [
    { at: 0, press: "forward" },
    { at: 0.02, press: "jump" },
    { at: 0.05, release: "jump" },
    { at: 0.06, release: "forward" },
  ];

  /** The arc as usual, then straight down from its downward speed, as fast as a block falls. */
  const expectedDuration = (depth: number) => {
    const fromArc = (4 * DEFAULTS.jumpHeight) / DEFAULTS.jumpDuration;
    const down =
      (-fromArc + Math.sqrt(fromArc ** 2 + 2 * DROP_ACCELERATION * depth)) /
      DROP_ACCELERATION;
    return DEFAULTS.jumpDuration + down;
  };

  it.each([1, 2, 3, 5])(
    "should take longer the deeper it lands, %i levels down, without touching the shaft",
    (depth) => {
      const { start, positions } = shaft(depth);
      const { samples } = play(DEFAULTS, jumpFromStanding, 3, start);

      const started = samples.find((s) => s.pos[0] === 6)!.time;
      const landed = samples.find((s) => s.arrivedPos[0] === 6)!;
      expect(landed.arrivedPos).toEqual([6, -depth, 0]);
      expect(landed.time - started).toBeCloseTo(expectedDuration(depth), 1);
      for (const sample of samples) {
        for (const cube of positions) {
          expect(sphereOverlapsCube([...sample.center], 0.4, cube)).toBe(false);
        }
      }
    },
  );

  it.each([
    {
      name: "on the floor just ahead (case 4)",
      blocks: [[5, 0, 0]],
      lands: [5, 0, 0],
    },
    {
      name: "one level down just ahead (case 22)",
      blocks: [[5, -1, 0]],
      lands: [5, -1, 0],
    },
  ] as { name: string; blocks: Vec3[]; lands: Vec3 }[])(
    "should land $name when nothing is below two tiles ahead, without touching a block",
    ({ blocks, lands }) => {
      const positions: Vec3[] = [
        ...Array.from({ length: 5 }, (_, x) => [x, 0, 0] as Vec3),
        ...blocks,
      ];
      const start: GameState = {
        ball: { pos: [4, 0, 0], up: "+y", forward: "+x" },
        blocks: createBlockSet(positions),
      };
      const { player, samples } = play(DEFAULTS, jumpFromStanding, 2, start);

      expect(samples.some((s) => s.falling)).toBe(false);
      expect(player.arrived.ball.pos).toEqual(lands);
      for (const sample of samples) {
        for (const cube of positions) {
          expect(sphereOverlapsCube([...sample.center], 0.4, cube)).toBe(false);
        }
      }
    },
  );

  it("should take a key on a block several levels down when it lands there, not before", () => {
    const { start } = shaft(3);
    const { samples } = play(DEFAULTS, jumpFromStanding, 2, {
      ...start,
      keysLeft: [{ pos: [6, -3, 0], face: "+y" }],
    });

    const taken = samples.findIndex((s) => s.keysLeft === 0);
    expect(samples[taken].arrivedPos).toEqual([6, -3, 0]);
    expect(samples[taken - 1].arrivedPos).toEqual([4, 0, 0]);
  });

  it("should hit spikes on a block several levels down when it lands there, and restart", () => {
    const { start } = shaft(3);
    const { samples } = play(DEFAULTS, jumpFromStanding, 4, {
      ...start,
      spikes: [{ pos: [6, -3, 0], face: "+y" }],
    });

    const hitAt = samples.findIndex((s) => s.hit);
    expect(samples[hitAt].arrivedPos).toEqual([6, -3, 0]);
    expect(samples.at(-1)!.pos).toEqual([4, 0, 0]);
  });

  it("should never slow down on the way down once past the top of the arc", () => {
    const { start } = shaft(4);
    const { samples } = play(DEFAULTS, jumpFromStanding, 3, start);

    // Up to the frame before it lands, where the last bit of the fall is cut short.
    const landed = samples.findIndex((s) => s.arrivedPos[0] === 6);
    const heights = samples.slice(0, landed).map((s) => s.center[1]);
    const top = heights.indexOf(Math.max(...heights));
    const drops = heights
      .slice(top)
      .map((h, i, all) => (i ? all[i - 1] - h : 0));
    for (let i = 2; i < drops.length; i++) {
      expect(drops[i]).toBeGreaterThanOrEqual(drops[i - 1] - 1e-9);
    }
  });
});

/** Whether a ball overlaps a unit cube, allowing for the two just touching. */
function sphereOverlapsCube(
  center: number[],
  radius: number,
  cube: Vec3,
): boolean {
  const closest = center.map((c, i) =>
    Math.min(Math.max(c, cube[i] - 0.5), cube[i] + 0.5),
  );
  const distance = Math.hypot(...center.map((c, i) => c - closest[i]));
  return distance < radius - 1e-6;
}

describe("player: pause", () => {
  // A tap rolls the ball one tile in about half a second.
  const tap: KeyEvent[] = [
    { at: 0, press: "forward" },
    { at: 0.05, release: "forward" },
  ];
  const PAUSED_FRAMES = 120;
  const pauseForTwoSeconds = (at: number): KeyEvent[] => [
    { at, pause: true },
    { at: at + PAUSED_FRAMES * FRAME, resume: true },
  ];

  /** Plays `keys` without a pause and with a two second pause at `pauseAt`. */
  function withAndWithoutPause(
    keys: KeyEvent[],
    pauseAt: number,
    seconds: number,
    start?: GameState,
  ) {
    const { samples: unpaused } = play(DEFAULTS, keys, seconds, start);
    const { player, samples } = play(
      DEFAULTS,
      [...keys, ...pauseForTwoSeconds(pauseAt)].sort((a, b) => a.at - b.at),
      seconds + PAUSED_FRAMES * FRAME,
      start,
    );
    return { player, samples, unpaused };
  }

  /**
   * The ball stands still where it was on the frame before the pause, the whole time, and
   * afterwards moves exactly as it did without the pause, only later.
   */
  function expectFrozenThenTheSame(
    samples: ReturnType<typeof play>["samples"],
    unpaused: ReturnType<typeof play>["samples"],
  ) {
    const paused = samples.filter((s) => s.paused);
    expect(paused).toHaveLength(PAUSED_FRAMES);
    const before = samples.findIndex((s) => s.paused) - 1;
    expect(before).toBeGreaterThan(0);
    for (const s of paused) {
      expect(s.center).toEqual(samples[before].center);
      expect(s.falling).toBe(samples[before].falling);
      expect(s.hit).toBe(samples[before].hit);
    }
    for (let i = before + PAUSED_FRAMES + 1; i < samples.length; i++) {
      const { center, falling, hit, pos } = unpaused[i - PAUSED_FRAMES];
      expect(samples[i]).toMatchObject({ center, falling, hit, pos });
    }
    return samples[before];
  }

  it("should not move the ball while paused, however much time passes, and carry on from the same spot after resuming", () => {
    const { player, samples, unpaused } = withAndWithoutPause(tap, 0.21, 1);

    const before = expectFrozenThenTheSame(samples, unpaused);
    expect(before.speed).toBeGreaterThan(0);
    expect(player.state.ball.pos).toEqual([1, 0, 0]);
    expect(player.speed).toBe(0);
  });

  it("should not count down a crumbling block's timer while paused", () => {
    // The ball rolls onto the crumbling block, and the pause comes while it counts down.
    const start: GameState = {
      ...floor(),
      crumbling: createBlockSet([[1, 0, 0]]),
    };
    const fallen = (s: { blocks: BlockSet }) => !s.blocks.has([1, 0, 0]);
    const { samples, unpaused } = withAndWithoutPause(tap, 1.01, 4, start);

    // Two seconds of pause is as long as the whole crumble delay, yet it falls exactly the
    // length of the pause later than without it.
    expect(samples.filter((s) => s.paused).every((s) => !fallen(s))).toBe(true);
    expect(samples.findIndex(fallen)).toBe(
      unpaused.findIndex(fallen) + PAUSED_FRAMES,
    );
  });

  it("should freeze a fall where it is, and restart only once the rest of the fall time has passed after resuming", () => {
    // W and Space together from the only block: a jump forward into nothing.
    const alone: GameState = {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([[0, 0, 0]]),
    };
    const jumpOff: KeyEvent[] = [
      { at: 0, press: "forward" },
      { at: 0.02, press: "jump" },
      { at: 0.05, release: "forward" },
      { at: 0.07, release: "jump" },
    ];
    const { samples, unpaused } = withAndWithoutPause(jumpOff, 0.61, 2, alone);

    expect(expectFrozenThenTheSame(samples, unpaused).falling).toBe(true);
    const lastFalling = (list: typeof samples) =>
      list.findLastIndex((s) => s.falling);
    expect(lastFalling(samples)).toBe(lastFalling(unpaused) + PAUSED_FRAMES);
  });

  it("should freeze the wait on spikes the same way", () => {
    const start: GameState = {
      ...floor(),
      spikes: [{ pos: [1, 0, 0], face: "+y" }],
    };
    const { samples, unpaused } = withAndWithoutPause(tap, 0.81, 2, start);

    expect(expectFrozenThenTheSame(samples, unpaused).hit).toBe(true);
    const lastHit = (list: typeof samples) => list.findLastIndex((s) => s.hit);
    expect(lastHit(samples)).toBe(lastHit(unpaused) + PAUSED_FRAMES);
  });

  it("should freeze a jump in mid-air and land after the rest of its time", () => {
    // Space standing still: a jump straight up, half a second long.
    const jumpUp: KeyEvent[] = [
      { at: 0, press: "jump" },
      { at: 0.05, release: "jump" },
    ];
    const { samples, unpaused } = withAndWithoutPause(jumpUp, 0.21, 1);

    expect(expectFrozenThenTheSame(samples, unpaused).height).toBeGreaterThan(
      samples.at(-1)!.height,
    );
  });

  it("should freeze a drop with a crumbling block in mid-air", () => {
    // The crumbling block falls under the ball and lands it on the block below.
    const start: GameState = {
      ...floor(),
      blocks: createBlockSet([
        [0, 0, 0],
        [1, 0, 0],
        [1, -1, 0],
      ]),
      crumbling: createBlockSet([[1, 0, 0]]),
    };
    const { samples: once } = play(DEFAULTS, tap, 4, start);
    const fell = once.find((s) => !s.blocks.has([1, 0, 0]))!;
    const { samples, unpaused } = withAndWithoutPause(
      tap,
      fell.time + 5 * FRAME,
      4,
      start,
    );

    const before = expectFrozenThenTheSame(samples, unpaused);
    // Part of the way down.
    expect(before.height).toBeLessThan(once[0].height);
    expect(before.height).toBeGreaterThan(samples.at(-1)!.height);
    expect(samples.at(-1)!.pos).toEqual([1, -1, 0]);
  });

  it("should not count a W held through a pause until it is pressed again", () => {
    const { samples } = play(
      DEFAULTS,
      [
        { at: 0, press: "forward" },
        // Held through the pause, rolling at full speed when it comes.
        ...pauseForTwoSeconds(0.61),
        { at: 4.5, release: "forward" },
        { at: 4.7, press: "forward" },
        { at: 4.75, release: "forward" },
      ],
      5.5,
    );

    // It brakes and stops after the pause, and stays put although W is still down.
    const afterPause = samples.filter((s) => s.time > 3.6 && s.time < 4.7);
    expect(afterPause.every((s) => s.speed === 0)).toBe(true);
    const stoppedAt = afterPause[0].pos[0];
    expect(afterPause.every((s) => s.pos[0] === stoppedAt)).toBe(true);
    // Pressed again: it rolls one more tile.
    expect(samples.at(-1)!.pos[0]).toBe(stoppedAt + 1);
  });

  it("should ignore moves pressed while paused", () => {
    const { player, samples } = play(
      DEFAULTS,
      [
        { at: 0.11, pause: true },
        { at: 0.5, press: "turnRight" },
        { at: 0.55, release: "turnRight" },
        { at: 1, press: "jump" },
        { at: 1.05, release: "jump" },
        { at: 1.5, press: "forward" },
        { at: 1.55, release: "forward" },
        { at: 2.11, resume: true },
      ],
      4,
    );

    // Where it started, facing the same way, and it never moved.
    expect(player.state.ball).toEqual(floor().ball);
    expect(new Set(samples.map((s) => s.center.join())).size).toBe(1);
  });

  it("should forget a move queued before the pause", () => {
    // Space during the roll is queued for the middle of the next tile; the pause comes
    // before the ball gets there.
    const { player, samples } = play(
      DEFAULTS,
      [
        ...tap,
        { at: 0.15, press: "jump" },
        { at: 0.2, release: "jump" },
        ...pauseForTwoSeconds(0.21),
      ],
      4,
    );

    // It stops on the next tile without jumping.
    expect(player.state.ball.pos).toEqual([1, 0, 0]);
    expect(Math.max(...samples.map((s) => s.height))).toBe(samples[0].height);
  });

  it("should restart at once when restarted, also during a fall, with keys and crumbling blocks back", () => {
    // A key on a crumbling block: the ball takes it, and falls when the block falls.
    const start: GameState = {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet([
        [0, 0, 0],
        [1, 0, 0],
      ]),
      crumbling: createBlockSet([[1, 0, 0]]),
      keysLeft: [{ pos: [1, 0, 0], face: "+y" }],
    };
    const { samples } = play(
      DEFAULTS,
      [
        ...tap,
        { at: 2.8, pause: true },
        { at: 3, restart: true },
        { at: 3.05, resume: true },
      ],
      3.5,
      start,
    );

    const restartedAt = samples.findIndex((s) => s.restarted);
    const before = samples[restartedAt - 1];
    expect(before).toMatchObject({ falling: true, keysLeft: 0 });
    expect(before.blocks.has([1, 0, 0])).toBe(false);
    // At once, while still paused, not one fall duration after the fall started.
    const restarted = samples[restartedAt];
    expect(restarted.time).toBeCloseTo(3, 1);
    expect(restarted).toMatchObject({
      paused: true,
      falling: false,
      keysLeft: 1,
      pos: [0, 0, 0],
    });
    expect(restarted.blocks.has([1, 0, 0])).toBe(true);
    // The crumbling timer is gone with the rest: the block stands after the resume.
    expect(samples.at(-1)!.blocks.has([1, 0, 0])).toBe(true);
    expect(samples.filter((s) => s.restarted)).toHaveLength(1);
  });
});
