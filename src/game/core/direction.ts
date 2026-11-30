export type Vec3 = readonly [number, number, number];

export const DIRECTIONS = ["+x", "-x", "+y", "-y", "+z", "-z"] as const;

export type Direction = (typeof DIRECTIONS)[number];

const VECTORS: Record<Direction, Vec3> = {
  "+x": [1, 0, 0],
  "-x": [-1, 0, 0],
  "+y": [0, 1, 0],
  "-y": [0, -1, 0],
  "+z": [0, 0, 1],
  "-z": [0, 0, -1],
};

export function vectorOf(direction: Direction): Vec3 {
  return VECTORS[direction];
}

function toDirection(vector: Vec3): Direction {
  const direction = DIRECTIONS.find((d) =>
    VECTORS[d].every((component, i) => component === vector[i]),
  );
  if (!direction)
    throw new Error(`Not an axis direction: [${vector.join(", ")}]`);
  return direction;
}

/** Right-handed, as in Three.js: cross("+x", "+y") is "+z". Throws for parallel directions. */
export function cross(a: Direction, b: Direction): Direction {
  const [ax, ay, az] = VECTORS[a];
  const [bx, by, bz] = VECTORS[b];
  return toDirection([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]);
}

export function opposite(direction: Direction): Direction {
  const [x, y, z] = VECTORS[direction];
  return toDirection([-x, -y, -z]);
}

export function move(pos: Vec3, direction: Direction): Vec3 {
  const [dx, dy, dz] = VECTORS[direction];
  return [pos[0] + dx, pos[1] + dy, pos[2] + dz];
}
