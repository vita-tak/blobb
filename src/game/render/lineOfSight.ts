import type { BlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";

// Points along the line are checked this far apart, in tiles.
const STEP = 0.05;

/**
 * Whether nothing stands between `from` (the camera) and `to` (the ball). The line counts
 * as `margin` thick, so a block that only just misses it still counts as in the way.
 */
export function isClear(
  blocks: BlockSet,
  from: Vec3,
  to: Vec3,
  margin: number,
): boolean {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const steps = Math.ceil(length / STEP);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const point: Vec3 = [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
      from[2] + (to[2] - from[2]) * t,
    ];
    if (isNearBlock(blocks, point, margin)) return false;
  }
  return true;
}

// Blocks are unit cubes, so a point is within `margin` of one when it lies inside the
// cube grown by `margin` on every side. Only the cells within reach need checking.
function isNearBlock(blocks: BlockSet, point: Vec3, margin: number): boolean {
  const [xs, ys, zs] = point.map((value) => [
    ...new Set([Math.round(value - margin), Math.round(value + margin)]),
  ]);
  const reach = 0.5 + margin;
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const cell: Vec3 = [x, y, z];
        const inside = cell.every((c, i) => Math.abs(point[i] - c) <= reach);
        if (inside && blocks.has(cell)) return true;
      }
    }
  }
  return false;
}
