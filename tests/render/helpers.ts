import { createBlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";

/**
 * The blocks of the test level: a 5 x 3 floor, a wall two blocks high at x = 4, an
 * overhanging block at [-1, 1, 1], and the jump lanes towards +z (a gap at x = 0, a ceiling
 * over a floor at x = 2, and a low wall at x = 3), and the hazard lanes towards -z (spikes
 * at x = 1, crumbling blocks at x = 3).
 */
export function testLevelBlocks() {
  const positions: Vec3[] = [[-1, 1, 1]];
  for (let x = 0; x <= 4; x++) {
    for (let z = 0; z <= 2; z++) positions.push([x, 0, z]);
  }
  for (const y of [1, 2]) {
    for (let z = 0; z <= 2; z++) positions.push([4, y, z]);
  }
  positions.push(
    [0, 0, 4],
    [0, 0, 5],
    [2, 0, 3],
    [2, 0, 4],
    [2, 2, 3],
    [2, 2, 4],
    [3, 0, 3],
    [3, 0, 4],
    [3, 0, 5],
    [3, 1, 5],
  );
  for (const x of [1, 3]) {
    for (let z = -1; z >= -6; z--) positions.push([x, 0, z]);
    positions.push([x, 2, -4], [x, 1, -6]);
  }
  positions.push([3, 2, -6], [-2, -1, 0], [0, 0, -1], [0, -1, -1]);
  positions.push([-2, -3, 4], [-1, 0, 5], [-1, -3, 5]);
  return createBlockSet(positions);
}
