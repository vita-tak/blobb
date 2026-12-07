import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { vectorOf, type Vec3 } from "@/game/core/direction";
import type { Ball } from "@/game/core/step";
import { createGameState, parseLevel } from "@/game/levels/level";
import { isClear } from "@/game/render/lineOfSight";
import { BALL_RADIUS, KEY_HOVER } from "@/game/render/placeholders";
import { ballCenter, clearCameraPose } from "@/game/render/placement";
import { DEFAULT_TUNING } from "@/game/render/tuning";

const file = fileURLToPath(
  new URL("../../content/worlds/twilight/levels/test.json", import.meta.url),
);
const level = parseLevel(JSON.parse(readFileSync(file, "utf8")), file);
const { blocks } = createGameState(level);

// Half the camera's 60 degree field of view, a little less so the key is not at the very edge.
const IN_VIEW_DEGREES = 28;

/** Whether the centre of a key is in front of the resting camera with no block in the way. */
function seesKey(ball: Ball, keyIndex: number): boolean {
  const key = level.items[keyIndex];
  const normal = vectorOf(key.face);
  const out = (i: number) => key.pos[i] + normal[i] * (0.5 + KEY_HOVER);
  const keyCenter: Vec3 = [out(0), out(1), out(2)];
  const center = ballCenter(ball, BALL_RADIUS);
  const pose = clearCameraPose(
    { up: vectorOf(ball.up), forward: vectorOf(ball.forward) },
    center,
    DEFAULT_TUNING,
    { sideways: 0, vertical: 0 },
    blocks,
  );
  const toKey = keyCenter.map((v, i) => v - pose.position[i]);
  const view = pose.target.map((v, i) => v - pose.position[i]);
  const cos =
    toKey.reduce((sum, v, i) => sum + v * view[i], 0) /
    (Math.hypot(...toKey) * Math.hypot(...view));
  const inView = (Math.acos(cos) * 180) / Math.PI < IN_VIEW_DEGREES;
  return inView && isClear(blocks, pose.position, keyCenter, 0);
}

describe("the test level's key 3 on the side of the overhang", () => {
  it.each<[string, Ball]>([
    ["at the start", { pos: [0, 0, 1], up: "+y", forward: "+x" }],
    [
      "after turning towards the overhang",
      { pos: [0, 0, 1], up: "+y", forward: "-x" },
    ],
    [
      "on the overhang's front face",
      { pos: [-1, 1, 1], up: "+x", forward: "+y" },
    ],
  ])("should be in sight without the arrow keys %s", (_, ball) => {
    expect(seesKey(ball, 2)).toBe(true);
  });
});
