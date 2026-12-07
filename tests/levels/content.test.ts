import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Face } from "@/game/core/items";
import {
  step,
  type Ball,
  type Command,
  type GameState,
} from "@/game/core/step";
import { createGameState, parseLevel } from "@/game/levels/level";
import { parseWorld } from "@/game/levels/world";

const worldsDir = fileURLToPath(
  new URL("../../content/worlds/", import.meta.url),
);

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(`${worldsDir}${relativePath}`, "utf8"));
}

const worlds = readdirSync(worldsDir);

const faceId = ({ pos, face }: Face) => `${pos.join(",")} ${face}`;

/** Every face the ball can rest on from the start using only W, A, D and S (no jumps). */
function facesReachableByRolling(state: GameState): Set<string> {
  // Keys and the exit do not change where the ball can roll, so only the blocks are kept.
  const blocksOnly = { ball: state.ball, blocks: state.blocks };
  const ballId = (b: Ball) => `${b.pos.join(",")} ${b.up} ${b.forward}`;
  const seen = new Set([ballId(state.ball)]);
  const faces = new Set<string>();
  const queue = [state.ball];
  for (let ball = queue.shift(); ball; ball = queue.shift()) {
    faces.add(faceId({ pos: ball.pos, face: ball.up }));
    for (const command of [
      "forward",
      "turnLeft",
      "turnRight",
      "turnAround",
    ] as const) {
      const next = step({ ...blocksOnly, ball }, command).state.ball;
      if (!seen.has(ballId(next))) {
        seen.add(ballId(next));
        queue.push(next);
      }
    }
  }
  return faces;
}

describe("content", () => {
  it("should contain at least one world", () => {
    expect(worlds.length).toBeGreaterThan(0);
  });

  describe.each(worlds)("world %s", (world) => {
    it("should only list levels that exist and are valid", () => {
      const { levels } = parseWorld(
        readJson(`${world}/world.json`),
        `${world}/world.json`,
      );

      for (const level of levels) {
        const file = `${world}/levels/${level}.json`;
        expect(() => parseLevel(readJson(file), file)).not.toThrow();
      }
    });
  });

  describe("the twilight test level", () => {
    it("should load the test level so the ball can roll from the start up onto the wall", () => {
      const file = "twilight/levels/test.json";
      let state = createGameState(parseLevel(readJson(file), file));
      const kinds: string[] = [];

      for (let i = 0; i < 4; i++) {
        const result = step(state, "forward");
        state = result.state;
        kinds.push(
          ...result.events.map((event) =>
            event.type === "roll" ? event.kind : event.type,
          ),
        );
      }

      expect(kinds).toEqual(["flat", "flat", "flat", "innerCorner"]);
      expect(state.ball).toEqual({ pos: [4, 1, 1], up: "-x", forward: "+y" });
    });

    it("should let the ball jump over the gap and then fall off the far end", () => {
      const file = "twilight/levels/test.json";
      let state = createGameState(parseLevel(readJson(file), file));
      const events: string[] = [];
      for (const command of [
        "turnRight",
        "forward",
        "jump",
        "forward",
        "jump",
      ] as const) {
        const result = step(state, command);
        state = result.state;
        events.push(
          ...result.events.map((e) =>
            e.type === "turn" ? e.turn : "kind" in e ? e.kind : e.type,
          ),
        );
      }

      expect(events).toEqual(["right", "flat", "land", "flat", "fall"]);
      expect(state.ball.pos).toEqual([0, 0, 5]);
    });

    it("should let the ball reach the exit and keys 1 to 3 by rolling alone, while key 4 needs a jump", () => {
      const file = "twilight/levels/test.json";
      const level = parseLevel(readJson(file), file);
      const reachable = facesReachableByRolling(createGameState(level));
      const [key1, key2, key3, key4] = level.items;

      expect(reachable.has(faceId(level.exit))).toBe(true);
      expect(reachable.has(faceId(key1))).toBe(true);
      expect(reachable.has(faceId(key2))).toBe(true);
      expect(reachable.has(faceId(key3))).toBe(true);
      expect(reachable.has(faceId(key4))).toBe(false);
    });

    // The route in the browser checklist. W is forward, A and D turn left and right, S turns
    // around, Space alone is jumpUp and W + Space is jump.
    const route: [string, Command[]][] = [
      ["jump over key 1", ["turnRight", "forward", "turnLeft", "jump"]],
      ["roll back onto key 1", ["turnAround", "forward"]],
      [
        "climb to key 2",
        ["turnAround", "forward", "forward", "forward", "forward"],
      ],
      ["down the wall", ["turnAround", "forward", "forward"]],
      [
        "onto the closed exit",
        ["turnLeft", "forward", "forward", "forward", "forward"],
      ],
      ["off the closed exit", ["turnAround", "forward", "forward"]],
      ["into the corridor", ["forward", "turnLeft", "forward"]],
      ["up to key 4 and down", ["jumpUp", "jumpUp"]],
      [
        "to the overhang",
        [
          "turnRight",
          "forward",
          "forward",
          "turnLeft",
          "forward",
          "forward",
          "forward",
        ],
      ],
      ["around the overhang to key 3", ["turnRight", "forward"]],
      [
        "back to the start tile",
        ["turnAround", "forward", "turnLeft", "forward"],
      ],
      [
        "to the open exit",
        [
          "forward",
          "forward",
          "forward",
          "turnRight",
          "forward",
          "forward",
          "forward",
          "forward",
          "forward",
        ],
      ],
    ];

    it("should collect every key and complete the level along the checklist route", () => {
      const file = "twilight/levels/test.json";
      const level = parseLevel(readJson(file), file);
      let state = createGameState(level);
      const happened: Record<string, string[]> = {};
      const keysAfter: Record<string, number> = {};

      for (const [part, commands] of route) {
        happened[part] = [];
        for (const command of commands) {
          const result = step(state, command);
          state = result.state;
          for (const event of result.events) {
            if (
              event.type === "key" ||
              event.type === "exitOpen" ||
              event.type === "complete"
            ) {
              happened[part].push(event.type);
            }
            if (event.type === "fall") happened[part].push("fall");
          }
        }
        keysAfter[part] = level.items.length - (state.keysLeft?.length ?? 0);
      }

      expect(happened).toEqual({
        "jump over key 1": [],
        "roll back onto key 1": ["key"],
        "climb to key 2": ["key"],
        "down the wall": [],
        "onto the closed exit": [],
        "off the closed exit": [],
        "into the corridor": [],
        "up to key 4 and down": ["key"],
        "to the overhang": [],
        "around the overhang to key 3": ["key", "exitOpen"],
        "back to the start tile": [],
        "to the open exit": ["complete"],
      });
      expect(keysAfter["jump over key 1"]).toBe(0);
      expect(state.keysLeft).toEqual([]);
      expect(state.ball).toEqual({ pos: [3, 1, 5], up: "+y", forward: "+z" });
    });

    it("should put the ball on the closed exit, and back on the start tile, where the checklist says", () => {
      const file = "twilight/levels/test.json";
      let state = createGameState(parseLevel(readJson(file), file));
      const at: Record<string, Ball> = {};
      for (const [part, commands] of route) {
        for (const command of commands) state = step(state, command).state;
        at[part] = state.ball;
      }

      expect(at["onto the closed exit"]).toEqual({
        pos: [3, 1, 5],
        up: "+y",
        forward: "+z",
      });
      expect(at["up to key 4 and down"]).toEqual({
        pos: [2, 0, 3],
        up: "+y",
        forward: "-x",
      });
      expect(at["back to the start tile"]).toEqual({
        pos: [0, 0, 1],
        up: "+y",
        forward: "+x",
      });
    });

    it("should fall off the edge after key 1 in the checklist's restart check", () => {
      const file = "twilight/levels/test.json";
      let state = createGameState(parseLevel(readJson(file), file));
      const events: string[] = [];
      for (const command of [
        "turnRight",
        "forward",
        "turnLeft",
        "jump",
        "turnAround",
        "forward",
        "forward",
        "jump",
      ] as const) {
        const result = step(state, command);
        state = result.state;
        events.push(...result.events.map((e) => e.type));
      }

      expect(events).toContain("key");
      expect(events.at(-1)).toBe("fall");
    });
  });
});
