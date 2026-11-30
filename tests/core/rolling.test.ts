import { describe, expect, it } from "vitest";
import {
  step,
  type Command,
  type GameEvent,
  type GameState,
} from "@/game/core/step";
import { stateWith } from "./helpers";

function run(state: GameState, commands: Command[]) {
  const events: GameEvent[] = [];
  for (const command of commands) {
    const result = step(state, command);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

describe("rolling forward", () => {
  describe("on a flat floor", () => {
    const flatFloor = stateWith({ pos: [0, 0, 0], up: "+y", forward: "+x" }, [
      [0, 0, 0],
      [1, 0, 0],
    ]);

    it("should roll to the next block when moving forward on a flat floor", () => {
      const result = step(flatFloor, "forward");

      expect(result.state.ball).toEqual({
        pos: [1, 0, 0],
        up: "+y",
        forward: "+x",
      });
    });

    it("should report a flat roll event", () => {
      const result = step(flatFloor, "forward");

      expect(result.events).toEqual([{ type: "roll", kind: "flat" }]);
    });
  });

  describe("at an outer edge", () => {
    const atEdge = stateWith({ pos: [0, 0, 0], up: "+y", forward: "+x" }, [
      [0, 0, 0],
    ]);

    it("should roll around an outer edge when there is no block ahead", () => {
      const result = step(atEdge, "forward");

      expect(result.state.ball).toEqual({
        pos: [0, 0, 0],
        up: "+x",
        forward: "-y",
      });
    });

    it("should report an outer edge roll event", () => {
      const result = step(atEdge, "forward");

      expect(result.events).toEqual([{ type: "roll", kind: "outerEdge" }]);
    });
  });

  describe("at an inner corner", () => {
    // Floor under both the ball and the wall, so the wall must win over a flat roll.
    const facingWall = stateWith({ pos: [0, 0, 0], up: "+y", forward: "+x" }, [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
    ]);

    it("should climb onto a wall when rolling into it", () => {
      const result = step(facingWall, "forward");

      // The ball stays on the near side of the wall: up points back where it came from.
      expect(result.state.ball).toEqual({
        pos: [1, 1, 0],
        up: "-x",
        forward: "+y",
      });
    });

    it("should report an inner corner roll event", () => {
      const result = step(facingWall, "forward");

      expect(result.events).toEqual([{ type: "roll", kind: "innerCorner" }]);
    });

    it("should climb onto a wall even when there is no floor in front of it", () => {
      // Without the wall this setup would be an outer edge.
      const overhang = stateWith({ pos: [0, 0, 0], up: "+y", forward: "+x" }, [
        [0, 0, 0],
        [1, 1, 0],
      ]);

      const result = step(overhang, "forward");

      expect(result.state.ball).toEqual({
        pos: [1, 1, 0],
        up: "-x",
        forward: "+y",
      });
    });
  });

  describe("in sequence", () => {
    it("should return to the start after rolling around all four edges of a single block", () => {
      const start = { pos: [0, 0, 0], up: "+y", forward: "+x" } as const;

      const result = run(stateWith(start, [[0, 0, 0]]), [
        "forward",
        "forward",
        "forward",
        "forward",
      ]);

      expect(result.state.ball).toEqual(start);
      // Without this, a step that did nothing would also end at the start.
      expect(result.events).toEqual(
        Array(4).fill({ type: "roll", kind: "outerEdge" }),
      );
    });

    it("should climb a wall and roll over its top edge", () => {
      const twoHighWall = stateWith(
        { pos: [0, 0, 0], up: "+y", forward: "+x" },
        [
          [0, 0, 0],
          [1, 1, 0],
          [1, 2, 0],
        ],
      );

      const result = run(twoHighWall, ["forward", "forward", "forward"]);

      expect(result.state.ball).toEqual({
        pos: [1, 2, 0],
        up: "+y",
        forward: "+x",
      });
      expect(result.events).toEqual([
        { type: "roll", kind: "innerCorner" },
        { type: "roll", kind: "flat" },
        { type: "roll", kind: "outerEdge" },
      ]);
    });
  });

  // The ball always starts on [0, 0, 0]. Each case gives the floor block ahead and the wall block
  // at the ball's height, worked out by hand for that up and forward.
  describe.each([
    {
      surface: "ceiling (up -y, forward +x)",
      up: "-y",
      forward: "+x",
      ahead: [1, 0, 0],
      wall: [1, -1, 0],
      overEdge: { pos: [0, 0, 0], up: "+x", forward: "+y" },
      ontoWall: { pos: [1, -1, 0], up: "-x", forward: "-y" },
    },
    {
      surface: "wall (up +x, forward +z)",
      up: "+x",
      forward: "+z",
      ahead: [0, 0, 1],
      wall: [1, 0, 1],
      overEdge: { pos: [0, 0, 0], up: "+z", forward: "-x" },
      ontoWall: { pos: [1, 0, 1], up: "-z", forward: "+x" },
    },
    {
      surface: "wall (up -z, forward -y)",
      up: "-z",
      forward: "-y",
      ahead: [0, -1, 0],
      wall: [0, -1, -1],
      overEdge: { pos: [0, 0, 0], up: "-y", forward: "+z" },
      ontoWall: { pos: [0, -1, -1], up: "+y", forward: "-z" },
    },
  ] as const)(
    "on a $surface",
    ({ up, forward, ahead, wall, overEdge, ontoWall }) => {
      const ball = { pos: [0, 0, 0], up, forward } as const;

      it("should roll to the next block when there is floor ahead", () => {
        const result = step(stateWith(ball, [[0, 0, 0], ahead]), "forward");

        expect(result.state.ball).toEqual({ pos: ahead, up, forward });
      });

      it("should roll around an outer edge when there is no block ahead", () => {
        const result = step(stateWith(ball, [[0, 0, 0]]), "forward");

        expect(result.state.ball).toEqual(overEdge);
      });

      it("should climb onto a wall when rolling into it", () => {
        const result = step(
          stateWith(ball, [[0, 0, 0], ahead, wall]),
          "forward",
        );

        expect(result.state.ball).toEqual(ontoWall);
      });
    },
  );
});

describe("step", () => {
  it("should not change the state it was given", () => {
    const state = stateWith({ pos: [0, 0, 0], up: "+y", forward: "+x" }, [
      [0, 0, 0],
      [1, 0, 0],
    ]);
    const ballBefore = structuredClone(state.ball);

    for (const command of [
      "forward",
      "turnLeft",
      "turnRight",
      "turnAround",
    ] as const) {
      step(state, command);
    }

    expect(state.ball).toEqual(ballBefore);
    expect(state.blocks.has([1, 0, 0])).toBe(true);
  });
});
