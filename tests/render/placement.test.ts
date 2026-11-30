import { describe, expect, it } from "vitest";
import type { Vec3 } from "@/game/core/direction";
import { ballCenter, cameraPose } from "@/game/render/placement";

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

    const pose = cameraPose(ball, [2, 0.9, 1]);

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
      expectNear(cameraPose(ball, center).position, expected);
    },
  );
});

describe("cameraPose orientation", () => {
  const ball = { pos: [4, 1, 1], up: "-x", forward: "+y" } as const;
  const center: Vec3 = [3.1, 1, 1];

  it("should use the ball's up as the camera's up", () => {
    expect(cameraPose(ball, center).up).toEqual([-1, 0, 0]);
  });

  it("should aim the camera slightly ahead of the ball", () => {
    expectNear(cameraPose(ball, center).target, [3.1, 2, 1]);
  });
});
