import { describe, expect, it } from "vitest";
import { nextLevel, parseWorld } from "@/game/levels/world";

const validWorld = { name: "Twilight", levels: ["test", "001"] };

describe("parseWorld", () => {
  it("should accept a valid world", () => {
    expect(parseWorld(validWorld, "world.json")).toEqual(validWorld);
  });

  it("should reject an empty level order", () => {
    const world = { ...validWorld, levels: [] };

    expect(() => parseWorld(world, "world.json")).toThrow(
      /^- levels: must list at least one level$/m,
    );
  });

  it("should reject duplicate levels in the order", () => {
    const world = { ...validWorld, levels: ["test", "001", "test"] };

    expect(() => parseWorld(world, "world.json")).toThrow(
      /^- levels\[2\]: "test" is already listed at levels\[0\]$/m,
    );
  });
});

describe("nextLevel", () => {
  it("should give the level after the given one in the level order", () => {
    expect(nextLevel(validWorld, "test")).toBe("001");
  });

  it("should give nothing after the last level, since the world is then complete", () => {
    expect(nextLevel(validWorld, "001")).toBeUndefined();
  });

  it("should reject a level that is not in the level order", () => {
    expect(() => nextLevel(validWorld, "002")).toThrow(
      'Level "002" is not in the level order of world "Twilight"',
    );
  });
});
