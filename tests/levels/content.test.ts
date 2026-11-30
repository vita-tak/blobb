import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { step } from "@/game/core/step";
import { createGameState, parseLevel } from "@/game/levels/level";
import { parseWorld } from "@/game/levels/world";

const worldsDir = fileURLToPath(
  new URL("../../content/worlds/", import.meta.url),
);

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(`${worldsDir}${relativePath}`, "utf8"));
}

const worlds = readdirSync(worldsDir);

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
  });
});
