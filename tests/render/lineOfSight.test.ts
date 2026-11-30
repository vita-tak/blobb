import { describe, expect, it } from "vitest";
import type { Vec3 } from "@/game/core/direction";
import { isClear } from "@/game/render/lineOfSight";
import { testLevelBlocks } from "./helpers";

const MARGIN = 0.25;

describe("isClear", () => {
  const blocks = testLevelBlocks();

  it("should see the ball over open floor", () => {
    // The ball on [2, 0, 1] with the camera behind and above it.
    expect(isClear(blocks, [-2, 3.9, 1], [2, 0.9, 1], MARGIN)).toBe(true);
  });

  it("should be blocked by a block between the camera and the ball", () => {
    // After the inner corner (start, W W W W) the camera ends up below the floor.
    expect(isClear(blocks, [0.1, -3, 1], [3.1, 1, 1], MARGIN)).toBe(false);
  });

  it("should count a near miss as blocked", () => {
    // Seen from a little higher than the start view, the line to the ball's centre passes
    // about 0.06 above the overhang's top edge, so the overhang still hides part of the ball.
    const camera: Vec3 = [-4, 6.5, 1];
    const ball: Vec3 = [0, 0.9, 1];

    expect(isClear(blocks, camera, ball, 0)).toBe(true);
    expect(isClear(blocks, camera, ball, MARGIN)).toBe(false);
  });
});
