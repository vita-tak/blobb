import { describe, expect, it } from "vitest";
import { vectorOf, type Vec3 } from "@/game/core/direction";
import type { Ball } from "@/game/core/step";
import {
  ballCenter,
  cameraPose,
  clearCameraPose,
  damp,
  followStep,
} from "@/game/render/placement";
import { isClear } from "@/game/render/lineOfSight";
import { testLevelBlocks } from "./helpers";

const CAMERA = {
  cameraDistance: 4,
  cameraHeight: 3,
  cameraLookAhead: 1,
  lookSideways: 90,
  lookUpElevation: 80,
  lookDownElevation: 10,
  lookDownAhead: 2,
  sightMargin: 0.25,
};

function distanceBetween(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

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

describe("cameraPose when looking around", () => {
  const ball = { pos: [2, 0, 1], up: "+y", forward: "+x" } as const;
  const center: Vec3 = [2, 0.9, 1];

  it.each([
    { side: "left", sideways: 1, position: [2, 3.9, 5], target: [2, 0.9, 0] },
    {
      side: "right",
      sideways: -1,
      position: [2, 3.9, -3],
      target: [2, 0.9, 2],
    },
  ] as const)(
    "should orbit the camera around the ball's up when looking $side",
    ({ sideways, position, target }) => {
      const pose = cameraPose(frameOf(ball), center, CAMERA, {
        sideways,
        vertical: 0,
      });

      expectNear(pose.position, position);
      expectNear(pose.target, target);
    },
  );

  it("should move the camera towards straight above when looking up", () => {
    const pose = cameraPose(frameOf(ball), center, CAMERA, {
      sideways: 0,
      vertical: 1,
    });

    // Same distance as before (5), now at 80 degrees above the floor, still behind.
    const elevation = (80 * Math.PI) / 180;
    expectNear(pose.position, [
      2 - 5 * Math.cos(elevation),
      0.9 + 5 * Math.sin(elevation),
      1,
    ]);
  });

  it("should move the camera lower and look further ahead when looking down", () => {
    const pose = cameraPose(frameOf(ball), center, CAMERA, {
      sideways: 0,
      vertical: -1,
    });

    const elevation = (10 * Math.PI) / 180;
    expectNear(pose.position, [
      2 - 5 * Math.cos(elevation),
      0.9 + 5 * Math.sin(elevation),
      1,
    ]);
    // 1 tile ahead as usual, plus 2 more.
    expectNear(pose.target, [5, 0.9, 1]);
  });
});

describe("clearCameraPose", () => {
  const blocks = testLevelBlocks();
  const ahead = { sideways: 0, vertical: 0 };

  it("should leave the camera alone when the view is clear", () => {
    const ball: Ball = { pos: [2, 0, 1], up: "+y", forward: "+x" };
    const center: Vec3 = [2, 0.9, 1];

    expect(
      clearCameraPose(frameOf(ball), center, CAMERA, ahead, blocks),
    ).toEqual(cameraPose(frameOf(ball), center, CAMERA, ahead));
  });

  it("should lift the camera until the view is clear", () => {
    // The start of the test level, where the overhang hides the ball.
    const ball: Ball = { pos: [0, 0, 1], up: "+y", forward: "+x" };
    const center: Vec3 = [0, 0.9, 1];

    const pose = clearCameraPose(frameOf(ball), center, CAMERA, ahead, blocks);

    expect(isClear(blocks, pose.position, center, CAMERA.sightMargin)).toBe(
      true,
    );
    // Higher than usual, at the same distance from the ball.
    expect(pose.position[1]).toBeGreaterThan(3.9);
    expect(distanceBetween(pose.position, center)).toBeCloseTo(5);
  });

  it("should also move closer when lifting is not enough", () => {
    // After the inner corner in the middle row of the wall: lifted all the way, the
    // overhang at the far end of the floor is still in line with the ball.
    const ball: Ball = { pos: [4, 1, 1], up: "-x", forward: "+y" };
    const center: Vec3 = [3.1, 1, 1];

    const pose = clearCameraPose(frameOf(ball), center, CAMERA, ahead, blocks);

    expect(isClear(blocks, pose.position, center, CAMERA.sightMargin)).toBe(
      true,
    );
    expect(distanceBetween(pose.position, center)).toBeLessThan(5);
  });
});

describe("clearCameraPose in the test level", () => {
  const blocks = testLevelBlocks();
  const ahead = { sideways: 0, vertical: 0 };

  // Distance from the ball and the angle above the ball's floor, measured along its up.
  function distanceAndAngle(ball: Ball) {
    const frame = frameOf(ball);
    const center = ballCenter(ball, 0.4);
    const pose = clearCameraPose(frame, center, CAMERA, ahead, blocks);
    const offset = pose.position.map((v, i) => v - center[i]);
    const above = offset.reduce((sum, v, i) => sum + v * frame.up[i], 0);
    const behind = -offset.reduce((sum, v, i) => sum + v * frame.forward[i], 0);
    return {
      distance: Math.hypot(...offset),
      angle: (Math.atan2(above, behind) * 180) / Math.PI,
      behind,
      clear: isClear(blocks, pose.position, center, CAMERA.sightMargin),
    };
  }

  it.each([
    {
      view: "start",
      ball: { pos: [0, 0, 1], up: "+y", forward: "+x" },
      distance: 5,
      angle: 76.9,
    },
    {
      view: "inner corner",
      ball: { pos: [4, 1, 1], up: "-x", forward: "+y" },
      distance: 2.75,
      angle: 85,
    },
    {
      view: "overhang",
      ball: { pos: [-1, 1, 1], up: "+x", forward: "+y" },
      distance: 2.75,
      angle: 85,
    },
  ] as const)(
    "should keep the $view view approved in M4",
    ({ ball, distance, angle }) => {
      const view = distanceAndAngle(ball);

      expect(view.clear).toBe(true);
      expect(view.distance).toBeCloseTo(distance, 2);
      expect(view.angle).toBeCloseTo(angle, 1);
    },
  );

  it.each([
    { tile: "first", ball: { pos: [2, 2, 3], up: "-y", forward: "+z" } },
    { tile: "second", ball: { pos: [2, 2, 4], up: "-y", forward: "+z" } },
  ] as const)(
    "should lower the camera and keep it behind the ball in a corridor one tile high ($tile ceiling tile)",
    ({ ball }) => {
      const view = distanceAndAngle(ball);

      expect(view.clear).toBe(true);
      // Still the usual distance behind, looking along the corridor at a shallow angle.
      expect(view.behind).toBeCloseTo(4);
      expect(view.angle).toBeLessThan(10);
    },
  );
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

describe("followStep", () => {
  it("should follow like damping when slower than the speed cap", () => {
    const next = followStep([0, 0, 0], [10, 0, 0], 5, 100, 0.1);

    expectNear(next, [damp(0, 10, 5, 0.1), 0, 0]);
  });

  it("should never move faster than the speed cap, still heading straight for the wanted place", () => {
    // A damped step would cover most of the 50 units; the cap allows 20 per second.
    const next = followStep([0, 0, 0], [30, 40, 0], 8, 20, 0.1);

    expectNear(next, [1.2, 1.6, 0]);
  });

  it("should allow the speed cap on top of the ball's own speed", () => {
    // The ball moves 30 tiles/s, so the camera may move 20 + 30 = 50 tiles/s.
    const next = followStep([0, 0, 0], [300, 400, 0], 8, 20, 0.1, 30);

    expectNear(next, [3, 4, 0]);
  });
});
