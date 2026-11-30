import type { Vec3 } from "./direction";

export type BlockSet = {
  has(pos: Vec3): boolean;
};

function key([x, y, z]: Vec3): string {
  return `${x},${y},${z}`;
}

export function createBlockSet(positions: readonly Vec3[]): BlockSet {
  const keys = new Set(positions.map(key));
  return { has: (pos) => keys.has(key(pos)) };
}
