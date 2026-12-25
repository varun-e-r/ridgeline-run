// The coloured line on the road ahead: green to go, amber to lift off, red to brake.
import * as THREE from 'three';
import { safeSpeeds } from '../gameplay/assist.js';

const LENGTH = 130, // metres
  HALF = 0.2;
const GO = [0.2, 0.95, 0.45],
  LIFT = [1, 0.7, 0.1],
  STOP = [1, 0.16, 0.1];

export function createDriveLine(scene, track, curv, line) {
  const every = Math.max(1, Math.round(2.4 / track.spacing)),
    n = Math.round(LENGTH / track.spacing / every),
    at = new Float32Array(n * 2 * 3),
    colour = new Float32Array(n * 2 * 4),
    safe = new Float32Array(n * every),
    index = [];
  for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colour, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  return {
    mesh,
    hide() {
      mesh.visible = false;
    },
    // idx: where the car is. speed: m/s. grip: m/s² it can corner with.
    update(idx, speed, grip) {
      const N = track.N;
      mesh.visible = true;
      safeSpeeds(curv, track.spacing, idx, n * every, grip, 8, safe);
      const first = Math.ceil(idx / every) + Math.ceil(5 / track.spacing / every);
      for (let k = 0; k < n; k++) {
        const i = ((first + k) * every) % N,
          a = (i - 1 + N) % N,
          b = (i + 1) % N;
        let dx = track.px[b] - track.px[a],
          dz = track.pz[b] - track.pz[a];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const ahead = ((i - idx + N) % N) * track.spacing,
          v = safe[Math.min(n * every - 1, Math.round(ahead / track.spacing))];
        const c = speed > v * 1.06 ? STOP : speed > v * 0.95 ? LIFT : GO;
        const seen = Math.min(1, k / 3, (n - 1 - k) / 12) * 0.62;
        for (const side of [0, 1]) {
          const lat = line[i] + (side ? HALF : -HALF),
            x = track.px[i] - dz * lat,
            z = track.pz[i] + dx * lat,
            p = (k * 2 + side) * 3,
            q = (k * 2 + side) * 4;
          at[p] = x;
          at[p + 1] = track.groundHeight(x, z, i) + 0.04;
          at[p + 2] = z;
          colour.set(c, q);
          colour[q + 3] = seen;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
  };
}
