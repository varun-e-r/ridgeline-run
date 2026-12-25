// Kerala: the buildings of a real-map route, built from their outlines on the map, houses in the
// Kerala style where the map has none, hotel name boards, place-name signs, and the coconut palm.
import * as THREE from 'three';
import { ROAD_HALF, WATER_Y, REAL, FOREST, URBAN, hasArches, regionOf, wallColours } from '../track/track.js';
import { makeRng } from './scenery.js';
import {
  BAY,
  BLANK_COL,
  BLOCK_STYLES,
  CELL_W,
  HOUSE_STYLES,
  PALACE_STYLES,
  SIDE_STYLES,
  STOREY,
  bayAt,
  wallMaterial,
} from './facades.js';
import { createSolids } from './solids.js';

// walls: whitewash, cream and the soft colours Kerala houses are painted in. roofs: clay tile or plain concrete
const walls = () => wallColours() ?? WALLS0;
const WALLS0 = [
  '#f2efe6',
  '#efe6cf',
  '#f3e2a8',
  '#cfe3c4',
  '#f1c9b4',
  '#c9dcea',
  '#e8d2e6',
  '#f6f1dc',
  '#e9d9b8',
  '#d8ead9',
];
const TILE = ['#ffffff', '#e9d6cb', '#cdb9ae', '#ffe9d6'];
const CONCRETE = ['#bdb8ad', '#a9a49a', '#c9c3b5'];

// A board with words on it, on two posts. Names come from the map: drawn as plain text only.
function board(text, w, h, bg, fg, sub = '') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = fg;
  g.lineWidth = 8;
  g.strokeRect(10, 10, c.width - 20, c.height - 20);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = Math.min(c.height * (sub ? 0.36 : 0.5), 90);
  g.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
  g.fillText(text, c.width / 2, c.height * (sub ? 0.4 : 0.5), c.width - 40);
  if (sub) {
    g.font = `600 ${size * 0.55}px ${SCRIPTS}`;
    g.fillText(sub, c.width / 2, c.height * 0.74, c.width - 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// type faces that have the Indian scripts, on phones and computers alike
const SCRIPTS =
  '"Noto Sans Malayalam", "Noto Sans Tamil", "Noto Sans Devanagari", "Noto Sans Kannada", "Kannada Sangam MN", "Malayalam Sangam MN", "Tamil Sangam MN", "Kohinoor Devanagari", "Devanagari Sangam MN", "Nirmala UI", sans-serif';
// names as the map gives them, with its few spelling slips put right
const SLIPS = {
  resue: 'Rescue',
  Costal: 'Coastal',
  Asain: 'Asian',
  Depratment: 'Department',
  fire: 'Fire',
  and: 'and',
  station: 'Station',
  good: 'Good',
};
const tidy = (s) =>
  s
    .split(' ')
    .map((w) => SLIPS[w] ?? w)
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase());

export function buildKerala(track, info, colliders, photo) {
  const group = new THREE.Group(),
    named = [],
    fronts = [];
  if (!REAL) return group;
  const rnd = makeRng(1947),
    n = {};
  const { mat: wallMat, night: wallNight } = wallMaterial(photo);
  const roofMat = new THREE.MeshStandardMaterial({ ...photo.surf.tiles, vertexColors: true, roughness: 0.9 });
  const flatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const W = { pos: [], col: [], cell: [], block: [] },
    R = { pos: [], uv: [], col: [] },
    F = { pos: [], col: [] };
  const c = new THREE.Color();
  const solids = createSolids(); // sunshades, balconies, tanks: the parts that stand out from the walls
  const push = (o, x, y, z, col, u, v) => {
    o.pos.push(x, y, z);
    o.col.push(col.r, col.g, col.b);
    if (o.uv) o.uv.push(u, v);
    if (o.cell) o.cell.push(u, v);
  };
  const any = (list) => list[Math.floor(rnd() * list.length)];
  const palace = hasArches();

  // The things that stand out from one wall. a: where it starts, t: along it, o: out of it (unit vectors)
  function dress(a, t, o, bays, width, first, style, levels, floor, wall, shop) {
    const railed = rnd() < 0.5,
      trim = any(['#f2efe6', wall, '#c9b99a', '#b9bdb8']);
    for (let k = 0; k < bays; k++)
      for (let r = shop ? 1 : 0; r < levels; r++) {
        const bay = bayAt(style, first + k, r),
          s = (k + 0.5) * width,
          x = a[0] + t[0] * s,
          z = a[1] + t[1] * s,
          y = floor + r * STOREY;
        const put = (along, up, out, w, h, d, col) =>
          solids.box(x + t[0] * along + o[0] * out, y + up, z + t[1] * along + o[1] * out, t, o, w, h, d, col);
        if (bay === BAY.balcony) {
          const w = width - 0.25;
          put(0, -0.06, 0.6, w, 0.14, 1.2, trim);
          if (railed) {
            for (const h of [0.35, 0.65, 0.98]) put(0, h, 1.14, w, 0.045, 0.045, '#33383b');
            for (const e of [-1, 1]) {
              put(e * (w / 2 - 0.03), 0.5, 1.14, 0.06, 1, 0.06, '#33383b');
              put(e * (w / 2 - 0.03), 0.98, 0.6, 0.045, 0.045, 1.1, '#33383b');
            }
          } else {
            put(0, 0.45, 1.13, w, 0.9, 0.1, wall);
            put(0, 0.93, 1.13, w + 0.06, 0.07, 0.18, trim);
            for (const e of [-1, 1]) put(e * (w / 2 - 0.05), 0.45, 0.6, 0.1, 0.9, 1.1, wall);
          }
          if (rnd() < 0.3) {
            // the washing, on a line between the walls
            for (let q = 0; q < 4; q++)
              if (rnd() < 0.75)
                put(
                  -0.95 + q * 0.6,
                  1.45,
                  0.95,
                  0.38 + rnd() * 0.12,
                  0.6 + rnd() * 0.3,
                  0.02,
                  any(['#c8483a', '#e7e3d6', '#3f6ea5', '#e0a63a', '#5d8f5a', '#a35a8c']),
                );
          } else if (rnd() < 0.35) {
            for (const q of [-0.8, -0.3, 0.7]) {
              put(q, 1.06, 1.13, 0.22, 0.2, 0.2, '#9c4a2c');
              put(q, 1.3, 1.13, 0.34, 0.32, 0.3, '#3c5c26');
            }
          }
        } else if (bay === BAY.arch) {
          put(0, 0.56, 0.17, 1.75, 0.1, 0.34, '#efdcc6');
          put(0, 2.9, 0.22, 2.1, 0.09, 0.44, '#efdcc6');
        } else if (bay !== BAY.blank && bay !== BAY.pipe && bay !== BAY.lattice && bay !== BAY.vent) {
          // the concrete sunshade over every window and door
          const w = bay === BAY.sliding ? 2.55 : bay === BAY.door ? 2.1 : bay === BAY.shutters ? 2 : 1.75;
          put(bay === BAY.door ? 0.3 : 0, bay === BAY.door ? 2.33 : 2.5, 0.27, w, 0.08, 0.54, trim);
          if (bay === BAY.cooled) {
            put(0.35, 0.72, 0.2, 0.85, 0.56, 0.32, '#dcdcd6');
            put(0.25, 0.72, 0.37, 0.46, 0.46, 0.02, '#4a4d4e');
          }
        }
      }
  }
  const inside = (pts, x, z) => {
    let odd = false;
    for (let k = 0, j = pts.length - 1; k < pts.length; j = k++)
      if (
        pts[k][1] > z !== pts[j][1] > z &&
        x < ((pts[j][0] - pts[k][0]) * (z - pts[k][1])) / (pts[j][1] - pts[k][1]) + pts[k][0]
      )
        odd = !odd;
    return odd;
  };

  // pts: the outline, anticlockwise seen from above. levels: storeys. tiled: a clay tile roof, else flat
  function house(pts, levels, tiled, wall, solid) {
    let area = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k],
        b = pts[(k + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area > 0) pts = pts.slice().reverse(); // in these axes (z points south) the walls must face out
    let lo = Infinity,
      hi = -Infinity,
      cx = 0,
      cz = 0;
    for (const [x, z] of pts) {
      const h = track.groundHeight(x, z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      cx += x;
      cz += z;
    }
    cx /= pts.length;
    cz /= pts.length;
    if (lo < WATER_Y + 0.4 || hi - lo > 6) return false; // not in the sea, nor across a cliff
    const base = lo - 0.6,
      roof = hi + levels * STOREY + 0.3,
      top = tiled ? roof : roof + 0.9; // a flat roof has a parapet round it
    const wallC = new THREE.Color(wall),
      seed = rnd(),
      front = any(palace ? PALACE_STYLES : levels > 2 ? BLOCK_STYLES : HOUSE_STYLES);
    track.nearest(cx, cz, -1, n);
    const near = n.i >= 0 && n.d < 60;
    const shop = solid && !FOREST ? shopWall(track, pts, cx, cz, n) : -1;
    let run = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k],
        b = pts[(k + 1) % pts.length],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        o = [-t[1], t[0]];
      // whole bays only, so no window is cut by a corner
      const bays = L < 1.9 ? 0 : Math.max(1, Math.round(L / CELL_W));
      track.nearest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -1, n);
      const facing = n.i >= 0 ? (o[0] * (n.x - (a[0] + b[0]) / 2) + o[1] * (n.z - (a[1] + b[1]) / 2)) / (n.d || 1) : 0;
      const style = facing > 0.3 || levels > 4 || palace ? front : SIDE_STYLES[k % 2];
      const first = bays ? run % 40 : BLANK_COL;
      run += bays;
      const u0 = first + 0.001,
        u1 = first + (bays || L / CELL_W) - 0.001,
        v0 = (base - hi) / STOREY,
        v1 = (top - hi) / STOREY;
      for (const [q, y, u, v] of [
        [a, base, u0, v0],
        [b, base, u1, v0],
        [b, top, u1, v1],
        [a, base, u0, v0],
        [b, top, u1, v1],
        [a, top, u0, v1],
      ]) {
        push(W, q[0], y, q[1], wallC, u, v);
        W.block.push(style, levels, seed);
      }
      if (near && bays && facing > -0.35) dress(a, t, o, bays, L / bays, first, style, levels, hi, wall, k === shop);
      if (!tiled && near) {
        // the inside of the parapet and the coping on top of it, for eyes higher up
        const mx = (a[0] + b[0]) / 2,
          mz = (a[1] + b[1]) / 2;
        solids.box(mx - o[0] * 0.09, top + 0.03, mz - o[1] * 0.09, t, o, L + 0.1, 0.09, 0.3, '#cfcabd');
        solids.box(mx - o[0] * 0.2, roof + 0.45, mz - o[1] * 0.2, [-t[0], -t[1]], [-o[0], -o[1]], L, 0.9, 0.04, wall);
      }
    }
    if (tiled) tileRoof(pts, cx, cz, roof, area);
    else {
      c.set(any(CONCRETE));
      const shape = pts.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(shape, []))
        for (const q of [a, d, b]) {
          F.pos.push(pts[q][0], roof, pts[q][1]);
          F.col.push(c.r, c.g, c.b);
        }
      // on the roof: the room at the head of the stairs, and the black water tanks every Indian roof has
      const size = Math.abs(area) / 2;
      if (size > 45 && inside(pts, cx, cz)) {
        const L = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) || 1,
          t = [(pts[1][0] - pts[0][0]) / L, (pts[1][1] - pts[0][1]) / L],
          o = [-t[1], t[0]];
        solids.box(cx, roof + 1.25, cz, t, o, 3, 2.5, 2.8, wall, true);
        solids.box(cx, roof + 2.56, cz, t, o, 3.5, 0.12, 3.3, '#c9c3b5', true);
        const tanks = size > 250 ? 3 : size > 110 ? 2 : 1;
        for (let k = 0; k < tanks; k++) {
          const s = 2.6 + k * 1.9;
          const x = cx + t[0] * s,
            z = cz + t[1] * s;
          if (!inside(pts, x + t[0], z + t[1])) break;
          solids.box(x, roof + 0.3, z, t, o, 1.5, 0.6, 1.5, '#a39d90', true);
          solids.tank(x, roof + 0.6, z, 0.68, 1.35, rnd() < 0.75 ? '#17181a' : '#c9ccc6');
        }
      }
    }
    // solid near the road, and nothing else is put inside it
    if (solid)
      for (let k = 0; k < pts.length; k++) {
        const [ax, az] = pts[k],
          [bx, bz] = pts[(k + 1) % pts.length],
          L = Math.hypot(bx - ax, bz - az);
        for (let s = 0; s <= L; s += 2.4) colliders.addCircle(ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L, 1.3);
      }
    colliders.addZone(cx, cz, Math.sqrt(Math.abs(area) / Math.PI) + 2.5);
    if (shop >= 0) fronts.push({ a: pts[shop], b: pts[(shop + 1) % pts.length], levels });
    return true;
  }

  // A roof of clay tiles. A four-sided house has a ridge with a slope at each end; any other shape
  // comes to one point. The eaves stand well out over the walls, for the rain.
  function tileRoof(pts, cx, cz, roof, area) {
    c.set(any(TILE));
    const eave = roof - 0.28,
      wood = '#4a3423';
    const face = (...q) => {
      // q: three or four corners, the first two along the eave
      const [a, b] = q,
        L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        tx = (b[0] - a[0]) / L,
        tz = (b[2] - a[2]) / L;
      const uv = q.map(([x, y, z]) => {
        const s = (x - a[0]) * tx + (z - a[2]) * tz,
          out = Math.hypot(x - a[0] - s * tx, z - a[2] - s * tz);
        return [s / 2.2, Math.hypot(out, y - a[1]) / 2.2];
      });
      for (const k of q.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) push(R, ...q[k], c, ...uv[k]);
    };
    let out;
    if (pts.length === 4) {
      const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const p = len(pts[0], pts[1]) >= len(pts[1], pts[2]) ? pts : [pts[1], pts[2], pts[3], pts[0]];
      const long = len(p[0], p[1]),
        short = len(p[1], p[2]),
        over = 0.75;
      const t = [(p[1][0] - p[0][0]) / long, (p[1][1] - p[0][1]) / long],
        w = [(p[2][0] - p[1][0]) / short, (p[2][1] - p[1][1]) / short];
      const e = (q, a, b) => [q[0] + t[0] * a * over + w[0] * b * over, eave, q[1] + t[1] * a * over + w[1] * b * over];
      out = [e(p[0], -1, -1), e(p[1], 1, -1), e(p[2], 1, 1), e(p[3], -1, 1)];
      const rise = (short / 2 + over) * 0.55,
        hip = Math.min(0.48, (short * 0.42) / long);
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
      const m0 = mid(out[3], out[0]),
        m1 = mid(out[1], out[2]);
      const r0 = [m0[0] + (m1[0] - m0[0]) * hip, eave + rise, m0[1] + (m1[1] - m0[1]) * hip],
        r1 = [m1[0] + (m0[0] - m1[0]) * hip, eave + rise, m1[1] + (m0[1] - m1[1]) * hip];
      face(out[0], out[1], r1, r0);
      face(out[2], out[3], r0, r1);
      face(out[1], out[2], r1);
      face(out[3], out[0], r0);
      solids.box((r0[0] + r1[0]) / 2, eave + rise + 0.03, (r0[2] + r1[2]) / 2, t, [-t[1], t[0]], Math.hypot(r1[0] - r0[0], r1[2] - r0[2]) + 0.3, 0.16, 0.3, '#8a4a30'); // prettier-ignore
    } else {
      const rise = Math.min(3.2, 0.9 + Math.sqrt(Math.abs(area) / 2) * 0.22);
      out = pts.map(([x, z]) => {
        const d = Math.hypot(x - cx, z - cz) || 1;
        return [x + ((x - cx) / d) * 0.7, eave, z + ((z - cz) / d) * 0.7];
      });
      for (let k = 0; k < out.length; k++) face(out[k], out[(k + 1) % out.length], [cx, eave + rise, cz]);
    }
    // the board along the eaves, and the boarding under them
    for (let k = 0; k < out.length; k++) {
      const a = out[k],
        b = out[(k + 1) % out.length],
        L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      const t = [(b[0] - a[0]) / L, (b[2] - a[2]) / L],
        o = [-t[1], t[0]];
      solids.box((a[0] + b[0]) / 2 - o[0] * 0.4, eave - 0.06, (a[2] + b[2]) / 2 - o[1] * 0.4, t, o, L, 0.15, 0.8, wood);
    }
  }

  // every metre or two along every wall, not just the corners, must stand clear of the road
  const clear = (pts, gap = ROAD_HALF + 3.5) => {
    for (let k = 0; k < pts.length; k++) {
      const [ax, az] = pts[k],
        [bx, bz] = pts[(k + 1) % pts.length],
        L = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s <= L; s += 1.5) {
        track.nearest(ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L, -1, n);
        if (n.i >= 0 && n.d < gap) return false;
      }
    }
    return true;
  };
  // ---- the buildings on the map
  const got = [];
  let real = 0;
  for (const b of REAL.buildings) {
    const pts = b.p;
    let cx = 0,
      cz = 0;
    for (const [x, z] of pts) {
      cx += x;
      cz += z;
    }
    cx /= pts.length;
    cz /= pts.length;
    track.nearest(cx, cz, -1, n);
    if (!clear(pts)) continue;
    if (colliders.blocked(cx, cz)) continue; // the grandstands and pits at the start come first
    let area = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k],
        q = pts[(k + 1) % pts.length];
      area += a[0] * q[1] - q[0] * a[1];
    }
    area = Math.abs(area / 2);
    // storeys from the map, or a guess from the size: a city's blocks stand taller
    const lv =
      b.l ||
      (URBAN
        ? area > 900
          ? 5 + Math.floor(rnd() * 4)
          : area > 300
            ? 3 + Math.floor(rnd() * 3)
            : area > 100
              ? 2 + Math.floor(rnd() * 2)
              : 1
        : b.k === 'hotel' || b.k === 'apartments' || area > 600
          ? 3
          : area > 140
            ? 2
            : 1);
    const tiled = lv === 1 && area < 220 && rnd() < (URBAN ? 0.3 : 0.65);
    const wall =
      b.k === 'mosque'
        ? '#f4f4f0'
        : b.k === 'hotel'
          ? walls()[Math.floor(rnd() * 3)]
          : walls()[Math.floor(rnd() * walls().length)];
    track.nearest(cx, cz, -1, n);
    if (house(pts, lv, tiled, wall, n.d < 30)) {
      real++;
      got.push([cx, cz]);
      if (b.n) named.push({ cx, cz, name: tidy(b.n), pts });
    }
  }
  // a quick lookup: is there a building from the map near here?
  const near = new Map(),
    key = (x, z) => `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
  for (const [x, z] of got) {
    const k = key(x, z);
    near.set(k, (near.get(k) || 0) + 1);
  }
  const crowded = (x, z) => {
    let s = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) s += near.get(`${Math.floor(x / 40) + a},${Math.floor(z / 40) + b}`) || 0;
    return s > 2;
  };

  // a low wall along the front of a plot, with a painted gate between two pillars
  function gardenWall(i, side, w) {
    const off = side * (ROAD_HALF + 5.2),
      fx = info.fx[i],
      fz = info.fz[i],
      t = [fx, fz],
      o = [fz * side, -fx * side]; // towards the road
    const spots = [];
    for (let s = -w / 2 - 3; s <= w / 2 + 3; s += 1.5) {
      const x = track.px[i] - fz * off + fx * s,
        z = track.pz[i] + fx * off + fz * s;
      track.nearest(x, z, i, n);
      if (n.d < ROAD_HALF + 4 || colliders.blocked(x, z)) return;
      spots.push([x, track.groundHeight(x, z), z]);
    }
    const col = any(['#e9e3d2', '#d8c6a4', '#c98f6b', '#dfe6d6', '#efe0b6']),
      gate = Math.floor(spots.length / 2);
    spots.forEach(([x, y, z], k) => {
      if (k === gate || k === gate + 1) {
        for (let b = 0; b < 5; b++)
          solids.box(
            x + t[0] * (b * 0.3 - 0.6),
            y + 0.75,
            z + t[1] * (b * 0.3 - 0.6),
            t,
            o,
            0.05,
            1.3,
            0.05,
            '#2f5f52',
          );
        for (const h of [0.2, 0.8, 1.35]) solids.box(x, y + h, z, t, o, 1.5, 0.06, 0.05, '#2f5f52');
      } else {
        solids.box(x, y + 0.45, z, t, o, 1.52, 1.5, 0.18, col, true);
        solids.box(x, y + 1.23, z, t, o, 1.52, 0.09, 0.3, '#b9b2a2', true);
      }
      if (k === gate - 1 || k === gate + 2) {
        const e = k < gate ? 0.75 : -0.75;
        solids.box(x + t[0] * e, y + 0.75, z + t[1] * e, t, o, 0.36, 2.1, 0.36, col, true);
        solids.box(x + t[0] * e, y + 1.85, z + t[1] * e, t, o, 0.48, 0.12, 0.48, '#b9b2a2', true);
      }
      colliders.addCircle(x, z, 0.7);
    });
  }

  // ---- Kerala houses where the map shows none, set back from the road in their own plots
  const { N, px, pz } = track,
    step = Math.round(38 / track.spacing);
  let filler = 0;
  for (let i = 40; i < N - 40; i += step) {
    if (track.off?.(i) || FOREST) continue; // no houses on the hidden way back, nor in the hill forest
    for (const side of [-1, 1]) {
      if (rnd() < (URBAN ? 0.12 : 0.42)) continue;
      const fx = info.fx[i],
        fz = info.fz[i],
        off = side * (URBAN ? ROAD_HALF + 9 + rnd() * 6 : ROAD_HALF + 11 + rnd() * 16);
      if ([30, 70, 120].some((d) => track.groundHeight(px[i] - fz * side * d, pz[i] + fx * side * d) < WATER_Y + 0.6))
        continue; // the sea front stays open
      const x = px[i] - fz * off,
        z = pz[i] + fx * off;
      if (crowded(x, z) || colliders.blocked(x, z)) continue;
      track.nearest(x, z, -1, n);
      if (n.d < ROAD_HALF + 9) continue;
      const w = URBAN ? 10 + rnd() * 9 : 7 + rnd() * 5,
        d = URBAN ? 9 + rnd() * 8 : 6 + rnd() * 4,
        yaw = Math.atan2(fx, fz) + (rnd() - 0.5) * 0.25;
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw);
      const pts = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ].map(([a, b]) => [x + a * ca + b * sa, z - a * sa + b * ca]);
      if (pts.some(([a, b]) => colliders.blocked(a, b)) || !clear(pts, ROAD_HALF + 4.5)) continue;
      const levels = URBAN ? 3 + Math.floor(rnd() * 5) : rnd() < 0.55 ? 1 : 2;
      if (
        house(
          pts,
          levels,
          URBAN ? false : levels === 1 ? rnd() < 0.7 : rnd() < 0.25,
          walls()[Math.floor(rnd() * walls().length)],
          n.d < 30,
        )
      ) {
        filler++;
        if (!URBAN) gardenWall(i, side, w);
      }
    }
  }
  const mesh = (o, mat, uv) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    if (o.cell) {
      g.setAttribute('cell', new THREE.Float32BufferAttribute(o.cell, 2));
      g.setAttribute('block', new THREE.Float32BufferAttribute(o.block, 3));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  if (W.pos.length) group.add(mesh(W, wallMat, false));
  if (R.pos.length) group.add(mesh(R, roofMat, true));
  if (F.pos.length) group.add(mesh(F, flatMat, false));

  // ---- name boards of the hotels on the map, facing the road
  const boardMat = [];
  let boards = 0;
  for (const h of named) {
    if (boards >= 30) break;
    track.nearestExact(h.cx, h.cz, n);
    if (n.d > 120) continue;
    const dx = n.x - h.cx,
      dz = n.z - h.cz,
      L = Math.hypot(dx, dz) || 1;
    const x = h.cx + (dx / L) * Math.max(0, L - ROAD_HALF - 3),
      z = h.cz + (dz / L) * Math.max(0, L - ROAD_HALF - 3);
    if (colliders.blocked(x, z)) continue;
    const y = track.groundHeight(x, z),
      mat = new THREE.MeshStandardMaterial({
        map: board(h.name, 4, 1.1, ['#7a1f2b', '#1f4d7a', '#245c32', '#3b2a1a'][boards % 4], '#f8f1dc'),
        roughness: 0.6,
      });
    boardMat.push(mat);
    const sign = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.1), mat);
    face.position.y = 2.7;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.1), new THREE.MeshStandardMaterial({ color: '#333' }));
    back.position.y = 2.7;
    back.rotation.y = Math.PI;
    for (const s of [-1.7, 1.7]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6),
        new THREE.MeshStandardMaterial({ color: '#555', metalness: 0.5 }),
      );
      post.position.set(s, 1.35, -0.02);
      sign.add(post);
    }
    sign.add(face, back);
    sign.position.set(x, y, z);
    sign.rotation.y = Math.atan2(dx, dz);
    group.add(sign);
    colliders.addCircle(x, z, 1);
    boards++;
  }

  // ---- place-name signs, green as on Indian roads, where the places really are
  const [la0, lo0] = REAL.centre,
    KX = 111320 * Math.cos((la0 * Math.PI) / 180),
    KZ = 110574;
  const at = (la, lo) => [(lo - lo0) * KX, -(la - la0) * KZ];
  const used = [],
    gap = Math.round(240 / track.spacing); // signs at least 240 m apart along the road
  for (const [la, lo, name, sub] of REAL.places || []) {
    const [x0, z0] = at(la, lo);
    track.nearestExact(x0, z0, n);
    if (n.d > 420) continue;
    if (used.some((u) => Math.min(Math.abs(u - n.i), N - Math.abs(u - n.i)) < gap)) continue;
    used.push(n.i);
    const i = n.i,
      fx = info.fx[i],
      fz = info.fz[i],
      off = ROAD_HALF + 2.2,
      x = px[i] - fz * off,
      z = pz[i] + fx * off;
    const y = track.groundHeight(x, z),
      mat = new THREE.MeshStandardMaterial({ map: board(name, 3.6, 1.6, '#1d6b3a', '#ffffff', sub), roughness: 0.5 });
    const sign = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.6), mat);
    face.position.y = 3;
    for (const s of [-1.5, 1.5]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 3, 6),
        new THREE.MeshStandardMaterial({ color: '#8a8f94', metalness: 0.6 }),
      );
      post.position.set(s, 1.5, -0.03);
      sign.add(post);
    }
    sign.add(face);
    sign.position.set(x, y, z);
    sign.rotation.y = Math.atan2(-fx, -fz); // facing the cars that come
    group.add(sign);
    colliders.addCircle(x, z, 1);
  }
  if (track.climb) climbDressing(track, info, colliders, group, n);
  const shopLit = shops(track, fronts, group, solids);
  const standing = solids.build();
  standing.name = 'building-parts';
  group.add(standing);
  group.userData = {
    ...group.userData,
    counts: { real, filler, boards },
    setNight(k) {
      wallNight.value = 1.5 * k;
      shopLit(k);
    },
    // q: 0 Low .. 3 Ultra. The parts that stand out from the walls are only drawn nearby
    setDetail(q) {
      solids.reach = [0, 170, 320, 450][q];
    },
    follow: (p) => solids.follow(p),
  };
  return group;
}

// A hill climb's ends: barriers across the road at the bottom and the top, a start banner, and the
// yellow boards that number each hairpin bend, as on the real ghat road.
function hairpinTexture(num) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#ffd21f';
  g.fillRect(0, 0, 256, 320);
  g.strokeStyle = '#111';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 240, 304);
  g.lineWidth = 18;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(88, 200);
  g.lineTo(88, 110);
  g.arc(128, 110, 40, Math.PI, 0);
  g.lineTo(168, 170);
  g.stroke(); // the hairpin
  g.beginPath();
  g.moveTo(146, 150);
  g.lineTo(168, 182);
  g.lineTo(190, 150);
  g.stroke(); // its arrow
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.font = '800 56px ui-sans-serif, system-ui, sans-serif';
  g.fillText(String(num), 128, 285);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function climbDressing(track, info, colliders, group, n) {
  const { N, px, pz } = track,
    C = track.climb,
    ds = track.spacing;
  const at = (i, lat) => {
    const j = ((i % N) + N) % N,
      x = px[j] - info.fz[j] * lat,
      z = pz[j] + info.fx[j] * lat;
    return [x, track.groundHeight(x, z, j), z, j];
  };
  const block = new THREE.BoxGeometry(1.15, 0.85, 0.55).translate(0, 0.42, 0);
  const red = new THREE.MeshStandardMaterial({ color: '#c8281e', roughness: 0.8 }),
    white = new THREE.MeshStandardMaterial({ color: '#efefe9', roughness: 0.8 });
  // the barriers: a line of concrete blocks, and solid all the way across
  for (const i of [C.end - Math.round(6 / ds), C.begin + Math.round(6 / ds)]) {
    for (let k = -5; k <= 5; k++) {
      const [x, y, z, j] = at(i, k * 1.2),
        b = new THREE.Mesh(block, k % 2 ? red : white);
      b.position.set(x, y, z);
      b.rotation.y = Math.atan2(info.fx[j], info.fz[j]);
      b.castShadow = true;
      group.add(b);
      colliders.addCircle(x, z, 0.75);
    }
  }
  // the start banner over the road
  {
    const [x, y, z, j] = at(C.start, 0),
      yaw = Math.atan2(info.fx[j], info.fz[j]);
    const mat = new THREE.MeshStandardMaterial({
      map: board('PONMUDI HILL CLIMB', 9, 1.3, '#1d6b3a', '#ffffff', 'START'),
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    const g = new THREE.Group(),
      pole = new THREE.CylinderGeometry(0.12, 0.12, 6, 8).translate(0, 3, 0),
      steel = new THREE.MeshStandardMaterial({ color: '#8a8f94', metalness: 0.6, roughness: 0.4 });
    for (const s of [-5.4, 5.4]) {
      const p = new THREE.Mesh(pole, steel);
      p.position.x = s;
      g.add(p);
      const [qx, , qz] = at(C.start, s);
      colliders.addCircle(qx, qz, 0.35);
    }
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.3), mat);
    ban.position.y = 5.3;
    g.add(ban);
    g.position.set(x, y, z);
    g.rotation.y = yaw + Math.PI;
    group.add(g);
  }
  // the numbered hairpin boards, on the outside of each bend, a little before it
  const plate = new THREE.PlaneGeometry(0.9, 1.12),
    post = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6).translate(0, 1.1, 0),
    grey = new THREE.MeshStandardMaterial({ color: '#666', metalness: 0.5 });
  for (const [i, num] of C.pins) {
    const k = i - Math.round(32 / ds),
      side = info.curv[((i % N) + N) % N] > 0 ? -1 : 1;
    const [x, y, z, j] = at(k, side * (ROAD_HALF + 1.6));
    const s = new THREE.Group(),
      p = new THREE.Mesh(post, grey),
      face = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ map: hairpinTexture(num), roughness: 0.6 }));
    face.position.y = 2.3;
    s.add(p, face);
    s.position.set(x, y, z);
    s.rotation.y = Math.atan2(-info.fx[j], -info.fz[j]);
    group.add(s);
    colliders.addCircle(x, z, 0.3);
  }
}

// ---------- shops on the ground floor ----------
// Names are made up, of the usual kinds of shop, in English and the local script.
const SHOPS = {
  ml: [
    ['Sree Durga Stores', 'ശ്രീ ദുർഗ സ്റ്റോഴ്സ്'],
    ['Hotel Annapoorna', 'ഹോട്ടൽ അന്നപൂർണ'],
    ['Kerala Bakery', 'കേരള ബേക്കറി'],
    ['Nila Textiles', 'നിള ടെക്സ്റ്റൈൽസ്'],
    ['City Medicals', 'സിറ്റി മെഡിക്കൽസ്'],
    ['Tea Stall', 'ചായക്കട'],
    ['Mobile World', 'മൊബൈൽ വേൾഡ്'],
    ['Sree Krishna Jewellers', 'ശ്രീ കൃഷ്ണ ജ്വല്ലേഴ്സ്'],
    ['Fresh Juice', 'ഫ്രഷ് ജ്യൂസ്'],
    ['Ayurveda Pharmacy', 'ആയുർവേദ ഫാർമസി'],
    ['Lottery Agency', 'ലോട്ടറി ഏജൻസി'],
    ['Fancy Store', 'ഫാൻസി സ്റ്റോർ'],
    ['Book Stall', 'പുസ്തകശാല'],
    ['Hardware', 'ഹാർഡ്‌വെയർ'],
    ['Fish Market', 'മീൻ ചന്ത'],
    ['Tailoring', 'തയ്യൽ കട'],
  ],
  ta: [
    ['Murugan Stores', 'முருகன் ஸ்டோர்ஸ்'],
    ['Sri Lakshmi Tiffin Centre', 'ஸ்ரீ லட்சுமி டிபன் சென்டர்'],
    ['Kaveri Silks', 'காவேரி சில்க்ஸ்'],
    ['Marina Medicals', 'மெரினா மெடிக்கல்ஸ்'],
    ['Filter Coffee', 'ஃபில்டர் காபி'],
    ['Mobile Point', 'மொபைல் பாயிண்ட்'],
    ['Anna Bakery', 'அண்ணா பேக்கரி'],
    ['Flower Shop', 'பூக்கடை'],
    ['Sri Ganesh Jewellers', 'ஸ்ரீ கணேஷ் ஜுவல்லர்ஸ்'],
    ['Book Centre', 'புத்தக நிலையம்'],
    ['Fancy Store', 'ஃபேன்சி ஸ்டோர்'],
    ['Tea Stall', 'டீ கடை'],
    ['Hardware', 'ஹார்டுவேர்'],
    ['Fruit Stall', 'பழக்கடை'],
    ['Tailor', 'தையல் கடை'],
    ['Sweets', 'இனிப்பகம்'],
  ],
  mr: [
    ['Shree Ganesh Stores', 'श्री गणेश स्टोअर्स'],
    ['Vada Pav Centre', 'वडा पाव सेंटर'],
    ['Irani Cafe', 'इराणी कॅफे'],
    ['Sea View Medical', 'सी व्ह्यू मेडिकल'],
    ['Sai Mobile', 'साई मोबाईल'],
    ['Kulfi House', 'कुल्फी हाऊस'],
    ['Laxmi Jewellers', 'लक्ष्मी ज्वेलर्स'],
    ['Tailor', 'टेलर'],
    ['Cutting Chai', 'कटिंग चहा'],
    ['Book Depot', 'बुक डेपो'],
    ['Sweet Mart', 'स्वीट मार्ट'],
    ['Juice Centre', 'ज्यूस सेंटर'],
    ['Hardware', 'हार्डवेअर'],
    ['Fruit Stall', 'फळांचे दुकान'],
    ['Pav Bhaji', 'पाव भाजी'],
    ['General Stores', 'जनरल स्टोअर्स'],
  ],
  hi: [
    ['Sharma Mishthan Bhandar', 'शर्मा मिष्ठान्न भंडार'],
    ['Chai Stall', 'चाय की दुकान'],
    ['Agarwal General Store', 'अग्रवाल जनरल स्टोर'],
    ['Lassi Wala', 'लस्सी वाला'],
    ['Medical Store', 'मेडिकल स्टोर'],
    ['Mobile Shop', 'मोबाइल शॉप'],
    ['Kapda Bhandar', 'कपड़ा भंडार'],
    ['Gupta Jewellers', 'गुप्ता ज्वेलर्स'],
    ['Kachori Corner', 'कचौरी कॉर्नर'],
    ['Book Depot', 'बुक डिपो'],
    ['Tailor', 'दर्ज़ी'],
    ['Hardware', 'हार्डवेयर'],
    ['Fruit Stall', 'फल की दुकान'],
    ['Paan Shop', 'पान की दुकान'],
    ['Dhaba', 'ढाबा'],
    ['Juice Centre', 'जूस सेंटर'],
  ],
  kn: [
    ['Sri Raghavendra Stores', 'ಶ್ರೀ ರಾಘವೇಂದ್ರ ಸ್ಟೋರ್ಸ್'],
    ['Darshini', 'ದರ್ಶಿನಿ'],
    ['Filter Coffee', 'ಫಿಲ್ಟರ್ ಕಾಫಿ'],
    ['Iyengar Bakery', 'ಅಯ್ಯಂಗಾರ್ ಬೇಕರಿ'],
    ['Medicals', 'ಮೆಡಿಕಲ್ಸ್'],
    ['Mobile Centre', 'ಮೊಬೈಲ್ ಸೆಂಟರ್'],
    ['Mysore Silks', 'ಮೈಸೂರು ಸಿಲ್ಕ್ಸ್'],
    ['Flower Stall', 'ಹೂವಿನ ಅಂಗಡಿ'],
    ['Book House', 'ಪುಸ್ತಕ ಮನೆ'],
    ['Tea Stall', 'ಟೀ ಅಂಗಡಿ'],
    ['Hardware', 'ಹಾರ್ಡ್‌ವೇರ್'],
    ['Fruit Stall', 'ಹಣ್ಣಿನ ಅಂಗಡಿ'],
    ['Tailor', 'ದರ್ಜಿ'],
    ['Sweets', 'ಸಿಹಿ ತಿಂಡಿ'],
    ['Lakshmi Jewellers', 'ಲಕ್ಷ್ಮಿ ಜ್ಯುವೆಲ್ಲರ್ಸ್'],
    ['General Stores', 'ಜನರಲ್ ಸ್ಟೋರ್ಸ್'],
  ],
  kok: [
    ['Panjim Bakery', 'पणजी बेकरी'],
    ['Fish Thali', 'फिश थाळी'],
    ['Cashew House', 'काजू घर'],
    ['Bar & Restaurant', 'बार आनी रेस्टॉरंट'],
    ['Medical Stores', 'मेडिकल स्टोअर्स'],
    ['Mobile Shop', 'मोबाईल शॉप'],
    ['Bicycle Rent', 'सायकल भाडें'],
    ['Souvenirs', 'सुवेनिर्स'],
    ['Tailor', 'शिंपी'],
    ['General Store', 'जनरल स्टोअर'],
    ['Tea & Snacks', 'चा आनी फराळ'],
    ['Book Shop', 'पुस्तकांचें दुकान'],
    ['Fruit Stall', 'फळां'],
    ['Sweets', 'गोड'],
    ['Hardware', 'हार्डवेअर'],
    ['Bakery', 'बेकरी'],
  ],
};
const region = () => regionOf();
function shopAtlas(list) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 2048;
  const g = c.getContext('2d');
  const bgs = ['#b3261e', '#1f5fa8', '#1d6b3a', '#f2c230', '#5b2a86', '#e86a17', '#0f7c80', '#222222'];
  list.forEach(([en, loc], k) => {
    const y = k * 128,
      bg = bgs[k % bgs.length],
      fg = bg === '#f2c230' ? '#1a1a1a' : '#ffffff';
    g.fillStyle = bg;
    g.fillRect(0, y, 1024, 128);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, y, 1024, 10);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '800 54px ui-sans-serif, system-ui, sans-serif';
    g.fillText(en.toUpperCase(), 512, y + 44, 980);
    g.font = `600 38px ${SCRIPTS}`;
    g.fillText(loc, 512, y + 98, 980);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// The wall of a building that has shops in it: the one that faces the road, if it is near. -1 for none
function shopWall(track, pts, cx, cz, n) {
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k],
      [bx, bz] = pts[(k + 1) % pts.length],
      L = Math.hypot(bx - ax, bz - az);
    if (L < 4.5) continue;
    const mx = (ax + bx) / 2,
      mz = (az + bz) / 2;
    track.nearest(mx, mz, -1, n);
    if (n.i < 0 || n.d > 26) continue;
    const tx = n.x - mx,
      tz = n.z - mz;
    if ((-(bz - az) * tx + (bx - ax) * tz) / L / (Math.hypot(tx, tz) || 1) >= 0.75) return k;
  }
  return -1;
}

// what is behind each kind of shop front, and which signs it belongs to
const FRONT = { goods: 0, shut: 1, glass: 2, cloth: 3, fruit: 4, food: 5, phones: 6, tools: 7 };
const frontFor = (name) =>
  /fruit|flower/i.test(name)
    ? FRONT.fruit
    : /tea|chai|coffee|baker|sweet|juice|lassi|dhaba|thali|bhaji|pav|kulfi|cafe|darshini|paan|snack|restaurant|hotel|meals|kachori|mishthan|toddy|biryani|idli/i.test(
          name,
        )
      ? FRONT.food
      : /mobile/i.test(name)
        ? FRONT.phones
        : /hardware|bicycle|cycle/i.test(name)
          ? FRONT.tools
          : /tailor|textile|silk|saree|kapda|souvenir|khadi/i.test(name)
            ? FRONT.cloth
            : /jewel|medical|book|gold|pharm/i.test(name)
              ? FRONT.glass
              : FRONT.goods;

function frontAtlas() {
  const S = 1.5,
    c = document.createElement('canvas');
  c.width = 1024 * S;
  c.height = 512 * S;
  const g = c.getContext('2d'),
    rnd = makeRng(77);
  const rect = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  };
  const hue = (s, l) => `hsl(${Math.floor(rnd() * 360)},${s}%,${l + rnd() * 14}%)`;
  const cell = (k, draw) => {
    g.save();
    g.scale(S, S);
    g.translate((k % 4) * 256, Math.floor(k / 4) * 256);
    g.beginPath();
    g.rect(0, 0, 256, 256);
    g.clip();
    draw();
    g.restore();
  };
  // a room seen from the street: a lit back wall, darker sides, a tube light, and shade under the lintel
  const room = (wall = '#8a8068') => {
    rect(0, 0, 256, 256, '#1c1815');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, wall);
    gr.addColorStop(1, '#2c251f');
    g.fillStyle = gr;
    g.fillRect(26, 18, 204, 200);
    rect(26, 206, 204, 50, '#4b4138');
    rect(70, 24, 116, 5, '#fbfdf4');
  };
  const lintel = () => {
    const gr = g.createLinearGradient(0, 0, 0, 90);
    gr.addColorStop(0, 'rgba(0,0,0,0.6)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 90);
    rect(0, 0, 8, 256, '#8b8578');
    rect(248, 0, 8, 256, '#8b8578');
  };
  const shelf = (x0, x1, y, h, step, s = 62) => {
    for (let x = x0; x < x1 - 4; x += step) {
      const q = h * (0.6 + rnd() * 0.4);
      rect(x, y - q, step - 1.5, q, hue(s, 38));
      rect(x + 1.5, y - q * 0.7, step - 5, q * 0.25, 'rgba(255,255,255,0.55)');
    }
    rect(x0, y, x1 - x0, 4, '#5a4632');
  };
  const counter = (y, col) => {
    rect(14, y, 228, 256 - y, col);
    rect(10, y - 5, 236, 7, '#c8b494');
    rect(14, y + 4, 228, 10, 'rgba(0,0,0,0.25)');
  };
  cell(FRONT.goods, () => {
    room();
    for (const y of [74, 108, 142, 176]) shelf(30, 226, y, 26, 11);
    counter(190, '#6e5136');
    for (let x = 22; x < 230; x += 24) {
      rect(x, 162, 18, 24, 'rgba(225,235,235,0.55)'); // glass jars of sweets
      rect(x + 2, 170, 14, 15, hue(70, 45));
      rect(x, 158, 18, 5, '#c23a2c');
    }
    for (let x = 14; x < 250; x += 15) for (let y = 8; y < 60 + rnd() * 26; y += 9) rect(x, y, 9, 7.5, hue(78, 46)); // strings of small packets
    lintel();
  });
  cell(FRONT.shut, () => {
    rect(0, 0, 256, 256, '#7f8a90');
    for (let y = 0; y < 256; y += 9) {
      rect(0, y, 256, 3, 'rgba(0,0,0,0.30)');
      rect(0, y + 4, 256, 2, 'rgba(255,255,255,0.14)');
    }
    for (let k = 0; k < 26; k++)
      rect(rnd() * 250, 120 + rnd() * 136, 3 + rnd() * 14, 6 + rnd() * 26, 'rgba(110,62,30,0.20)');
    rect(0, 238, 256, 18, '#5c6266');
    rect(120, 226, 16, 12, '#c0a040');
    lintel();
  });
  cell(FRONT.glass, () => {
    room('#c9cfc8');
    for (const y of [80, 116, 152]) shelf(30, 226, y, 24, 8, 40);
    counter(178, '#a9b4b5');
    rect(14, 182, 228, 40, 'rgba(210,235,240,0.5)');
    for (let x = 20; x < 236; x += 9) rect(x, 206, 6, 12, hue(60, 55));
    rect(0, 0, 256, 7, '#d5d8d8');
    for (const x of [82, 170]) rect(x, 0, 5, 256, '#d5d8d8');
    g.fillStyle = 'rgba(210,232,245,0.16)';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(150, 0);
    g.lineTo(60, 256);
    g.lineTo(0, 256);
    g.fill();
    lintel();
  });
  cell(FRONT.cloth, () => {
    room('#a7977c');
    for (const y of [150, 172, 194]) shelf(30, 226, y, 17, 26, 60);
    for (let x = 12; x < 240; x += 27) {
      const h = Math.floor(rnd() * 360),
        l = 118 + rnd() * 40;
      g.fillStyle = `hsl(${h},62%,42%)`;
      g.beginPath();
      g.moveTo(x, 14);
      g.lineTo(x + 24, 14);
      g.lineTo(x + 22, 14 + l);
      g.lineTo(x + 2, 14 + l);
      g.fill();
      rect(x + 2, 6 + l, 20, 7, `hsl(${h + 45},75%,60%)`);
      for (const f of [6, 13, 19]) rect(x + f, 14, 2, l, 'rgba(0,0,0,0.20)');
    }
    lintel();
  });
  cell(FRONT.fruit, () => {
    room();
    const heap = ['#e08a1e', '#b8221c', '#d8c23a', '#4f8a2c', '#7a2a52', '#e6b04a', '#8a4a22', '#6aa03a'];
    for (let r = 0; r < 4; r++) {
      const y = 116 + r * 36;
      for (let k = 0; k < 4; k++) {
        const x = 8 + k * 61;
        rect(x, y, 58, 34, '#6d4d2f');
        g.fillStyle = heap[(r * 3 + k * 5) % 8];
        for (let q = 0; q < 36; q++) {
          g.globalAlpha = 0.75 + rnd() * 0.25;
          g.beginPath();
          g.arc(x + 6 + rnd() * 46, y + 4 + rnd() * 18, 5, 0, 7);
          g.fill();
        }
        g.globalAlpha = 1;
        rect(x, y + 24, 58, 10, '#8c6a44');
      }
    }
    for (let k = 0; k < 7; k++) {
      // hands of bananas hung from the beam
      const x = 24 + k * 33;
      rect(x + 5, 0, 1.5, 22, '#9a8a5a');
      for (let q = 0; q < 16; q++) {
        g.fillStyle = k % 3 ? '#dfc02f' : '#86a532';
        g.beginPath();
        g.ellipse(x + 6 + (rnd() - 0.5) * 20, 30 + rnd() * 44, 3.2, 8, (rnd() - 0.5) * 1.2, 0, 7);
        g.fill();
      }
    }
    lintel();
  });
  cell(FRONT.food, () => {
    room('#6f8f7e');
    rect(40, 40, 70, 54, '#20342b');
    for (let y = 48; y < 90; y += 8) rect(46, y, 28 + rnd() * 26, 3, '#e6e2cf');
    shelf(126, 226, 92, 24, 13);
    // two people's worth of tables at the back, the glass case and the stove in front
    for (const x of [40, 150]) rect(x, 140, 62, 7, '#8a6a48');
    counter(182, '#8c3a2a');
    rect(22, 142, 116, 40, 'rgba(215,235,235,0.45)');
    for (let r = 0; r < 2; r++)
      for (let x = 26; x < 134; x += 12) rect(x, 152 + r * 16, 9, 9, `hsl(${28 + rnd() * 18},70%,${40 + rnd() * 20}%)`);
    rect(168, 150, 34, 30, '#b9bec0');
    rect(200, 156, 14, 5, '#b9bec0');
    rect(176, 142, 18, 8, '#8d9294');
    lintel();
  });
  cell(FRONT.phones, () => {
    room('#d8dde2');
    for (let k = 0; k < 5; k++) {
      const x = 14 + k * 47;
      rect(x, 34, 42, 82, hue(75, 40));
      rect(x + 11, 46, 20, 44, '#101418');
      rect(x + 13, 49, 16, 36, hue(80, 60));
      rect(x + 5, 98, 32, 4, 'rgba(255,255,255,0.85)');
    }
    for (const y of [140, 160]) shelf(26, 230, y, 14, 9, 70);
    counter(176, '#2f6fae');
    rect(18, 180, 220, 30, 'rgba(225,240,250,0.6)');
    for (let x = 24; x < 230; x += 13) rect(x, 188, 8, 16, '#14181c');
    lintel();
  });
  cell(FRONT.tools, () => {
    room('#777064');
    for (const y of [70, 104]) shelf(30, 226, y, 22, 15, 26);
    for (let k = 0; k < 9; k++) {
      const x = 22 + k * 25;
      g.fillStyle = ['#b9bdbf', '#2f6fae', '#c23a2c', '#d09a2a'][k % 4];
      g.beginPath();
      g.ellipse(x, 136 + (k % 2) * 12, 11, 13, 0, 0, 7);
      g.fill();
    }
    for (let x = 14; x < 110; x += 7) rect(x, 100, 4, 156, k7(x)); // pipes on end
    for (let k = 0; k < 4; k++) rect(130 + k * 28, 190 - k * 4, 25, 66 + k * 4, ['#c9b98f', '#a8a8a0'][k % 2]); // sacks of cement
    lintel();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const k7 = (x) => ['#d9dad6', '#5f6466', '#9a5a34'][x % 3];

function shops(track, fronts, group, solids) {
  if (!fronts.length) return () => {};
  const list = SHOPS[region()],
    rnd = makeRng(4242);
  const any = (l) => l[Math.floor(rnd() * l.length)];
  const signs = { pos: [], uv: [] },
    fronting = { pos: [], uv: [] };
  // an upright panel from p to q, facing o
  const panel = (to, p, q, y0, y1, o, out, [u0, v0, u1, v1]) => {
    const ax = p[0] + o[0] * out,
      az = p[1] + o[1] * out,
      bx = q[0] + o[0] * out,
      bz = q[1] + o[1] * out;
    to.pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
    to.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };
  for (const { a, b } of fronts) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      o = [-t[1], t[0]];
    const parts = Math.max(1, Math.min(4, Math.round(L / 6.5))),
      wide = L / parts;
    for (let s = 0; s < parts; s++) {
      const s0 = s * wide + 0.3,
        w = wide - 0.6;
      const p = [a[0] + t[0] * s0, a[1] + t[1] * s0],
        q = [p[0] + t[0] * w, p[1] + t[1] * w],
        mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const y = Math.max(track.groundHeight(...p), track.groundHeight(...q));
      const sh = Math.floor(rnd() * list.length),
        shut = rnd() < 0.16,
        kind = shut ? FRONT.shut : frontFor(list[sh][0]);
      panel(signs, p, q, y + 2.4, y + 3.05, o, 0.24, [0, 1 - (sh + 1) / 16, 1, 1 - sh / 16]);
      solids.box(mid[0] + o[0] * 0.11, y + 2.725, mid[1] + o[1] * 0.11, t, o, w + 0.06, 0.7, 0.22, '#3a3a3a');
      const fu = (kind % 4) / 4,
        fv = kind < 4 ? 0.5 : 0;
      panel(fronting, p, q, y - 0.05, y + 2.38, o, 0.05, [fu + 0.001, fv + 0.002, fu + 0.249, fv + 0.498]);
      // the step up to it, and a pillar either side
      solids.box(mid[0] + o[0] * 0.45, y - 0.12, mid[1] + o[1] * 0.45, t, o, w + 0.3, 0.42, 0.9, '#a9a396', true);
      if (shut) continue;
      const cover = rnd();
      if (cover < 0.72) {
        const cloth = cover < 0.42,
          A = any(cloth ? ['#b3372c', '#2f6a4a', '#2c5a92', '#c9822a'] : ['#7d8c94', '#4f7fa0', '#6f8a6a']),
          n = cloth ? Math.max(4, Math.round(w / 0.5)) : 1;
        for (let k = 0; k < n; k++) {
          const e = (f, out) => [p[0] + t[0] * w * f + o[0] * out, p[1] + t[1] * w * f + o[1] * out];
          const p0 = e(k / n, 0.2),
            p1 = e((k + 1) / n, 0.2),
            q0 = e(k / n, 1.75),
            q1 = e((k + 1) / n, 1.75);
          solids.sheet(p0, y + 2.42, p1, q1, y + 2.02, q0, k % 2 ? '#ece6d6' : A);
          if (cloth) solids.sheet(q0, y + 2.02, q1, q1, y + 1.82, q0, k % 2 ? '#ece6d6' : A);
        }
        for (const f of [0.02, 0.98]) {
          const x = p[0] + t[0] * w * f + o[0] * 1.72,
            z = p[1] + t[1] * w * f + o[1] * 1.72;
          solids.box(x, y + 0.93, z, t, o, 0.06, 2.2, 0.06, '#5a5f62');
        }
      }
      // what stands outside
      const spot = (along, up, out, sw, h, d, col) =>
        solids.box(
          mid[0] + t[0] * along + o[0] * out,
          y + up,
          mid[1] + t[1] * along + o[1] * out,
          t,
          o,
          sw,
          h,
          d,
          col,
          true,
        );
      if (kind === FRONT.fruit || kind === FRONT.goods)
        for (let k = 0; k < 4; k++) {
          const x = -w * 0.36 + k * w * 0.24;
          spot(x, 0.35, 0.7, 0.8, 0.55, 0.55, any(['#8a6338', '#2f6fae', '#a83a2c']));
          spot(x, 0.66, 0.7, 0.7, 0.1, 0.46, any(['#dd8a24', '#c22f22', '#d9c13a', '#5c8f34']));
        }
      else if (kind === FRONT.food)
        for (const x of [-w * 0.3, w * 0.3]) spot(x, 0.22, 1.25, 0.34, 0.44, 0.34, any(['#c23a2c', '#2f6fae']));
      else if (kind === FRONT.tools)
        for (let k = 0; k < 3; k++)
          spot(-w * 0.3 + k * 0.5, 0.35, 0.75, 0.36, 0.6, 0.36, any(['#2f6fae', '#c9b98f', '#1d1f20']));
    }
  }
  const make = ({ pos, uv }, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  };
  const lit = (map, roughness, glow = '#ffffff') =>
    new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: glow, emissiveIntensity: 0, roughness });
  const boardMat = lit(shopAtlas(list), 0.6),
    frontMat = lit(frontAtlas(), 0.8, '#ffe2b8');
  make(signs, boardMat);
  make(fronting, frontMat);
  group.userData.shops = signs.pos.length / 18;
  return (k) => {
    boardMat.emissiveIntensity = 0.9 * k;
    frontMat.emissiveIntensity = 0.12 + 0.75 * k; // shops have their lights on by day too
  };
}

// ---------- the coconut palm ----------
// a leaf: a stiff middle rib with long narrow leaflets either side, on a clear background
function frondTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d'),
    rnd = makeRng(31);
  g.clearRect(0, 0, 256, 64);
  for (let x = 6; x < 250; x += 4.2) {
    const len = 26 * Math.sin(Math.PI * Math.min(1, x / 240 + 0.05)) + 4,
      droop = 6 + rnd() * 6;
    for (const s of [-1, 1]) {
      const v = 138 + rnd() * 70;
      g.strokeStyle = `rgb(${v * 0.6},${v},${v * 0.3})`;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(x, 32);
      g.quadraticCurveTo(x + 6, 32 + s * len * 0.6, x + 12 + droop * 0.4, 32 + s * len);
      g.stroke();
    }
  }
  g.strokeStyle = '#8c8a3a';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 32);
  g.lineTo(256, 32);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function barkRings() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#8a7d6a';
  g.fillRect(0, 0, 32, 128);
  for (let y = 0; y < 128; y += 8) {
    g.fillStyle = 'rgba(40,32,24,0.45)';
    g.fillRect(0, y, 32, 2);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, y + 3, 32, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// fronds: how many leaves in the crown. Height 9 m before the tree's own scale; the trunk leans and curves.
export function palmParts(fronds = 12, segs = 8) {
  const H = 9,
    lean = 1.4,
    top = new THREE.Vector3(lean, H, 0);
  const trunk = new THREE.CylinderGeometry(0.15, 0.24, H, segs > 4 ? 7 : 4, segs > 4 ? 10 : 3, true).translate(
    0,
    H / 2,
    0,
  );
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      k = y / H;
    p.setX(i, p.getX(i) + lean * k * k);
  }
  const uv = trunk.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 12);
  trunk.computeVertexNormals();
  const pos = [],
    uvs = [],
    col = [];
  const rnd = makeRng(7);
  for (let f = 0; f < fronds; f++) {
    const yaw = (f / fronds) * Math.PI * 2 + rnd() * 0.3,
      lift = 0.5 + rnd() * 0.6,
      L = 4.2 + rnd() * 0.8;
    const dx = Math.cos(yaw),
      dz = Math.sin(yaw),
      sx = -dz,
      sz = dx;
    for (let s = 0; s < segs; s++) {
      const row = (t) => {
        const r = t * L,
          y = lift * t * 2.2 - 3.0 * t * t,
          w = 0.75 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.08));
        return [top.x + dx * r, top.y + y, top.z + dz * r, w];
      };
      const [ax, ay, az, aw] = row(s / segs),
        [bx, by, bz, bw] = row((s + 1) / segs);
      const fold = 0.28; // the two halves of a leaf rise from the rib in a shallow V
      const v = (x, y, z, w, side) => [x + sx * w * side, y + w * fold, z + sz * w * side];
      const A1 = v(ax, ay, az, aw, -1),
        A2 = v(ax, ay, az, aw, 1),
        B1 = v(bx, by, bz, bw, -1),
        B2 = v(bx, by, bz, bw, 1);
      const u0 = s / segs,
        u1 = (s + 1) / segs;
      pos.push(
        ...A1,
        ...B1,
        ax,
        ay,
        az,
        ...B1,
        bx,
        by,
        bz,
        ax,
        ay,
        az,
        ax,
        ay,
        az,
        bx,
        by,
        bz,
        ...A2,
        ...A2,
        bx,
        by,
        bz,
        ...B2,
      );
      uvs.push(u0, 0, u1, 0, u0, 0.5, u1, 0, u1, 0.5, u0, 0.5, u0, 0.5, u1, 0.5, u0, 1, u0, 1, u1, 0.5, u1, 1);
      for (let q = 0; q < 12; q++) col.push(1, 1, 1);
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  crown.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  crown.computeVertexNormals();
  // coconuts under the crown
  const nuts = [];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3;
    nuts.push(
      new THREE.SphereGeometry(0.17, 6, 5).translate(
        top.x + Math.cos(a) * 0.3,
        top.y - 0.35 - (k % 2) * 0.15,
        top.z + Math.sin(a) * 0.3,
      ),
    );
  }
  return { trunk, crown, nuts, frond: frondTexture(), bark: barkRings() };
}
