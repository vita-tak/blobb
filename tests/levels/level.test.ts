import { describe, expect, it } from "vitest";
import { isCrumbling } from "@/game/core/hazards";
import { createGameState, parseLevel } from "@/game/levels/level";

const validLevel = {
  id: "small",
  version: 1,
  blocks: [{ pos: [0, 0, 0] }, { pos: [1, 0, 0] }],
  start: { pos: [0, 0, 0], up: "+y", forward: "+x" },
  exit: { pos: [1, 0, 0], face: "+y" },
};

describe("parseLevel", () => {
  it("should create the game state from a valid level", () => {
    const state = createGameState(parseLevel(validLevel, "small.json"));

    expect(state.ball).toEqual({ pos: [0, 0, 0], up: "+y", forward: "+x" });
    expect(state.blocks.has([1, 0, 0])).toBe(true);
    expect(state.blocks.has([2, 0, 0])).toBe(false);
  });

  it("should put the exit into the game state", () => {
    const state = createGameState(parseLevel(validLevel, "small.json"));

    expect(state.exit).toEqual({ pos: [1, 0, 0], face: "+y" });
  });

  it("should put the keys into the game state, in the order they are listed", () => {
    const level = {
      ...validLevel,
      items: [
        { type: "key", pos: [1, 0, 0], face: "+x" },
        { type: "key", pos: [0, 0, 0], face: "-z" },
      ],
    };

    const state = createGameState(parseLevel(level, "small.json"));

    expect(state.keysLeft).toEqual([
      { pos: [1, 0, 0], face: "+x" },
      { pos: [0, 0, 0], face: "-z" },
    ]);
  });

  it("should give a level without items no keys", () => {
    const state = createGameState(parseLevel(validLevel, "small.json"));

    expect(state.keysLeft).toEqual([]);
  });

  describe("hazards", () => {
    // A row of three blocks: the start, a middle block for hazards, and the exit.
    const row = {
      ...validLevel,
      blocks: [{ pos: [0, 0, 0] }, { pos: [1, 0, 0] }, { pos: [2, 0, 0] }],
      exit: { pos: [2, 0, 0], face: "+y" },
    };

    it("should mark a block of type crumbling as crumbling in the game state", () => {
      const level = {
        ...row,
        blocks: [
          { pos: [0, 0, 0] },
          { pos: [1, 0, 0], type: "crumbling" },
          { pos: [2, 0, 0] },
        ],
      };

      const state = createGameState(parseLevel(level, "small.json"));

      expect(state.blocks.has([1, 0, 0])).toBe(true);
      expect(isCrumbling(state, [1, 0, 0])).toBe(true);
      expect(isCrumbling(state, [2, 0, 0])).toBe(false);
    });

    it("should put the spikes into the game state", () => {
      const level = {
        ...row,
        hazards: [{ type: "spikes", pos: [1, 0, 0], face: "+y" }],
      };

      const state = createGameState(parseLevel(level, "small.json"));

      expect(state.spikes).toEqual([{ pos: [1, 0, 0], face: "+y" }]);
    });

    it("should give a level without hazards no spikes", () => {
      const state = createGameState(parseLevel(row, "small.json"));

      expect(state.spikes).toEqual([]);
    });

    it("should reject a hazard type that does not exist", () => {
      const level = {
        ...row,
        hazards: [{ type: "lava", pos: [1, 0, 0], face: "+y" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /hazards\[0\]\.type/,
      );
    });

    it("should reject spikes on a block that does not exist", () => {
      const level = {
        ...row,
        hazards: [{ type: "spikes", pos: [5, 0, 0], face: "+y" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- hazards\[0\]\.pos: no block at \[5, 0, 0\]$/m,
      );
    });

    it("should reject spikes whose face is covered by another block", () => {
      const level = {
        ...row,
        hazards: [{ type: "spikes", pos: [1, 0, 0], face: "+x" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- hazards\[0\]\.face: the "\+x" face of \[1, 0, 0\] is covered by the block at \[2, 0, 0\]$/m,
      );
    });

    it("should reject two spikes on the same face", () => {
      const level = {
        ...row,
        hazards: [
          { type: "spikes", pos: [1, 0, 0], face: "+y" },
          { type: "spikes", pos: [1, 0, 0], face: "+y" },
        ],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- hazards\[1\]: spikes are already on this face \(hazards\[0\]\)$/m,
      );
    });

    it("should reject spikes on the start face, the exit's face or a key's face", () => {
      const level = {
        ...row,
        items: [{ type: "key", pos: [1, 0, 0], face: "+y" }],
        hazards: [
          { type: "spikes", pos: [0, 0, 0], face: "+y" },
          { type: "spikes", pos: [2, 0, 0], face: "+y" },
          { type: "spikes", pos: [1, 0, 0], face: "+y" },
        ],
      };

      const parse = () => parseLevel(level, "small.json");
      expect(parse).toThrow(/^- hazards\[0\]: must not be on the start face$/m);
      expect(parse).toThrow(
        /^- hazards\[1\]: must not be on the exit's face$/m,
      );
      expect(parse).toThrow(/^- hazards\[2\]: must not be on a key's face$/m);
    });

    it("should accept spikes on a crumbling block", () => {
      const level = {
        ...row,
        blocks: [
          { pos: [0, 0, 0] },
          { pos: [1, 0, 0], type: "crumbling" },
          { pos: [2, 0, 0] },
        ],
        hazards: [{ type: "spikes", pos: [1, 0, 0], face: "-y" }],
      };

      expect(() => parseLevel(level, "small.json")).not.toThrow();
    });

    it("should reject a block type that does not exist", () => {
      const level = {
        ...row,
        blocks: [...row.blocks, { pos: [3, 0, 0], type: "icy" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /blocks\[3\]\.type/,
      );
    });

    it("should reject a crumbling start block", () => {
      const level = {
        ...row,
        blocks: [
          { pos: [0, 0, 0], type: "crumbling" },
          { pos: [1, 0, 0] },
          { pos: [2, 0, 0] },
        ],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- start\.pos: must not be a crumbling block$/m,
      );
    });

    it("should reject an exit on a crumbling block", () => {
      const level = {
        ...row,
        blocks: [
          { pos: [0, 0, 0] },
          { pos: [1, 0, 0] },
          { pos: [2, 0, 0], type: "crumbling" },
        ],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- exit\.pos: must not be on a crumbling block$/m,
      );
    });

    it("should reject a key on any face of a crumbling block", () => {
      const level = {
        ...row,
        blocks: [
          { pos: [0, 0, 0] },
          { pos: [1, 0, 0], type: "crumbling" },
          { pos: [2, 0, 0] },
        ],
        items: [{ type: "key", pos: [1, 0, 0], face: "-z" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[0\]\.pos: must not be on a crumbling block$/m,
      );
    });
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
      const level = { ...validLevel, spikes: [] };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- Unrecognized key: "spikes"$/m,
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

    it("should reject an item type that does not exist", () => {
      const level = {
        ...validLevel,
        items: [{ type: "coin", pos: [1, 0, 0], face: "+x" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[0\]\.type: Invalid input: expected "key"$/m,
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
    it("should reject a level without an exit", () => {
      const level = { ...validLevel, exit: undefined };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- exit: Invalid input: expected object, received undefined$/m,
      );
    });

    it("should reject an exit on a block that does not exist", () => {
      const level = { ...validLevel, exit: { pos: [5, 0, 0], face: "+y" } };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- exit\.pos: no block at \[5, 0, 0\]$/m,
      );
    });

    it("should reject an exit on the start face", () => {
      const level = { ...validLevel, exit: { pos: [0, 0, 0], face: "+y" } };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- exit: must not be on the start face$/m,
      );
    });

    it("should reject a key on a block that does not exist", () => {
      const level = {
        ...validLevel,
        items: [{ type: "key", pos: [5, 0, 0], face: "+y" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[0\]\.pos: no block at \[5, 0, 0\]$/m,
      );
    });

    it("should reject a key whose face is covered by another block", () => {
      const level = {
        ...validLevel,
        items: [{ type: "key", pos: [0, 0, 0], face: "+x" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[0\]\.face: the "\+x" face of \[0, 0, 0\] is covered by the block at \[1, 0, 0\]$/m,
      );
    });

    it("should reject two keys on the same face", () => {
      const level = {
        ...validLevel,
        items: [
          { type: "key", pos: [1, 0, 0], face: "+x" },
          { type: "key", pos: [1, 0, 0], face: "+x" },
        ],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[1\]: a key is already on this face \(items\[0\]\)$/m,
      );
    });

    it("should reject a key on the exit's face", () => {
      const level = {
        ...validLevel,
        items: [{ type: "key", pos: [1, 0, 0], face: "+y" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[0\]: must not be on the exit's face$/m,
      );
    });

    it("should reject a key on the start face", () => {
      const level = {
        ...validLevel,
        items: [{ type: "key", pos: [0, 0, 0], face: "+y" }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- items\[0\]: must not be on the start face$/m,
      );
    });

    it("should reject an exit whose face is covered by another block", () => {
      const level = {
        ...validLevel,
        blocks: [...validLevel.blocks, { pos: [1, 1, 0] }],
      };

      expect(() => parseLevel(level, "small.json")).toThrow(
        /^- exit\.face: the "\+y" face of \[1, 0, 0\] is covered by the block at \[1, 1, 0\]$/m,
      );
    });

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
