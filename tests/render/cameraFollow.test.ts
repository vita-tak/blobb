import { describe, expect, it } from "vitest";
import { createBlockSet } from "@/game/core/blocks";
import type { Vec3 } from "@/game/core/direction";
import { createControls } from "@/game/input/controls";
import { clearCameraPose, followStep } from "@/game/render/placement";
import { createPlayer } from "@/game/render/player";
import { DEFAULT_TUNING } from "@/game/render/tuning";

const FRAME = 1 / 60;
const distance = (a: Vec3, b: Vec3) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Holds W along a straight floor and follows the ball with the camera the way the renderer
 * does each frame. Returns where the camera was in every frame.
 */
function cameraPath(
  tuning: typeof DEFAULT_TUNING,
  tiles: number,
  seconds: number,
) {
  const blocks: Vec3[] = Array.from({ length: tiles }, (_, x) => [x, 0, 0]);
  const controls = createControls(tuning);
  const player = createPlayer(
    {
      ball: { pos: [0, 0, 0], up: "+y", forward: "+x" },
      blocks: createBlockSet(blocks),
    },
    controls,
    tuning,
    0.4,
  );
  const look = { sideways: 0, vertical: 0 };
  let camera: Vec3 | undefined;
  let lastCenter: Vec3 | undefined;
  const path: Vec3[] = [];

  controls.press("forward", 0);
  for (let time = FRAME; time <= seconds; time += FRAME) {
    player.update(FRAME, time);
    const view = player.view();
    const center: Vec3 = [view.center.x, view.center.y, view.center.z];
    const frame = {
      up: [view.frame.up.x, view.frame.up.y, view.frame.up.z] as Vec3,
      forward: [
        view.frame.forward.x,
        view.frame.forward.y,
        view.frame.forward.z,
      ] as Vec3,
    };
    const desired = clearCameraPose(
      frame,
      center,
      tuning,
      look,
      player.state.blocks,
    ).position;
    const ballSpeed = lastCenter ? distance(center, lastCenter) / FRAME : 0;
    camera = camera
      ? followStep(
          camera,
          desired,
          tuning.cameraFollow,
          tuning.cameraMaxSpeed,
          FRAME,
          ballSpeed,
        )
      : desired;
    lastCenter = center;
    path.push(camera);
  }
  return path;
}

describe("camera following", () => {
  it("should not lose the ball on a long floor at the highest top speed", () => {
    const fastest = {
      ...DEFAULT_TUNING,
      topSpeed: 30,
      acceleration: 500,
      braking: 500,
    };

    // Two seconds at up to 30 tiles/s along 80 tiles, with and without a speed cap. The
    // camera always lags a little because it is damped; the cap must hardly add to that.
    const capped = cameraPath(fastest, 80, 2);
    const uncapped = cameraPath(
      { ...fastest, cameraMaxSpeed: Infinity },
      80,
      2,
    );
    const extraLag = Math.max(
      ...capped.map((p, i) => distance(p, uncapped[i])),
    );

    expect(extraLag).toBeLessThan(0.5);
  });
});
