// Speed humps ("speed breakers"), where the map has them: a low hump of tarmac across the road,
// painted in stripes. The car really goes over them: they are part of the ground height.
import * as THREE from 'three';
import { ROAD_HALF, REAL } from './track.js';

const H = 0.1,
  HALF = 1.7; // 10 cm high, 3.4 m from one foot to the other

export function buildBumps(track, info) {
  const group = new THREE.Group(),
    list = [];
  const api = {
    group,
    list,
    update() {
      return 0;
    },
  };
  if (!REAL?.bumps?.length) return api;
  const n = {};
  for (const [x, z] of REAL.bumps) {
    track.nearestExact(x, z, n);
    if (n.d > 7 || track.off?.(n.i)) continue; // not on this route's road
    if (list.some((b) => Math.hypot(b.x - n.x, b.z - n.z) < 12)) continue;
    list.push({ i: n.i, x: n.x, z: n.z, fx: n.fx, fz: n.fz });
  }
  if (!list.length) return api;
  // the hump is part of the ground: the car, and everything else, feels it
  track.addBed((x, z, h) => {
    for (const b of list) {
      const dx = x - b.x,
        dz = z - b.z;
      if (dx * dx + dz * dz > 49) continue;
      const lon = dx * b.fx + dz * b.fz,
        lat = Math.abs(dx * -b.fz + dz * b.fx);
      if (Math.abs(lon) >= HALF || lat > ROAD_HALF + 0.4) continue;
      const c = Math.cos((lon / HALF) * Math.PI * 0.5),
        side = Math.min(1, (ROAD_HALF + 0.4 - lat) / 0.6);
      return h + H * c * c * side;
    }
    return h;
  });
  // painted black and yellow, as most are
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d');
  for (let x = 0; x < 256; x += 32) {
    g.fillStyle = (x / 32) % 2 ? '#1c1c1c' : '#e8c21c';
    g.fillRect(x, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  for (const b of list) {
    const geo = new THREE.PlaneGeometry(ROAD_HALF * 2 + 0.6, HALF * 2, 12, 14);
    const pos = geo.attributes.position,
      lx = -b.fz,
      lz = b.fx;
    for (let k = 0; k < pos.count; k++) {
      const a = pos.getX(k),
        l = pos.getY(k);
      const x = b.x + lx * a + b.fx * l,
        z = b.z + lz * a + b.fz * l;
      pos.setXYZ(k, x, track.groundHeight(x, z, b.i) + 0.02, z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    group.add(m);
  }
  // returns the speed (m/s) the car hit a hump at, the moment it does
  let last = -1;
  api.update = (s) => {
    for (const [k, b] of list.entries()) {
      const dx = s.x - b.x,
        dz = s.z - b.z,
        lon = dx * b.fx + dz * b.fz;
      if (Math.abs(lon) < 1 && Math.abs(dx * -b.fz + dz * b.fx) < ROAD_HALF + 1) {
        if (last !== k) {
          last = k;
          return Math.abs(s.speed);
        }
        return 0;
      }
    }
    last = -1;
    return 0;
  };
  return api;
}
