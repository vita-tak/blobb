import { describe, expect, it } from "vitest";
import type { Ball } from "@/game/core/step";
import * as THREE from "three";
import {
  frameAt,
  jumpPath,
  rollPath,
  rollRotation,
} from "@/game/render/motion";

const RADIUS = 0.4;

function expectNear(
  actual: { x: number; y: number; z: number },
  expected: readonly [number, number, number],
) {
  expect([actual.x, actual.y, actual.z].map((v) => +v.toFixed(6))).toEqual(
    expected.map((v) => +v.toFixed(6)),
  );
}

describe("rollPath", () => {
  const onFloor: Ball = { pos: [0, 0, 0], up: "+y", forward: "+x" };

  it("should move the ball one tile in a straight line on a flat roll", () => {
    const path = rollPath(onFloor, "flat", RADIUS);

    expect(path.length).toBeCloseTo(1);
    expectNear(path.centerAt(0), [0, 0.9, 0]);
    expectNear(path.centerAt(0.5), [0.5, 0.9, 0]);
    expectNear(path.centerAt(1), [1, 0.9, 0]);
  });

  it("should roll half a tile to the edge, around it and half a tile down at an outer edge", () => {
    const path = rollPath(onFloor, "outerEdge", RADIUS);
    const arc = (RADIUS * Math.PI) / 2;
    const diagonal = RADIUS * Math.SQRT1_2;

    expect(path.length).toBeCloseTo(1 + arc);
    expectNear(path.centerAt(0.5), [0.5, 0.9, 0]);
    // Halfway round the edge, the centre is diagonally out from the edge at [0.5, 0.5, 0].
    expectNear(path.centerAt(0.5 + arc / 2), [
      0.5 + diagonal,
      0.5 + diagonal,
      0,
    ]);
    expectNear(path.centerAt(0.5 + arc), [0.9, 0.5, 0]);
    expectNear(path.centerAt(1 + arc), [0.9, 0, 0]);
  });

  it("should roll to the wall and then up it at an inner corner", () => {
    const path = rollPath(onFloor, "innerCorner", RADIUS);
    const toWall = 0.5 - RADIUS;

    expect(path.length).toBeCloseTo(2 * toWall);
    expectNear(path.centerAt(toWall / 2), [toWall / 2, 0.9, 0]);
    // Touching the floor and the wall at once.
    expectNear(path.centerAt(toWall), [toWall, 0.9, 0]);
    // Resting on the wall block [1, 1, 0].
    expectNear(path.centerAt(2 * toWall), [toWall, 1, 0]);
  });
});

describe("rollRotation", () => {
  it("should spin the ball by distance divided by radius", () => {
    const ball: Ball = { pos: [0, 0, 0], up: "+y", forward: "+x" };
    const top = new THREE.Vector3(0, 1, 0);

    // Rolling a quarter of the circumference turns the top of the ball to face forward.
    const quarterTurn = rollRotation(ball, (RADIUS * Math.PI) / 2, RADIUS);
    expectNear(top.clone().applyQuaternion(quarterTurn), [1, 0, 0]);

    const oneTile = rollRotation(ball, 1, RADIUS);
    const angle = 1 / RADIUS;
    expectNear(top.clone().applyQuaternion(oneTile), [
      Math.sin(angle),
      Math.cos(angle),
      0,
    ]);
  });
});

describe("frameAt", () => {
  const s = Math.SQRT1_2;

  it("should turn the ball's frame from the old to the new up and forward", () => {
    const before: Ball = { pos: [0, 0, 0], up: "+y", forward: "+x" };
    const afterEdge: Ball = { pos: [0, 0, 0], up: "+x", forward: "-y" };

    const start = frameAt(before, afterEdge, 0);
    expectNear(start.up, [0, 1, 0]);
    expectNear(start.forward, [1, 0, 0]);

    const halfway = frameAt(before, afterEdge, 0.5);
    expectNear(halfway.up, [s, s, 0]);
    expectNear(halfway.forward, [s, -s, 0]);

    const end = frameAt(before, afterEdge, 1);
    expectNear(end.up, [1, 0, 0]);
    expectNear(end.forward, [0, -1, 0]);
  });

  it("should turn forward around up during a turn", () => {
    const before: Ball = { pos: [0, 0, 0], up: "+y", forward: "+x" };
    const afterLeft: Ball = { pos: [0, 0, 0], up: "+y", forward: "-z" };

    const halfway = frameAt(before, afterLeft, 0.5);

    expectNear(halfway.up, [0, 1, 0]);
    expectNear(halfway.forward, [s, 0, -s]);
  });
});

describe("jumpPath", () => {
  const onFloor: Ball = { pos: [0, 0, 0], up: "+y", forward: "+x" };
  const HEIGHT = 1;

  it("should arc up and come down two tiles ahead when landing", () => {
    const landed: Ball = { ...onFloor, pos: [2, 0, 0] };
    const path = jumpPath(onFloor, landed, "land", RADIUS, HEIGHT);

    expectNear(path.centerAt(0), [0, 0.9, 0]);
    expectNear(path.centerAt(1), [2, 0.9, 0]);
  });

  it("should reach the jump height halfway", () => {
    const landed: Ball = { ...onFloor, pos: [2, 0, 0] };
    const path = jumpPath(onFloor, landed, "land", RADIUS, HEIGHT);

    expectNear(path.centerAt(0.5), [1, 0.9 + HEIGHT, 0]);
  });

  it.each([
    {
      surface: "wall",
      kind: "wall",
      to: { pos: [1, 2, 0], up: "-x", forward: "+y" },
      end: [0.1, 2, 0],
    },
    {
      surface: "ceiling",
      kind: "ceiling",
      to: { pos: [1, 2, 0], up: "-y", forward: "+x" },
      end: [1, 1.1, 0],
    },
  ] as const)(
    "should end where the ball attaches to a $surface",
    ({ kind, to, end }) => {
      const path = jumpPath(onFloor, to, kind, RADIUS, HEIGHT);

      expectNear(path.centerAt(0), [0, 0.9, 0]);
      expectNear(path.centerAt(1), end);
    },
  );

  it("should not rise into the ceiling it attaches to", () => {
    const underCeiling: Ball = { pos: [1, 2, 0], up: "-y", forward: "+x" };
    const path = jumpPath(onFloor, underCeiling, "ceiling", RADIUS, HEIGHT);

    for (let t = 0; t <= 1; t += 0.05) {
      expect(path.centerAt(t).y).toBeLessThanOrEqual(1.1 + 1e-9);
    }
  });

  it("should keep falling below the start height when there is nothing to land on", () => {
    // When falling, the ball has no new place, so `to` is where it started.
    const path = jumpPath(onFloor, onFloor, "fall", RADIUS, HEIGHT);

    // The same arc as a landing two tiles ahead...
    expectNear(path.centerAt(0.5), [1, 0.9 + HEIGHT, 0]);
    expectNear(path.centerAt(1), [2, 0.9, 0]);
    // ...that carries on down and forward past where it would have landed.
    const later = path.centerAt(1.5);
    expect(later.y).toBeLessThan(0.9);
    expect(later.x).toBeGreaterThan(2);
  });

  it("should start the arc where the ball is and end where the rules say", () => {
    // A late jump: the ball is already 0.3 past the middle of the tile it jumps from.
    const where = new THREE.Vector3(0.3, 0.9, 0);
    const landed: Ball = { ...onFloor, pos: [2, 0, 0] };

    const land = jumpPath(onFloor, landed, "land", RADIUS, HEIGHT, where);
    expectNear(land.centerAt(0), [0.3, 0.9, 0]);
    expectNear(land.centerAt(1), [2, 0.9, 0]);

    // A fall still heads for two tiles ahead of the tile it jumps from.
    const fall = jumpPath(onFloor, onFloor, "fall", RADIUS, HEIGHT, where);
    expectNear(fall.centerAt(0), [0.3, 0.9, 0]);
    expectNear(fall.centerAt(1), [2, 0.9, 0]);
  });
});
