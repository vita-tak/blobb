import * as THREE from "three";

// The temporary look, kept apart from the rendering logic so that it can move into
// themes (M9) and balls (M10).

export const BALL_RADIUS = 0.4;
/** How far a key's centre floats out from the face it sits on. */
export const KEY_HOVER = 0.3;

/** The exit, built lying on its face with the face's outward direction as local +y. */
export type ExitPlaceholder = {
  object: THREE.Object3D;
  setOpen(open: boolean): void;
};

/** A crumbling block. `setCracks` spreads its cracks, from 0 (as built) to 1 (about to fall). */
export type CrumblingPlaceholder = {
  object: THREE.Object3D;
  setCracks(amount: number): void;
  dispose(): void;
};

export type BallPlaceholder = {
  object: THREE.Object3D;
  /** Shows that the ball has hit spikes. */
  setHit(hit: boolean): void;
};

export type Placeholders = {
  background: THREE.Color;
  createBlock(): THREE.Object3D;
  createCrumblingBlock(): CrumblingPlaceholder;
  /** Spikes standing on their face, pointing out along local +y. */
  createSpikes(): THREE.Object3D;
  createBall(): BallPlaceholder;
  /** A key centred on its face, floating out along local +y. `spin` turns it about that axis. */
  createKey(): { object: THREE.Object3D; spin(angle: number): void };
  createExit(): ExitPlaceholder;
  dispose(): void;
};

export function createPlaceholders(): Placeholders {
  const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
  const blockMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9d2e9,
    roughness: 0.9,
  });
  // Dark edges show where one tile ends and the next begins.
  const edgeGeometry = new THREE.EdgesGeometry(blockGeometry);
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x2a2540 });

  // Warmer and darker than ordinary blocks, so a crumbling block stands out before it is touched.
  const crumblingMaterial = new THREE.MeshStandardMaterial({
    color: 0xc49a72,
    roughness: 1,
  });
  const crackGeometry = createCrackGeometry();
  const crackMaterial = new THREE.LineBasicMaterial({ color: 0x3b2314 });

  const spikeGeometry = new THREE.ConeGeometry(0.08, 0.32, 8);
  // Standing on the face: the cone's base at local y = 0.
  spikeGeometry.translate(0, 0.16, 0);
  const spikeMaterial = new THREE.MeshStandardMaterial({
    color: 0x7a1030,
    emissive: 0x3a0010,
    roughness: 0.35,
    metalness: 0.2,
  });

  const keyGeometry = new THREE.OctahedronGeometry(0.16);
  // Stretched along the face's outward axis, so it reads as a gem standing on the face.
  keyGeometry.scale(0.8, 1.3, 0.8);
  const keyMaterial = new THREE.MeshStandardMaterial({
    color: 0xffc94a,
    emissive: 0x6b4a00,
    metalness: 0.6,
    roughness: 0.3,
  });

  // A torus lies in its own XY plane, so it is turned to lie flat in XZ, around local +y.
  const exitGeometry = new THREE.TorusGeometry(0.34, 0.05, 12, 48);
  exitGeometry.rotateX(Math.PI / 2);
  // Closed and open must be told apart at a glance: matte grey versus glowing turquoise.
  const closedExitMaterial = new THREE.MeshStandardMaterial({
    color: 0x55536a,
    roughness: 0.9,
  });
  const openExitMaterial = new THREE.MeshStandardMaterial({
    color: 0x3ff2e0,
    emissive: 0x1fc8b8,
    emissiveIntensity: 1.2,
    roughness: 0.4,
  });

  const ballGeometry = createBeachBallGeometry();
  const ballMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.4,
  });

  return {
    background: new THREE.Color(0x1b1f3a),
    createBlock() {
      const block = new THREE.Mesh(blockGeometry, blockMaterial);
      const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
      // Slightly larger than the cube so the lines do not flicker against its faces.
      edges.scale.setScalar(1.002);
      block.add(edges);
      return block;
    },
    createCrumblingBlock() {
      const block = new THREE.Mesh(blockGeometry, crumblingMaterial);
      const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
      edges.scale.setScalar(1.002);
      block.add(edges);
      // Each block cracks at its own pace, so it needs its own draw range.
      const cracks = crackGeometry.clone();
      const crackLines = new THREE.LineSegments(cracks, crackMaterial);
      crackLines.scale.setScalar(1.003);
      block.add(crackLines);
      const segments = cracks.getAttribute("position").count / 2;
      return {
        object: block,
        setCracks(amount) {
          // Some cracks show from the start, so the block is recognised before it is touched.
          const shown = CRACKS_AT_START + (1 - CRACKS_AT_START) * amount;
          cracks.setDrawRange(0, Math.round(segments * shown) * 2);
        },
        dispose: () => cracks.dispose(),
      };
    },
    createSpikes() {
      const spikes = new THREE.Group();
      for (const [x, z] of SPIKE_SPOTS) {
        const spike = new THREE.Mesh(spikeGeometry, spikeMaterial);
        spike.position.set(x, 0, z);
        spikes.add(spike);
      }
      return spikes;
    },
    createBall() {
      const ball = new THREE.Mesh(ballGeometry, ballMaterial);
      return {
        object: ball,
        // The material's colour tints the vertex colours.
        setHit: (hit) => ballMaterial.color.set(hit ? HIT_TINT : 0xffffff),
      };
    },
    createKey() {
      const object = new THREE.Group();
      const gem = new THREE.Mesh(keyGeometry, keyMaterial);
      gem.position.y = KEY_HOVER;
      object.add(gem);
      return { object, spin: (angle) => gem.rotation.set(0, angle, 0) };
    },
    createExit() {
      const ring = new THREE.Mesh(exitGeometry, closedExitMaterial);
      // Just off the face, so the ring does not flicker against it.
      ring.position.y = 0.06;
      const object = new THREE.Group();
      object.add(ring);
      return {
        object,
        setOpen(open) {
          ring.material = open ? openExitMaterial : closedExitMaterial;
        },
      };
    },
    dispose() {
      for (const resource of [
        blockGeometry,
        blockMaterial,
        edgeGeometry,
        edgeMaterial,
        crumblingMaterial,
        crackGeometry,
        crackMaterial,
        spikeGeometry,
        spikeMaterial,
        keyGeometry,
        keyMaterial,
        exitGeometry,
        closedExitMaterial,
        openExitMaterial,
        ballGeometry,
        ballMaterial,
      ]) {
        resource.dispose();
      }
    },
  };
}

const HIT_TINT = 0xff4040;
const CRACKS_AT_START = 0.3;
// Where the spikes stand on their face, as x and z from its centre.
const SPIKE_SPOTS: [number, number][] = [
  [0, 0],
  [0.22, 0.22],
  [-0.22, 0.22],
  [0.22, -0.22],
  [-0.22, -0.22],
];

// Zigzag cracks on every face of a unit cube, as line segments. They are ordered step by step,
// so that drawing a growing share of them makes every crack grow at once.
function createCrackGeometry(): THREE.BufferGeometry {
  const CRACKS_PER_FACE = 3;
  const STEPS = 5;
  const STEP_LENGTH = 0.09;
  // A fixed pseudo-random sequence, so every crumbling block looks the same.
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const steps: number[][] = Array.from({ length: STEPS }, () => []);
  for (const normal of FACE_NORMALS) {
    // Two axes along the face.
    const u = new THREE.Vector3(normal.y, normal.z, normal.x);
    const v = new THREE.Vector3().crossVectors(normal, u);
    for (let c = 0; c < CRACKS_PER_FACE; c++) {
      let a = (random() - 0.5) * 0.6;
      let b = (random() - 0.5) * 0.6;
      let angle = random() * Math.PI * 2;
      for (let s = 0; s < STEPS; s++) {
        angle += (random() - 0.5) * 1.6;
        const nextA = clampToFace(a + Math.cos(angle) * STEP_LENGTH);
        const nextB = clampToFace(b + Math.sin(angle) * STEP_LENGTH);
        for (const [pa, pb] of [
          [a, b],
          [nextA, nextB],
        ]) {
          const point = normal
            .clone()
            .multiplyScalar(0.5)
            .addScaledVector(u, pa)
            .addScaledVector(v, pb);
          steps[s].push(point.x, point.y, point.z);
        }
        a = nextA;
        b = nextB;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(steps.flat(), 3),
  );
  return geometry;
}

const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

function clampToFace(value: number): number {
  return Math.min(Math.max(value, -0.45), 0.45);
}

// A plain sphere would not show that it rolls or turns, so the eight octants
// alternate between two colours, like a beach ball.
function createBeachBallGeometry(): THREE.BufferGeometry {
  const sphere = new THREE.SphereGeometry(BALL_RADIUS, 32, 16);
  // Unshared vertices let each triangle take a single colour, which keeps the borders crisp.
  const geometry = sphere.toNonIndexed();
  sphere.dispose();

  const light = new THREE.Color(0x7fe7ff);
  const dark = new THREE.Color(0x24607a);
  const positions = geometry.getAttribute("position");
  const colors: number[] = [];
  const centroid = new THREE.Vector3();
  for (let i = 0; i < positions.count; i += 3) {
    centroid
      .fromBufferAttribute(positions, i)
      .add(new THREE.Vector3().fromBufferAttribute(positions, i + 1))
      .add(new THREE.Vector3().fromBufferAttribute(positions, i + 2));
    const { r, g, b } = centroid.x * centroid.y * centroid.z > 0 ? light : dark;
    colors.push(r, g, b, r, g, b, r, g, b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
