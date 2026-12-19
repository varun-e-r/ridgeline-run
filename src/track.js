// The road and the ground are defined here, in one place.
// Everything else (terrain mesh, road mesh, car, camera) asks this file for heights.
import * as THREE from 'three';

export const ROAD_HALF = 4.5; // half the road width, metres
export const WATER_Y = -2.5;
const SAMPLE_SPACING = 1.7;   // metres between road samples
const BLEND = 85;             // beyond this distance from the road the ground is pure hills
const CELL = 100;             // size of the lookup grid cells, must be >= BLEND

// Route shape: a big ring whose radius wobbles at three scales (long sweepers,
// medium bends, short hairpins) while the height climbs and falls around the lap.
export const ROUTES = [
  { name: 'Ridgeline', blurb: 'Long and fast', K: 72, r0: 700, r3: 200, r7: 90, r11: 30, p3: 0.6, p7: 2.1, p11: 4.0, y0: 50, y1: 28, y3: 8, y7: 2 },
  { name: 'Lakeside', blurb: 'Short and twisty', K: 72, r0: 500, r3: 105, r7: 62, r11: 24, p3: 2.3, p7: 0.4, p11: 1.2, y0: 42, y1: 15, y3: 9, y7: 3 },
];
let SHAPE = ROUTES[0];
export let WORLD_RADIUS = 1020; // furthest the road gets from the centre (set when the route is built)

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Rolling hills, a lake basin in the middle of the loop, and mountains far out.
function hills(x, z) {
  const r = Math.hypot(x, z);
  let h = 50;
  h += 30 * Math.sin(x * 0.0034 + 1) * Math.cos(z * 0.0041);
  h += 14 * Math.sin(x * 0.009 + z * 0.007);
  h += 6 * Math.sin(x * 0.021) * Math.sin(z * 0.019);
  h += 2 * Math.sin(x * 0.06) * Math.sin(z * 0.055);
  h -= 115 * Math.exp(-(r / 300) * (r / 300));
  h += Math.max(0, r - (WORLD_RADIUS + 30)) * 0.4;
  return h;
}

export function buildTrack(route = 0) {
  SHAPE = ROUTES[route] || ROUTES[0];
  WORLD_RADIUS = SHAPE.r0 + SHAPE.r3 + SHAPE.r7 + SHAPE.r11;
  const pts = [];
  const S = SHAPE;
  for (let k = 0; k < S.K; k++) {
    const a = (k / S.K) * Math.PI * 2;
    const r = S.r0 + S.r3 * Math.sin(3 * a + S.p3) + S.r7 * Math.sin(7 * a + S.p7) + S.r11 * Math.sin(11 * a + S.p11);
    const y = S.y0 + S.y1 * Math.sin(a + 0.4) + S.y3 * Math.sin(3 * a + 1.3) + S.y7 * Math.sin(7 * a + 0.5);
    pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  curve.arcLengthDivisions = 4000;
  const length = curve.getLength();
  const N = Math.round(length / SAMPLE_SPACING);
  const sp = curve.getSpacedPoints(N); // N + 1 points, last equals first

  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const pz = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    px[i] = sp[i].x; py[i] = sp[i].y; pz[i] = sp[i].z;
  }

  // Lookup grid: which road samples fall in each 100 m cell. Makes "nearest road point"
  // fast anywhere in a world this size.
  const grid = new Map();
  const key = (cx, cz) => cx * 4096 + cz;
  for (let i = 0; i < N; i++) {
    const k = key(Math.floor(px[i] / CELL), Math.floor(pz[i] / CELL));
    let cell = grid.get(k);
    if (!cell) grid.set(k, (cell = []));
    cell.push(i);
  }

  // Refine: project (x, z) onto the two road segments touching sample `best`.
  function project(x, z, best, out) {
    let bestD2 = Infinity;
    for (let s = 0; s < 2; s++) {
      const a = s === 0 ? (best - 1 + N) % N : best;
      const b = (a + 1) % N;
      const ax = px[a], az = pz[a];
      const dx = px[b] - ax, dz = pz[b] - az;
      const L2 = dx * dx + dz * dz;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
      const cx = ax + dx * t, cz = az + dz * t;
      const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (d2 < bestD2) {
        bestD2 = d2;
        const L = Math.sqrt(L2);
        out.i = a;                        // segment start index
        out.t = t;                        // 0..1 along the segment
        out.x = cx; out.z = cz;           // closest point
        out.y = py[a] + (py[b] - py[a]) * t;
        out.fx = dx / L; out.fz = dz / L; // road direction
        // signed sideways offset: positive = right of the driving direction
        out.lat = (x - cx) * -out.fz + (z - cz) * out.fx;
      }
    }
    out.d = Math.sqrt(bestD2);
    return out;
  }

  // Closest point on the road centre line to (x, z).
  // hint >= 0: search around that sample (fast path for moving objects).
  // hint < 0: use the grid. If the road is more than ~100 m away this reports
  //           out.i = -1 and a huge out.d, which is all the terrain needs to know.
  function nearest(x, z, hint = -1, out = {}) {
    let best = -1;
    let bd = Infinity;
    if (hint >= 0) {
      for (let k = -30; k <= 30; k++) {
        const i = (hint + k + N) % N;
        const dx = x - px[i], dz = z - pz[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = i; }
      }
    } else {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const cell = grid.get(key(gx, gz));
          if (!cell) continue;
          for (let c = 0; c < cell.length; c++) {
            const i = cell[c];
            const dx = x - px[i], dz = z - pz[i];
            const d2 = dx * dx + dz * dz;
            if (d2 < bd) { bd = d2; best = i; }
          }
        }
      }
      if (best < 0) {
        out.i = -1; out.d = 1e9; out.y = 0; out.lat = 0; out.t = 0;
        return out;
      }
    }
    return project(x, z, best, out);
  }

  // Slow but always finds the road, however far away. Used when the car is lost.
  function nearestExact(x, z, out = {}) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < N; i++) {
      const dx = x - px[i], dz = z - pz[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return project(x, z, best, out);
  }

  // Ground height given an already-computed nearest-road result.
  function heightFrom(n, x, z) {
    if (n.d >= BLEND) return hills(x, z);
    const t = smoothstep(ROAD_HALF + 1.5, BLEND, n.d);
    return n.y + (hills(x, z) - n.y) * t;
  }

  const tmp = {};
  // The one and only ground height function.
  function groundHeight(x, z, hint = -1) {
    return heightFrom(nearest(x, z, hint, tmp), x, z);
  }

  return { N, px, py, pz, length, spacing: length / N, nearest, nearestExact, heightFrom, groundHeight };
}
