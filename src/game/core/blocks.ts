import { move, type Direction, type Vec3 } from "./direction";

export type BlockSet = {
  has(pos: Vec3): boolean;
  /** A box that holds every block, so a search knows when there is nothing more to find. */
  bounds: { min: Vec3; max: Vec3 };
};

function key([x, y, z]: Vec3): string {
  return `${x},${y},${z}`;
}

export function createBlockSet(positions: readonly Vec3[]): BlockSet {
  const keys = new Set(positions.map(key));
  const along = (i: number) => positions.map((pos) => pos[i]);
  const min: Vec3 = [
    Math.min(...along(0)),
    Math.min(...along(1)),
    Math.min(...along(2)),
  ];
  const max: Vec3 = [
    Math.max(...along(0)),
    Math.max(...along(1)),
    Math.max(...along(2)),
  ];
  return { has: (pos) => keys.has(key(pos)), bounds: { min, max } };
}

export function withoutBlock(blocks: BlockSet, removed: Vec3): BlockSet {
  return {
    has: (pos) => key(pos) !== key(removed) && blocks.has(pos),
    bounds: blocks.bounds,
  };
}

/** The first block from `start` on along `direction`, `start` included, if there is one. */
export function firstBlockFrom(
  blocks: BlockSet,
  start: Vec3,
  direction: Direction,
): Vec3 | undefined {
  const { min, max } = blocks.bounds;
  const inside = (pos: Vec3) => pos.every((v, i) => v >= min[i] && v <= max[i]);
  for (let pos = start; inside(pos); pos = move(pos, direction)) {
    if (blocks.has(pos)) return pos;
  }
  return undefined;
}
