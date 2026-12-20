// Roadside scenery built in code: guardrails, corner signs, the start gantry,
// a village, rocks and grass. Also the list of solid things the car can hit.
import * as THREE from 'three';
import { ROAD_HALF, WATER_Y } from './track.js';

export const RAIL_OFFSET = ROAD_HALF + 1.3; // guardrail distance from the road centre line

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- instancing in chunks ----------
// Thousands of copies of one shape, split into map squares so the graphics card
// only draws the squares that are actually in view.
export function createChunker(cell) {
  const cells = new Map();
  return {
    add(x, z, matrix, color) {
      const k = Math.floor(x / cell) * 8192 + Math.floor(z / cell);
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { m: [], c: [] }));
      for (let i = 0; i < 16; i++) c.m.push(matrix.elements[i]);
      if (color) c.c.push(color.r, color.g, color.b);
    },
    // one mesh per square for each [geometry, material, useColour] given
    build(parts, { castShadow = false, receiveShadow = false } = {}) {
      const group = new THREE.Group();
      for (const c of cells.values()) {
        const n = c.m.length / 16;
        for (const [geo, mat, useColor] of parts) {
          const mesh = new THREE.InstancedMesh(geo, mat, n);
          mesh.instanceMatrix.array.set(c.m);
          if (useColor && c.c.length) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c.c), 3);
          mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
          mesh.computeBoundingSphere();
          group.add(mesh);
        }
      }
      return group;
    },
  };
}

// ---------- solid objects ----------
// Round obstacles (tree trunks, rocks, houses, gantry posts) kept in a grid for fast lookup,
// plus "no-build" zones so trees and grass stay out of the village.
export function createColliders() {
  const CELL = 16;
  const grid = new Map();
  const key = (cx, cz) => cx * 8192 + cz;
  const zones = [];
  return {
    railSide: null, // filled in by buildRails: per road sample, bit 1 = rail on the left, bit 2 = on the right
    count: 0,
    addCircle(x, z, r) {
      const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
      let cell = grid.get(k);
      if (!cell) grid.set(k, (cell = []));
      cell.push(x, z, r);
      this.count++;
    },
    // calls fn(x, z, r) for every obstacle near the point
    near(x, z, fn) {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const cell = grid.get(key(gx, gz));
          if (!cell) continue;
          for (let i = 0; i < cell.length; i += 3) fn(cell[i], cell[i + 1], cell[i + 2]);
        }
      }
    },
    addZone(x, z, r) { zones.push(x, z, r); },
    blocked(x, z) {
      for (let i = 0; i < zones.length; i += 3) {
        const dx = x - zones[i], dz = z - zones[i + 1];
        if (dx * dx + dz * dz < zones[i + 2] * zones[i + 2]) return true;
      }
      return false;
    },
  };
}

// ---------- road shape helpers ----------
// For every road sample: its direction and how sharply it bends there.
// curv is 1 / radius in metres; positive = bending right, negative = bending left.
export function roadInfo(track) {
  const { N, px, pz } = track;
  const fx = new Float32Array(N), fz = new Float32Array(N), raw = new Float32Array(N), curv = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    const dx = px[b] - px[a], dz = pz[b] - pz[a], L = Math.hypot(dx, dz);
    fx[i] = dx / L; fz[i] = dz / L;
  }
  for (let i = 0; i < N; i++) {
    const b = (i + 1) % N;
    raw[i] = Math.asin(THREE.MathUtils.clamp(fx[i] * fz[b] - fz[i] * fx[b], -1, 1)) / track.spacing;
  }
  const R = 6;
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let k = -R; k <= R; k++) s += raw[(i + k + N) % N];
    curv[i] = s / (R * 2 + 1);
  }
  return { fx, fz, curv };
}

// ---------- guardrails ----------
// A steel rail on the outside of every real bend, on posts, and solid to the car.
export function buildRails(track, info, colliders, envMap) {
  const { N, px, py, pz } = track;
  const { fx, fz, curv } = info;
  const side = new Uint8Array(N);
  const SPREAD = Math.round(26 / track.spacing); // carry the rail on a little before and after the bend
  for (let i = 0; i < N; i++) {
    if (Math.abs(curv[i]) < 1 / 140) continue;
    const bit = curv[i] > 0 ? 1 : 2; // bending right -> the outside is the left
    for (let k = -SPREAD; k <= SPREAD; k++) side[(i + k + N) % N] |= bit;
  }
  // keep the start / finish area clear
  for (let k = -14; k <= 14; k++) side[(k + N) % N] = 0;
  colliders.railSide = side;

  const pos = [], idx = [];
  const postGeo = new THREE.BoxGeometry(0.1, 0.8, 0.14).translate(0, 0.4, 0);
  const posts = [];
  const POST_STEP = Math.round(4 / track.spacing);
  const profile = [[0.0, 0.42], [-0.07, 0.5], [0.0, 0.58], [-0.07, 0.66], [0.0, 0.74]]; // the W-shaped steel section
  for (const [bit, sgn] of [[1, -1], [2, 1]]) {
    let prev = -1; // index of the previous ring of vertices in this run
    for (let k = 0; k <= N; k++) {
      const i = k % N;
      if (!(side[i] & bit)) { prev = -1; continue; }
      const rx = -fz[i] * sgn, rz = fx[i] * sgn; // points away from the road on this side
      const base = pos.length / 3;
      for (const [o, y] of profile) {
        pos.push(px[i] + rx * (RAIL_OFFSET + o), py[i] + y, pz[i] + rz * (RAIL_OFFSET + o));
      }
      if (prev >= 0) {
        for (let p = 0; p < profile.length - 1; p++) {
          idx.push(prev + p, base + p, prev + p + 1, prev + p + 1, base + p, base + p + 1);
        }
      }
      prev = base;
      if (i % POST_STEP === 0) posts.push(px[i] + rx * (RAIL_OFFSET + 0.08), py[i] - 0.05, pz[i] + rz * (RAIL_OFFSET + 0.08));
    }
  }
  const group = new THREE.Group();
  if (!pos.length) return group;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const steel = new THREE.MeshStandardMaterial({
    color: '#aeb4b9', roughness: 0.42, metalness: 0.85, side: THREE.DoubleSide, envMap, envMapIntensity: 0.9,
  });
  const rail = new THREE.Mesh(geo, steel);
  rail.castShadow = true; rail.receiveShadow = true;
  const postMesh = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: '#7d8388', roughness: 0.6, metalness: 0.6 }), posts.length / 3);
  const m = new THREE.Matrix4();
  for (let i = 0; i < posts.length; i += 3) {
    m.makeTranslation(posts[i], posts[i + 1], posts[i + 2]);
    postMesh.setMatrixAt(i / 3, m);
  }
  postMesh.castShadow = true;
  group.add(rail, postMesh);
  return group;
}

// ---------- chevron boards on tight bends ----------
function chevronTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#16171a'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#f2f2ee'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 118);
  g.fillStyle = '#ffd21f';
  for (const x of [28, 104, 180]) { // three arrows pointing right
    g.beginPath();
    g.moveTo(x, 20); g.lineTo(x + 28, 20); g.lineTo(x + 58, 64); g.lineTo(x + 28, 108); g.lineTo(x, 108); g.lineTo(x + 30, 64);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildSigns(track, info) {
  const { N, px, py, pz } = track;
  const { fx, fz, curv } = info;
  const apexes = [];
  const WIN = Math.round(40 / track.spacing);
  for (let i = 0; i < N; i++) {
    const c = Math.abs(curv[i]);
    if (c < 1 / 65) continue; // only bends tighter than a 65 m radius get boards
    let isMax = true;
    for (let k = -WIN; k <= WIN && isMax; k++) if (Math.abs(curv[(i + k + N) % N]) > c) isMax = false;
    if (isMax) apexes.push(i);
  }
  const boards = [];
  const STEP = Math.round(9 / track.spacing);
  for (const a of apexes) {
    const right = curv[a] > 0;
    for (let k = -2; k <= 2; k++) boards.push([(a + k * STEP + N) % N, right]);
  }
  const boardGeo = new THREE.PlaneGeometry(1.5, 0.75);
  const legGeo = new THREE.BoxGeometry(0.07, 1.5, 0.07);
  const texR = chevronTexture();
  const texL = texR.clone(); // same picture mirrored, for left-hand bends
  texL.wrapS = THREE.RepeatWrapping; texL.repeat.x = -1; texL.offset.x = 1; texL.needsUpdate = true;
  const mk = (tex) => new THREE.InstancedMesh(boardGeo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, side: THREE.DoubleSide }), boards.length);
  const boardR = mk(texR), boardL = mk(texL);
  let nR = 0, nL = 0;
  const legs = new THREE.InstancedMesh(legGeo, new THREE.MeshStandardMaterial({ color: '#8a8f94', roughness: 0.6, metalness: 0.5 }), boards.length * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  boards.forEach(([i, right], n) => {
    const out = right ? -1 : 1; // boards stand on the outside of the bend
    const off = (RAIL_OFFSET + 1.1) * out;
    const x = px[i] - fz[i] * off, z = pz[i] + fx[i] * off;
    const y = track.groundHeight(x, z);
    // face the driver coming round; a board's own +x then points to the driver's right
    q.setFromAxisAngle(up, Math.atan2(-fx[i], -fz[i]));
    p.set(x, y + 1.55, z);
    s.set(1, 1, 1);
    m.compose(p, q, s);
    if (right) boardR.setMatrixAt(nR++, m); else boardL.setMatrixAt(nL++, m);
    for (const e of [-0.55, 0.55]) {
      p.set(x - fz[i] * e, y + 0.75, z + fx[i] * e);
      legs.setMatrixAt(n * 2 + (e > 0 ? 1 : 0), m.compose(p, q, s));
    }
  });
  boardR.count = nR; boardL.count = nL;
  boardR.castShadow = boardL.castShadow = legs.castShadow = true;
  const g = new THREE.Group();
  g.add(boardR, boardL, legs);
  g.userData.bends = apexes.length;
  return g;
}

// ---------- start / finish gantry ----------
export function buildGantry(track, info, colliders) {
  const { px, py, pz } = track;
  const fx = info.fx[0], fz = info.fz[0];
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#14181d'; g.fillRect(0, 0, 1024, 128);
  for (let x = 0; x < 1024; x += 32) for (let y = 0; y < 2; y++) { // chequered strips at both ends
    if (x > 160 && x < 864) continue;
    g.fillStyle = (x / 32 + y) % 2 ? '#f2f2ee' : '#14181d';
    g.fillRect(x, 32 + y * 32, 32, 32);
  }
  g.fillStyle = '#f2f2ee';
  g.font = '700 64px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('RIDGELINE RUN', 512, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;

  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.5, metalness: 0.7 });
  const half = ROAD_HALF + 1.8, height = 6.2;
  for (const sgn of [-1, 1]) {
    const x = px[0] - fz * half * sgn, z = pz[0] + fx * half * sgn;
    const y = track.groundHeight(x, z);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, height + 1, 0.35), metal);
    leg.position.set(x, y + (height + 1) / 2 - 1, z);
    leg.castShadow = true;
    group.add(leg);
    colliders.addCircle(x, z, 0.35);
  }
  const yaw = Math.atan2(fx, fz);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.35, 1.3, 0.3), [
    metal, metal, metal, metal,
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
  ]);
  beam.position.set(px[0], py[0] + height - 0.2, pz[0]);
  beam.rotation.y = yaw;
  beam.castShadow = true;
  group.add(beam);
  return group;
}

// ---------- village ----------
function facadeTexture(seed, door) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const rnd = makeRng(seed);
  // a second picture, black except for the window panes, used to light them up in the evening
  const lit = document.createElement('canvas');
  lit.width = lit.height = 256;
  const lg = lit.getContext('2d');
  lg.fillStyle = '#000'; lg.fillRect(0, 0, 256, 256);
  g.fillStyle = '#e9e2d2'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { // plaster blotches
    const v = 205 + Math.floor(rnd() * 40);
    g.fillStyle = `rgba(${v},${v - 6},${v - 22},0.22)`;
    g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 2 + rnd() * 4);
  }
  g.fillStyle = 'rgba(90,80,70,0.25)'; g.fillRect(0, 232, 256, 24); // damp band at the foot of the wall
  const window = (x, y, w, h) => {
    g.fillStyle = '#5b4a3a'; g.fillRect(x - 5, y - 5, w + 10, h + 10);   // frame
    g.fillStyle = '#1c2630'; g.fillRect(x, y, w, h);                     // glass
    if (rnd() < 0.6) { lg.fillStyle = rnd() < 0.5 ? '#ffc56a' : '#ffe2a8'; lg.fillRect(x, y, w, h); }
    g.fillStyle = 'rgba(150,190,220,0.25)'; g.fillRect(x, y, w, h * 0.45);
    g.fillStyle = '#5b4a3a'; g.fillRect(x + w / 2 - 1.5, y, 3, h);       // glazing bar
    g.fillStyle = '#3f6a52';                                             // shutters
    g.fillRect(x - 5 - w * 0.42, y - 3, w * 0.42, h + 6);
    g.fillRect(x + w + 5, y - 3, w * 0.42, h + 6);
  };
  for (const x of [34, 112, 190]) window(x, 40, 32, 50);
  window(34, 150, 32, 50); window(190, 150, 32, 50);
  if (door) {
    g.fillStyle = '#4a382a'; g.fillRect(106, 150, 44, 90);
    g.fillStyle = '#2f241b'; g.fillRect(110, 154, 36, 82);
  } else {
    window(112, 150, 32, 50);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const glow = new THREE.CanvasTexture(lit);
  glow.colorSpace = THREE.SRGBColorSpace;
  return { map: t, glow };
}

// Overlapping clay tiles, each a slightly different shade, with moss here and there.
function roofTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const rnd = makeRng(64);
  const ROWS = 12, COLS = 14, h = 512 / ROWS, w = 512 / COLS;
  g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, 512, 512);
  for (let r = 0; r < ROWS; r++) for (let k = -1; k <= COLS; k++) {
    const x = k * w + (r % 2) * w / 2, y = r * h, v = 178 + rnd() * 66;
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, `rgb(${v * 0.62},${v * 0.6},${v * 0.58})`); gr.addColorStop(0.35, `rgb(${v},${v * 0.97},${v * 0.94})`); gr.addColorStop(1, `rgb(${v * 0.92},${v * 0.9},${v * 0.86})`);
    g.fillStyle = gr; g.beginPath(); g.roundRect(x + 1, y, w - 2, h - 2, [0, 0, 9, 9]); g.fill();
  }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(96,112,60,${rnd() * 0.22})`; g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, 6 + rnd() * 26, 4 + rnd() * 12, 0, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function houseMesh(w, d, h, roofH, wall, roofMat) {
  const wallMat = wall.plain;
  const group = new THREE.Group();
  const SINK = 2.5; // walls carry on below ground so a house on a slope never floats
  const walls = new THREE.BoxGeometry(w, h + SINK, d);
  walls.translate(0, (h + SINK) / 2 - SINK, 0);
  const uv = walls.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * (h + SINK) - SINK) / h); // keep the windows on the visible part
  // the door is only on the front wall (+z), which is turned to face the road
  const body = new THREE.Mesh(walls, [wall.plain, wall.plain, wall.plain, wall.plain, wall.front, wall.plain]);
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  const W = w / 2 + 0.45, D = d / 2 + 0.45, y0 = h - 0.05, y1 = h + roofH;
  const A = [-W, y0, -D], B = [W, y0, -D], C = [W, y0, D], Dv = [-W, y0, D], E = [-W, y1, 0], F = [W, y1, 0];
  const tris = [Dv, C, F, Dv, F, E, B, A, E, B, E, F, A, Dv, E, C, B, F];
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  // tiles run down the two slopes; the triangles at each end are wall, not roof
  const slope = Math.hypot(D, roofH + 0.05);
  roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tris.flatMap(([x, y]) => [x / 3.2, ((y - y0) / (y1 - y0)) * slope / 3.2]), 2));
  roofGeo.addGroup(0, 12, 0); roofGeo.addGroup(12, 6, 1);
  roofGeo.computeVertexNormals();
  const roof = new THREE.Mesh(roofGeo, [roofMat, wall.gable]);
  roof.castShadow = roof.receiveShadow = true;
  group.add(roof);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.6, roofH + 0.9, 0.6), wallMat);
  chimney.position.set(w * 0.25, h + roofH * 0.6, -d * 0.15);
  chimney.castShadow = true;
  group.add(chimney);
  return group;
}

export function buildVillages(track, info, colliders) {
  const { N, px, pz } = track;
  const { fx, fz, curv } = info;
  const rnd = makeRng(4242);
  // find the two straightest stretches, well away from the start and from each other
  const SPAN = Math.round(110 / track.spacing);
  const scores = [];
  for (let i = 300; i < N - 300; i += 10) {
    let s = 0;
    for (let k = -SPAN; k <= SPAN; k += 4) s = Math.max(s, Math.abs(curv[(i + k + N) % N]));
    scores.push([s, i]);
  }
  scores.sort((a, b) => a[0] - b[0]);
  const centres = [];
  for (const [, i] of scores) {
    if (centres.every((c) => Math.min(Math.abs(c - i), N - Math.abs(c - i)) > N / 4)) centres.push(i);
    if (centres.length === 2) break;
  }
  const frontTex = facadeTexture(30, true), plainTex = facadeTexture(31, false);
  const wallMats = ['#ffffff', '#f3dcc0', '#e8c9a8', '#d9dfd6', '#f0e4b8'].map((col) => ({
    gable: new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiply(new THREE.Color('#e9e2d2')), roughness: 0.95, side: THREE.DoubleSide }),
    front: new THREE.MeshStandardMaterial({ map: frontTex.map, color: col, roughness: 0.9, emissive: '#ffffff', emissiveMap: frontTex.glow, emissiveIntensity: 0 }),
    plain: new THREE.MeshStandardMaterial({ map: plainTex.map, color: col, roughness: 0.9, emissive: '#ffffff', emissiveMap: plainTex.glow, emissiveIntensity: 0 }),
  }));
  const tiles = roofTexture();
  const roofMats = ['#b8603e', '#9a5a40', '#77706a'].map((col) =>
    new THREE.MeshStandardMaterial({ map: tiles, color: col, roughness: 0.85, side: THREE.DoubleSide }));

  const group = new THREE.Group();
  const HOUSE_STEP = Math.round(19 / track.spacing);
  for (const c of centres) {
    for (let k = -4; k <= 4; k++) {
      for (const sgn of [-1, 1]) {
        if (rnd() < 0.22) continue; // leave gaps
        const i = (c + k * HOUSE_STEP + Math.floor((rnd() - 0.5) * 4) + N) % N;
        const w = 7 + rnd() * 3.5, d = 6 + rnd() * 2, h = rnd() < 0.55 ? 5.6 : 3.4, roofH = 1.9 + rnd() * 1.1;
        const off = (ROAD_HALF + 4.5 + d / 2 + rnd() * 6) * sgn;
        const x = px[i] - fz[i] * off, z = pz[i] + fx[i] * off;
        if (colliders.blocked(x, z)) continue;
        let y = Infinity;
        for (const [ox, oz] of [[0, 0], [w / 2, d / 2], [-w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]]) {
          y = Math.min(y, track.groundHeight(x + ox, z + oz));
        }
        if (y < WATER_Y + 1.5) continue;
        const house = houseMesh(w, d, h, roofH, wallMats[Math.floor(rnd() * wallMats.length)], roofMats[Math.floor(rnd() * roofMats.length)]);
        house.position.set(x, y + 0.35, z);
        // the front door faces the road
        house.rotation.y = Math.atan2(fz[i] * sgn, -fx[i] * sgn) + (rnd() - 0.5) * 0.12;
        group.add(house);
        colliders.addZone(x, z, Math.max(w, d) * 0.5 + 6.5); // no trees or grass inside or right beside it
        // solid: a row of circles along the house's length
        const ax = Math.cos(house.rotation.y), az = -Math.sin(house.rotation.y);
        for (const e of [-0.3, 0, 0.3]) colliders.addCircle(x + ax * w * e, z + az * w * e, d * 0.52);
      }
    }
  }
  group.userData.centres = centres;
  group.userData.wallMats = wallMats.flatMap((w) => [w.front, w.plain]);
  return group;
}

// ---------- rocks ----------
export function buildRocks(track, colliders, rockTex) {
  const rnd = makeRng(777);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // the same push for vertices that share a position, so the surface stays closed
    const k = 0.78 + 0.34 * hash(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50))
      + 0.18 * Math.sin(x * 2.3 + z * 1.7) * Math.cos(y * 2.9);
    p.setXYZ(i, x * k, y * k * 0.72, z * k);
  }
  geo.computeVertexNormals();
  const map = rockTex.map.clone(); map.repeat.set(1.6, 1.6); map.needsUpdate = true;
  const normalMap = rockTex.normalMap.clone(); normalMap.repeat.set(1.6, 1.6); normalMap.needsUpdate = true;
  const MAX = 1700;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.95, color: '#b9b4ac' }), MAX);
  const { N, px, pz } = track;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler();
  const n = {};
  let count = 0;
  for (let tries = 0; tries < 3000 && count < MAX; tries++) {
    const i = Math.floor(rnd() * N), b = (i + 1) % N;
    let fx = px[b] - px[i], fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 4 + Math.pow(rnd(), 1.4) * 80);
    const x = px[i] - fz * off, z = pz[i] + fx * off;
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + 3.5 || colliders.blocked(x, z)) continue;
    const y = track.heightFrom(n, x, z);
    if (y < WATER_Y + 0.5) continue;
    const size = 0.35 + Math.pow(rnd(), 2.2) * 2.3;
    pos.set(x, y - size * 0.25, z);
    q.setFromEuler(e.set(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5));
    s.set(size * (0.8 + rnd() * 0.5), size * (0.7 + rnd() * 0.4), size * (0.8 + rnd() * 0.5));
    mesh.setMatrixAt(count++, m.compose(pos, q, s));
    if (size > 0.75 && n.d < 30) colliders.addCircle(x, z, size * 0.8);
  }
  // Where the road runs along the foot of a steep bank, the hillside shows as broken rock:
  // big slabs half buried in the slope, with smaller pieces fallen below them.
  const py = track.py;
  for (let i = 0; i < N && count < MAX - 3; i += 3) {
    const b = (i + 1) % N;
    let fx = px[b] - px[i], fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    for (const side of [-1, 1]) {
      const bankX = px[i] - fz * side * (ROAD_HALF + 11), bankZ = pz[i] + fx * side * (ROAD_HALF + 11);
      const rise = track.groundHeight(bankX, bankZ, i) - py[i];
      if (rise < 2.0 || rnd() < 0.25) continue;
      for (let k = 0, pieces = rise > 3.5 ? 2 : 1; k < pieces && count < MAX; k++) {
        const big = k === 0;
        const off = side * (ROAD_HALF + (big ? 7.5 + rnd() * 4.5 : 5.2 + rnd() * 2.5));
        const x = px[i] - fz * off + (rnd() - 0.5) * 2, z = pz[i] + fx * off + (rnd() - 0.5) * 2;
        if (colliders.blocked(x, z)) continue;
        const size = big ? 1.5 + rnd() * Math.min(2.4, rise * 0.45) : 0.3 + rnd() * 0.6;
        const y = track.groundHeight(x, z, i);
        pos.set(x, y - size * (big ? 0.2 : 0.3), z);
        q.setFromEuler(e.set((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.5));
        s.set(size * (0.9 + rnd() * 0.6), size * (big ? 1.0 + rnd() * 0.5 : 0.7), size * (0.9 + rnd() * 0.6));
        mesh.setMatrixAt(count++, m.compose(pos, q, s));
        if (big) colliders.addCircle(x, z, size * 0.85);
      }
    }
  }
  mesh.count = count;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// ---------- dry-stone walls ----------
function stoneTexture(maxAniso) {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rnd = makeRng(88);
  g.fillStyle = '#2b2924'; g.fillRect(0, 0, W, H);            // the dark gaps between stones
  for (let row = 0, y = 0; y < H; row++) {
    const h = 26 + rnd() * 22;
    for (let x = -rnd() * 40; x < W;) {
      const w = 34 + rnd() * 70, v = 96 + rnd() * 70;
      g.fillStyle = `rgb(${v + 6},${v + 2},${v - 8})`;
      g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 5 + rnd() * 6); g.fill();
      // lichen and shading, so no two stones match
      for (let k = 0; k < 14; k++) { g.fillStyle = rnd() < 0.3 ? `rgba(150,160,90,${rnd() * 0.25})` : `rgba(0,0,0,${rnd() * 0.16})`; g.fillRect(x + 4 + rnd() * (w - 10), y + 4 + rnd() * (h - 10), 3 + rnd() * 9, 2 + rnd() * 6); }
      x += w;
    }
    y += h;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

// Field walls of piled stone along stretches of the road, as country roads have. They are solid.
export function buildWalls(track, info, colliders, maxAniso) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const rnd = makeRng(4242);
  const OFF = ROAD_HALF + 3.3, HALF_W = 0.28;
  const pos = [], uv = [], idx = [];
  const ok = (i, side) => {
    const j = ((i % N) + N) % N;
    if (j < 40 || j > N - 70) return false;                               // not round the start and the pits
    if (colliders.railSide && (colliders.railSide[j] & (side > 0 ? 2 : 1))) return false;
    if (Math.abs(info.curv[j]) > 1 / 130) return false;                   // bends have their warning boards there
    const x = px[j] - info.fz[j] * side * OFF, z = pz[j] + info.fx[j] * side * OFF;
    if (colliders.blocked(x, z)) return false;
    return Math.abs(track.groundHeight(x, z, j) - py[j]) < 0.9 && track.groundHeight(x, z, j) > WATER_Y + 0.8;
  };
  for (const side of [-1, 1]) {
    let i = 40 + Math.floor(rnd() * 60);
    while (i < N - 70) {
      const want = Math.round((50 + rnd() * 170) / ds);
      let len = 0;
      while (len < want && ok(i + len, side)) len++;
      if (len * ds > 18) {
        const base = pos.length / 3;
        for (let k = 0; k <= len; k++) {
          const j = i + k, end = Math.min(k, len - k) * ds;                 // the ends have tumbled down
          const h = (0.85 + 0.12 * Math.sin(k * 1.7) + (rnd() - 0.5) * 0.1) * Math.min(1, 0.3 + end / 3);
          const rx = -info.fz[j] * side, rz = info.fx[j] * side;
          const cx = px[j] + rx * OFF, cz = pz[j] + rz * OFF, y = track.groundHeight(cx, cz, j) - 0.12;
          const u = (k * ds) / 2.6;
          // cross-section: wider at the foot than at the top
          for (const [o, yy, v] of [[-HALF_W - 0.08, 0, 0], [-HALF_W + 0.04, h, h / 1.3], [HALF_W - 0.04, h, h / 1.3 + 0.2], [HALF_W + 0.08, 0, h / 0.65 + 0.2]]) {
            pos.push(cx + rx * o, y + yy, cz + rz * o); uv.push(u, v);
          }
          if (k < len) { const a = base + k * 4; for (let f = 0; f < 3; f++) idx.push(a + f, a + f + 4, a + f + 1, a + f + 1, a + f + 4, a + f + 5); }
          colliders.addCircle(cx, cz, 0.5);
        }
      }
      i += Math.max(len, 6) + Math.round((60 + rnd() * 260) / ds);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: stoneTexture(maxAniso), roughness: 1, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.metres = Math.round((pos.length / 12) * ds);
  return mesh;
}

// ---------- grass along the verges ----------
// Tall grass gone to seed: thin pale stems with feathery heads.
function seedGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const rnd = makeRng(56);
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = 8 + rnd() * 112, h = 110 + rnd() * 140, lean = (rnd() - 0.5) * 50, tx = x + lean, ty = 256 - h;
    g.strokeStyle = ['#6f8f3c', '#8a9a4a', '#a8a55c', '#bfae6a'][Math.floor(rnd() * 4)];
    g.lineWidth = 1.1 + rnd() * 1.2;
    g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x + lean * 0.3, 256 - h * 0.6, tx, ty); g.stroke();
    if (rnd() < 0.6) {   // the seed head
      g.strokeStyle = ['#cdbb7a', '#d8c88d', '#b9a566'][Math.floor(rnd() * 3)];
      g.lineWidth = 3 + rnd() * 2.5;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + lean * 0.12, ty - 16 - rnd() * 14); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// A clump of wild flowers of one colour among green stems.
function flowerTexture(colour, seed) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const rnd = makeRng(seed);
  g.lineCap = 'round';
  const heads = [];
  for (let i = 0; i < 60; i++) {
    const x = 8 + rnd() * 112, h = 40 + rnd() * 76, lean = (rnd() - 0.5) * 36;
    g.strokeStyle = ['#4c6b2a', '#5d7d33', '#6f8f3c'][Math.floor(rnd() * 3)];
    g.lineWidth = 1.3 + rnd() * 1.4;
    g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h); g.stroke();
    if (rnd() < 0.45) heads.push([x + lean, 128 - h]);
  }
  for (const [x, y] of heads) {
    const r = 3.5 + rnd() * 2.5;
    g.fillStyle = colour;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.55, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#e0a020'; g.beginPath(); g.arc(x, y, r * 0.35, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function grassTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const rnd = makeRng(55);
  g.lineCap = 'round';
  const cols = ['#4c6b2a', '#5d7d33', '#6f8f3c', '#869a45', '#a3a557', '#3f5a24'];
  for (let i = 0; i < 150; i++) {
    const x = 6 + rnd() * 116, h = 40 + rnd() * 84, lean = (rnd() - 0.5) * 46;
    g.strokeStyle = cols[Math.floor(rnd() * cols.length)];
    g.lineWidth = 1.6 + rnd() * 2.2;
    g.beginPath(); g.moveTo(x, 128);
    g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildGrass(track, colliders) {
  const rnd = makeRng(909);
  // one tuft = two upright cards crossed, lit as if they were part of the ground
  const pos = [], uv = [], nor = [], col = [], idx = [];
  for (const a of [0.3, 0.3 + Math.PI / 2]) {
    const o = pos.length / 3, cx = Math.cos(a) * 0.55, cz = Math.sin(a) * 0.55;
    pos.push(-cx, 0, -cz, cx, 0, cz, -cx, 0.62, -cz, cx, 0.62, cz);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    for (let k = 0; k < 4; k++) { nor.push(0, 1, 0); const s = k < 2 ? 0.55 : 1; col.push(s, s, s); }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({
    map: grassTexture(), vertexColors: true, alphaTest: 0.4, alphaToCoverage: true,
    side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.6,
  });
  mat.onBeforeCompile = (shader) => { // same shading on both faces of a card
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const MAX = 60000;
  const chunks = createChunker(90);
  const { N, px, pz } = track;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const n = {};
  let count = 0;
  for (let tries = 0; tries < MAX * 1.2 && count < MAX; tries++) {
    const i = Math.floor(rnd() * N), b = (i + 1) % N;
    let fx = px[b] - px[i], fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 0.9 + Math.pow(rnd(), 1.5) * 17);
    const x = px[i] - fz * off + (rnd() - 0.5), z = pz[i] + fx * off + (rnd() - 0.5);
    if (colliders.blocked(x, z)) continue;
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + 1.3) continue; // never on the tarmac
    const y = track.heightFrom(n, x, z);
    if (y < WATER_Y + 0.6) continue;
    const k = 0.4 + rnd() * 0.55;
    p.set(x, y - 0.04, z);
    q.setFromAxisAngle(up, rnd() * Math.PI);
    s.set(k, k * (0.7 + rnd() * 0.7), k);
    c.setHSL(0.19 + rnd() * 0.09, 0.3 + rnd() * 0.2, 0.5 + rnd() * 0.25, THREE.SRGBColorSpace);
    chunks.add(x, z, m.compose(p, q, s), c);
    count++;
  }
  const group = chunks.build([[geo, mat, true]], { receiveShadow: true });
  group.userData.count = count;

  // Among the grass: tall seeding grass, and wild flowers in drifts of one colour.
  const tall = geo.clone().scale(0.8, 1.9, 0.8);
  const tallMat = mat.clone(); tallMat.map = seedGrassTexture();
  const flowerMats = ['#f4f1e6', '#f2cf3a', '#b06fd0', '#e8563c'].map((colour, k) => { const fm = mat.clone(); fm.map = flowerTexture(colour, 60 + k); return fm; });
  const extra = [createChunker(90), ...flowerMats.map(() => createChunker(90))];
  for (let tries = 0; tries < 15000; tries++) {
    const i = Math.floor(rnd() * N), b = (i + 1) % N;
    let fx = px[b] - px[i], fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 1.6 + Math.pow(rnd(), 1.3) * 22);
    const x = px[i] - fz * off + (rnd() - 0.5), z = pz[i] + fx * off + (rnd() - 0.5);
    if (colliders.blocked(x, z)) continue;
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + 1.6) continue;
    const y = track.heightFrom(n, x, z);
    if (y < WATER_Y + 0.6) continue;
    // which flower grows here changes slowly from place to place; elsewhere it is tall grass
    const drift = Math.sin(x * 0.045 + 1.1) * Math.cos(z * 0.038 + 0.4), kind = Math.floor(((Math.sin(x * 0.011) + Math.cos(z * 0.013)) * 0.25 + 0.5) * 3.99);
    const flower = drift > 0.35 && rnd() < 0.8;
    const k = flower ? 0.45 + rnd() * 0.4 : 0.5 + rnd() * 0.5;
    p.set(x, y - 0.04, z);
    q.setFromAxisAngle(up, rnd() * Math.PI);
    s.set(k, k * (0.8 + rnd() * 0.5), k);
    c.setHSL(0.17 + rnd() * 0.08, 0.3 + rnd() * 0.15, flower ? 0.85 + rnd() * 0.15 : 0.55 + rnd() * 0.25, THREE.SRGBColorSpace);
    extra[flower ? 1 + Math.min(3, Math.max(0, kind)) : 0].add(x, z, m.compose(p, q, s), c);
  }
  for (const [k, ch] of extra.entries()) {
    const part = ch.build([[k === 0 ? tall : geo, k === 0 ? tallMat : flowerMats[k - 1], true]], { receiveShadow: true });
    while (part.children.length) group.add(part.children[0]);
  }
  return group;
}

// ---------- life at the trackside: footbridges, marshals with flags, and crowds ----------
export function buildTrackside(track, info, colliders) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const group = new THREE.Group();
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const at = (i, lat) => { const j = ((i % N) + N) % N; const x = px[j] - info.fz[j] * lat, z = pz[j] + info.fx[j] * lat; return [x, track.groundHeight(x, z), z]; };

  // Footbridges over two of the straighter bits of road.
  const concrete = new THREE.MeshStandardMaterial({ color: '#8d8f8c', roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: '#2f3a44', roughness: 0.5, metalness: 0.6 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#c8281e', roughness: 0.7 });
  for (const frac of [0.31, 0.64]) {
    let i = Math.round(N * frac);
    for (let k = 0; k < 120 && Math.abs(info.curv[i % N]) > 1 / 350; k++) i++;
    i %= N;
    const half = ROAD_HALF + 2.6, height = 5.8, yaw = Math.atan2(info.fx[i], info.fz[i]);
    for (const sgn of [-1, 1]) {
      const [x, y, z] = at(i, half * sgn);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, height + 2, 1.6), concrete);
      tower.position.set(x, y + height / 2 - 0.6, z); tower.rotation.y = yaw; tower.castShadow = true;
      group.add(tower);
      colliders.addCircle(x, z, 0.75);
      colliders.addZone(x, z, 7);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.9, 0.4, 2.2), concrete);
    deck.position.set(px[i], py[i] + height, pz[i]); deck.rotation.y = yaw; deck.castShadow = true;
    group.add(deck);
    for (const off of [-1.05, 1.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.9, 1.0, 0.08), off < 0 ? stripe : steel);
      rail.position.set(px[i] + info.fx[i] * off, py[i] + height + 0.7, pz[i] + info.fz[i] * off); rail.rotation.y = yaw;
      group.add(rail);
    }
  }

  // People: a body and a head each, drawn in one go.
  // Where the people stand: [x, y, z, which way they face]. The figures themselves are added
  // once their models have loaded (see people.js).
  const clusters = [], marshals = [];
  const facing = (i, x, z) => { const j = ((i % N) + N) % N; return Math.atan2(px[j] - x, pz[j] - z) + (rnd() - 0.5) * 0.7; };
  const crowd = (i0, i1, side, count) => {
    const spots = [];
    clusters.push(spots);
    for (let k = 0; k < count; k++) {
      const i = Math.round(i0 + rnd() * (i1 - i0));
      const [x, y, z] = at(i, side * (ROAD_HALF + 4.2 + rnd() * 4.5));
      if (y < py[((i % N) + N) % N] - 2.5) continue;             // not down a bank or in the lake
      spots.push([x, y, z, facing(i, x, z)]);
    }
    // the crowd stands behind an unseen fence: a car cannot be driven through the people
    for (let i = i0 - 2; i <= i1 + 2; i++) { const [fx, , fz] = at(i, side * (ROAD_HALF + 3.3)); colliders.addCircle(fx, fz, 0.9); }
    const [cx, , cz] = at(Math.round((i0 + i1) / 2), side * (ROAD_HALF + 6.5));
    colliders.addZone(cx, cz, Math.max(8, ((i1 - i0) * ds) / 2 + 3));
  };
  crowd(N - 50, N - 6, 1, 60); crowd(N - 50, N - 6, -1, 60); crowd(8, 40, -1, 40);
  // and on the outside of the tightest bends
  let lastBend = -1e9, bends = 0;
  for (let i = 60; i < N - 60 && bends < 6; i++) {
    const c = Math.abs(info.curv[i]);
    if (c < 1 / 75 || i - lastBend < 400 / ds) continue;
    let peak = true;
    for (let k = -12; k <= 12; k++) if (Math.abs(info.curv[i + k]) > c) peak = false;
    if (!peak) continue;
    lastBend = i; bends++;
    crowd(i - 10, i + 10, info.curv[i] > 0 ? -1 : 1, 35);        // bending right -> the outside is the left
  }

  // Marshals in orange with a yellow flag, on a little stand every half kilometre or so.
  const flagMat = new THREE.MeshStandardMaterial({ color: '#ffd21f', roughness: 0.8, side: THREE.DoubleSide });
  const wood = new THREE.MeshStandardMaterial({ color: '#6b5a45', roughness: 0.9 });
  const STEP = Math.round(520 / ds);
  for (let i = Math.round(STEP * 0.6); i < N - 40; i += STEP) {
    const side = info.curv[i] > 0 ? -1 : 1;                      // stand on the outside
    const [x, y, z] = at(i, side * (ROAD_HALF + 2.9));
    const stand = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.4), wood);
    stand.position.set(x, y + 0.25, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), wood);
    pole.position.set(x + 0.3, y + 1.9, z);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), flagMat);
    flag.position.set(x + 0.3, y + 2.4, z + 0.3); flag.rotation.y = Math.PI / 2;
    group.add(stand, pole, flag);
    marshals.push([x, y + 0.5, z, facing(i, x, z)]);
    colliders.addCircle(x, z, 0.8);
    colliders.addZone(x, z, 4);
  }

  group.userData = { clusters, marshals };
  return group;
}
