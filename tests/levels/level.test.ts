import { describe, expect, it } from "vitest";
import { createGameState, parseLevel } from "@/game/levels/level";

const validLevel = {
  id: "small",
  version: 1,
  blocks: [{ pos: [0, 0, 0] }, { pos: [1, 0, 0] }],
  start: { pos: [0, 0, 0], up: "+y", forward: "+x" },
};

describe("parseLevel", () => {
  it("should create the game state from a valid level", () => {
    const state = createGameState(parseLevel(validLevel, "small.json"));

    expect(state.ball).toEqual({ pos: [0, 0, 0], up: "+y", forward: "+x" });
    expect(state.blocks.has([1, 0, 0])).toBe(true);
    expect(state.blocks.has([2, 0, 0])).toBe(false);
  });

  describe("error message", () => {
    it("should name the source and the path of each problem in the error message", () => {
      const level = { ...validLevel, version: 2 };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^Invalid level "small\.json":\n- version: /,
      );
    });

    it("should report every shape problem at once", () => {
      const level = {
        ...validLevel,
        id: "",
        version: 2,
        blocks: [{ pos: [0, 0.5, 0] }],
      };

      const error = () => parseLevel(level, "small.json");

      expect(error).toThrow(/^- id: /m);
      expect(error).toThrow(/^- version: /m);
      expect(error).toThrow(/^- blocks\[0\]\.pos\[1\]: /m);
    });
  });

  describe("shape", () => {
    it("should give a readable error when a required field is missing", () => {
      const level = { id: "small", version: 1, start: validLevel.start };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- blocks: Invalid input: expected array, received undefined$/m,
      );
    });

    it("should reject a level with an unknown field", () => {
      const level = { ...validLevel, items: [] };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- Unrecognized key: "items"$/m,
      );
    });

    it("should reject a version other than 1", () => {
      const level = { ...validLevel, version: 2 };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- version: Invalid input: expected 1$/m,
      );
    });

    it("should reject positions that are not whole numbers", () => {
      const level = { ...validLevel, blocks: [{ pos: [0, 0.5, 0] }] };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- blocks\[0\]\.pos\[1\]: Invalid input: expected int, received number$/m,
      );
    });

    it("should reject an unknown direction", () => {
      const level = { ...validLevel, start: { ...validLevel.start, up: "up" } };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- start\.up: Invalid option: expected one of "\+x"\|"-x"\|"\+y"\|"-y"\|"\+z"\|"-z"$/m,
      );
    });
  });

  describe("rules beyond the shape", () => {
    it("should reject a level whose start block does not exist", () => {
      const level = {
        ...validLevel,
        start: { ...validLevel.start, pos: [5, 0, 0] },
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /start\.pos: no block at \[5, 0, 0\]/,
      );
    });

    it("should reject duplicate blocks and name the position", () => {
      const level = {
        ...validLevel,
        blocks: [...validLevel.blocks, { pos: [1, 0, 0] }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /blocks\[2\]\.pos: duplicate block at \[1, 0, 0\] \(same as blocks\[1\]\)/,
      );
    });

    it.each(["+y", "-y"])(
      "should reject a start where up and forward are not perpendicular (up +y, forward %s)",
      (forward) => {
        const level = {
          ...validLevel,
          start: { ...validLevel.start, forward },
        };

        expect(() => parseLevel(level, "small.json")).toThrow(
          /start\.forward: must be perpendicular to start\.up \("\+y"\)/,
        );
      },
    );

    it("should reject a start whose face is covered by another block", () => {
      const level = {
        ...validLevel,
        blocks: [...validLevel.blocks, { pos: [0, 1, 0] }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /start\.up: the "\+y" face of \[0, 0, 0\] is covered by the block at \[0, 1, 0\]/,
      );
    });
  });
});
