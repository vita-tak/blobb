import * as THREE from "three";
import { vectorOf } from "@/game/core/direction";
import type { Ball, JumpKind, RollKind } from "@/game/core/step";
import { ballCenter } from "./placement";

export type RollPath = {
  /** Distance the ball's centre travels, in tiles. */
  length: number;
  centerAt(distance: number): THREE.Vector3;
};

export function rollPath(from: Ball, kind: RollKind, radius: number): RollPath {
  const start = new THREE.Vector3(...ballCenter(from, radius));
  const up = new THREE.Vector3(...vectorOf(from.up));
  const forward = new THREE.Vector3(...vectorOf(from.forward));
  const along = (distance: number) =>
    start.clone().addScaledVector(forward, distance);

  if (kind === "outerEdge") {
    // Half a tile to the edge, a quarter circle around it, then half a tile down.
    const arc = (radius * Math.PI) / 2;
    const edge = along(0.5).addScaledVector(up, -radius);
    return {
      length: 1 + arc,
      centerAt(distance) {
        if (distance <= 0.5) return along(distance);
        const angle = Math.min(distance - 0.5, arc) / radius;
        const point = edge
          .clone()
          .addScaledVector(up, radius * Math.cos(angle))
          .addScaledVector(forward, radius * Math.sin(angle));
        return point.addScaledVector(up, -Math.max(distance - 0.5 - arc, 0));
      },
    };
  }

  if (kind === "innerCorner") {
    // Forward until the ball touches the wall, then the same distance up it.
    const toWall = 0.5 - radius;
    return {
      length: 2 * toWall,
      centerAt: (distance) =>
        along(Math.min(distance, toWall)).addScaledVector(
          up,
          Math.max(distance - toWall, 0),
        ),
    };
  }

  return { length: 1, centerAt: along };
}

/**
 * How much the ball has turned after rolling `distance` from `from`. Rolling without
 * sliding turns it by distance / radius around up × forward, which stays the same axis
 * over edges and corners, since up and forward both turn around it.
 */
export function rollRotation(
  from: Ball,
  distance: number,
  radius: number,
): THREE.Quaternion {
  const up = new THREE.Vector3(...vectorOf(from.up));
  const axis = up.cross(new THREE.Vector3(...vectorOf(from.forward)));
  return new THREE.Quaternion().setFromAxisAngle(axis, distance / radius);
}

export type Frame = { up: THREE.Vector3; forward: THREE.Vector3 };

/** The ball's up and forward turned `progress` (0 to 1) of the way from one ball to the other. */
export function frameAt(from: Ball, to: Ball, progress: number): Frame {
  const rotation = frameRotation(from).slerp(frameRotation(to), progress);
  return {
    up: new THREE.Vector3(0, 1, 0).applyQuaternion(rotation),
    forward: new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
  };
}

// The rotation that takes x to forward and y to up.
function frameRotation(ball: Ball): THREE.Quaternion {
  const forward = new THREE.Vector3(...vectorOf(ball.forward));
  const up = new THREE.Vector3(...vectorOf(ball.up));
  const side = forward.clone().cross(up);
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(forward, up, side),
  );
}

/** How the ball's centre moves through a jump; `progress` runs from 0 to 1. */
export type JumpPath = { centerAt(progress: number): THREE.Vector3 };

export function jumpPath(
  from: Ball,
  to: Ball,
  kind: JumpKind | "fall",
  radius: number,
  height: number,
  // Where the ball is when the jump starts, if not in the middle of the tile it jumps from:
  // a jump pressed just after the ball passed that middle starts from where it has got to.
  startAt?: THREE.Vector3,
): JumpPath {
  const tileCenter = new THREE.Vector3(...ballCenter(from, radius));
  const start = startAt?.clone() ?? tileCenter;
  const up = new THREE.Vector3(...vectorOf(from.up));
  const forward = new THREE.Vector3(...vectorOf(from.forward));
  // A fall follows the arc towards where it would have landed, two tiles ahead of the tile
  // it jumps from, and the same parabola then carries on down past it.
  const end =
    kind === "fall"
      ? tileCenter.clone().addScaledVector(forward, 2)
      : new THREE.Vector3(...ballCenter(to, radius));

  if (kind === "wall" || kind === "ceiling") {
    // Rises first and then swings in towards the surface, never higher than where it
    // attaches, so it cannot pass through a ceiling. The control point is straight above
    // the start, at the end's height.
    const rise = end.clone().sub(start).dot(up);
    const control = start.clone().addScaledVector(up, rise);
    return {
      centerAt: (t) =>
        start
          .clone()
          .multiplyScalar((1 - t) ** 2)
          .addScaledVector(control, 2 * (1 - t) * t)
          .addScaledVector(end, t ** 2),
    };
  }

  // A parabola that is `height` above the straight line halfway.
  return {
    centerAt: (t) =>
      start
        .clone()
        .lerp(end, t)
        .addScaledVector(up, 4 * height * t * (1 - t)),
  };
}
