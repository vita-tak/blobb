import * as THREE from "three";
import type { BlockSet } from "@/game/core/blocks";
import { vectorOf, type Vec3 } from "@/game/core/direction";
import { sameFace, type Face } from "@/game/core/items";
import {
  clearCameraPose,
  damp,
  followFactor,
  followStep,
  type Look,
} from "./placement";
import { createPlaceholders } from "./placeholders";
import type { View } from "./player";
import type { Tuning } from "./tuning";

/**
 * What the game says each frame: where the ball is, where the player looks, the blocks, and
 * the keys and exit as the ball has reached them so far.
 */
export type Frame = View & {
  look: Look;
  blocks: BlockSet;
  keysLeft: readonly Face[];
  exitOpen: boolean;
};

/** What the level contains, drawn once when the renderer starts. */
export type Scenery = {
  blocks: readonly Vec3[];
  keys: readonly Face[];
  exit: Face;
};

export type Renderer = {
  dispose(): void;
};

// A long pause, such as a hidden tab, is played as one short frame instead of a jump.
const MAX_FRAME_SECONDS = 0.1;
// Radians per second; slow, so the keys catch the eye without distracting.
const KEY_SPIN_SPEED = 1.2;

/**
 * Draws the level into `container` every frame. `nextFrame` moves the game on by `dt`
 * seconds and says where the ball is; the camera follows it smoothly.
 */
export function createRenderer(
  container: HTMLElement,
  scenery: Scenery,
  tuning: Tuning,
  nextFrame: (dt: number, time: number) => Frame,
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

  for (const position of scenery.blocks) {
    const block = placeholders.createBlock();
    block.position.set(...position);
    scene.add(block);
  }
  const keys = scenery.keys.map((face) => {
    const key = placeholders.createKey();
    placeOnFace(key.object, face);
    scene.add(key.object);
    return { face, ...key };
  });
  const exit = placeholders.createExit();
  placeOnFace(exit.object, scenery.exit);
  scene.add(exit.object);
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
  const lastCenter = new THREE.Vector3();
  // The look glides towards where the arrow keys point.
  const look: Look = { sideways: 0, vertical: 0 };

  renderer.setAnimationLoop((timestamp: number) => {
    const time = timestamp / 1000;
    const dt = Math.min(time - (lastTime ?? time), MAX_FRAME_SECONDS);

    const frame = nextFrame(dt, time);
    ball.position.copy(frame.center);
    ball.quaternion.copy(frame.orientation);
    for (const key of keys) {
      key.object.visible = frame.keysLeft.some((left) =>
        sameFace(left, key.face),
      );
      key.spin(time * KEY_SPIN_SPEED);
    }
    exit.setOpen(frame.exitOpen);

    look.sideways = damp(
      look.sideways,
      frame.look.sideways,
      tuning.lookFollow,
      dt,
    );
    look.vertical = damp(
      look.vertical,
      frame.look.vertical,
      tuning.lookFollow,
      dt,
    );
    const ballFrame = {
      up: toVec3(frame.frame.up),
      forward: toVec3(frame.frame.forward),
    };
    const center = toVec3(frame.center);
    // Lifted over the ball, or moved closer, whenever a block would hide it.
    const pose = clearCameraPose(ballFrame, center, tuning, look, frame.blocks);
    // While the ball falls the camera stays where it is and watches it go.
    desiredPosition.copy(
      frame.falling ? camera.position : new THREE.Vector3(...pose.position),
    );
    desiredRotation.setFromRotationMatrix(
      lookAt.lookAt(
        desiredPosition,
        frame.falling ? frame.center : new THREE.Vector3(...pose.target),
        new THREE.Vector3(...pose.up),
      ),
    );
    // On a restart the camera jumps straight to the start view, so the restart is quick and clear.
    if (lastTime === undefined || frame.restarted) {
      camera.position.copy(desiredPosition);
      camera.quaternion.copy(desiredRotation);
    } else {
      camera.position.set(
        ...followStep(
          toVec3(camera.position),
          toVec3(desiredPosition),
          tuning.cameraFollow,
          tuning.cameraMaxSpeed,
          dt,
          // How fast the ball itself moves, so the speed cap never leaves it behind.
          dt > 0 ? frame.center.distanceTo(lastCenter) / dt : 0,
        ),
      );
      camera.quaternion.slerp(
        desiredRotation,
        followFactor(tuning.cameraFollow, dt),
      );
    }
    lastTime = time;
    lastCenter.copy(frame.center);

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

const LOCAL_UP = new THREE.Vector3(0, 1, 0);

/** Puts an object built around local +y on the middle of a block face, turned to face out. */
function placeOnFace(object: THREE.Object3D, { pos, face }: Face) {
  const normal = new THREE.Vector3(...vectorOf(face));
  object.position.set(...pos).addScaledVector(normal, 0.5);
  object.quaternion.setFromUnitVectors(LOCAL_UP, normal);
}

function toVec3({ x, y, z }: THREE.Vector3): Vec3 {
  return [x, y, z];
}
