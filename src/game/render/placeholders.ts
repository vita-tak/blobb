import * as THREE from "three";

// The temporary look, kept apart from the rendering logic so that it can move into
// themes (M9) and balls (M10).

export const BALL_RADIUS = 0.4;

export type Placeholders = {
  background: THREE.Color;
  createBlock(): THREE.Object3D;
  createBall(): THREE.Object3D;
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

  const ballGeometry = new THREE.SphereGeometry(BALL_RADIUS, 32, 16);
  const ballMaterial = new THREE.MeshStandardMaterial({
    color: 0x7fe7ff,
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
    dispose() {
      for (const resource of [
        blockGeometry,
        blockMaterial,
        edgeGeometry,
        edgeMaterial,
        ballGeometry,
        ballMaterial,
      ]) {
        resource.dispose();
      }
    },
  };
}
