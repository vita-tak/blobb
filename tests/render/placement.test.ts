import { describe, expect, it } from "vitest";
import { vectorOf, type Vec3 } from "@/game/core/direction";
import type { Ball } from "@/game/core/step";
import { ballCenter, cameraPose, damp } from "@/game/render/placement";

const CAMERA = { cameraDistance: 4, cameraHeight: 3, cameraLookAhead: 1 };

function frameOf(ball: Ball) {
  return { up: vectorOf(ball.up), forward: vectorOf(ball.forward) };
}

function expectNear(actual: Vec3, expected: Vec3) {
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]));
}

describe("ballCenter", () => {
  it("should place the ball on top of its block when up is +y", () => {
    const center = ballCenter({ pos: [2, 0, 1], up: "+y", forward: "+x" }, 0.4);

    expect(center).toEqual([2, 0.9, 1]);
  });

  it.each([
    { up: "-y", forward: "+x", expected: [2, -0.9, 1] },
    { up: "+x", forward: "+z", expected: [2.9, 0, 1] },
  ] as const)(
    "should place the ball on the face its up points to (up $up)",
    ({ up, forward, expected }) => {
      expect(ballCenter({ pos: [2, 0, 1], up, forward }, 0.4)).toEqual(
        expected,
      );
    },
  );
});

describe("cameraPose", () => {
  it("should place the camera behind and above the ball", () => {
    const ball = { pos: [2, 0, 1], up: "+y", forward: "+x" } as const;

    const pose = cameraPose(frameOf(ball), [2, 0.9, 1], CAMERA);

    expectNear(pose.position, [-2, 3.9, 1]);
  });

  it.each([
    {
      // The inner corner in the test level. The camera ends up below the floor here,
      // a known problem to solve in M4.
      surface: "wall",
      ball: { pos: [4, 1, 1], up: "-x", forward: "+y" },
      center: [3.1, 1, 1],
      expected: [0.1, -3, 1],
    },
    {
      surface: "ceiling",
      ball: { pos: [0, 0, 0], up: "-y", forward: "+x" },
      center: [0, -0.9, 0],
      expected: [-4, -3.9, 0],
    },
  ] as const)(
    "should place the camera behind and above the ball on a $surface",
    ({ ball, center, expected }) => {
      expectNear(cameraPose(frameOf(ball), center, CAMERA).position, expected);
    },
  );
});

describe("cameraPose orientation", () => {
  const ball = { pos: [4, 1, 1], up: "-x", forward: "+y" } as const;
  const center: Vec3 = [3.1, 1, 1];

  it("should use the ball's up as the camera's up", () => {
    expect(cameraPose(frameOf(ball), center, CAMERA).up).toEqual([-1, 0, 0]);
  });

  it("should aim the camera slightly ahead of the ball", () => {
    expectNear(cameraPose(frameOf(ball), center, CAMERA).target, [3.1, 2, 1]);
  });
});

describe("damp", () => {
  it("should move part of the way to the target each frame", () => {
    const value = damp(0, 10, 5, 0.1);

    expect(value).toBeGreaterThan(0);
    expect(value).toBeLessThan(10);
  });

  it("should give the same result for one long frame as for two short ones", () => {
    const oneFrame = damp(0, 10, 5, 0.1);
    const twoFrames = damp(damp(0, 10, 5, 0.05), 10, 5, 0.05);

    expect(twoFrames).toBeCloseTo(oneFrame, 10);
  });

  it("should never overshoot the target", () => {
    for (const dt of [0.01, 0.1, 1, 10]) {
      const value = damp(0, 10, 20, dt);
      expect(value).toBeLessThanOrEqual(10);
      expect(value).toBeGreaterThan(0);
    }
  });
});
