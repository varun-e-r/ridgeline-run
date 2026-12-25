// The shapes of trees and plants: crowns of leafy clumps, boughs, and the kinds that need their own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from './scenery.js';

// The crown of a broadleaf tree or a bush: flat leaf clumps scattered through a few rounded
// lobes, each facing roughly outwards. Shaded as one rounded mass, darker inside and underneath.
export function crownGeometry(lobes, cards, size, seed) {
  const rnd = makeRng(seed);
  const pos = [],
    nor = [],
    uv = [],
    col = [],
    idx = [];
  const d = new THREE.Vector3(),
    u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    n = new THREE.Vector3(),
    t = new THREE.Vector3();
  let lowest = 1e9,
    highest = -1e9;
  for (const [, cy, , r] of lobes) {
    lowest = Math.min(lowest, cy - r);
    highest = Math.max(highest, cy + r);
  }
  for (let i = 0; i < cards; i++) {
    const [cx, cy, cz, r] = lobes[i % lobes.length];
    d.set(rnd() * 2 - 1, rnd() * 2 - 0.7, rnd() * 2 - 1).normalize(); // more of them on top than underneath
    const rr = 0.5 + 0.5 * Math.sqrt(rnd());
    const x = cx + d.x * r * rr,
      y = cy + d.y * r * rr * 0.9,
      z = cz + d.z * r * rr;
    // the clump faces outwards, tipped at random so no two line up
    n.copy(d)
      .add(t.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.1))
      .normalize();
    u.set(n.z, 0, -n.x);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(n, u);
    const h = size * (0.8 + rnd() * 0.45) * 0.5;
    const o = pos.length / 3;
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      pos.push(x + (u.x * a + v.x * b) * h, y + (u.y * a + v.y * b) * h, z + (u.z * a + v.z * b) * h);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    t.set(d.x * 0.8, d.y * 0.8 + 0.55, d.z * 0.8).normalize();
    const shade = (0.45 + 0.55 * rr) * (0.62 + 0.38 * ((y - lowest) / (highest - lowest)));
    for (let k = 0; k < 4; k++) {
      nor.push(t.x, t.y, t.z);
      col.push(shade, shade, shade);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

// A trunk that divides into a few boughs under the crown.
export function boughGeometry() {
  const parts = [new THREE.CylinderGeometry(0.13, 0.32, 6.6, 8).translate(0, 3.3, 0)];
  for (const [yaw, tilt, y, len] of [
    [0.4, 0.7, 4.0, 3.6],
    [2.5, 0.8, 4.7, 3.2],
    [4.4, 0.6, 5.2, 3.4],
    [5.6, 0.95, 3.5, 2.6],
  ]) {
    parts.push(
      new THREE.CylinderGeometry(0.04, 0.12, len, 6)
        .translate(0, len / 2, 0)
        .rotateZ(tilt)
        .rotateY(yaw)
        .translate(0, y, 0),
    );
  }
  return mergeGeometries(parts);
}

// ---------- crowns by kind: [x, y, z, radius] of each mass of leaves ----------
export const CROWNS = {
  round: [
    [0, 7.3, 0, 3.0],
    [1.7, 6.0, 0.9, 2.2],
    [-1.5, 6.3, 1.2, 2.1],
    [0.2, 5.9, -1.8, 2.2],
    [0, 9.0, 0.2, 1.9],
  ],
  // wide and flat-topped: rain trees and gulmohars
  umbrella: [
    [0, 7.6, 0, 2.3],
    ...[0, 1, 2, 3, 4, 5].map((k) => [Math.cos(k * 1.05) * 3.5, 6.7 + (k % 2) * 0.5, Math.sin(k * 1.05) * 3.5, 1.9]),
  ],
  // a tall narrow column: ashoka trees in India, poplars elsewhere
  column: [0, 1, 2, 3, 4, 5, 6].map((k) => [
    Math.sin(k * 2) * 0.15,
    1.7 + k * 1.35,
    Math.cos(k * 2) * 0.15,
    1.15 - k * 0.1,
  ]),
  // a bare trunk with the needles in clouds near the top: old pines
  pine: [
    [0, 11.2, 0, 1.6],
    [1.5, 9.9, 0.4, 1.35],
    [-1.4, 9.4, 0.8, 1.3],
    [0.3, 8.5, -1.5, 1.25],
    [-0.4, 10.4, -0.9, 1.2],
  ],
};

export function pineTrunk() {
  const parts = [new THREE.CylinderGeometry(0.1, 0.27, 10.8, 8).translate(0, 5.4, 0)];
  for (const [yaw, y, len] of [
    [-0.3, 8.9, 1.8],
    [2.6, 8.4, 1.8],
    [4.6, 7.5, 1.8],
    [1.2, 5.8, 0.9],
    [3.7, 4.6, 0.7],
  ])
    parts.push(
      new THREE.CylinderGeometry(0.025, 0.07, len, 5)
        .translate(0, len / 2, 0)
        .rotateZ(-1.1)
        .rotateY(yaw)
        .translate(0, y, 0),
    );
  return mergeGeometries(parts);
}

// ---------- the banana plant: long broad leaves that arch over and tear along their ribs ----------
export function bananaLeaf() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d'),
    rnd = makeRng(64);
  const edge = (x) => 72 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (x + 14) / 540))), 0.55);
  for (let x = 24; x < 506; x += 3) {
    const e = edge(x);
    for (const s of [-1, 1]) {
      if (Math.sin(x * 0.11 + s) > 0.93 || rnd() < 0.05) continue; // torn by the wind
      const l = 26 + rnd() * 12 + (s > 0 ? 7 : 0);
      g.strokeStyle = `hsl(${82 + rnd() * 14},${52 + rnd() * 12}%,${l}%)`;
      g.lineWidth = 3.6;
      g.beginPath();
      g.moveTo(x, 80);
      g.quadraticCurveTo(x + 6, 80 + s * e * 0.5, x + 15, 80 + s * e);
      g.stroke();
    }
  }
  g.fillStyle = '#b9c46a';
  g.fillRect(0, 77, 508, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function bananaPlant() {
  const pos = [],
    nor = [],
    uv = [],
    col = [],
    idx = [],
    rnd = makeRng(12);
  for (let f = 0; f < 9; f++) {
    const yaw = f * 2.4 + rnd() * 0.4,
      up = 1.35 - f * 0.1,
      L = 2.3 + rnd() * 0.7;
    const dx = Math.cos(yaw),
      dz = Math.sin(yaw);
    const o = pos.length / 3,
      SEG = 5;
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG,
        r = L * t * (0.45 + 0.4 * t),
        y = 1.9 + up * L * t * 0.75 - 1.75 * t * t * t;
      for (const e of [-1, 1]) {
        pos.push(dx * r - dz * e * 0.36, y + 0.12, dz * r + dx * e * 0.36);
        nor.push(dx * 0.3, 0.95, dz * 0.3);
        uv.push(t, e < 0 ? 0 : 1);
        const v = 0.7 + 0.35 * t;
        col.push(v, v, v);
      }
      if (s) idx.push(o + s * 2 - 2, o + s * 2 - 1, o + s * 2, o + s * 2 - 1, o + s * 2 + 1, o + s * 2);
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  leaves.setIndex(idx);
  return { leaves, stem: new THREE.CylinderGeometry(0.09, 0.15, 2.1, 7).translate(0, 1.05, 0) };
}
