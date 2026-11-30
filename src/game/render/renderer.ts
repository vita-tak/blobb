import * as THREE from "three";
import type { Vec3 } from "@/game/core/direction";
import { cameraPose, followFactor } from "./placement";
import { createPlaceholders } from "./placeholders";
import type { View } from "./player";
import type { Tuning } from "./tuning";

export type Renderer = {
  dispose(): void;
};

// A long pause, such as a hidden tab, is played as one short frame instead of a jump.
const MAX_FRAME_SECONDS = 0.1;

/**
 * Draws the level into `container` every frame. `nextView` moves the game on by `dt`
 * seconds and says where the ball is; the camera follows it smoothly.
 */
export function createRenderer(
  container: HTMLElement,
  blockPositions: readonly Vec3[],
  tuning: Tuning,
  nextView: (dt: number, time: number) => View,
): Renderer {
  const placeholders = createPlaceholders();
  const scene = new THREE.Scene();
  scene.background = placeholders.background;

  // The ball can be on any face, so light comes from all around: the hemisphere light
  // tells faces apart by orientation and the directional light adds contrast.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8c86b0, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, 5, 2);
  scene.add(sun);

  for (const [x, y, z] of blockPositions) {
    const block = placeholders.createBlock();
    block.position.set(x, y, z);
    scene.add(block);
  }
  const ball = placeholders.createBall();
  scene.add(ball);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  const desiredPosition = new THREE.Vector3();
  const desiredRotation = new THREE.Quaternion();
  const lookAt = new THREE.Matrix4();
  let lastTime: number | undefined;

  renderer.setAnimationLoop((timestamp: number) => {
    const time = timestamp / 1000;
    const dt = Math.min(time - (lastTime ?? time), MAX_FRAME_SECONDS);

    const view = nextView(dt, time);
    ball.position.copy(view.center);
    ball.quaternion.copy(view.orientation);

    const pose = cameraPose(
      { up: toVec3(view.frame.up), forward: toVec3(view.frame.forward) },
      toVec3(view.center),
      tuning,
    );
    desiredPosition.set(...pose.position);
    desiredRotation.setFromRotationMatrix(
      lookAt.lookAt(
        desiredPosition,
        new THREE.Vector3(...pose.target),
        new THREE.Vector3(...pose.up),
      ),
    );
    if (lastTime === undefined) {
      camera.position.copy(desiredPosition);
      camera.quaternion.copy(desiredRotation);
    } else {
      const share = followFactor(tuning.cameraFollow, dt);
      camera.position.lerp(desiredPosition, share);
      camera.quaternion.slerp(desiredRotation, share);
    }
    lastTime = time;

    renderer.render(scene, camera);
  });

  const resizeObserver = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = container;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  });
  resizeObserver.observe(container);

  return {
    dispose() {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      placeholders.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

function toVec3({ x, y, z }: THREE.Vector3): Vec3 {
  return [x, y, z];
}
