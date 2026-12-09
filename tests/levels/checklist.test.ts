import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { BlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";
import { crumble, isCrumbling } from "@/game/core/hazards";
import {
  step,
  type Ball,
  type Command,
  type GameEvent,
  type GameState,
} from "@/game/core/step";
import { createControls } from "@/game/input/controls";
import { createGameState, parseLevel, type Level } from "@/game/levels/level";
import { BALL_RADIUS } from "@/game/render/placeholders";
import { createPlayer } from "@/game/render/player";
import { DEFAULT_TUNING } from "@/game/render/tuning";

// The M7 and M7b browser checklists: every route below is played both by the rules (core) and
// by the player with real key presses in simulated time, so the keys in the checklist are
// verified. Each route starts from a fresh load of the test level.

const file = fileURLToPath(
  new URL("../../content/worlds/twilight/levels/test.json", import.meta.url),
);
const level = parseLevel(JSON.parse(readFileSync(file, "utf8")), file);

// The blocks added for M7b: first for landing one level lower, then for landing deep down.
// The routes from before each must play the same without them.
const ONE_LEVEL_BLOCKS: Vec3[] = [
  [-2, -1, 0],
  [0, 0, -1],
  [0, -1, -1],
];
const DEEP_BLOCKS: Vec3[] = [
  [-2, -3, 4],
  [-1, 0, 5],
  [-1, -3, 5],
];
const samePos = (a: Vec3, b: Vec3) => a.every((v, i) => v === b[i]);
const levelWithout = (removed: Vec3[]): Level => ({
  ...level,
  blocks: level.blocks.filter(
    (block) => !removed.some((pos) => samePos(pos, block.pos)),
  ),
});

/**
 * A key in the checklist. "wait" is three seconds without touching anything. "Restart" is
 * the Restart level button in the pause menu, and "hold W" keeps W down until "let go of W".
 */
type Key =
  | "W"
  | "A"
  | "D"
  | "S"
  | "Space"
  | "W+Space"
  | "wait"
  | "Esc"
  | "Restart"
  | "hold W"
  | "let go of W";
type MoveKey = Exclude<
  Key,
  "wait" | "Esc" | "Restart" | "hold W" | "let go of W"
>;

const COMMANDS: Record<MoveKey, Command> = {
  W: "forward",
  A: "turnLeft",
  D: "turnRight",
  S: "turnAround",
  // Space alone from standing still jumps straight up; with W it jumps forward.
  Space: "jumpUp",
  "W+Space": "jump",
};

// From the start, to the first tile of the spike lane (x = 1) and the crumbling lane (x = 3),
// facing along the lane (-z).
const TO_SPIKE_LANE: Key[] = ["W", "A", "W", "W"];
const TO_CRUMBLING_LANE: Key[] = ["W", "W", "W", "A", "W", "W"];
// On along the crumbling lane, over the crumbling floor at z = -2 without stopping on it.
const PAST_CRUMBLING_FLOOR: Key[] = [...TO_CRUMBLING_LANE, "W", "W"];

/** A route written in parts, one part per step of its checklist. */
const parts = (...steps: Key[][]): Key[] => steps.flat();

// The M5 and M6 checklist routes, as played in core by tests/levels/content.test.ts.
const OLD_ROUTES: Record<string, Key[]> = {
  "M5: roll from the start up onto the wall": ["W", "W", "W", "W"],
  "M5: jump over the gap and fall off the far end": [
    "D",
    "W",
    "W+Space",
    "W",
    "W+Space",
  ],
  "M6: collect every key and reach the open exit": parts(
    ["D", "W", "A", "W+Space"],
    ["S", "W"],
    ["S", "W", "W", "W", "W"],
    ["S", "W", "W"],
    ["A", "W", "W", "W", "W"],
    ["S", "W", "W"],
    ["W", "A", "W"],
    ["Space", "Space"],
    ["D", "W", "W", "A", "W", "W", "W"],
    ["D", "W"],
    ["S", "W", "A", "W"],
    ["W", "W", "W", "D", "W", "W", "W", "W", "W"],
  ),
  "M6: fall off the edge after key 1": parts(
    ["D", "W", "A", "W+Space"],
    ["S", "W", "W", "W+Space"],
  ),
};

const ROUTES: Record<string, Key[]> = {
  "spikes on the floor": [...TO_SPIKE_LANE, "W"],
  "jump over the floor spikes": [...TO_SPIKE_LANE, "W+Space"],
  "spikes on the ceiling": [...TO_SPIKE_LANE, "W+Space", "W", "Space"],
  "spikes on the wall": [...TO_SPIKE_LANE, "W+Space", "W", "W", "W"],
  "stand on the crumbling floor": [...TO_CRUMBLING_LANE, "W", "wait"],
  "roll off the crumbling floor": [...PAST_CRUMBLING_FLOOR, "wait", "S", "W"],
  "up to the crumbling ceiling and down again": [
    ...PAST_CRUMBLING_FLOOR,
    "W",
    "Space",
    "Space",
    "wait",
  ],
  "stay on the crumbling ceiling": [
    ...PAST_CRUMBLING_FLOOR,
    "W",
    "Space",
    "wait",
  ],
  "climb the crumbling wall and get down after it fell": [
    ...PAST_CRUMBLING_FLOOR,
    "W",
    "W",
    "W",
    "W",
    "W",
    "wait",
    "S",
    "W",
    "W",
    "Space",
  ],
  "jump down a level and back": ["A", "W", "A", "W+Space", "S", "W+Space", "W"],
  "crumbling block with a block below": ["A", "W", "W", "wait", "S", "W", "W"],
  // In the browser W is held from when the block starts to sink until the ball is up on top
  // of the block ahead. In core that is the wait and then two W.
  "hold W through the drop": ["A", "W", "W", "S", "wait", "W", "W"],
  "jump one tile short": ["D", "W+Space"],
  "jump deep down": ["D", "W", "W+Space", "D", "W+Space"],
  "crumbling block high above a block": [
    "D",
    "W",
    "W+Space",
    "W",
    "D",
    "W",
    "wait",
  ],
};

const M7_ROUTES = Object.entries(ROUTES).slice(0, 9);

/** The rules alone. A wait drops every crumbling block the ball has reached, as time would. */
function playInCore(keys: Key[], from: Level = level) {
  let state = createGameState(from);
  const events: GameEvent["type"][] = [];
  let reached: Vec3[] = [];
  const record = (result: { state: GameState; events: GameEvent[] }) => {
    state = result.state;
    events.push(...result.events.map((e) => e.type));
  };
  for (const key of keys) {
    if (key === "wait") {
      for (const pos of reached) record(crumble(state, pos));
      reached = [];
      continue;
    }
    if (key === "Restart") {
      state = createGameState(from);
      reached = [];
      continue;
    }
    // Pausing means nothing to the rules, and holding W is played in the player only.
    if (key === "Esc" || key === "hold W" || key === "let go of W") continue;
    record(step(state, COMMANDS[key]));
    const { pos } = state.ball;
    if (isCrumbling(state, pos) && !reached.some((p) => samePos(p, pos))) {
      reached.push(pos);
    }
  }
  return { state, events };
}

// Seconds between keys: enough for any single move to finish at the default tuning.
const KEY_GAP = 0.8;
const WAIT = 3;
const FRAME = 1 / 60;

type Player = ReturnType<typeof createPlayer>;
type Controls = ReturnType<typeof createControls>;
/**
 * Called after every frame, for keys a person presses when they see something happen.
 * `time` is the game's clock, which stands still while paused.
 */
type React = (time: number, player: Player, controls: Controls) => void;

/**
 * The player, pressing and releasing the keys as a person would. Like the game, it runs
 * the player on a clock that stands still while paused, and stamps key presses with it.
 */
function playInPlayer(keys: Key[], from: Level = level, react?: React) {
  const tuning = { ...DEFAULT_TUNING };
  const controls = createControls(tuning);
  const player = createPlayer(
    createGameState(from),
    controls,
    tuning,
    BALL_RADIUS,
  );

  type Action = { at: number; run: () => void };
  const actions: Action[] = [];
  let pausedFrames = 0;
  // A press at `at` on the test's clock, on the game's clock.
  const stamp = (at: number) => at - pausedFrames * FRAME;
  let t = 0.5;
  for (const key of keys) {
    if (key === "wait") {
      t += WAIT;
      continue;
    }
    const at = t;
    if (key === "Esc") {
      actions.push({
        at,
        run: () => (player.paused ? player.resume() : player.pause()),
      });
    } else if (key === "Restart") {
      // As the button does: back to the start at once, and the game resumes.
      actions.push({
        at,
        run: () => {
          player.restart();
          player.resume();
        },
      });
    } else if (key === "hold W") {
      actions.push({ at, run: () => controls.press("forward", stamp(at)) });
    } else if (key === "let go of W") {
      actions.push({ at, run: () => controls.release("forward") });
    } else if (key === "W+Space") {
      actions.push({ at, run: () => controls.press("forward", stamp(at)) });
      actions.push({
        at: at + 0.02,
        run: () => controls.press("jump", stamp(at + 0.02)),
      });
      actions.push({ at: at + 0.06, run: () => controls.release("forward") });
      actions.push({ at: at + 0.06, run: () => controls.release("jump") });
    } else {
      const command = COMMANDS[key] === "jumpUp" ? "jump" : COMMANDS[key];
      actions.push({ at, run: () => controls.press(command, stamp(at)) });
      actions.push({ at: at + 0.05, run: () => controls.release(command) });
    }
    t += KEY_GAP;
  }

  let hit = false;
  let fell = false;
  let restarted = false;
  const end = t + 2;
  for (let frame = 1; frame * FRAME <= end; frame++) {
    const time = frame * FRAME;
    while (actions.length > 0 && actions[0].at <= time) actions.shift()!.run();
    if (player.paused) pausedFrames++;
    const gameTime = (frame - pausedFrames) * FRAME;
    player.update(FRAME, gameTime);
    react?.(gameTime, player, controls);
    const view = player.view();
    hit ||= view.hit;
    fell ||= view.falling;
    restarted ||= view.restarted;
  }
  return {
    ball: player.arrived.ball,
    blocks: player.state.blocks,
    keysLeft: player.arrived.keysLeft,
    hit,
    fell,
    restarted,
  };
}

const START: Ball = level.start;

/** Plays a route with and without some blocks, which must make no difference to it. */
function expectSameWithout(keys: Key[], removed: Vec3[]) {
  const without = levelWithout(removed);
  // What a route can change: where the ball is, what happened, the keys and which blocks
  // are left.
  const blocksLeft = (blocks: BlockSet) =>
    without.blocks.map((block) => block.pos).filter((pos) => blocks.has(pos));
  const inCore = (from?: Level) => {
    const { state, events } = playInCore(keys, from);
    const { ball, keysLeft } = state;
    return { ball, keysLeft, events, blocks: blocksLeft(state.blocks) };
  };
  const inPlayer = (from?: Level) => {
    const { blocks, ...seen } = playInPlayer(keys, from);
    return { ...seen, blocks: blocksLeft(blocks) };
  };

  const core = inCore();
  expect(core).toEqual(inCore(without));
  const player = inPlayer();
  expect(player).toEqual(inPlayer(without));
  // The player ends where the rules do, unless the route ends in a restart.
  if (!player.restarted) expect(player.ball).toEqual(core.ball);
}

describe("the checklist routes from before M7b", () => {
  const before = { ...OLD_ROUTES, ...Object.fromEntries(M7_ROUTES) };

  it.each(Object.keys(before))(
    "should play %s the same with the M7b blocks as without them",
    (route) => {
      expectSameWithout(before[route], [...ONE_LEVEL_BLOCKS, ...DEEP_BLOCKS]);
    },
  );

  it.each([
    "jump down a level and back",
    "crumbling block with a block below",
    "hold W through the drop",
  ])(
    "should play %s the same with the blocks for deep landings as without them",
    (route) => {
      expectSameWithout(ROUTES[route], DEEP_BLOCKS);
    },
  );
});

describe("the M7 checklist routes on the test level", () => {
  it("should hit the spikes on the floor", () => {
    const keys = ROUTES["spikes on the floor"];

    expect(playInCore(keys).events.at(-1)).toBe("spikes");
    const player = playInPlayer(keys);
    expect(player.hit).toBe(true);
    expect(player.restarted).toBe(true);
    expect(player.ball).toEqual(START);
  });

  it("should jump over the floor spikes unharmed", () => {
    const keys = ROUTES["jump over the floor spikes"];
    const landed = { pos: [1, 0, -3], up: "+y", forward: "-z" };

    const core = playInCore(keys);
    expect(core.events).not.toContain("spikes");
    expect(core.state.ball).toEqual(landed);
    const player = playInPlayer(keys);
    expect(player.hit).toBe(false);
    expect(player.ball).toEqual(landed);
  });

  it.each(["spikes on the ceiling", "spikes on the wall"])(
    "should hit the %s",
    (route) => {
      const keys = ROUTES[route];

      expect(playInCore(keys).events.at(-1)).toBe("spikes");
      const player = playInPlayer(keys);
      expect(player.hit).toBe(true);
      expect(player.ball).toEqual(START);
    },
  );

  it("should drop the crumbling floor with the ball standing on it", () => {
    const keys = ROUTES["stand on the crumbling floor"];

    expect(playInCore(keys).events.slice(-2)).toEqual(["crumble", "fall"]);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(true);
    expect(player.hit).toBe(false);
    expect(player.ball).toEqual(START);
  });

  it("should drop the crumbling floor behind a ball that rolled on, and roll around the edge where it was", () => {
    const keys = ROUTES["roll off the crumbling floor"];
    const overTheEdge = { pos: [3, 0, -3], up: "+z", forward: "-y" };

    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(overTheEdge);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.blocks.has([3, 0, -2])).toBe(false);
    expect(player.ball).toEqual(overTheEdge);
  });

  it("should get back down from the crumbling ceiling before it falls", () => {
    const keys = ROUTES["up to the crumbling ceiling and down again"];
    const onTheFloor = { pos: [3, 0, -4], up: "+y", forward: "-z" };

    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(onTheFloor);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.blocks.has([3, 2, -4])).toBe(false);
    expect(player.ball).toEqual(onTheFloor);
  });

  it("should drop the crumbling ceiling with the ball on it", () => {
    const keys = ROUTES["stay on the crumbling ceiling"];

    expect(playInCore(keys).events).toContain("fall");
    const player = playInPlayer(keys);
    expect(player.fell).toBe(true);
    expect(player.ball).toEqual(START);
  });

  it("should let the ball climb past the crumbling wall and jump down after it fell", () => {
    const keys = ROUTES["climb the crumbling wall and get down after it fell"];
    const below = { pos: [3, 0, -6], up: "+y", forward: "-z" };

    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(below);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.blocks.has([3, 1, -6])).toBe(false);
    expect(player.ball).toEqual(below);
  });
});

describe("the M7b checklist routes on the test level", () => {
  it("should jump down a level onto the lower block and get back up", () => {
    const keys = ROUTES["jump down a level and back"];
    const below = { pos: [-2, -1, 0], up: "+y", forward: "-x" };
    const backUp = { pos: [0, 0, 0], up: "+y", forward: "+x" };

    expect(playInCore(keys.slice(0, 4)).state.ball).toEqual(below);
    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(backUp);
    expect(playInPlayer(keys.slice(0, 4)).ball).toEqual(below);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.ball).toEqual(backUp);
  });

  it("should land on the block below when the crumbling block falls, and get back up", () => {
    const keys = ROUTES["crumbling block with a block below"];
    const landed = { pos: [0, -1, -1], up: "+y", forward: "-z" };
    const backUp = { pos: [0, 0, 0], up: "+y", forward: "+z" };

    expect(playInCore(keys.slice(0, 4)).events.slice(-2)).toEqual([
      "crumble",
      "drop",
    ]);
    expect(playInCore(keys.slice(0, 4)).state.ball).toEqual(landed);
    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(backUp);
    expect(playInPlayer(keys.slice(0, 4)).ball).toEqual(landed);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.blocks.has([0, 0, -1])).toBe(false);
    expect(player.ball).toEqual(backUp);
  });

  it("should stand still after the drop, and with W held start a new roll from rest", () => {
    const keys = ROUTES["hold W through the drop"];
    const onTop = { pos: [0, 0, 0], up: "+y", forward: "+z" };
    expect(playInCore(keys).state.ball).toEqual(onTop);

    // In the player: A, W, W and S, then W is held from when the block starts to sink until
    // the ball is up on top of the block ahead.
    let holding = false;
    let landed = false;
    let released = false;
    const speeds: { landed: boolean; speed: number }[] = [];
    const player = playInPlayer(
      ["A", "W", "W", "S"],
      level,
      (time, player, controls) => {
        const sinking = player
          .view()
          .crumbling.some((c) => c.elapsed >= DEFAULT_TUNING.crumbleDelay);
        if (!holding && sinking) {
          controls.press("forward", time);
          holding = true;
        }
        const { ball } = player.arrived;
        const below = ball.pos[1] === -1;
        landed ||= below;
        if (landed && !released && ball.pos[1] === 0 && ball.up === "+y") {
          controls.release("forward");
          released = true;
        }
        if (holding && !released)
          speeds.push({ landed: below, speed: player.speed });
      },
    );

    expect(holding).toBe(true);
    // Still on the way down nothing rolls, and the ball lands standing still.
    const landedAt = speeds.findIndex((s) => s.landed);
    expect(speeds.slice(0, landedAt).every((s) => s.speed === 0)).toBe(true);
    expect(speeds[landedAt].speed).toBe(0);
    // A new roll from rest: the speed builds up from nothing.
    const rolling = speeds.slice(landedAt).find((s) => s.speed > 0)!;
    expect(rolling.speed).toBeLessThanOrEqual(
      DEFAULT_TUNING.acceleration * FRAME * 2,
    );
    expect(player.fell).toBe(false);
    expect(player.ball).toEqual(onTop);
  });
});

describe("the M7b checklist routes for landing deep down", () => {
  it("should land on the tile just ahead when nothing is below the tile two ahead (case 4)", () => {
    const keys = ROUTES["jump one tile short"];
    const short = { pos: [0, 0, 2], up: "+y", forward: "+z" };

    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(short);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.ball).toEqual(short);
  });

  it("should jump three levels down, and restart after jumping off into nothing", () => {
    const keys = ROUTES["jump deep down"];
    const deep = { pos: [-2, -3, 4], up: "+y", forward: "-x" };

    const core = playInCore(keys);
    expect(core.events).not.toContain("fall");
    expect(core.state.ball).toEqual(deep);
    expect(playInCore([...keys, "W+Space"]).events.at(-1)).toBe("fall");
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.ball).toEqual(deep);
    const off = playInPlayer([...keys, "W+Space"]);
    expect(off.fell).toBe(true);
    expect(off.ball).toEqual(START);
  });

  it("should ride the crumbling block three levels down onto the block below", () => {
    const keys = ROUTES["crumbling block high above a block"];
    const deep = { pos: [-1, -3, 5], up: "+y", forward: "-x" };

    const core = playInCore(keys);
    expect(core.events.slice(-2)).toEqual(["crumble", "drop"]);
    expect(core.state.ball).toEqual(deep);
    const player = playInPlayer(keys);
    expect(player.fell).toBe(false);
    expect(player.blocks.has([-1, 0, 5])).toBe(false);
    expect(player.ball).toEqual(deep);
  });
});

// The M8 checklist: pausing in the middle of things on the test level.
const FALL_OFF_THE_FAR_END =
  OLD_ROUTES["M5: jump over the gap and fall off the far end"];
const M8_ROUTES = {
  "pause on the crumbling floor": [
    ...TO_CRUMBLING_LANE,
    "W",
    "Esc",
    "wait",
    "Esc",
    "wait",
  ],
  // Esc comes 0.8 s after the jump off the end, while the ball is still falling.
  "pause during a fall": [...FALL_OFF_THE_FAR_END, "Esc", "wait", "Esc"],
  "restart from the pause menu during a fall": [
    ...FALL_OFF_THE_FAR_END,
    "Esc",
    "Restart",
  ],
  // W is held from the start until after the pause, while the ball rolls towards the wall.
  "hold W through a pause": [
    "hold W",
    "Esc",
    "wait",
    "Esc",
    "wait",
    "let go of W",
    "W",
  ],
} satisfies Record<string, Key[]>;

/** Plays a route in the player and records every frame of it. */
function framesOf(keys: Key[]) {
  const frames: {
    /** The test's own clock, which keeps going while paused. */
    realTime: number;
    gameTime: number;
    paused: boolean;
    falling: boolean;
    restarted: boolean;
    center: Vec3;
    speed: number;
    arrived: Ball;
    blocks: BlockSet;
  }[] = [];
  const result = playInPlayer(keys, level, (gameTime, player) => {
    const view = player.view();
    frames.push({
      realTime: (frames.length + 1) * FRAME,
      gameTime,
      paused: view.paused,
      falling: view.falling,
      restarted: view.restarted,
      center: view.center.toArray(),
      speed: player.speed,
      arrived: player.arrived.ball,
      blocks: player.state.blocks,
    });
  });
  const paused = frames.filter((f) => f.paused);
  return { result, frames, paused };
}

describe("the M8 checklist routes on the test level", () => {
  it("should not let the crumbling floor fall while paused, only the rest of its time after", () => {
    const keys = M8_ROUTES["pause on the crumbling floor"];
    const crumblingFloor: Vec3 = [3, 0, -2];

    expect(playInCore(keys).events.slice(-2)).toEqual(["crumble", "fall"]);
    const { result, frames, paused } = framesOf(keys);
    expect(paused.length * FRAME).toBeCloseTo(WAIT + KEY_GAP, 1);
    expect(paused.every((f) => f.blocks.has(crumblingFloor))).toBe(true);
    // The crumble delay counts game time only: from the ball arriving to the block falling.
    const arrived = frames.find((f) => samePos(f.arrived.pos, crumblingFloor))!;
    const fell = frames.find((f) => !f.blocks.has(crumblingFloor))!;
    expect(arrived.gameTime).toBeLessThan(paused[0].gameTime);
    expect(fell.realTime).toBeGreaterThan(paused.at(-1)!.realTime);
    expect(fell.gameTime - arrived.gameTime).toBeCloseTo(
      DEFAULT_TUNING.crumbleDelay,
      1,
    );
    expect(result.fell).toBe(true);
    expect(result.ball).toEqual(START);
  });

  it("should freeze a fall while paused and restart after the rest of it", () => {
    const { result, frames, paused } = framesOf(
      M8_ROUTES["pause during a fall"],
    );

    expect(paused.length).toBeGreaterThan(WAIT / FRAME);
    expect(paused.every((f) => f.falling && !f.restarted)).toBe(true);
    expect(paused.every((f) => samePos(f.center, paused[0].center))).toBe(true);
    // The whole fall, from the jump to the restart, takes one fall duration of game time.
    const fallStart = frames.find((f) => f.falling)!;
    const restart = frames.find((f) => f.restarted)!;
    expect(restart.realTime).toBeGreaterThan(paused.at(-1)!.realTime);
    expect(restart.gameTime - fallStart.gameTime).toBeCloseTo(
      DEFAULT_TUNING.fallDuration,
      1,
    );
    expect(result.ball).toEqual(START);
  });

  it("should restart at once from the pause menu during a fall, with every key back", () => {
    const keys = M8_ROUTES["restart from the pause menu during a fall"];

    expect(playInCore(keys).state.ball).toEqual(START);
    const { result, frames, paused } = framesOf(keys);
    const restart = frames.findIndex((f) => f.restarted);
    // On the first frame after the pause, before the fall would have ended.
    expect(frames[restart - 1]).toBe(paused.at(-1));
    const fallStart = frames.find((f) => f.falling)!;
    expect(frames[restart].gameTime - fallStart.gameTime).toBeLessThan(
      DEFAULT_TUNING.fallDuration,
    );
    expect(frames.filter((f) => f.restarted)).toHaveLength(1);
    expect(result.ball).toEqual(START);
    expect(result.keysLeft).toHaveLength(level.items.length);
  });

  it("should stop the ball after a pause while W is still held, and roll on when W is pressed again", () => {
    const { result, frames, paused } = framesOf(
      M8_ROUTES["hold W through a pause"],
    );

    expect(paused[0].speed).toBeGreaterThan(0);
    // From the resume (5.1 s) until W is let go (8.9 s) it brakes, stops and stays put.
    // At full speed the tile after the one it was heading for is already decided, so it
    // stops there.
    const stillHeld = frames.filter(
      (f) => f.realTime > paused.at(-1)!.realTime && f.realTime < 8.9,
    );
    const stopped = stillHeld.filter((f) => f.speed === 0);
    expect(stopped.length).toBeGreaterThan(WAIT / FRAME);
    expect(
      stillHeld
        .slice(stillHeld.indexOf(stopped[0]))
        .every((f) => f.speed === 0),
    ).toBe(true);
    // Then W once more: one more tile, as the rules would have it.
    const tapW = (times: number) =>
      playInCore(Array<Key>(times).fill("W")).state.ball;
    const rolled = [1, 2, 3, 4, 5, 6].find(
      (n) => JSON.stringify(tapW(n)) === JSON.stringify(stopped[0].arrived),
    )!;
    expect(rolled).toBeDefined();
    expect(result.ball).toEqual(tapW(rolled + 1));
  });
});
