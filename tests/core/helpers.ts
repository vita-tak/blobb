import { createBlockSet } from "@/game/core/blocks";
import type { Direction, Vec3 } from "@/game/core/direction";

export function stateWith(
  ball: { pos: Vec3; up: Direction; forward: Direction },
  blocks: Vec3[],
) {
  return { ball, blocks: createBlockSet(blocks) };
}
