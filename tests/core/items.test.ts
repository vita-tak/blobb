import { describe, expect, it } from "vitest";
import type { Vec3 } from "@/game/core/direction";
import { isExitOpen, step } from "@/game/core/step";
import { stateWith } from "./helpers";

// A row of floor tiles along +x, with the ball on the first one facing +x.
function row(length: number): Vec3[] {
  return Array.from({ length }, (_, x) => [x, 0, 0] as Vec3);
}
const START = { pos: [0, 0, 0] as Vec3, up: "+y", forward: "+x" } as const;

describe("keys", () => {
  it("should collect a key when the ball rolls onto its face", () => {
    const state = {
      ...stateWith(START, row(3)),
      keysLeft: [{ pos: [1, 0, 0] as Vec3, face: "+y" as const }],
    };

    const result = step(state, "forward");

    expect(result.state.keysLeft).toEqual([]);
    expect(result.events).toContainEqual({ type: "key" });
  });

  it("should collect a key on a wall when the ball climbs onto it at an inner corner", () => {
    const state = {
      ...stateWith(START, [...row(2), [1, 1, 0]]),
      keysLeft: [{ pos: [1, 1, 0] as Vec3, face: "-x" as const }],
    };

    const result = step(state, "forward");

    expect(result.state.keysLeft).toEqual([]);
  });

  it("should collect a key on the front face after rolling around an outer edge", () => {
    const state = {
      ...stateWith(START, row(1)),
      keysLeft: [{ pos: [0, 0, 0] as Vec3, face: "+x" as const }],
    };

    const result = step(state, "forward");

    expect(result.state.keysLeft).toEqual([]);
  });

  describe("jumping", () => {
    //   h1   o  .  K
    //   h0   #  #  #
    it("should collect a key the ball lands on after a jump forward", () => {
      const state = {
        ...stateWith(START, row(3)),
        keysLeft: [{ pos: [2, 0, 0] as Vec3, face: "+y" as const }],
      };

      const result = step(state, "jump");

      expect(result.state.keysLeft).toEqual([]);
      expect(result.events).toEqual([
        { type: "jump", kind: "land" },
        { type: "key" },
      ]);
    });

    //   h1   o  K  *
    //   h0   #  #  #
    it("should leave a key that a jump flies over", () => {
      const key = { pos: [1, 0, 0] as Vec3, face: "+y" as const };
      const state = { ...stateWith(START, row(3)), keysLeft: [key] };

      const result = step(state, "jump");

      expect(result.state.ball.pos).toEqual([2, 0, 0]);
      expect(result.state.keysLeft).toEqual([key]);
      expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
    });

    //   h2   K
    //   h1   o
    //   h0   #
    it("should collect a key on a ceiling when the ball jumps straight up to it", () => {
      const state = {
        ...stateWith(START, [
          [0, 0, 0],
          [0, 2, 0],
        ]),
        keysLeft: [{ pos: [0, 2, 0] as Vec3, face: "-y" as const }],
      };

      const result = step(state, "jumpUp");

      expect(result.state.keysLeft).toEqual([]);
    });

    //   h1   o  .  .
    //   h0   #  .  .   (falls; the key is on the side of the ball's own block)
    it("should leave the keys as they are when the ball falls", () => {
      const key = { pos: [0, 0, 0] as Vec3, face: "+x" as const };
      const state = { ...stateWith(START, row(1)), keysLeft: [key] };

      const result = step(state, "jump");

      expect(result.events).toEqual([{ type: "fall" }]);
      expect(result.state.keysLeft).toEqual([key]);
    });
  });

  it("should leave a key on another face of the same block", () => {
    const key = { pos: [1, 0, 0] as Vec3, face: "+z" as const };
    const state = { ...stateWith(START, row(2)), keysLeft: [key] };

    const result = step(state, "forward");

    expect(result.state.keysLeft).toEqual([key]);
    expect(result.events).toEqual([{ type: "roll", kind: "flat" }]);
  });
});

describe("exit", () => {
  const exitAt = (x: number) => ({
    pos: [x, 0, 0] as Vec3,
    face: "+y" as const,
  });

  it("should have the exit open from the start in a level without keys", () => {
    expect(
      isExitOpen({
        ...stateWith(START, row(2)),
        keysLeft: [],
        exit: exitAt(1),
      }),
    ).toBe(true);
  });

  it("should have the exit closed while a key is left", () => {
    const keysLeft = [{ pos: [1, 0, 0] as Vec3, face: "+x" as const }];
    expect(
      isExitOpen({ ...stateWith(START, row(2)), keysLeft, exit: exitAt(1) }),
    ).toBe(false);
  });

  //   h1   o  E
  //   h0   #  #
  it("should complete a level without keys when the ball rolls onto the exit", () => {
    const state = { ...stateWith(START, row(2)), exit: exitAt(1) };

    const result = step(state, "forward");

    expect(result.events).toEqual([
      { type: "roll", kind: "flat" },
      { type: "complete" },
    ]);
  });

  //   h1   o  e  .   K
  //   h0   #  #  #   #
  it("should treat a closed exit as an ordinary tile that the ball rolls over", () => {
    const key = { pos: [3, 0, 0] as Vec3, face: "+y" as const };
    const state = {
      ...stateWith(START, row(4)),
      keysLeft: [key],
      exit: exitAt(1),
    };

    const onExit = step(state, "forward");
    const past = step(onExit.state, "forward");

    expect(onExit.events).toEqual([{ type: "roll", kind: "flat" }]);
    expect(past.state.ball.pos).toEqual([2, 0, 0]);
    expect(past.events).toEqual([{ type: "roll", kind: "flat" }]);
  });

  //   h1   o  K  .  E
  //   h0   #  #  #  #
  it("should open the exit when the last key is collected", () => {
    const state = {
      ...stateWith(START, row(4)),
      keysLeft: [{ pos: [1, 0, 0] as Vec3, face: "+y" as const }],
      exit: exitAt(3),
    };

    const result = step(state, "forward");

    expect(result.events).toEqual([
      { type: "roll", kind: "flat" },
      { type: "key" },
      { type: "exitOpen" },
    ]);
  });

  //   h1   o  K  E  .  .  K
  //   h0   #  #  #  #  #  #
  it("should keep the exit closed until every key is collected", () => {
    const state = {
      ...stateWith(START, row(6)),
      keysLeft: [
        { pos: [1, 0, 0] as Vec3, face: "+y" as const },
        { pos: [5, 0, 0] as Vec3, face: "+y" as const },
      ],
      exit: exitAt(2),
    };

    const onKey = step(state, "forward");
    const onExit = step(onKey.state, "forward");

    expect(onKey.events).toEqual([
      { type: "roll", kind: "flat" },
      { type: "key" },
    ]);
    expect(onExit.events).toEqual([{ type: "roll", kind: "flat" }]);
  });

  //   h1   o  .  E
  //   h0   #  .  #
  it("should complete the level when the ball lands on the open exit", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [2, 0, 0],
      ]),
      exit: exitAt(2),
    };

    const result = step(state, "jump");

    expect(result.events).toEqual([
      { type: "jump", kind: "land" },
      { type: "complete" },
    ]);
  });

  //   h2   .  .  #
  //   h1   o  .  E   (the exit is on the wall face turned towards the ball)
  //   h0   #  #  #
  it("should complete the level when a jump attaches the ball to an open exit on a wall", () => {
    const state = {
      ...stateWith(START, [...row(3), [2, 1, 0], [2, 2, 0]]),
      exit: { pos: [2, 2, 0] as Vec3, face: "-x" as const },
    };

    const result = step(state, "jump");

    expect(result.events).toEqual([
      { type: "jump", kind: "wall" },
      { type: "complete" },
    ]);
  });

  it.each([
    "forward",
    "turnLeft",
    "turnRight",
    "turnAround",
    "jump",
    "jumpUp",
  ] as const)("should ignore %s once the level is complete", (command) => {
    const state = {
      ...stateWith(START, row(3)),
      exit: { pos: [0, 0, 0] as Vec3, face: "+y" as const },
    };

    const result = step(state, command);

    expect(result.state).toBe(state);
    expect(result.events).toEqual([]);
  });
});
