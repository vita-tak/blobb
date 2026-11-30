import { describe, expect, it } from "vitest";
import { parseWorld } from "@/game/levels/world";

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
