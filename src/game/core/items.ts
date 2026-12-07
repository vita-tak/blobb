import type { Direction, Vec3 } from "./direction";

/** One face of a block, where an item such as a key or the exit sits. */
export type Face = {
  readonly pos: Vec3;
  readonly face: Direction;
};

export function sameFace(a: Face, b: Face): boolean {
  return a.face === b.face && a.pos.every((v, i) => v === b.pos[i]);
}
