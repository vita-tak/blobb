import { describe, expect, it } from "vitest";
import type { Vec3 } from "@/game/core/direction";
import { crumble, isCrumbling } from "@/game/core/hazards";
import { createBlockSet } from "@/game/core/blocks";
import type { Face } from "@/game/core/items";
import { isOnSpikes, step } from "@/game/core/step";
import { stateWith } from "./helpers";

const START = { pos: [0, 0, 0] as Vec3, up: "+y", forward: "+x" } as const;

function spikes(pos: Vec3, face: Face["face"]): Face {
  return { pos, face };
}

describe("spikes", () => {
  //   h1   o  x
  //   h0   #  #
  it("should hit the ball when it rolls onto spikes", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [1, 0, 0],
      ]),
      spikes: [spikes([1, 0, 0], "+y")],
    };

    const result = step(state, "forward");

    expect(isOnSpikes(result.state)).toBe(true);
    expect(result.events).toEqual([
      { type: "roll", kind: "flat" },
      { type: "spikes" },
    ]);
  });

  //   h1   o
  //   h0   #x
  it("should hit the ball when it rolls around an outer edge onto spikes", () => {
    const state = {
      ...stateWith(START, [[0, 0, 0]]),
      spikes: [spikes([0, 0, 0], "+x")],
    };

    expect(isOnSpikes(step(state, "forward").state)).toBe(true);
  });

  //   h1   o x#
  //   h0   #  #
  it("should hit the ball when it climbs onto spikes at an inner corner", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
      ]),
      spikes: [spikes([1, 1, 0], "-x")],
    };

    expect(isOnSpikes(step(state, "forward").state)).toBe(true);
  });

  //   h1   o  .  x
  //   h0   #  #  #
  it("should hit the ball when it lands on spikes", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ]),
      spikes: [spikes([2, 0, 0], "+y")],
    };

    const result = step(state, "jump");

    expect(result.events).toEqual([
      { type: "jump", kind: "land" },
      { type: "spikes" },
    ]);
  });

  //   h2      x#
  //   h1   o   #
  //   h0   #
  it("should hit the ball when a jump attaches it to spikes on a wall", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [1, 1, 0],
        [1, 2, 0],
      ]),
      spikes: [spikes([1, 2, 0], "-x")],
    };

    expect(isOnSpikes(step(state, "jump").state)).toBe(true);
  });

  //   h2   x
  //   h1   o
  //   h0   #
  it("should hit the ball when it jumps straight up onto spikes on a ceiling", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [0, 2, 0],
      ]),
      spikes: [spikes([0, 2, 0], "-y")],
    };

    expect(isOnSpikes(step(state, "jumpUp").state)).toBe(true);
  });

  //   h1   o  x  .
  //   h0   #  #  #
  it("should leave the ball unharmed when it jumps over spikes", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ]),
      spikes: [spikes([1, 0, 0], "+y")],
    };

    const result = step(state, "jump");

    expect(isOnSpikes(result.state)).toBe(false);
    expect(result.events).toEqual([{ type: "jump", kind: "land" }]);
  });

  it("should take no more moves once the ball is on spikes", () => {
    const state = {
      ...stateWith(START, [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ]),
      spikes: [spikes([1, 0, 0], "+y")],
    };
    const hit = step(state, "forward").state;

    for (const command of ["forward", "turnLeft", "jump", "jumpUp"] as const) {
      const result = step(hit, command);
      expect(result.state).toBe(hit);
      expect(result.events).toEqual([]);
    }
  });
});

describe("crumbling blocks", () => {
  // A row of three tiles; the middle one crumbles.
  const row = () => ({
    ...stateWith(START, [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ]),
    crumbling: createBlockSet([[1, 0, 0]]),
  });

  //   h1      o
  //   h0   #  %  #
  it("should make the ball fall when the block it rests on falls", () => {
    const onIt = step(row(), "forward").state;

    const result = crumble(onIt, [1, 0, 0]);

    expect(result.state.blocks.has([1, 0, 0])).toBe(false);
    expect(result.events).toEqual([{ type: "crumble" }, { type: "fall" }]);
  });

  //   h1   .  .  o
  //   h0   #  %  #
  it("should leave the ball safe once it has started to move away", () => {
    const onIt = step(row(), "forward").state;
    const away = step(onIt, "forward").state;

    const result = crumble(away, [1, 0, 0]);

    expect(result.state.ball).toEqual(away.ball);
    expect(result.events).toEqual([{ type: "crumble" }]);
  });

  //   h1   o
  //   h0   #  .  #
  it("should roll the ball around an outer edge where the block has fallen", () => {
    const fallen = crumble(row(), [1, 0, 0]).state;

    const result = step(fallen, "forward");

    expect(result.events).toEqual([{ type: "roll", kind: "outerEdge" }]);
  });

  it("should take the spikes on the block with it", () => {
    const state = { ...row(), spikes: [spikes([1, 0, 0], "-z")] };

    expect(crumble(state, [1, 0, 0]).state.spikes).toEqual([]);
  });

  it("should no longer count the block as crumbling once it has fallen", () => {
    const fallen = crumble(row(), [1, 0, 0]).state;

    expect(isCrumbling(fallen, [1, 0, 0])).toBe(false);
  });
});

describe("crumbling blocks with a block below (M7b)", () => {
  // The ball rests on a crumbling block with a block one level below it.
  //   h1   o
  //   h0   %
  //   h-1  #
  const onCrumbling = (below: Vec3[] = [[0, -1, 0]]) => ({
    ...stateWith(START, [[0, 0, 0], ...below]),
    crumbling: createBlockSet([[0, 0, 0]]),
  });

  it("should land the ball on the block below when the block it rests on falls (S1)", () => {
    const result = crumble(onCrumbling(), [0, 0, 0]);

    expect(result.state.ball).toEqual({ ...START, pos: [0, -1, 0] });
    expect(result.events).toEqual([{ type: "crumble" }, { type: "drop" }]);
  });

  //   h1   o
  //   h0   %
  //   h-1  .
  //   h-2  #
  it("should land the ball two levels down when the nearest block below is there (S3)", () => {
    const result = crumble(onCrumbling([[0, -2, 0]]), [0, 0, 0]);

    expect(result.state.ball).toEqual({ ...START, pos: [0, -2, 0] });
    expect(result.events).toEqual([{ type: "crumble" }, { type: "drop" }]);
  });

  //   h1   o
  //   h0   %
  //   h-3  #
  //   h-5  #
  it("should land the ball on the highest of several blocks below, however deep (S6)", () => {
    const result = crumble(
      onCrumbling([
        [0, -3, 0],
        [0, -5, 0],
      ]),
      [0, 0, 0],
    );

    expect(result.state.ball.pos).toEqual([0, -3, 0]);
  });

  it("should make the ball fall when nothing at all is below, whatever is beside it", () => {
    const result = crumble(onCrumbling([[1, -3, 0]]), [0, 0, 0]);

    expect(result.events).toEqual([{ type: "crumble" }, { type: "fall" }]);
  });

  //   h1   o
  //   h0   %
  //   h-1  %
  it("should land the ball on a crumbling block below, which still stands (S4)", () => {
    const state = {
      ...onCrumbling(),
      crumbling: createBlockSet([
        [0, 0, 0],
        [0, -1, 0],
      ]),
    };

    const result = crumble(state, [0, 0, 0]);

    expect(result.state.ball.pos).toEqual([0, -1, 0]);
    expect(isCrumbling(result.state, [0, -1, 0])).toBe(true);
  });

  // Seen from above: the ball on the -x face of a crumbling wall block, with a block behind it.
  //   o  %  #
  it("should measure the block below along the ball's own up, on a wall (S5)", () => {
    const state = {
      ...stateWith({ pos: [0, 1, 0], up: "-x", forward: "+y" }, [
        [0, 1, 0],
        [1, 1, 0],
      ]),
      crumbling: createBlockSet([[0, 1, 0]]),
    };

    const result = crumble(state, [0, 1, 0]);

    expect(result.state.ball).toEqual({
      pos: [1, 1, 0],
      up: "-x",
      forward: "+y",
    });
  });

  it("should search several blocks behind a crumbling wall block, along the ball's own up", () => {
    const state = {
      ...stateWith({ pos: [0, 1, 0], up: "-x", forward: "+y" }, [
        [0, 1, 0],
        [4, 1, 0],
      ]),
      crumbling: createBlockSet([[0, 1, 0]]),
    };

    const result = crumble(state, [0, 1, 0]);

    expect(result.state.ball.pos).toEqual([4, 1, 0]);
    expect(result.events).toEqual([{ type: "crumble" }, { type: "drop" }]);
  });

  it("should land a ball on its way to the block on the block below too", () => {
    // Rolling from [-1, 0, 0] onto the crumbling block: the rules already have it there.
    const state = {
      ...stateWith(START, [
        [-1, 0, 0],
        [0, 0, 0],
        [0, -1, 0],
      ]),
      ball: { ...START, pos: [-1, 0, 0] as Vec3 },
      crumbling: createBlockSet([[0, 0, 0]]),
    };
    const onItsWay = step(state, "forward").state;

    const result = crumble(onItsWay, [0, 0, 0]);

    expect(result.state.ball.pos).toEqual([0, -1, 0]);
  });

  it("should count the landing as arriving, taking a key on the block below", () => {
    const key: Face = { pos: [0, -1, 0], face: "+y" };

    const result = crumble({ ...onCrumbling(), keysLeft: [key] }, [0, 0, 0]);

    expect(result.state.keysLeft).toEqual([]);
    expect(result.events).toEqual([
      { type: "crumble" },
      { type: "drop" },
      { type: "key" },
    ]);
  });

  it("should count a landing several levels down as arriving, taking a key and hitting spikes there", () => {
    const deep = onCrumbling([[0, -4, 0]]);
    const face: Face = { pos: [0, -4, 0], face: "+y" };

    expect(
      crumble({ ...deep, keysLeft: [face] }, [0, 0, 0]).events,
    ).toContainEqual({ type: "key" });
    expect(
      crumble({ ...deep, spikes: [face] }, [0, 0, 0]).events,
    ).toContainEqual({ type: "spikes" });
  });

  it("should count the landing as arriving, hitting spikes on the block below", () => {
    const result = crumble(
      { ...onCrumbling(), spikes: [spikes([0, -1, 0], "+y")] },
      [0, 0, 0],
    );

    expect(isOnSpikes(result.state)).toBe(true);
    expect(result.events).toContainEqual({ type: "spikes" });
  });
});
