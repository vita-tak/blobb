import { describe, expect, it } from "vitest";
import { createBlockSet } from "@/game/core/blocks";
import { vectorOf, type Direction, type Vec3 } from "@/game/core/direction";
import { step } from "@/game/core/step";

type Frame = { up: Direction; forward: Direction };
const FLOOR: Frame = { up: "+y", forward: "+x" };

/** World position of the cell `f` steps forward and `h` steps up from the ball's block. */
function cell(f: number, h: number, frame: Frame = FLOOR): Vec3 {
  const forward = vectorOf(frame.forward);
  const up = vectorOf(frame.up);
  // Adding 0 turns -0 into 0, which toEqual would otherwise tell apart.
  const at = (i: number) => forward[i] * f + up[i] * h + 0;
  return [at(0), at(1), at(2)];
}

/**
 * Builds a state from a side view like the ones in the case table: rows `hN`, columns f0, f1,
 * f2 and `#` for a block. The ball rests on f0 h0, facing forward.
 */
function sideView(drawing: string, frame: Frame = FLOOR) {
  const blocks: Vec3[] = [];
  for (const line of drawing.trim().split("\n")) {
    const [label, ...cells] = line.trim().split(/\s+/);
    const h = Number(label.slice(1));
    cells.forEach((token, f) => {
      if (token === "#") blocks.push(cell(f, h, frame));
    });
  }
  return {
    ball: { pos: cell(0, 0, frame), ...frame },
    blocks: createBlockSet(blocks),
  };
}

describe("jumping", () => {
  it("should land two tiles ahead on a flat floor (case 1)", () => {
    const result = step(
      sideView(`
        h1   o  .  *
        h0   #  #  #
      `),
      "jump",
    );

    expect(result.state.ball).toEqual({
      pos: cell(2, 0),
      up: "+y",
      forward: "+x",
    });
    expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
  });

  it("should fall when jumping off an edge (case 3)", () => {
    const start = sideView(`
      h1   o  .  .
      h0   #  .  .
    `);

    const result = step(start, "jump");

    expect(result.events).toEqual([{ type: "fall" }]);
    expect(result.state.ball).toEqual(start.ball);
  });

  it("should jump over a gap and land on the other side (case 2)", () => {
    const result = step(
      sideView(`
        h1   o  .  *
        h0   #  .  #
      `),
      "jump",
    );

    expect(result.state.ball).toEqual({
      pos: cell(2, 0),
      up: "+y",
      forward: "+x",
    });
  });

  it("should land on the tile just ahead when there is nothing below two tiles ahead (case 4)", () => {
    const result = step(
      sideView(`
        h1   o  .  .
        h0   #  #  .
      `),
      "jump",
    );

    expect(result.state.ball).toEqual({
      pos: cell(1, 0),
      up: "+y",
      forward: "+x",
    });
    expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
  });

  describe("one level lower (M7b)", () => {
    it("should land one level lower when the tile two ahead has a block below it (case 18)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  .  .
          h-1  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, -1),
        up: "+y",
        forward: "+x",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
    });

    it("should land one level lower over a block on the tile just ahead (case 19)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  #  .
          h-1  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball.pos).toEqual(cell(2, -1));
    });

    it("should land one level lower under a ceiling above the starting tile (case 20)", () => {
      const result = step(
        sideView(`
          h2   #  .  .
          h1   o  .  .
          h0   #  .  .
          h-1  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball.pos).toEqual(cell(2, -1));
    });

    it("should land two levels lower when the nearest block two tiles ahead is two levels down (case 21)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  .  .
          h-1  .  .  .
          h-2  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, -2),
        up: "+y",
        forward: "+x",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
    });

    it("should land on the tile just ahead one level down when there is nothing below two tiles ahead (case 22)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  .  .
          h-1  .  #  .
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, -1),
        up: "+y",
        forward: "+x",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
    });

    it("should land on the first block below two tiles ahead, however deep (case 25)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  .  .
          h-5  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball.pos).toEqual(cell(2, -5));
      expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
    });

    it("should land on the highest of several blocks below two tiles ahead (case 26)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  .  .
          h-3  .  .  #
          h-5  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball.pos).toEqual(cell(2, -3));
    });

    it("should land below two tiles ahead before the block just ahead, even if that is closer (case 27)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  .  .
          h-1  .  #  .
          h-3  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball.pos).toEqual(cell(2, -3));
    });

    it("should land below two tiles ahead before the floor just ahead (case 28)", () => {
      const result = step(
        sideView(`
          h1   o  .  .
          h0   #  #  .
          h-2  .  .  #
        `),
        "jump",
      );

      expect(result.state.ball.pos).toEqual(cell(2, -2));
    });

    it("should fall when nothing is below the tile just ahead or two tiles ahead, whatever is further away", () => {
      const start = sideView(`
        h1   o  .  .  .
        h0   #  .  .  .
        h-3  #  .  .  #
      `);

      const result = step(start, "jump");

      expect(result.events).toEqual([{ type: "fall" }]);
      expect(result.state.ball).toEqual(start.ball);
    });

    it("should attach to a wall two tiles ahead rather than land one level lower (case 23)", () => {
      const result = step(
        sideView(`
          h1   o  .  #
          h0   #  .  .
          h-1  .  .  #
        `),
        "jump",
      );

      expect(result.events).toEqual([{ type: "jump", kind: "wall" }]);
      expect(result.state.ball.pos).toEqual(cell(2, 1));
    });

    it("should attach to a ceiling two tiles ahead rather than land one level lower (case 24)", () => {
      const result = step(
        sideView(`
          h2   .  .  #
          h1   o  .  .
          h0   #  .  .
          h-1  .  .  #
        `),
        "jump",
      );

      expect(result.events).toEqual([{ type: "jump", kind: "ceiling" }]);
      expect(result.state.ball.pos).toEqual(cell(2, 2));
    });

    it("should count landing one level lower as arriving, taking a key there", () => {
      const start = sideView(`
        h1   o  .  .
        h0   #  .  .
        h-1  .  .  #
      `);
      const key = { pos: cell(2, -1), face: "+y" as const };

      const result = step({ ...start, keysLeft: [key] }, "jump");

      expect(result.state.keysLeft).toEqual([]);
      expect(result.events).toContainEqual({ type: "key" });
    });

    it("should count landing several levels lower as arriving, taking a key and hitting spikes there", () => {
      const start = sideView(`
        h1   o  .  .
        h0   #  .  .
        h-4  .  .  #
      `);
      const face = { pos: cell(2, -4), face: "+y" as const };

      expect(
        step({ ...start, keysLeft: [face] }, "jump").events,
      ).toContainEqual({ type: "key" });
      expect(step({ ...start, spikes: [face] }, "jump").events).toContainEqual({
        type: "spikes",
      });
    });

    it("should count landing one level lower as arriving, hitting spikes there", () => {
      const start = sideView(`
        h1   o  .  .
        h0   #  .  .
        h-1  .  .  #
      `);

      const result = step(
        { ...start, spikes: [{ pos: cell(2, -1), face: "+y" }] },
        "jump",
      );

      expect(result.events).toContainEqual({ type: "spikes" });
    });
  });

  describe("onto a wall", () => {
    it("should attach to the second block of a wall directly ahead (case 5)", () => {
      const result = step(
        sideView(`
          h2   *  #  .
          h1   o  #  .
          h0   #  #  .
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2),
        up: "-x",
        forward: "+y",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "wall" }]);
    });

    it("should attach to the side of a one block wall directly ahead, staying put (case 7)", () => {
      const result = step(
        sideView(`
          h2   .  .  .
          h1   o  #  .
          h0   #  #  .
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 1),
        up: "-x",
        forward: "+y",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "wall" }]);
    });

    it("should attach to the second block of a three block wall directly ahead (case 6)", () => {
      const result = step(
        sideView(`
          h3   .  #  .
          h2   *  #  .
          h1   o  #  .
          h0   #  #  .
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2),
        up: "-x",
        forward: "+y",
      });
    });

    it("should attach to the second block of a wall one tile further on (case 8)", () => {
      const result = step(
        sideView(`
          h2   .  *  #
          h1   o  .  #
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, 2),
        up: "-x",
        forward: "+y",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "wall" }]);
    });

    it("should attach to the side of a one block wall one tile further on (case 9)", () => {
      const result = step(
        sideView(`
          h2   .  .  .
          h1   o  *  #
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, 1),
        up: "-x",
        forward: "+y",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "wall" }]);
    });
  });

  describe("onto a ceiling", () => {
    it("should attach under a ceiling above the tile ahead (case 10)", () => {
      const result = step(
        sideView(`
          h2   .  #  .
          h1   o  *  .
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2),
        up: "-y",
        forward: "+x",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "ceiling" }]);
    });

    it("should attach under a ceiling two tiles ahead rather than land (case 11)", () => {
      const result = step(
        sideView(`
          h2   .  .  #
          h1   o  .  *
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, 2),
        up: "-y",
        forward: "+x",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "ceiling" }]);
    });

    it("should always attach to the ceiling in a corridor one tile high (case 12)", () => {
      const result = step(
        sideView(`
          h2   #  #  #
          h1   o  *  .
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2),
        up: "-y",
        forward: "+x",
      });
    });

    it("should ignore a ceiling with two tiles of free space and land (case 13)", () => {
      const result = step(
        sideView(`
          h3   .  #  #
          h2   .  .  .
          h1   o  .  *
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, 0),
        up: "+y",
        forward: "+x",
      });
    });

    it("should ignore a ceiling above the starting tile and land (case 14)", () => {
      const result = step(
        sideView(`
          h2   #  .  .
          h1   o  .  *
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(2, 0),
        up: "+y",
        forward: "+x",
      });
    });

    it("should ignore a ceiling above the starting tile and fall when there is nothing to land on (case 15)", () => {
      const result = step(
        sideView(`
          h2   #  .  .
          h1   o  .  .
          h0   #  .  .
        `),
        "jump",
      );

      expect(result.events).toEqual([{ type: "fall" }]);
    });
  });

  describe("cases settled with the player", () => {
    it("should attach to the lowest block when the tile above the ball is blocked (case 16)", () => {
      const result = step(
        sideView(`
          h2   #  #  .
          h1   o  #  .
          h0   #  #  .
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 1),
        up: "-x",
        forward: "+y",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "wall" }]);
    });

    it("should attach to whatever the arc reaches first: the ceiling before the wall further on (case 17)", () => {
      const result = step(
        sideView(`
          h2   .  #  .
          h1   o  *  #
          h0   #  #  #
        `),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2),
        up: "-y",
        forward: "+x",
      });
      expect(result.events).toEqual([{ type: "jump", kind: "ceiling" }]);
    });
  });

  // The same rules on a wall and on a ceiling, measured along the ball's own up and forward.
  describe.each([
    {
      surface: "a wall",
      frame: { up: "-x", forward: "+y" },
      ontoWall: { up: "-y", forward: "-x" },
      ontoCeiling: { up: "+x", forward: "+y" },
    },
    {
      surface: "a ceiling",
      frame: { up: "-y", forward: "+x" },
      ontoWall: { up: "-x", forward: "-y" },
      ontoCeiling: { up: "+y", forward: "+x" },
    },
  ] as const)("from $surface", ({ frame, ontoWall, ontoCeiling }) => {
    it("should land two tiles ahead (case 1)", () => {
      const result = step(
        sideView(
          `
          h1   o  .  *
          h0   #  #  #
        `,
          frame,
        ),
        "jump",
      );

      expect(result.state.ball).toEqual({ pos: cell(2, 0, frame), ...frame });
    });

    it("should land one level lower (case 18)", () => {
      const result = step(
        sideView(
          `
          h1   o  .  .
          h0   #  .  .
          h-1  .  .  #
        `,
          frame,
        ),
        "jump",
      );

      expect(result.state.ball).toEqual({ pos: cell(2, -1, frame), ...frame });
    });

    it("should land on the first block several levels lower (case 25)", () => {
      const result = step(
        sideView(
          `
          h1   o  .  .
          h0   #  .  .
          h-3  .  .  #
        `,
          frame,
        ),
        "jump",
      );

      expect(result.state.ball).toEqual({ pos: cell(2, -3, frame), ...frame });
    });

    it("should attach to the second block of a wall directly ahead (case 5)", () => {
      const result = step(
        sideView(
          `
          h2   *  #  .
          h1   o  #  .
          h0   #  #  .
        `,
          frame,
        ),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2, frame),
        ...ontoWall,
      });
    });

    it("should attach under a ceiling above the tile ahead (case 10)", () => {
      const result = step(
        sideView(
          `
          h2   .  #  .
          h1   o  *  .
          h0   #  #  #
        `,
          frame,
        ),
        "jump",
      );

      expect(result.state.ball).toEqual({
        pos: cell(1, 2, frame),
        ...ontoCeiling,
      });
    });
  });
});

describe("jumping straight up", () => {
  it("should land on the same tile when nothing is above (U1)", () => {
    const start = sideView(`
      h2   .  .
      h1   o  .
      h0   #  #
    `);

    const result = step(start, "jumpUp");

    expect(result.state.ball).toEqual(start.ball);
    expect(result.events).toEqual([{ type: "jump", kind: "up" }]);
  });

  it("should attach to a ceiling straight above (U2)", () => {
    const result = step(
      sideView(`
        h2   #  .
        h1   o  .
        h0   #  #
      `),
      "jumpUp",
    );

    expect(result.state.ball).toEqual({
      pos: cell(0, 2),
      up: "-y",
      forward: "+x",
    });
    expect(result.events).toEqual([{ type: "jump", kind: "ceiling" }]);
  });

  it("should land on the same tile when the ceiling is out of reach (U3)", () => {
    const start = sideView(`
      h3   #  .
      h2   .  .
      h1   o  .
      h0   #  #
    `);

    expect(step(start, "jumpUp").state.ball).toEqual(start.ball);
  });

  it("should ignore a wall or ceiling ahead (U4)", () => {
    const start = sideView(`
      h2   .  #
      h1   o  #
      h0   #  #
    `);

    expect(step(start, "jumpUp").state.ball).toEqual(start.ball);
  });

  it.each([
    { surface: "a wall", frame: { up: "-x", forward: "+y" }, ceilingUp: "+x" },
    {
      surface: "a ceiling",
      frame: { up: "-y", forward: "+x" },
      ceilingUp: "+y",
    },
  ] as const)(
    "should land on the same tile or attach to the ceiling above from $surface",
    ({ frame, ceilingUp }) => {
      const open = sideView(
        `
        h2   .  .
        h1   o  .
        h0   #  #
      `,
        frame,
      );
      const covered = sideView(
        `
        h2   #  .
        h1   o  .
        h0   #  #
      `,
        frame,
      );

      expect(step(open, "jumpUp").state.ball).toEqual(open.ball);
      expect(step(covered, "jumpUp").state.ball).toEqual({
        pos: cell(0, 2, frame),
        up: ceilingUp,
        forward: frame.forward,
      });
    },
  );
});
