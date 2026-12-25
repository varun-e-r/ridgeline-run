// The car's 3D model. Cars normally come from downloaded model files (see carAssets.js);
// the code-built shape below is the fallback if a file fails to load.
// The body and cabin are "lofted": a rounded cross-section is swept along the car's
// length, changing width and height as it goes. A "sculpt" pass then shapes the metal:
// swollen wheel arches, real cut-out wheel wells, air intakes and dark trim panels.
import { followCar, giveFinish, newFinish } from './finish.js';
import * as THREE from 'three';
import { carTemplates } from './carAssets.js';
import { PLAIN, LIVERY_HEAD, LIVERY_BODY, dress, rimPaint } from './looks.js';

const BASE_WHEEL_R = 0.34; // the wheel is modelled at this size and scaled per car

// Signed power: turns a circle into a rounded box (a "superellipse").
const sp = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n);
const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

// Smoothly reads [halfWidth, yBottom, yTop] at any z from rows of [z, halfWidth, yBottom, yTop]
// (rows run nose to tail). Also returns how far along the rows we are (0..1).
function sampleRows(rows, z, out) {
  const last = rows.length - 1;
  let k = 0;
  while (k < last - 1 && z < rows[k + 1][0]) k++;
  const a = rows[Math.max(0, k - 1)],
    b = rows[k],
    c = rows[k + 1],
    d = rows[Math.min(last, k + 2)];
  const t = Math.min(1, Math.max(0, (b[0] - z) / (b[0] - c[0])));
  const cr = (i) =>
    0.5 *
    (2 * b[i] +
      (c[i] - a[i]) * t +
      (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t +
      (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t);
  out.w = cr(1);
  out.yb = cr(2);
  out.yt = cr(3);
  out.s = (k + t) / last;
  return out;
}

// rows: [z, halfWidth, yBottom, yTop] from nose to tail.
// sculpt(P) may move a point (P.x, P.y, P.z) and darken it (P.shade).
// classify(s, yn, xn) picks a material for each face: s = 0 nose .. 1 tail,
// yn = -1 bottom .. 1 top, xn = -1 .. 1 across.
function loft(
  rows,
  { rings = 210, segs = 128, n = 3.5, taper = 0, round = 0.1, sculpt = null, classify = () => 0, materials = 1 },
) {
  const zF = rows[0][0],
    zR = rows[rows.length - 1][0];
  const pos = [],
    col = [],
    meta = [];
  const S = {},
    P = {};
  const DENSE = 360,
    ux = new Float32Array(DENSE + 1),
    uy = new Float32Array(DENSE + 1),
    acc = new Float32Array(DENSE + 1);
  const put = () => {
    P.shade = 1;
    if (sculpt) sculpt(P);
    pos.push(P.x, P.y, P.z);
    col.push(P.shade, P.shade, P.shade);
  };
  for (let i = 0; i <= rings; i++) {
    const z = zF + (zR - zF) * (i / rings);
    sampleRows(rows, z, S);
    // round off the very nose and tail instead of ending in a flat slab
    const e = Math.max(0, Math.min(zF - z, z - zR)),
      f = e < round ? Math.sqrt(1 - (1 - e / round) ** 2) : 1;
    const w = Math.max(0.001, S.w * (0.55 + 0.45 * f));
    const yc = (S.yb + S.yt) / 2,
      hh = Math.max(0.001, ((S.yt - S.yb) / 2) * (0.6 + 0.4 * f));
    // spread the points evenly round the section, so the flat sides get as much detail as the corners
    for (let j = 0; j <= DENSE; j++) {
      const a = (j / DENSE) * Math.PI * 2;
      const yn = sp(Math.sin(a), n);
      ux[j] = sp(Math.cos(a), n) * (1 - (taper * (yn + 1)) / 2);
      uy[j] = yn;
      acc[j] = j ? acc[j - 1] + Math.hypot((ux[j] - ux[j - 1]) * w, (uy[j] - uy[j - 1]) * hh) : 0;
    }
    let j = 0;
    for (let k = 0; k < segs; k++) {
      const target = (k / segs) * acc[DENSE];
      while (j < DENSE - 1 && acc[j + 1] < target) j++;
      const q = (target - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j]);
      const xn = ux[j] + (ux[j + 1] - ux[j]) * q,
        yn = uy[j] + (uy[j + 1] - uy[j]) * q;
      P.x = w * xn;
      P.y = yc + hh * yn;
      P.z = z;
      P.xn = xn;
      P.yn = yn;
      P.w = w;
      P.s = S.s;
      P.yt = S.yt;
      meta.push(S.s, yn, xn);
      put();
    }
  }
  const cap = (z) => {
    sampleRows(rows, z, S);
    P.x = 0;
    P.y = (S.yb + S.yt) / 2;
    P.z = z;
    P.xn = 0;
    P.yn = 0;
    P.w = S.w;
    P.s = S.s;
    P.yt = S.yt;
    put();
    return pos.length / 3 - 1;
  };
  const capA = cap(zF),
    capB = cap(zR);

  const lists = Array.from({ length: materials }, () => []);
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      const p = i * segs + j,
        q = i * segs + j2,
        r = (i + 1) * segs + j,
        s = (i + 1) * segs + j2;
      const m = classify(
        (meta[p * 3] + meta[r * 3]) / 2,
        (meta[p * 3 + 1] + meta[q * 3 + 1]) / 2,
        (meta[p * 3 + 2] + meta[q * 3 + 2]) / 2,
      );
      lists[m].push(p, r, q, q, r, s);
    }
  }
  for (let j = 0; j < segs; j++) {
    const j2 = (j + 1) % segs;
    lists[0].push(capA, j, j2);
    lists[0].push(capB, rings * segs + j2, rings * segs + j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const index = [];
  for (let m = 0; m < materials; m++) {
    geo.addGroup(index.length, lists[m].length, m);
    for (const v of lists[m]) index.push(v); // (a spread here overflows on big meshes)
  }
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// Shapes the plain lofted body into a car: arches, wheel wells, intakes, dark trim.
function bodySculpt(spec, B) {
  const R = spec.wheelR,
    archR = R + 0.075,
    inner = spec.wheelX - 0.17;
  const axles = [spec.axleZ, -spec.axleZ];
  const scoopEnd = -spec.axleZ + archR + 0.14;
  return (P) => {
    const sgn = Math.sign(P.x);
    const side = Math.abs(P.x) > 0.55 * P.w;
    // raised wings: the bodywork humps up over each wheel so the tyre sits inside it
    if (P.yn > 0) {
      for (const za of axles) {
        const dz = P.z - za;
        if (Math.abs(dz) > 1.2) continue;
        const need = Math.max(0, 2 * R + 0.1 - P.yt) + 0.035;
        P.y += need * Math.exp(-(dz * dz) / 0.22) * smooth(0.3, 0.72, Math.abs(P.xn)) * smooth(0, 0.45, P.yn);
      }
    }
    if (side) {
      // muscular arches: the metal swells out over each wheel, more at the back
      for (const za of axles) {
        const dz = P.z - za;
        P.x += sgn * (za < 0 ? 0.055 : 0.05) * Math.exp(-(dz * dz) / 0.3) * smooth(-0.7, 0.15, P.yn);
      }
      // air scoop cut into the flank ahead of the rear wheel
      if (spec.sideIntake && P.z < -0.1 && P.z > scoopEnd && Math.abs(P.yn) < 0.42) {
        const depth = 0.085 * smooth(-0.1, scoopEnd + 0.12, P.z) * (1 - (P.yn / 0.42) ** 2);
        P.x -= sgn * depth;
        if (P.z < scoopEnd + 0.16 && depth > 0.03) P.shade = 0.03;
      }
    }
    if (P.yn < -0.6) P.shade = 0.04; // dark sills and underside
    // wheel wells: everything inside the arch circle is pushed in behind the wheel
    for (const za of axles) {
      const d = Math.hypot(P.z - za, P.y - R);
      if (d < archR + 0.04 && Math.abs(P.x) > inner) {
        const k = smooth(archR + 0.04, archR - 0.13, d); // a soft flare into the well, not a hard edge
        P.x = sgn * (Math.abs(P.x) + (inner - Math.abs(P.x)) * k);
        P.shade = Math.min(P.shade, 1 - 0.985 * smooth(0.35, 0.8, k));
      }
    }
  };
}

// One wheel: tyre, rim with ten spokes. outer = +1 or -1, the side the pretty face is on.
function buildWheel(mats, outer) {
  const wheel = new THREE.Group();
  const prof = [
    [0.225, -0.125],
    [0.3, -0.125],
    [0.335, -0.095],
    [0.34, 0],
    [0.335, 0.095],
    [0.3, 0.125],
    [0.225, 0.125],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof, 36).rotateZ(Math.PI / 2), mats.tyre);
  tyre.castShadow = true;
  wheel.add(tyre);
  wheel.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.228, 0.22, 32, 1, true).rotateZ(Math.PI / 2), mats.rimDark),
  ); // barrel
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.226, 0.012, 8, 40).rotateY(Math.PI / 2), mats.rim);
  lip.position.x = outer * 0.118;
  wheel.add(lip);
  const spokeGeo = new THREE.BoxGeometry(0.022, 0.185, 0.026).translate(0, 0.135, 0);
  for (let k = 0; k < 5; k++) {
    for (const split of [-0.17, 0.17]) {
      // five pairs of thin spokes
      const spoke = new THREE.Mesh(spokeGeo, mats.rim);
      spoke.position.x = outer * 0.1;
      spoke.rotation.x = (k / 5) * Math.PI * 2 + split;
      wheel.add(spoke);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.05, 16).rotateZ(Math.PI / 2), mats.rim);
  hub.position.x = outer * 0.095;
  wheel.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateZ(Math.PI / 2), mats.rimDark);
  cap.position.x = outer * 0.124;
  wheel.add(cap);
  return wheel;
}

// The brake behind the spokes. It does not spin with the wheel.
function buildBrake(mats, outer) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.022, 32).rotateZ(Math.PI / 2), mats.disc);
  disc.position.x = outer * 0.05;
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.16), mats.caliper);
  caliper.position.set(outer * 0.055, 0.03, -0.15);
  caliper.rotation.x = -0.2;
  g.add(disc, caliper);
  return g;
}

// A soft dark patch on the road under a car, so it looks planted even without sunlight.
let shadowTex = null;
function groundShadow(halfW, noseZ, tailZ) {
  if (!shadowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2 + 0.9, noseZ - tailZ + 0.9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,
    }),
  );
  m.material.userData.own = true;
  m.position.set(0, 0.012, (noseZ + tailZ) / 2);
  m.name = 'ground-shadow';
  m.renderOrder = 1;
  return m;
}

// A soft round glow, used for the light halos.
let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

// ----- The garage: original cars. Each has its own shape, colour and handling.
// body / cabin rows are [z, halfWidth, yBottom, yTop] from nose to tail.
// The cabin always has six rows: screen base, screen top, roof, roof rear, rear glass, tail.
export const CARS = [
  {
    name: 'Vireo GT',
    blurb: 'Long-nosed grand tourer',
    paint: '#b3160f',
    caliper: '#e8c21a',
    wheelR: 0.35,
    axleZ: 1.36,
    wheelX: 0.79,
    spoiler: 'lip',
    mouthTop: -0.05,
    pipes: 2,
    handling: { engine: 8.5, vmax: 58, grip: 12, brake: 16, lock: 0.6, wheelbase: 2.6 },
    body: [
      [2.28, 0.7, 0.3, 0.5],
      [2.08, 0.86, 0.22, 0.58],
      [1.6, 0.93, 0.19, 0.68],
      [1.0, 0.95, 0.18, 0.75],
      [0.3, 0.95, 0.18, 0.79],
      [-0.5, 0.96, 0.18, 0.81],
      [-1.2, 0.98, 0.19, 0.85],
      [-1.75, 0.96, 0.22, 0.87],
      [-2.1, 0.89, 0.28, 0.85],
      [-2.26, 0.78, 0.36, 0.79],
    ],
    cabin: [
      [0.62, 0.68, 0.72, 0.78],
      [-0.02, 0.76, 0.76, 1.12],
      [-0.52, 0.77, 0.78, 1.19],
      [-0.98, 0.76, 0.8, 1.16],
      [-1.66, 0.68, 0.82, 0.97],
      [-2.06, 0.56, 0.82, 0.87],
    ],
  },
  {
    name: 'Tarn 8',
    blurb: 'Mid-engined, low and fast',
    paint: '#1747c9',
    caliper: '#e3301c',
    wheelR: 0.36,
    axleZ: 1.37,
    wheelX: 0.83,
    spoiler: 'wing',
    mouthTop: 0.1,
    sideIntake: true,
    pipes: 4,
    handling: { engine: 11.5, vmax: 78, grip: 14, brake: 19, lock: 0.55, wheelbase: 2.7 },
    body: [
      [2.22, 0.72, 0.26, 0.43],
      [2.03, 0.89, 0.2, 0.49],
      [1.6, 0.97, 0.17, 0.57],
      [1.0, 0.99, 0.16, 0.66],
      [0.3, 0.99, 0.16, 0.73],
      [-0.5, 1.0, 0.16, 0.81],
      [-1.2, 1.02, 0.17, 0.87],
      [-1.8, 1.0, 0.2, 0.89],
      [-2.12, 0.94, 0.27, 0.87],
      [-2.27, 0.82, 0.36, 0.81],
    ],
    cabin: [
      [1.32, 0.68, 0.6, 0.64],
      [0.56, 0.76, 0.68, 1.03],
      [0.06, 0.77, 0.72, 1.1],
      [-0.44, 0.76, 0.78, 1.08],
      [-1.26, 0.66, 0.84, 0.95],
      [-1.88, 0.5, 0.86, 0.9],
    ],
  },
  {
    name: 'Wren Cup',
    blurb: 'Light mid-engined racer',
    paint: '#e3a50f',
    caliper: '#1d1f22',
    wheelR: 0.32,
    axleZ: 1.18,
    wheelX: 0.75,
    spoiler: 'roof',
    mouthTop: 0.0,
    pipes: 1,
    handling: { engine: 6.8, vmax: 50, grip: 12.5, brake: 16, lock: 0.7, wheelbase: 2.3 },
    body: [
      [1.95, 0.66, 0.32, 0.56],
      [1.8, 0.8, 0.25, 0.66],
      [1.5, 0.86, 0.22, 0.76],
      [1.05, 0.88, 0.21, 0.83],
      [0.4, 0.88, 0.21, 0.88],
      [-0.3, 0.89, 0.21, 0.9],
      [-0.95, 0.9, 0.22, 0.92],
      [-1.5, 0.89, 0.25, 0.93],
      [-1.82, 0.84, 0.3, 0.91],
      [-1.95, 0.74, 0.38, 0.84],
    ],
    cabin: [
      [0.92, 0.66, 0.82, 0.86],
      [0.4, 0.73, 0.86, 1.32],
      [-0.3, 0.74, 0.88, 1.38],
      [-1.05, 0.73, 0.88, 1.36],
      [-1.62, 0.69, 0.88, 1.16],
      [-1.9, 0.62, 0.88, 0.93],
    ],
  },
  // the next three: body rows only for the rare case that their model does not load
  {
    name: 'Kestrel R',
    blurb: 'Light rally coupé, at home on dirt',
    rally: true,
    paint: '#c41a12',
    caliper: '#d9d9d9',
    wheelR: 0.3,
    axleZ: 1.25,
    wheelX: 0.72,
    spoiler: 'lip',
    mouthTop: 0,
    pipes: 1,
    handling: { engine: 7.6, vmax: 54, grip: 13.4, brake: 16, lock: 0.68, wheelbase: 2.49 },
    body: [
      [1.95, 0.66, 0.32, 0.56],
      [1.8, 0.8, 0.25, 0.66],
      [1.5, 0.86, 0.22, 0.76],
      [1.05, 0.88, 0.21, 0.83],
      [0.4, 0.88, 0.21, 0.88],
      [-0.3, 0.89, 0.21, 0.9],
      [-0.95, 0.9, 0.22, 0.92],
      [-1.5, 0.89, 0.25, 0.93],
      [-1.82, 0.84, 0.3, 0.91],
      [-1.95, 0.74, 0.38, 0.84],
    ],
    cabin: [
      [0.92, 0.66, 0.82, 0.86],
      [0.4, 0.73, 0.86, 1.32],
      [-0.3, 0.74, 0.88, 1.38],
      [-1.05, 0.73, 0.88, 1.36],
      [-1.62, 0.69, 0.88, 1.16],
      [-1.9, 0.62, 0.88, 0.93],
    ],
  },
  {
    name: 'Torrent V8',
    blurb: 'Big-engined muscle car',
    loud: true,
    paint: '#c8701a',
    caliper: '#202020',
    wheelR: 0.33,
    axleZ: 1.37,
    wheelX: 0.86,
    spoiler: 'lip',
    mouthTop: 0,
    pipes: 2,
    handling: { engine: 10.2, vmax: 67, grip: 11.2, brake: 14, lock: 0.55, wheelbase: 2.74 },
    body: [
      [1.95, 0.66, 0.32, 0.56],
      [1.8, 0.8, 0.25, 0.66],
      [1.5, 0.86, 0.22, 0.76],
      [1.05, 0.88, 0.21, 0.83],
      [0.4, 0.88, 0.21, 0.88],
      [-0.3, 0.89, 0.21, 0.9],
      [-0.95, 0.9, 0.22, 0.92],
      [-1.5, 0.89, 0.25, 0.93],
      [-1.82, 0.84, 0.3, 0.91],
      [-1.95, 0.74, 0.38, 0.84],
    ],
    cabin: [
      [0.92, 0.66, 0.82, 0.86],
      [0.4, 0.73, 0.86, 1.32],
      [-0.3, 0.74, 0.88, 1.38],
      [-1.05, 0.73, 0.88, 1.36],
      [-1.62, 0.69, 0.88, 1.16],
      [-1.9, 0.62, 0.88, 0.93],
    ],
  },
  {
    name: 'Bastion',
    blurb: 'Armoured truck: slow, but shrugs off hits',
    heavy: true,
    paint: '#55603f',
    caliper: '#202020',
    wheelR: 0.48,
    axleZ: 2.0,
    wheelX: 1.0,
    spoiler: 'lip',
    mouthTop: 0,
    pipes: 1,
    handling: { engine: 7.2, vmax: 46, grip: 11.8, brake: 13, lock: 0.5, wheelbase: 4.0 },
    body: [
      [1.95, 0.66, 0.32, 0.56],
      [1.8, 0.8, 0.25, 0.66],
      [1.5, 0.86, 0.22, 0.76],
      [1.05, 0.88, 0.21, 0.83],
      [0.4, 0.88, 0.21, 0.88],
      [-0.3, 0.89, 0.21, 0.9],
      [-0.95, 0.9, 0.22, 0.92],
      [-1.5, 0.89, 0.25, 0.93],
      [-1.82, 0.84, 0.3, 0.91],
      [-1.95, 0.74, 0.38, 0.84],
    ],
    cabin: [
      [0.92, 0.66, 0.82, 0.86],
      [0.4, 0.73, 0.86, 1.32],
      [-0.3, 0.74, 0.88, 1.38],
      [-1.05, 0.73, 0.88, 1.36],
      [-1.62, 0.69, 0.88, 1.16],
      [-1.9, 0.62, 0.88, 0.93],
    ],
  },
];

// Builds a car from its downloaded model, with our own lamps and light beam added.
// Paint colours you can pick. hue is where on the colour wheel (0 red … 0.33 green … 0.66 blue).
export const PAINTS = [
  { name: 'Original', css: '#888' },
  { name: 'Red', hue: 0.0, sat: 1, val: 1, css: '#c8201c' },
  { name: 'Orange', hue: 0.07, sat: 1, val: 1.1, css: '#e2761b' },
  { name: 'Yellow', hue: 0.14, sat: 1, val: 1.3, css: '#e3c21f' },
  { name: 'Green', hue: 0.37, sat: 0.9, val: 0.9, css: '#1f9a4c' },
  { name: 'Blue', hue: 0.61, sat: 1, val: 1, css: '#1c4fc8' },
  { name: 'Purple', hue: 0.78, sat: 0.9, val: 0.9, css: '#7a2bc0' },
  { name: 'Silver', hue: 0.6, sat: 0.06, val: 1.9, css: '#c9ccd1' },
  { name: 'Black', hue: 0.6, sat: 0.1, val: 0.14, css: '#17181a' },
];
// A copy of a paint material that recolours only the painted part of its picture.
// With wear = { looks, dims, toCar, spots } it also draws the stripes and number; such a copy belongs to one car.
function repainted(mat, baseHue, p, wear = null) {
  const m = mat.clone();
  m.userData.clean = { color: m.color.clone(), roughness: m.roughness }; // remembered once, before any dirt
  m.envMap = mat.envMap;
  const uPaint = { value: new THREE.Vector4(baseHue, p.hue ?? baseHue, p.sat ?? 1, p.val ?? 1) };
  m.userData.own = true;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPaint = uPaint;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform vec4 uPaint;
vec3 rrHsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x); }
vec3 rrRgb(vec3 c){ vec4 K=vec4(1.,2./3.,1./3.,3.); vec3 p=abs(fract(c.xxx+K.xyz)*6.-K.www); return c.z*mix(K.xxx,clamp(p-K.xxx,0.,1.),c.y); }
${wear ? LIVERY_HEAD : ''}
void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float on = 0.;
{ vec3 h = rrHsv(diffuseColor.rgb);
  float dh = abs(fract(h.x - uPaint.x + 0.5) - 0.5);
  float w = (1.0 - smoothstep(0.09, 0.17, dh)) * smoothstep(0.1, 0.3, h.y);
  vec3 to = rrRgb(vec3(fract(h.x - uPaint.x + uPaint.y), clamp(h.y * uPaint.z, 0., 1.), clamp(h.z * uPaint.w, 0., 1.)));
  on = w; diffuseColor.rgb = mix(diffuseColor.rgb, to, w); }
${wear ? LIVERY_BODY : ''}`,
      );
    if (wear) dress(shader, wear.looks, wear.dims, wear.toCar, wear.spots);
  };
  m.customProgramCacheKey = () => (wear ? 'rr-livery' : 'rr-paint');
  return m;
}

// Frees what one built car made for itself. Shapes and paints shared with the loaded model are kept.
export function disposeCar(root) {
  root.traverse((o) => {
    if (o.isLight) o.dispose();
    if (o.isSkinnedMesh) o.skeleton.dispose();
    else if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.isSprite || o.material?.userData?.own) o.material.dispose();
  });
}
// How wet the road is. The lamps of every car are mirrored in it as long streaks towards you.
export const wetShine = { value: 0 };
let streakTex = null;
function streakTexture() {
  if (streakTex) return streakTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d'),
    img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const v = y / 127,
        w = 0.055 + 0.07 * v;
      const k = [0.24, 0.76].reduce((a, m) => a + Math.exp(-(((x / 127 - m) / w) ** 2)), 0);
      const o = (y * 128 + x) * 4;
      // broken up a little, as the road is not a mirror
      const rough = 0.82 + 0.18 * Math.sin(y * 1.7 + Math.sin(x * 0.9) * 2);
      img.data[o] =
        img.data[o + 1] =
        img.data[o + 2] =
          255 * Math.min(1, k) * (1 - v) ** 1.6 * Math.min(1, v * 14) * rough;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  streakTex = new THREE.CanvasTexture(c);
  streakTex.flipY = false; // the bright end is under the lamp
  return streakTex;
}
// end: 1 at the nose, -1 at the tail
function lampStreaks(car, z, end, color, wide = 1.9, long = 6) {
  const mat = new THREE.MeshBasicMaterial({
    map: streakTexture(),
    color,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    fog: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const geo = new THREE.PlaneGeometry(wide, long);
  geo.rotateX(-Math.PI / 2);
  if (end > 0) geo.rotateY(Math.PI);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, 0.035, z + (end * long) / 2);
  m.visible = false;
  m.name = 'streaks';
  car.add(m);
  return (k) => {
    mat.opacity = Math.min(1, k * wetShine.value);
    m.visible = mat.opacity > 0.02;
  };
}

// beam: only your own car throws real light on the road; every extra light slows the whole picture
export function buildFromTemplate(t, paint = 0, withBeam = false, looks = PLAIN) {
  const car = new THREE.Group();
  const dims = t.dims;
  // lamp positions: given for the three main cars, worked out from the size for the rest
  const d = {
    head: [dims.halfW * 0.68, dims.top * 0.5, dims.noseZ - 0.12],
    tail: [dims.halfW * 0.72, dims.top * 0.58, dims.tailZ + 0.06],
    ...t.def,
  };
  const body = t.body.clone(true);
  const own = []; // this car's own repainted materials
  const axle = (front) => t.wheels.find((w) => !!w.front === front)?.pos.z ?? (front ? 1.3 : -1.3);
  const finish = newFinish(dims, [axle(true), axle(false)]);
  if (!withBeam) finish.dirt.value = 0.12 + Math.random() * 0.3; // the others have been driven too
  const glass = new Map(); // your own car's windows, which clear when you sit behind them
  const p = PAINTS[paint];
  const tails = []; // this car's own lamp materials, so one car braking does not light another's lamps
  {
    // every car gets its own copy of the paint, so one car can be recoloured, dirtied or scuffed alone
    const made = new Map(),
      dressed = looks[0] > 0 || looks[2] > 0;
    const spots = t.def.spots ?? [-0.25, dims.top * 0.47, -0.45, 0.25]; // the number: door [forward, up], roof [forward], half its size
    if (dressed) body.updateMatrixWorld(true);
    body.traverse((o) => {
      if (!o.isMesh) return;
      const src = o.material;
      if (dressed && t.paint?.includes(src)) {
        // parts that sit differently in the model need their own copy, to know where on the car they are
        const key = `${src.uuid}:${o.matrixWorld.elements.map((v) => v.toFixed(3))}`;
        if (!made.has(key)) {
          const m = repainted(src, t.def.paintHue ?? 0, p, { looks, dims, spots, toCar: o.matrixWorld.clone() });
          made.set(key, m);
          own.push(m);
          if (src.userData.tail) tails.push(m);
        }
        o.material = made.get(key);
      } else if (t.paint?.includes(src)) {
        if (!made.has(src)) {
          let m;
          if (p?.hue !== undefined) m = repainted(src, t.def.paintHue ?? 0, p);
          else {
            m = src.clone();
            m.userData.own = true;
            m.userData.clean = { color: m.color.clone(), roughness: m.roughness };
          }
          m.color.copy(m.userData.clean.color);
          m.roughness = m.userData.clean.roughness;
          made.set(src, m);
          own.push(m);
          if (src.userData.tail) tails.push(m);
        }
        o.material = made.get(src);
      } else if (t.tailMats.includes(src)) {
        if (!made.has(src)) {
          const m = src.clone();
          m.userData.own = true;
          made.set(src, m);
          tails.push(m);
        }
        o.material = made.get(src);
      } else if (withBeam && (src.transparent || /glass/i.test(src.name)) && !t.headMats.includes(src)) {
        if (!glass.has(src)) {
          const m = src.clone();
          m.envMap = src.envMap;
          m.userData.own = true;
          glass.set(src, m);
        }
        o.material = glass.get(src);
      }
      if (own.includes(o.material)) followCar(o, car, finish);
    });
    for (const m of own) giveFinish(m, finish);
  }
  // Sitting in the car: windows you can see through, and painted parts round you become trim.
  function inside(on) {
    finish.cabin.value = on && t.def.seat ? t.def.seat[2] + (t.def.trimTo ?? 0.72) : -99;
    for (const [src, m] of glass) {
      m.transparent = on || src.transparent;
      m.opacity = on ? 0.07 : src.opacity;
      m.depthWrite = on ? false : src.depthWrite;
      m.needsUpdate = true;
    }
  }
  car.add(body);
  car.add(groundShadow(dims.halfW, dims.noseZ, dims.tailZ));
  const wheels = [],
    pivots = [],
    rims = [];
  for (const w of t.wheels) {
    const pivot = new THREE.Group();
    pivot.position.copy(w.pos);
    const spin = w.spin.clone(true);
    spin.position.set(0, 0, 0);
    if (looks[3]) {
      spin.updateMatrixWorld(true);
      spin.traverse((o) => {
        if (o.isMesh) {
          o.material = rimPaint(o.material, looks, w.radius, o.matrixWorld.clone());
          rims.push(o.material);
        }
      });
    }
    pivot.add(spin);
    if (w.brake) {
      const b = w.brake.clone(true);
      b.position.set(0, 0, 0);
      pivot.add(b);
    }
    car.add(pivot);
    wheels.push(spin);
    if (w.front) pivots.push(pivot);
  }
  const glowMat = (color) =>
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    });
  const headGlow = [],
    tailGlow = [];
  for (const side of [-1, 1]) {
    const hg = new THREE.Sprite(glowMat('#dfeaff'));
    hg.position.set(side * d.head[0], d.head[1], d.head[2]);
    const tg = new THREE.Sprite(glowMat('#ff2a14'));
    tg.position.set(side * d.tail[0], d.tail[1], d.tail[2]);
    car.add(hg, tg);
    headGlow.push(hg);
    tailGlow.push(tg);
  }
  // a car whose own lamps are hidden behind solid covers gets small lit lenses
  const lensMats = [];
  if (d.lens) {
    const lm = new THREE.MeshStandardMaterial({
      color: '#dfe6ee',
      emissive: '#eaf2ff',
      emissiveIntensity: 0.6,
      roughness: 0.2,
      metalness: 0.4,
    });
    lm.userData.own = true;
    lensMats.push(lm);
    const lg = new THREE.SphereGeometry(1, 16, 10);
    for (const side of [-1, 1])
      for (const [x, y, z, sx, sy, sz] of d.lens) {
        const m = new THREE.Mesh(lg, lm);
        m.position.set(side * x, y, z);
        m.scale.set(sx, sy, sz);
        car.add(m);
      }
  }
  const redStreaks = lampStreaks(car, dims.tailZ, -1, '#ff2410'),
    whiteStreaks = lampStreaks(car, dims.noseZ, 1, '#cfdcff');
  let beam = null;
  if (withBeam) {
    beam = new THREE.SpotLight('#fff3dc', 0, 190, 0.56, 1, 1);
    beam.position.set(0, 0.62, dims.noseZ - 0.2);
    beam.target.position.set(0, -0.6, dims.noseZ + 26);
    car.add(beam, beam.target);
  }
  const lights = {
    set({ head = false, power = 300, brake = false, env = 1 }) {
      for (const m of t.envMats) m.envMapIntensity = env;
      for (const m of own) m.envMapIntensity = env;
      for (const m of rims) m.envMapIntensity = env;
      for (const m of tails) {
        m.envMapIntensity = env;
        m.emissiveIntensity = brake ? 7 : head ? 1.8 : 0.5;
      }
      for (const m of t.headMats) m.emissiveIntensity = head ? 6 : 0.6;
      for (const m of lensMats) m.emissiveIntensity = head ? 7 : 0.5;
      if (beam) beam.intensity = head ? power : 0;
      redStreaks(brake ? 1 : head ? 0.7 : 0);
      whiteStreaks(head ? 0.55 : 0);
      for (const g of headGlow) {
        g.scale.setScalar(head ? 0.95 : 0.22);
        g.material.opacity = head ? 0.9 : 0.35;
      }
      for (const g of tailGlow) {
        g.scale.setScalar(brake ? 0.85 : head ? 0.42 : 0.2);
        g.material.opacity = brake ? 0.95 : head ? 0.7 : 0.3;
      }
    },
  };
  lights.set({});
  car.rotation.order = 'YXZ';
  return { car, wheels, pivots, lights, noseZ: dims.noseZ, tailZ: dims.tailZ, paintMats: own, finish, inside };
}

export function buildCarModel(envMap, spec = CARS[0], colour = 0, withBeam = false, looks = PLAIN) {
  const template = carTemplates[CARS.indexOf(spec)];
  if (template) return buildFromTemplate(template, colour, withBeam, looks);
  const car = new THREE.Group();
  const R = spec.wheelR,
    K = R / BASE_WHEEL_R;
  const env = { envMap, envMapIntensity: 1.15 };
  // deep metallic paint under a glossy clear coat; darker areas are painted in by the sculpt pass
  const paint = new THREE.MeshPhysicalMaterial({
    color: spec.paint,
    roughness: 0.38,
    metalness: 0.7,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    vertexColors: true,
    ...env,
  });
  const solidPaint = paint.clone();
  solidPaint.vertexColors = false;
  const trim = new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 0.45, metalness: 0.3, ...env });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#080d11',
    roughness: 0.03,
    metalness: 0.95,
    clearcoat: 1,
    ...env,
  });
  const lens = new THREE.MeshPhysicalMaterial({
    color: '#15181c',
    roughness: 0.05,
    metalness: 0.9,
    clearcoat: 1,
    ...env,
  });
  const mats = {
    tyre: new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.88 }),
    rim: new THREE.MeshStandardMaterial({ color: '#d4d8dd', roughness: 0.22, metalness: 0.95, ...env }),
    rimDark: new THREE.MeshStandardMaterial({ color: '#1d2024', roughness: 0.5, metalness: 0.7, ...env }),
    disc: new THREE.MeshStandardMaterial({ color: '#8a8e93', roughness: 0.4, metalness: 0.9, ...env }),
    caliper: new THREE.MeshStandardMaterial({ color: spec.caliper, roughness: 0.4, metalness: 0.2 }),
  };
  const headMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eaf2ff', emissiveIntensity: 2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#400000', emissive: '#ff1408', emissiveIntensity: 1 });
  const reverseMat = new THREE.MeshStandardMaterial({ color: '#d8d8d8', emissive: '#ffffff', emissiveIntensity: 0 });
  for (const m of [paint, solidPaint, trim, glass]) m.side = THREE.DoubleSide;

  const add = (geo, mat, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    car.add(m);
    return m;
  };

  // The model faces +Z; its right side is -X.
  const B = spec.body,
    C = spec.cabin;
  const zF = B[0][0],
    zR = B[B.length - 1][0];
  const at = (z) => sampleRows(B, z, {});
  const rear = at(zR + 0.04),
    deck = at(zR + 0.45);

  add(loft(B, { n: 3.6, taper: 0.09, sculpt: bodySculpt(spec, B) }), paint);

  // cabin: glass all round, painted roof and slim pillars
  add(
    loft(C, {
      rings: 90,
      segs: 72,
      n: 3.0,
      taper: 0.27,
      round: 0.02,
      materials: 2,
      classify: (s, yn) => {
        const top = yn > 0.55;
        if (s < 0.2) return 1; // windscreen
        if (s < 0.225) return 0; // A pillar and roof edge
        if (s < 0.62) return top || (s > 0.44 && s < 0.465) ? 0 : 1; // roof, B pillar, side glass
        if (s < 0.93) return top ? 1 : 0; // rear window between painted buttresses
        return 0;
      },
    }),
    [solidPaint, glass],
  );

  // Half-width of the sculpted body at a given z and height (used to lay trim on the surface).
  const bodyGeo = car.children[0].geometry,
    bp = bodyGeo.attributes.position;
  const surfaceX = (z, y) => {
    let best = 0,
      bd = 1e9;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i);
      if (x < 0.3) continue;
      const d = Math.abs(bp.getZ(i) - z) + Math.abs(bp.getY(i) - y);
      if (d < bd) {
        bd = d;
        best = x;
      }
    }
    return best + 0.004;
  };

  // ----- wheels and brakes
  const wheels = [];
  const pivots = [];
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    const z = sz * spec.axleZ;
    const pivot = new THREE.Group();
    pivot.position.set(sx * spec.wheelX, R, z);
    const wheel = buildWheel(mats, sx);
    wheel.scale.setScalar(K);
    const brake = buildBrake(mats, sx);
    brake.scale.setScalar(K);
    pivot.add(wheel, brake);
    car.add(pivot);
    wheels.push(wheel);
    if (sz > 0) pivots.push(pivot);
    // a slim dark moulding following the arch edge, hugging the bodywork
    const pts = [];
    const aR = R + 0.075;
    for (let k = 0; k <= 40; k++) {
      const ang = -0.12 * Math.PI + (k / 40) * 1.24 * Math.PI;
      const py = R + Math.sin(ang) * aR,
        pz = z + Math.cos(ang) * aR;
      if (py < at(pz).yb + 0.02) continue;
      pts.push(new THREE.Vector3(sx * surfaceX(pz, py), py, pz));
    }
    if (pts.length > 3)
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.014, 6), trim, 0, 0, 0, false);
  }

  // ----- lights
  const glowMat = (color) =>
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    });
  const headGlow = [],
    tailGlow = [];
  const ballGeo = new THREE.SphereGeometry(1, 18, 12);
  for (const side of [-1, 1]) {
    // headlamp: a swept-back dark lens set into the wing, a bright light blade and two projector lamps
    const hz = zF - 0.42,
      h = at(hz);
    const hx = side * h.w * 0.64,
      hy = h.yt - 0.035;
    const unit = new THREE.Group();
    unit.position.set(hx, hy, hz);
    unit.rotation.set(-0.2, side * 0.3, 0);
    const shell = new THREE.Mesh(ballGeo, lens);
    shell.scale.set(0.17, 0.05, 0.3);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.03), headMat);
    blade.position.set(0, 0.04, 0.19);
    unit.add(shell, blade);
    for (const o of [-0.045, 0.05]) {
      const lamp = new THREE.Mesh(ballGeo, headMat);
      lamp.scale.setScalar(0.036);
      lamp.position.set(o * 1.3, 0.036, 0.08 - Math.abs(o) * 0.6);
      unit.add(lamp);
    }
    car.add(unit);
    const hg = new THREE.Sprite(glowMat('#dfeaff'));
    hg.position.set(hx, hy + 0.03, hz + 0.24);
    car.add(hg);
    headGlow.push(hg);

    // tail lamp: a slim light blade wrapping the corner
    const tx = side * rear.w * 0.6,
      ty = rear.yt - 0.085;
    const tl = add(new THREE.BoxGeometry(rear.w * 0.56, 0.035, 0.05), tailMat, tx, ty, zR + 0.045, false);
    tl.rotation.y = -side * 0.22;
    const tg = new THREE.Sprite(glowMat('#ff2a14'));
    tg.position.set(tx, ty, zR - 0.02);
    car.add(tg);
    tailGlow.push(tg);
    add(new THREE.BoxGeometry(0.09, 0.03, 0.03), reverseMat, side * rear.w * 0.3, rear.yb + 0.17, zR + 0.01, false);
  }
  add(new THREE.BoxGeometry(rear.w * 0.62, 0.012, 0.03), tailMat, 0, rear.yt - 0.085, zR + 0.02, false); // thin bar joining the lamps

  // real light thrown on the road ahead
  const redStreaks = lampStreaks(car, zR, -1, '#ff2410'),
    whiteStreaks = lampStreaks(car, zF, 1, '#cfdcff');
  let beam = null;
  if (withBeam) {
    beam = new THREE.SpotLight('#fff3dc', 0, 190, 0.56, 1, 1);
    beam.position.set(0, 0.62, zF - 0.2);
    beam.target.position.set(0, -0.6, zF + 26);
    car.add(beam, beam.target);
  }

  const envMats = [paint, solidPaint, trim, glass, lens, mats.rim, mats.rimDark, mats.disc];
  const lights = {
    // head: headlamps on; power: how strong the beam is; brake / reverse: pedals
    // env: how strongly the paint mirrors the sky (low in the evening)
    set({ head = false, power = 300, brake = false, reverse = false, env = 1 }) {
      for (const m of envMats) m.envMapIntensity = 1.15 * env;
      headMat.emissiveIntensity = head ? 9 : 2.2;
      tailMat.emissiveIntensity = brake ? 9 : head ? 2.4 : 1;
      reverseMat.emissiveIntensity = reverse ? 5 : 0;
      if (beam) beam.intensity = head ? power : 0;
      redStreaks(brake ? 1 : head ? 0.7 : 0);
      whiteStreaks(head ? 0.55 : 0);
      for (const g of headGlow) {
        g.scale.setScalar(head ? 0.95 : 0.3);
        g.material.opacity = head ? 0.9 : 0.5;
      }
      for (const g of tailGlow) {
        g.scale.setScalar(brake ? 0.8 : head ? 0.4 : 0.28);
        g.material.opacity = brake ? 0.95 : head ? 0.7 : 0.45;
      }
    },
  };
  lights.set({});

  // ----- details
  // front air intake: a dark oval mouth set into the nose, with a smaller duct either side
  const tip = at(zF - 0.05),
    nh = tip.yt - tip.yb;
  const mouth = add(ballGeo, trim, 0, tip.yb + nh * (0.42 + spec.mouthTop * 0.3), zF - 0.06, false);
  mouth.scale.set(tip.w * 0.44, nh * 0.25, 0.09);
  for (const side of [-1, 1]) {
    const duct = add(ballGeo, trim, side * tip.w * 0.62, tip.yb + nh * 0.4, zF - 0.16, false);
    duct.scale.set(tip.w * 0.14, nh * 0.17, 0.1);
    duct.rotation.y = side * 0.5;
  }
  add(new THREE.BoxGeometry(rear.w * 1.5, 0.11, 0.06), trim, 0, rear.yb + 0.045, zR + 0.05, false); // dark rear valance
  const nose = at(zF - 0.1);
  add(new THREE.BoxGeometry(nose.w * 1.7, 0.022, 0.2), trim, 0, nose.yb + 0.005, zF - 0.14, false); // front splitter
  for (const fx of [-0.42, -0.14, 0.14, 0.42]) {
    // diffuser fins
    add(new THREE.BoxGeometry(0.018, 0.1, 0.26), trim, fx * rear.w * 1.5, rear.yb + 0.01, zR + 0.12, false);
  }
  add(
    new THREE.BoxGeometry(0.44, 0.1, 0.02),
    new THREE.MeshStandardMaterial({ color: '#e8e8e2', roughness: 0.6 }),
    0,
    rear.yb + 0.2,
    zR - 0.012,
    false,
  ); // number plate (blank)
  const pipeGeo = new THREE.CylinderGeometry(0.042, 0.048, 0.14, 16, 1, true).rotateX(Math.PI / 2);
  const pipeX = spec.pipes === 1 ? [0.5] : spec.pipes === 2 ? [-0.55, 0.55] : [-0.62, -0.48, 0.48, 0.62];
  for (const px of pipeX)
    add(pipeGeo, mats.rim, px * rear.w, rear.yb + 0.03, zR + 0.015, false).material.side = THREE.DoubleSide;
  for (const side of [-1, 1]) {
    const mx = side * (C[1][1] + 0.13),
      my = C[1][2] + 0.17,
      mz = C[1][0] + 0.1;
    const mirror = add(ballGeo, solidPaint, mx, my, mz);
    mirror.scale.set(0.085, 0.05, 0.06);
    const stalk = add(new THREE.BoxGeometry(0.16, 0.018, 0.035), trim, mx - side * 0.1, my - 0.035, mz, false);
    stalk.rotation.z = side * 0.25;
  }

  if (spec.spoiler === 'lip') {
    // small ducktail on the boot
    const lip = add(new THREE.BoxGeometry(deck.w * 1.5, 0.028, 0.2), solidPaint, 0, deck.yt + 0.005, zR + 0.3);
    lip.rotation.x = 0.24;
  } else if (spec.spoiler === 'wing') {
    // raised wing on two struts
    const wz = zR + 0.24,
      wy = deck.yt + 0.25;
    const wing = add(new THREE.BoxGeometry(rear.w * 2.15, 0.03, 0.3), trim, 0, wy, wz);
    wing.rotation.x = 0.12;
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.035, 0.28, 0.14), trim, side * 0.48, wy - 0.13, wz + 0.04);
      add(new THREE.BoxGeometry(0.025, 0.13, 0.34), solidPaint, side * rear.w * 1.075, wy + 0.02, wz); // end plates
    }
  } else if (spec.spoiler === 'roof') {
    // little spoiler at the back of the roof
    const rs = add(new THREE.BoxGeometry(C[3][1] * 1.2, 0.028, 0.28), trim, 0, C[3][3] - 0.045, C[3][0] - 0.34);
    rs.rotation.x = 0.1;
  }

  car.rotation.order = 'YXZ';
  return { car, wheels, pivots, lights, noseZ: zF, tailZ: zR };
}

// Puts everything except the wheels into one group, so the body can lean and dip on its
// springs while the wheels stay on the road. Returns that group.
export function splitBody(built) {
  const car = built.car,
    keep = new Set();
  const mark = (w) => {
    let o = w;
    while (o && o.parent !== car) o = o.parent;
    if (o) keep.add(o);
  };
  built.wheels.forEach(mark);
  built.pivots.forEach(mark);
  const body = new THREE.Group();
  for (const c of [...car.children]) if (!keep.has(c) && c.name !== 'ground-shadow') body.add(c);
  car.add(body);
  built.body = body;
  return body;
}
