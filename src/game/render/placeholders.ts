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

export type Placeholders = {
  background: THREE.Color;
  createBlock(): THREE.Object3D;
  createBall(): THREE.Object3D;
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
    createBall() {
      return new THREE.Mesh(ballGeometry, ballMaterial);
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
