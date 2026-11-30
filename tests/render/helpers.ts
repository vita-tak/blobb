import { createBlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";

/**
 * The blocks of the test level: a 5 x 3 floor, a wall two blocks high at x = 4 and an
 * overhanging block at [-1, 1, 1].
 */
export function testLevelBlocks() {
  const positions: Vec3[] = [[-1, 1, 1]];
  for (let x = 0; x <= 4; x++) {
    for (let z = 0; z <= 2; z++) positions.push([x, 0, z]);
  }
  for (const y of [1, 2]) {
    for (let z = 0; z <= 2; z++) positions.push([4, y, z]);
  }
  return createBlockSet(positions);
}
