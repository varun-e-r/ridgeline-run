// Rain: short streaks falling in a box that follows the camera.
import * as THREE from 'three';

export function createRain(scene) {
  const COUNT = 1800, BOX = 34, TALL = 18;
  const pos = new Float32Array(COUNT * 6);
  const drops = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT * 3; i += 3) {
    drops[i] = (Math.random() - 0.5) * BOX; drops[i + 1] = Math.random() * TALL; drops[i + 2] = (Math.random() - 0.5) * BOX;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#c9d6e4', transparent: true, opacity: 0.32, depthWrite: false, fog: false }));
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);
  return {
    set(on) { lines.visible = on; },
    // carX/carZ speed: the faster you go, the more the rain slants towards you
    update(dt, camera, vx = 0, vz = 0) {
      if (!lines.visible) return;
      const cx = camera.position.x, cy = camera.position.y - 5, cz = camera.position.z;
      const sx = -vx * 0.03, sz = -vz * 0.03;
      for (let i = 0, j = 0; i < COUNT * 3; i += 3, j += 6) {
        drops[i + 1] -= 24 * dt;
        if (drops[i + 1] < 0) { drops[i + 1] += TALL; drops[i] = (Math.random() - 0.5) * BOX; drops[i + 2] = (Math.random() - 0.5) * BOX; }
        const x = cx + drops[i], y = cy + drops[i + 1], z = cz + drops[i + 2];
        pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
        pos[j + 3] = x + sx; pos[j + 4] = y + 0.75; pos[j + 5] = z + sz;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
