// Kerala: the buildings of a real-map route, built from their outlines on the map, houses in the
// Kerala style where the map has none, hotel name boards, place-name signs, and the coconut palm.
import * as THREE from 'three';
import { ROAD_HALF, WATER_Y, REAL, FOREST, URBAN, regionOf, wallColours } from '../track/track.js';
import { makeRng } from './scenery.js';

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
const TILE = ['#9c4127', '#a8502f', '#8a3a24', '#b05a37'];
const CONCRETE = ['#bdb8ad', '#a9a49a', '#c9c3b5'];

// one cell of wall, 3 m wide and 3.2 m high: a window with bars and a frame, on plaster that the colour tints
function wallTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    rnd = makeRng(808);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 225 + rnd() * 30;
    g.fillStyle = `rgba(${v},${v},${v - 6},0.35)`;
    g.fillRect(rnd() * 128, rnd() * 128, 2, 2);
  } // plaster
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, 118, 128, 10); // grime at the foot of each storey
  g.fillStyle = '#6b4a2f';
  g.fillRect(34, 30, 60, 56); // wooden frame
  g.fillStyle = '#2c3b45';
  g.fillRect(39, 35, 50, 46); // glass, dark
  g.fillStyle = 'rgba(160,190,210,0.35)';
  g.fillRect(39, 35, 22, 46); // sky in the glass
  g.strokeStyle = '#3a3a3a';
  g.lineWidth = 2;
  for (let x = 46; x < 89; x += 8) {
    g.beginPath();
    g.moveTo(x, 35);
    g.lineTo(x, 81);
    g.stroke();
  } // window bars
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(30, 24, 68, 6); // the little sunshade over the window
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
// the same cell at night: only the glass, some of it lit
// eight by eight cells of wall, about half of the windows lit, in warm and cool light
function litTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d'),
    rnd = makeRng(99);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      if (rnd() < 0.5) continue;
      g.fillStyle = rnd() < 0.75 ? `rgb(255,${190 + rnd() * 30},${100 + rnd() * 40})` : '#dfe9ff';
      g.globalAlpha = 0.55 + rnd() * 0.45;
      g.fillRect(i * 64 + 19.5, j * 64 + 17.5, 25, 23);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 8, 1 / 8);
  return t;
}
function tileTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#d9d9d9';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16)
    for (let x = (y / 16) % 2 ? -8 : 0; x < 128; x += 16) {
      const gr = g.createLinearGradient(0, y, 0, y + 16);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(1, '#8c8c8c');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x + 8, y + 9, 8, 8, 0, 0, Math.PI);
      g.fill();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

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

export function buildKerala(track, info, colliders) {
  const group = new THREE.Group(),
    named = [],
    fronts = [];
  if (!REAL) return group;
  const rnd = makeRng(1947),
    n = {};
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTexture(),
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    emissiveMap: litTexture(),
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: tileTexture(),
    vertexColors: true,
    roughness: 0.82,
    metalness: 0,
  });
  const flatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const W = { pos: [], uv: [], col: [] },
    R = { pos: [], uv: [], col: [] },
    F = { pos: [], col: [] };
  const c = new THREE.Color();
  const push = (o, x, y, z, col, u, v) => {
    o.pos.push(x, y, z);
    o.col.push(col.r, col.g, col.b);
    if (o.uv) o.uv.push(u, v);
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
      top = hi + levels * 3.15 + 0.3;
    c.set(wall);
    let run = 0;
    for (let k = 0; k < pts.length; k++) {
      const [ax, az] = pts[k],
        [bx, bz] = pts[(k + 1) % pts.length],
        L = Math.hypot(bx - ax, bz - az);
      const u0 = run / 3,
        u1 = (run + L) / 3;
      run += L;
      const v0 = (base - hi) / 3.15,
        v1 = (top - hi - 0.3) / 3.15;
      push(W, ax, base, az, c, u0, v0);
      push(W, bx, base, bz, c, u1, v0);
      push(W, bx, top, bz, c, u1, v1);
      push(W, ax, base, az, c, u0, v0);
      push(W, bx, top, bz, c, u1, v1);
      push(W, ax, top, az, c, u0, v1);
    }
    if (tiled) {
      // a hipped roof of clay tiles, overhanging the walls a little
      const rise = Math.min(3.2, 0.9 + Math.sqrt(Math.abs(area) / 2) * 0.22);
      c.set(TILE[Math.floor(rnd() * TILE.length)]);
      const out = pts.map(([x, z]) => {
        const dx = x - cx,
          dz = z - cz,
          d = Math.hypot(dx, dz) || 1;
        return [x + (dx / d) * 0.6, z + (dz / d) * 0.6];
      });
      for (let k = 0; k < out.length; k++) {
        const [ax, az] = out[k],
          [bx, bz] = out[(k + 1) % out.length],
          L = Math.hypot(bx - ax, bz - az);
        push(R, ax, top - 0.25, az, c, 0, 0);
        push(R, bx, top - 0.25, bz, c, L / 1.6, 0);
        push(R, cx, top + rise, cz, c, L / 3.2, rise / 1.2);
      }
    } else {
      // a flat concrete roof, with a parapet line of the wall colour
      c.set(CONCRETE[Math.floor(rnd() * CONCRETE.length)]);
      const shape = pts.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(shape, []))
        for (const q of [a, d, b]) {
          F.pos.push(pts[q][0], top, pts[q][1]);
          F.col.push(c.r, c.g, c.b);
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
    if (solid && !FOREST) fronts.push({ pts, cx, cz, levels });
    return true;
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
      )
        filler++;
    }
  }
  const mesh = (o, mat, uv) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  if (W.pos.length) group.add(mesh(W, wallMat, true));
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
  const shopLit = shops(track, fronts, group, n);
  group.userData = {
    ...group.userData,
    counts: { real, filler, boards },
    setNight(k) {
      wallMat.emissiveIntensity = 1.6 * k;
      shopLit(k);
    },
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
// the shop front itself: four kinds, open with goods on show, a shutter down, glass, or cloth hanging
function frontAtlas() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d'),
    rnd = makeRng(77);
  const cell = (k, draw) => {
    g.save();
    g.translate((k % 2) * 256, Math.floor(k / 2) * 256);
    draw();
    g.restore();
  };
  cell(0, () => {
    g.fillStyle = '#2a2420';
    g.fillRect(0, 0, 256, 256);
    for (let y = 30; y < 230; y += 50) {
      g.fillStyle = '#6b4a2f';
      g.fillRect(10, y + 36, 236, 6);
      for (let x = 14; x < 240; x += 14) {
        g.fillStyle = `hsl(${rnd() * 360},60%,${45 + rnd() * 20}%)`;
        g.fillRect(x, y + 10 + rnd() * 8, 10, 26 - rnd() * 8);
      }
    }
  });
  cell(1, () => {
    g.fillStyle = '#9a9a96';
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, y, 256, 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(118, 236, 20, 8);
  });
  cell(2, () => {
    g.fillStyle = '#33464f';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(200,230,255,0.25)';
    g.fillRect(0, 0, 100, 256);
    g.fillStyle = '#ddd';
    g.fillRect(124, 0, 8, 256);
    g.fillRect(0, 0, 256, 8);
  });
  cell(3, () => {
    g.fillStyle = '#2a2420';
    g.fillRect(0, 0, 256, 256);
    for (let x = 6; x < 256; x += 22) {
      g.fillStyle = `hsl(${rnd() * 360},70%,50%)`;
      g.beginPath();
      g.moveTo(x, 20);
      g.lineTo(x + 18, 20);
      g.lineTo(x + 14 + rnd() * 6, 200 + rnd() * 40);
      g.lineTo(x + 2, 210 + rnd() * 30);
      g.fill();
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function shops(track, fronts, group, n) {
  if (!fronts.length) return () => {};
  const list = SHOPS[region()],
    rnd = makeRng(4242);
  const bp = [],
    bu = [],
    fp = [],
    fu = [];
  const quad = (P, U, x0, z0, x1, z1, y0, y1, nx, nz, u0, v0, u1, v1, out) => {
    const ox = nx * out,
      oz = nz * out;
    P.push(
      x0 + ox,
      y0,
      z0 + oz,
      x1 + ox,
      y0,
      z1 + oz,
      x1 + ox,
      y1,
      z1 + oz,
      x0 + ox,
      y0,
      z0 + oz,
      x1 + ox,
      y1,
      z1 + oz,
      x0 + ox,
      y1,
      z0 + oz,
    );
    U.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };
  for (const f of fronts) {
    const P = f.pts;
    for (let k = 0; k < P.length; k++) {
      const [ax, az] = P[k],
        [bx, bz] = P[(k + 1) % P.length],
        L = Math.hypot(bx - ax, bz - az);
      if (L < 4.5) continue;
      let nx = (bz - az) / L,
        nz = -(bx - ax) / L;
      const mx = (ax + bx) / 2,
        mz = (az + bz) / 2;
      if (nx * (mx - f.cx) + nz * (mz - f.cz) < 0) {
        nx = -nx;
        nz = -nz;
      }
      track.nearest(mx, mz, -1, n);
      if (n.i < 0 || n.d > 26) continue;
      const tx = n.x - mx,
        tz = n.z - mz,
        tl = Math.hypot(tx, tz) || 1;
      if ((nx * tx + nz * tz) / tl < 0.75) continue; // only the walls that face the road
      // one shop, or two side by side on a long wall
      const parts = L > 14 ? 2 : 1;
      for (let s = 0; s < parts; s++) {
        const t0 = s / parts + 0.06,
          t1 = (s + 1) / parts - 0.06;
        const x0 = ax + (bx - ax) * t0,
          z0 = az + (bz - az) * t0,
          x1 = ax + (bx - ax) * t1,
          z1 = az + (bz - az) * t1; // in the wall's own order, so it faces out
        const y = Math.max(track.groundHeight(x0, z0), track.groundHeight(x1, z1));
        const sh = Math.floor(rnd() * list.length),
          v0 = 1 - (sh + 1) / 16,
          v1 = 1 - sh / 16;
        quad(bp, bu, x0, z0, x1, z1, y + 2.75, y + 3.65, nx, nz, 0, v0, 1, v1, 0.18);
        const fk = rnd() < 0.25 ? 1 : rnd() < 0.5 ? 0 : rnd() < 0.6 ? 2 : 3,
          fu0 = (fk % 2) * 0.5,
          fv0 = fk < 2 ? 0.5 : 0;
        quad(fp, fu, x0, z0, x1, z1, y - 0.3, y + 2.7, nx, nz, fu0, fv0, fu0 + 0.5, fv0 + 0.5, 0.06);
      }
      break;
    }
  }
  const make = (P, U, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  };
  const atlas = shopAtlas(list);
  const boardMat = new THREE.MeshStandardMaterial({
    map: atlas,
    emissiveMap: atlas,
    emissive: '#ffffff',
    emissiveIntensity: 0,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const frontTex = frontAtlas();
  const frontMat = new THREE.MeshStandardMaterial({
    map: frontTex,
    emissiveMap: frontTex,
    emissive: '#ffd9a0',
    emissiveIntensity: 0,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  if (bp.length) make(bp, bu, boardMat);
  if (fp.length) make(fp, fu, frontMat);
  group.userData.shops = bp.length / 18;
  return (k) => {
    boardMat.emissiveIntensity = 0.9 * k;
    frontMat.emissiveIntensity = 0.5 * k;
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
      const v = 90 + rnd() * 60;
      g.strokeStyle = `rgb(${v * 0.45},${v},${v * 0.25})`;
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
  const trunk = new THREE.CylinderGeometry(0.15, 0.24, H, 7, 10, true).translate(0, H / 2, 0);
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
