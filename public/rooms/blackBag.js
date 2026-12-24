import * as THREE from 'three';

// Filled plastic bag, with its base at y=0 and grip at y=.40.
// All instances share geometry and material.
const plastic = new THREE.MeshStandardMaterial({
  color: '#202025',
  roughness: .32,
  metalness: 0,
});
const bodyGeometry = new THREE.SphereGeometry(1, 24, 14);
const positions = bodyGeometry.attributes.position;
for (let i = 0; i < positions.count; i++) {
  const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
  const angle = Math.atan2(z, x);
  const t = (y + 1) / 2;
  const folds = 1 + .1 * Math.sin(angle * 7 + t * 5) + .045 * Math.cos(angle * 11 - t * 8);
  const fullness = 1.17 - .47 * t;
  positions.setXYZ(i,
    x * .168 * fullness * folds,
    .29 * Math.pow(t, .82),
    z * .105 * fullness * folds);
}
bodyGeometry.computeVertexNormals();

// Each handle is a broad, flattened strip with an open grip.
const handle = new THREE.Shape();
handle.moveTo(-.105, .215);
handle.bezierCurveTo(-.09, .28, -.075, .405, -.025, .405);
handle.bezierCurveTo(.035, .418, .067, .378, .106, .242);
handle.lineTo(.075, .221);
handle.bezierCurveTo(.044, .34, .02, .379, -.024, .371);
handle.bezierCurveTo(-.053, .365, -.06, .277, -.071, .215);
handle.closePath();
const handleGeometry = new THREE.ExtrudeGeometry(handle, {
  depth: .004, bevelEnabled: false, curveSegments: 10,
});

export function makeBlackBag() {
  const bag = new THREE.Group();
  bag.name = 'Kresek hitam';
  bag.add(new THREE.Mesh(bodyGeometry, plastic));
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(handleGeometry, plastic);
    grip.position.z = side * .035;
    grip.rotation.x = side * .09;
    bag.add(grip);
  }
  return bag;
}
