import * as THREE from "three";
import type { Vec3 } from "@/game/core/direction";
import type { GameState } from "@/game/core/step";
import { ballCenter, cameraPose } from "./placement";
import { BALL_RADIUS, createPlaceholders } from "./placeholders";

export type Renderer = {
  render(state: GameState): void;
  dispose(): void;
};

/** Draws the level into `container` and redraws only when asked to or when the container resizes. */
export function createRenderer(
  container: HTMLElement,
  blockPositions: readonly Vec3[],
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

  let lastState: GameState | undefined;

  function render(state: GameState) {
    lastState = state;
    const center = ballCenter(state.ball, BALL_RADIUS);
    const pose = cameraPose(state.ball, center);

    ball.position.set(...center);
    camera.position.set(...pose.position);
    // The up vector must be set before lookAt, which uses it to orient the camera.
    camera.up.set(...pose.up);
    camera.lookAt(...pose.target);
    renderer.render(scene, camera);
  }

  const resizeObserver = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = container;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    if (lastState) render(lastState);
  });
  resizeObserver.observe(container);

  return {
    render,
    dispose() {
      resizeObserver.disconnect();
      placeholders.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
