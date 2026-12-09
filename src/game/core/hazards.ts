import { firstBlockFrom, withoutBlock } from "./blocks";
import { move, opposite, type Vec3 } from "./direction";
import { arrive, type GameState, type StepResult } from "./step";

/** Whether the block at `pos` is a crumbling block that is still standing. */
export function isCrumbling(state: GameState, pos: Vec3): boolean {
  return state.crumbling?.has(pos) ?? false;
}

/**
 * The crumbling block at `pos` falls, taking everything on it. A ball that rests on the block
 * or is on its way there drops, along its own up, onto the first block below however deep, and
 * arrives there; with nothing below it falls. A ball that has started to move away is safe.
 */
export function crumble(state: GameState, pos: Vec3): StepResult {
  const samePos = (other: Vec3) => other.every((v, i) => v === pos[i]);
  const after: GameState = {
    ...state,
    blocks: withoutBlock(state.blocks, pos),
    crumbling: state.crumbling && withoutBlock(state.crumbling, pos),
    spikes: state.spikes?.filter((face) => !samePos(face.pos)),
  };
  if (!samePos(state.ball.pos)) {
    return { state: after, events: [{ type: "crumble" }] };
  }
  const down = opposite(state.ball.up);
  const below = firstBlockFrom(after.blocks, move(pos, down), down);
  if (!below) {
    return { state: after, events: [{ type: "crumble" }, { type: "fall" }] };
  }
  return arrive({ ...after, ball: { ...state.ball, pos: below } }, [
    { type: "crumble" },
    { type: "drop" },
  ]);
}
