import { describe, expect, it } from "vitest";
import { step } from "@/game/core/step";
import { stateWith } from "./helpers";

describe("turning", () => {
  describe("on a floor (up +y)", () => {
    const onFloor = stateWith({ pos: [0, 0, 0], up: "+y", forward: "+x" }, [
      [0, 0, 0],
    ]);

    it("should turn left in place", () => {
      const result = step(onFloor, "turnLeft");

      expect(result.state.ball).toEqual({
        pos: [0, 0, 0],
        up: "+y",
        forward: "-z",
      });
    });

    it("should report a left turn event", () => {
      const result = step(onFloor, "turnLeft");

      expect(result.events).toEqual([{ type: "turn", turn: "left" }]);
    });

    it("should turn right in place", () => {
      const result = step(onFloor, "turnRight");

      expect(result.state.ball).toEqual({
        pos: [0, 0, 0],
        up: "+y",
        forward: "+z",
      });
    });

    it("should report a right turn event", () => {
      const result = step(onFloor, "turnRight");

      expect(result.events).toEqual([{ type: "turn", turn: "right" }]);
    });

    it("should turn around in place", () => {
      const result = step(onFloor, "turnAround");

      expect(result.state.ball).toEqual({
        pos: [0, 0, 0],
        up: "+y",
        forward: "-x",
      });
    });

    it("should report a turn around event", () => {
      const result = step(onFloor, "turnAround");

      expect(result.events).toEqual([{ type: "turn", turn: "around" }]);
    });
  });

  // Left and right are relative to the ball's own up, so they swap in world terms on a ceiling.
  describe.each([
    {
      surface: "ceiling (up -y, forward +x)",
      up: "-y",
      forward: "+x",
      left: "+z",
      right: "-z",
      around: "-x",
    },
    {
      surface: "wall (up +x, forward +y)",
      up: "+x",
      forward: "+y",
      left: "+z",
      right: "-z",
      around: "-y",
    },
  ] as const)("on a $surface", ({ up, forward, left, right, around }) => {
    const state = stateWith({ pos: [0, 0, 0], up, forward }, [[0, 0, 0]]);

    it("should turn left relative to its own up", () => {
      expect(step(state, "turnLeft").state.ball).toEqual({
        pos: [0, 0, 0],
        up,
        forward: left,
      });
    });

    it("should turn right relative to its own up", () => {
      expect(step(state, "turnRight").state.ball).toEqual({
        pos: [0, 0, 0],
        up,
        forward: right,
      });
    });

    it("should turn around in place", () => {
      expect(step(state, "turnAround").state.ball).toEqual({
        pos: [0, 0, 0],
        up,
        forward: around,
      });
    });
  });
});
