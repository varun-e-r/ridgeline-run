// The road and the ground are defined here, in one place.
// Everything else (terrain mesh, road mesh, car, camera) asks this file for heights.
import * as THREE from 'three';

export const ROAD_HALF = 4.5; // half the road width, metres
export const WATER_Y = -2.5;
const SAMPLE_SPACING = 1.7; // metres between road samples
const BLEND = 85; // beyond this distance from the road the ground is pure hills
const CELL = 100; // size of the lookup grid cells, must be >= BLEND

// Route shape: a big ring whose radius wobbles at three scales (long sweepers,
// medium bends, short hairpins) while the height climbs and falls around the lap.
export const ROUTES = [
  {
    name: 'Ridgeline',
    rail: 'level',
    blurb: 'Long and fast',
    K: 72,
    r0: 700,
    r3: 200,
    r7: 90,
    r11: 30,
    p3: 0.6,
    p7: 2.1,
    p11: 4.0,
    y0: 50,
    y1: 28,
    y3: 8,
    y7: 2,
  },
  {
    name: 'Lakeside',
    rail: 'level',
    blurb: 'Short and twisty',
    K: 72,
    r0: 500,
    r3: 105,
    r7: 62,
    r11: 24,
    p3: 2.3,
    p7: 0.4,
    p11: 1.2,
    y0: 42,
    y1: 15,
    y3: 9,
    y7: 3,
  },
  // a loop round an island: the sea is always on your left
  {
    name: 'Skerry Coast',
    blurb: 'Cliffs, beach and sea',
    K: 72,
    r0: 600,
    r3: 140,
    r7: 74,
    r11: 20,
    p3: 0.2,
    p7: 5.0,
    p11: 0.7,
    y0: 16,
    y1: 8,
    y3: 3.5,
    y7: 1.5,
    coast: true,
  },
  // a desert: red rock tables, sand, hardly a plant
  {
    name: 'Dune Run',
    rail: 'level',
    railStyle: 'freight',
    blurb: 'Desert and red rock',
    theme: 'desert',
    K: 72,
    r0: 640,
    r3: 170,
    r7: 64,
    r11: 24,
    p3: 1.1,
    p7: 3.3,
    p11: 2.2,
    y0: 40,
    y1: 12,
    y3: 5,
    y7: 2,
  },
  // high in the mountains, over a pass, snow lying all round
  {
    name: 'Frostpass',
    rail: 'level',
    blurb: 'A snowy mountain pass',
    theme: 'snow',
    K: 76,
    r0: 560,
    r3: 150,
    r7: 78,
    r11: 30,
    p3: 4.1,
    p7: 1.5,
    p11: 5.2,
    y0: 112,
    y1: 34,
    y3: 10,
    y7: 3,
  },
  // streets through a city: best at night
  {
    name: 'Neon Quarter',
    rail: 'metro',
    blurb: 'City streets, best at night',
    theme: 'city',
    K: 80,
    r0: 470,
    r3: 55,
    r7: 44,
    r11: 30,
    p3: 0.7,
    p7: 2.8,
    p11: 1.9,
    y0: 20,
    y1: 2.5,
    y3: 1.2,
    y7: 0.6,
  },
  // real roads, from the map: Kovalam beach, Vizhinjam and the highway bypass, Thiruvananthapuram, Kerala
  {
    name: 'Kovalam Coast',
    blurb: 'Real roads by the beach in Kerala',
    theme: 'kerala',
    real: 'kovalam',
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Thiruvananthapuram',
    blurb: 'Real city streets past the Napier Museum',
    theme: 'kerala',
    real: 'city',
    urban: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  // a hill climb: the real ghat road up to Ponmudi, from the bottom to the top, timed one way
  {
    name: 'Ponmudi Hairpins',
    blurb: 'A real hill climb in the Western Ghats',
    theme: 'kerala',
    real: 'ponmudi',
    forest: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  // more real places in India: Marine Drive in Mumbai, the Marina in Chennai
  {
    name: 'Marine Drive',
    blurb: 'Real roads by the sea in Mumbai',
    theme: 'kerala',
    real: 'mumbai',
    urban: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Chennai Marina',
    blurb: 'Real roads along Marina Beach',
    theme: 'kerala',
    real: 'chennai',
    urban: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Panaji',
    blurb: 'Real streets of Goa by the Mandovi river',
    theme: 'kerala',
    real: 'goa',
    urban: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Fort Kochi',
    blurb: 'Real streets of old Kochi past the Chinese fishing nets',
    theme: 'kerala',
    real: 'kochi',
    urban: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Munnar Tea Hills',
    blurb: 'Real roads through the tea gardens of Munnar',
    theme: 'kerala',
    real: 'munnar',
    tea: true,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Varkala Cliffs',
    blurb: 'Real roads along the red cliffs of Varkala',
    theme: 'kerala',
    real: 'varkala',
    region: 'ml',
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Kanyakumari',
    blurb: 'Real roads at the southern tip of India',
    theme: 'kerala',
    real: 'kanyakumari',
    region: 'ta',
    palms: 0.45,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Ooty Hills',
    blurb: 'Real roads round the hill station of Ooty',
    theme: 'kerala',
    real: 'ooty',
    region: 'ta',
    forest: true,
    cool: true,
    palms: 0,
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    arches: true, // the scalloped windows of the old city
    name: 'Jaipur Pink City',
    blurb: 'Real streets of the Pink City past the Hawa Mahal',
    theme: 'kerala',
    real: 'jaipur',
    region: 'hi',
    urban: true,
    dry: true,
    palms: 0,
    walls: ['#e39a7e', '#d98a6a', '#e8a48a', '#dc9172', '#eeb39a', '#d4836a'],
    boards: ['SINDHI CAMP', 'CHANDPOLE', 'AMER', 'SANGANER', 'MALVIYA NAGAR'],
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Alappuzha',
    blurb: 'Real streets of Alappuzha to the lighthouse and the beach',
    theme: 'kerala',
    real: 'alappuzha',
    region: 'ml',
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'New Delhi',
    blurb: 'Real roads round India Gate',
    theme: 'kerala',
    real: 'delhi',
    region: 'hi',
    urban: true,
    dry: true,
    palms: 0,
    boards: ['CONNAUGHT PLACE', 'ISBT KASHMERE GATE', 'NEHRU PLACE', 'DHAULA KUAN', 'ANAND VIHAR'],
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
  {
    name: 'Bengaluru',
    blurb: 'Real roads past Vidhana Soudha and MG Road',
    theme: 'kerala',
    real: 'bengaluru',
    region: 'kn',
    urban: true,
    palms: 0.12,
    boards: ['MAJESTIC', 'SHIVAJINAGAR', 'JAYANAGAR', 'WHITEFIELD', 'K.R. MARKET'],
    r0: 1300,
    r3: 0,
    r7: 0,
    r11: 0,
  },
];
let SHAPE = ROUTES[0];
export let COAST = false; // is this the island route?
export let URBAN = false;
export let TEA = false; // tea gardens on the hills (Munnar)
export let FOREST = false; // a real road through hill forest: no houses along it       // a real city route: paved sides, no grass tufts
export let THEME = 'green'; // green, coast, desert, snow or city
export let WORLD_RADIUS = 1020; // furthest the road gets from the centre (set when the route is built)
// which state's language and colours a real route has: ml Kerala, ta Tamil Nadu, mr Maharashtra, kok Goa, hi Rajasthan and Delhi, kn Karnataka
export function regionOf() {
  if (!REAL) return 'ml';
  if (SHAPE.region) return SHAPE.region;
  const [la, lo] = REAL.centre;
  return lo > 79 ? 'ta' : la > 17 ? 'mr' : la > 14 ? 'kok' : 'ml';
}
// how many of the trees are coconut palms (a share of 0 to 1) on an Indian route
export const hasArches = () => !!SHAPE.arches;
export const wallColours = () => SHAPE.walls ?? null;
export const busBoards = () => SHAPE.boards ?? null;
export const palmShare = () => SHAPE.palms ?? (FOREST ? 0.12 : TEA ? 0.04 : 0.72);
export let COOL = false; // a cool hill station: pines and eucalyptus, no palms (Ooty)
export let DRY = false; // north Indian plains: dusty, pale ground, neem and few trees
export let REAL = null; // a route from the real map: its points, ground heights and buildings

// the real ground: heights on a square grid, read between the grid points
function realHeight(x, z) {
  const G = REAL.grid,
    n = G.n,
    c = G.cell,
    h = G.h;
  const fx = Math.min(n - 1.001, Math.max(0, (x + G.size / 2) / c)),
    fz = Math.min(n - 1.001, Math.max(0, (z + G.size / 2) / c));
  const i = Math.floor(fx),
    j = Math.floor(fz),
    tx = fx - i,
    tz = fz - j,
    k = j * n + i;
  return (h[k] * (1 - tx) + h[k + 1] * tx) * (1 - tz) + (h[k + n] * (1 - tx) + h[k + n + 1] * tx) * tz;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const ringR = (S, a) =>
  S.r0 + S.r3 * Math.sin(3 * a + S.p3) + S.r7 * Math.sin(7 * a + S.p7) + S.r11 * Math.sin(11 * a + S.p11);
const ringY = (S, a) => S.y0 + S.y1 * Math.sin(a + 0.4) + S.y3 * Math.sin(3 * a + 1.3) + S.y7 * Math.sin(7 * a + 0.5);
// Rocks standing out of the sea: [angle, metres beyond the road, height above the water, width]
const SKERRIES = [
  [0.35, 120, 11, 12],
  [0.42, 150, 5, 10],
  [1.2, 135, 15, 13],
  [1.9, 170, 7, 14],
  [2.6, 115, 9, 11],
  [2.68, 140, 14, 12],
  [3.5, 150, 6, 13],
  [4.2, 125, 12, 12],
  [5.0, 160, 9, 15],
  [5.5, 120, 5, 10],
  [5.9, 140, 16, 13],
];
const SEA_BLEND = 46; // the cliffs begin this near the road
// The island: hills in the middle, cliffs and beaches outside the road, then the sea bed.
function island(x, z) {
  const S = SHAPE,
    a = Math.atan2(z, x),
    out = Math.hypot(x, z) - ringR(S, a),
    land = ringY(S, a);
  const bumps =
    9 * Math.sin(x * 0.011 + 2) * Math.cos(z * 0.013) +
    5 * Math.sin(x * 0.027 + z * 0.019) +
    1.6 * Math.sin(x * 0.07) * Math.sin(z * 0.06);
  if (out < 0) {
    const d = -out;
    return land + (17 - land) * smoothstep(150, 320, d) + 58 * smoothstep(25, 330, d) + bumps * smoothstep(8, 130, d);
  }
  const shore = 40 + 12 * Math.sin(5 * a + 1) + 8 * Math.sin(13 * a + 2) + 4 * Math.sin(31 * a); // where the coastline runs
  const bed = -17 + 1.2 * Math.sin(x * 0.05) * Math.sin(z * 0.043);
  let h = land - 5 * smoothstep(5, 32, out) + 0.18 * bumps * smoothstep(8, 40, out); // falling away, so the sea shows over the verge
  h += (bed - h) * smoothstep(shore - 15, shore + 17, out + 4 * Math.sin(x * 0.09 + z * 0.05) * Math.sin(z * 0.11));
  for (const [sa, so, sh, w] of SKERRIES) {
    const r = ringR(S, sa) + so,
      dx = x - Math.cos(sa) * r,
      dz = z - Math.sin(sa) * r,
      q = (dx * dx + dz * dz) / (w * w);
    if (q < 6) h += (sh + 15) * Math.exp(-q * q * 0.7) * (0.85 + 0.15 * Math.sin(x * 0.6) * Math.sin(z * 0.7));
  }
  return h;
}

// Rolling hills, a lake basin in the middle of the loop, and mountains far out.
function hills(x, z) {
  if (REAL) return realHeight(x, z);
  if (COAST) return island(x, z);
  const r = Math.hypot(x, z);
  if (THEME === 'city')
    return 20 + 1.2 * Math.sin(x * 0.004) * Math.cos(z * 0.005) + Math.max(0, r - (WORLD_RADIUS + 80)) * 0.12;
  let h = 50;
  h += 30 * Math.sin(x * 0.0034 + 1) * Math.cos(z * 0.0041);
  h += 14 * Math.sin(x * 0.009 + z * 0.007);
  h += 6 * Math.sin(x * 0.021) * Math.sin(z * 0.019);
  h += 2 * Math.sin(x * 0.06) * Math.sin(z * 0.055);
  if (THEME === 'desert') {
    // flat sand, and tables of rock standing out of it
    h =
      12 +
      h * 0.55 +
      22 *
        smoothstep(
          0.35,
          0.6,
          Math.sin(x * 0.0075 + 0.4) * Math.cos(z * 0.0068 + 1.3) + 0.3 * Math.sin(x * 0.03 + z * 0.021),
        ) +
      0.6 * Math.sin(x * 0.09 + z * 0.04);
    h -= 20 * Math.exp(-(r / 260) * (r / 260));
  } else if (THEME === 'snow') {
    // the same hills, much higher, with no lake in the middle
    h += 55 + 22 * Math.sin(x * 0.005 + 2) * Math.cos(z * 0.006) - 35 * Math.exp(-(r / 280) * (r / 280));
  } else h -= 115 * Math.exp(-(r / 300) * (r / 300));
  h += Math.max(0, r - (WORLD_RADIUS + 30)) * 0.4;
  return h;
}

// real: the route file of a real-map route (see ROUTES), loaded before this is called
export function buildTrack(route = 0, real = null) {
  SHAPE = ROUTES[route] || ROUTES[0];
  if (SHAPE.real && !real) SHAPE = ROUTES[0]; // the file could not be loaded: the first route instead
  REAL = SHAPE.real ? real : null;
  URBAN = !!SHAPE.urban;
  FOREST = !!SHAPE.forest;
  TEA = !!SHAPE.tea;
  COOL = !!SHAPE.cool;
  DRY = !!SHAPE.dry;
  COAST = !!SHAPE.coast;
  THEME = SHAPE.theme ?? (COAST ? 'coast' : 'green');
  WORLD_RADIUS = REAL ? REAL.radius + 40 : SHAPE.r0 + SHAPE.r3 + SHAPE.r7 + SHAPE.r11;
  const pts = [];
  const S = SHAPE;
  if (REAL) for (const [x, y, z] of REAL.pts) pts.push(new THREE.Vector3(x, y, z));
  else
    for (let k = 0; k < S.K; k++) {
      const a = (k / S.K) * Math.PI * 2;
      const r = ringR(S, a),
        y = ringY(S, a);
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  curve.arcLengthDivisions = Math.max(4000, pts.length * 6);
  const length = curve.getLength();
  const N = Math.round(length / SAMPLE_SPACING);
  const sp = curve.getSpacedPoints(N); // N + 1 points, last equals first
  // A hill climb (see realclimb): which samples are the hidden way back, where the start is, the hairpins.
  // A control point k sits at t = k / count on the curve; its sample is found from the curve's arc lengths.
  let climb = null;
  if (REAL?.climb) {
    const lens = curve.getLengths(),
      D = lens.length - 1;
    const at = (k) => Math.round((lens[Math.round((k / pts.length) * D)] / length) * N) % N;
    const C = REAL.climb,
      end = at(C.end),
      begin = at(C.begin);
    climb = { end, begin, start: at(C.start), pins: C.pins.map(([k, n]) => [at(k), n]) };
    climb.off = (i) => i > end && i < begin; // the hidden way back, far outside the world
    climb.samples = N - climb.start; // from the start up to the finish line
  }
  const off = climb ? climb.off : () => false;

  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const pz = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    px[i] = sp[i].x;
    py[i] = sp[i].y;
    pz[i] = sp[i].z;
  }

  // Lookup grid: which road samples fall in each 100 m cell. Makes "nearest road point"
  // fast anywhere in a world this size.
  const grid = new Map();
  const key = (cx, cz) => cx * 4096 + cz;
  for (let i = 0; i < N; i++) {
    if (off(i)) continue; // the hidden way back is never found as 'the road here'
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
      const ax = px[a],
        az = pz[a];
      const dx = px[b] - ax,
        dz = pz[b] - az;
      const L2 = dx * dx + dz * dz;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
      const cx = ax + dx * t,
        cz = az + dz * t;
      const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (d2 < bestD2) {
        bestD2 = d2;
        const L = Math.sqrt(L2);
        out.i = a; // segment start index
        out.t = t; // 0..1 along the segment
        out.x = cx;
        out.z = cz; // closest point
        out.y = py[a] + (py[b] - py[a]) * t;
        out.fx = dx / L;
        out.fz = dz / L; // road direction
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
        if (off(i)) continue;
        const dx = x - px[i],
          dz = z - pz[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bd) {
          bd = d2;
          best = i;
        }
      }
      if (best < 0) return nearest(x, z, -1, out); // only hidden samples near the hint
    } else {
      const cx = Math.floor(x / CELL),
        cz = Math.floor(z / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const cell = grid.get(key(gx, gz));
          if (!cell) continue;
          for (let c = 0; c < cell.length; c++) {
            const i = cell[c];
            const dx = x - px[i],
              dz = z - pz[i];
            const d2 = dx * dx + dz * dz;
            if (d2 < bd) {
              bd = d2;
              best = i;
            }
          }
        }
      }
      if (best < 0) {
        out.i = -1;
        out.d = 1e9;
        out.y = 0;
        out.lat = 0;
        out.t = 0;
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
      if (off(i)) continue;
      const dx = x - px[i],
        dz = z - pz[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) {
        bd = d2;
        best = i;
      }
    }
    return project(x, z, best, out);
  }

  // Ground height given an already-computed nearest-road result.
  // Things that reshape the ground: a railway's cuttings and banks (railway.js), speed humps (bumps.js).
  const beds = [];
  function heightFrom(n, x, z) {
    let h = heightFrom0(n, x, z);
    for (const b of beds) h = b(x, z, h, n.d);
    return h;
  }
  function heightFrom0(n, x, z) {
    if (n.d >= BLEND) return hills(x, z);
    if (COAST && n.lat < 0 && n.d >= SEA_BLEND) return hills(x, z);
    const t = smoothstep(ROAD_HALF + 1.5, COAST && n.lat < 0 ? SEA_BLEND : BLEND, n.d);
    return n.y + (hills(x, z) - n.y) * t;
  }

  const tmp = {};
  // The one and only ground height function.
  function groundHeight(x, z, hint = -1) {
    return heightFrom(nearest(x, z, hint, tmp), x, z);
  }

  // off(i): a sample of a hill climb's hidden way back, where nothing is built
  return {
    N,
    px,
    py,
    pz,
    length,
    spacing: length / N,
    nearest,
    nearestExact,
    heightFrom,
    groundHeight,
    climb,
    off,
    route,
    addBed(f) {
      beds.push(f);
    },
  };
}
