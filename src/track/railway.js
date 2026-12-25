// Railways. A line runs across the country and over the road on the level, with barriers, flashing
// lights and a bell that warn of a train; or a raised line on concrete pillars crosses over the road
// (a city metro, and the real MRTS line in Chennai, from the map). Trains run along them now and then.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, ROUTES, WORLD_RADIUS, REAL, smoothstep } from './track.js';

const GRADE = 0.022; // a railway climbs at most about 1 in 45
const GAUGE = 0.84; // half the distance between the rails (Indian broad gauge is 1.676 m)
const CAR = 21,
  GAP = 0.9; // a carriage, and the space between two

// ---------- where a game route gets its railway ----------
// Looks for a straight bit of road where a line can cross on the level, with fairly flat ground on
// both sides and without coming near the road anywhere else.
function findCrossing(track, info, want, high = false) {
  const { N, px, py, pz, spacing: ds } = track,
    n = {};
  let best = null;
  const R = WORLD_RADIUS + 120;
  for (let i = Math.round(150 / ds); i < N - 150 / ds; i += 3) {
    let bend = 0;
    for (let k = -Math.round(60 / ds); k <= 60 / ds; k++) bend = Math.max(bend, Math.abs(info.curv[(i + k + N) % N]));
    if (bend > (high ? 1 / 120 : 1 / 350)) continue;
    for (const turn of [90, 72, 108]) {
      const a = Math.atan2(info.fz[i], info.fx[i]) + (turn * Math.PI) / 180,
        dx = Math.cos(a),
        dz = Math.sin(a);
      const side = (sgn) => {
        // how far the line can go this way, and how far the ground is from a gentle railway slope
        let far = 0,
          rough = 0;
        for (let t = 10; t <= want; t += 10) {
          const x = px[i] + dx * t * sgn,
            z = pz[i] + dz * t * sgn;
          if (Math.hypot(x, z) > R) break;
          track.nearest(x, z, -1, n);
          if (t > 30 && n.d < ROAD_HALF + 16 && !high) break; // the road again: the line stops short of it (a raised line just goes over)
          const g = track.groundHeight(x, z),
            off = Math.max(0, Math.abs(g - py[i]) - GRADE * t - 1.5);
          if (!high && off > 11) break; // a very deep cutting or high bank: the line ends before it
          rough += off * off;
          far = t;
        }
        return { far, rough };
      };
      const a1 = side(1),
        a2 = side(-1);
      if (a1.far < 260 || a2.far < 260) continue;
      const cost =
        (high ? 0 : ((a1.rough + a2.rough) / (a1.far + a2.far)) * 100) -
        (a1.far + a2.far) * 0.004 +
        Math.abs(turn - 90) * 0.02;
      if (!best || cost < best.cost) best = { cost, i, dx, dz, a: a1.far, b: a2.far };
    }
  }
  if (!best) return null;
  const pts = [];
  for (let t = -best.b; t <= best.a + 0.1; t += 8) pts.push([px[best.i] + best.dx * t, pz[best.i] + best.dz * t]);
  return pts;
}

// ---------- helpers along a line ----------
function along(pts) {
  const s = [0];
  for (let k = 1; k < pts.length; k++)
    s.push(s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  return s;
}
function smooth(v, r) {
  const out = v.slice();
  for (let k = 0; k < v.length; k++) {
    let a = 0,
      c = 0;
    for (let j = Math.max(0, k - r); j <= Math.min(v.length - 1, k + r); j++) {
      a += v[j];
      c++;
    }
    out[k] = a / c;
  }
  return out;
}

// a box between two points, w wide and h tall, its bottom at the line
function beam(x0, y0, z0, x1, y1, z1, w, h, drop = 0) {
  const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const g = new THREE.BoxGeometry(w, h, L + 0.02).translate(0, h / 2 - drop, 0);
  const m = new THREE.Matrix4().lookAt(
    new THREE.Vector3(x0, y0, z0),
    new THREE.Vector3(x1, y1, z1),
    new THREE.Vector3(0, 1, 0),
  );
  m.setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g.applyMatrix4(m);
}

// ---------- trains ----------
function paintSide(style, kind) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  const S = {
    metro: { body: '#e9ebe6', band: '#2a4fa0', low: '#8c1d22', win: '#1b2733' },
    city: { body: '#c9ced4', band: '#1d8fd8', low: '#3a4048', win: '#16202a' },
    regional: { body: '#d63a2c', band: '#f2efe8', low: '#3a3a3a', win: '#1c2630' },
    freight: { body: '#7a4a2e', band: '#6a3f27', low: '#2e2a26', win: null },
    india: { body: '#2b4f8e', band: '#e8dcb8', low: '#1d2c48', win: '#121a24' },
  }[style];
  g.fillStyle = S.body;
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = S.low;
  g.fillRect(0, 104, 512, 24);
  if (kind === 'wagon') {
    // a goods wagon: ribs and doors, no windows
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 8; x < 512; x += 42) g.fillRect(x, 6, 5, 96);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(200, 20, 112, 80);
  } else {
    g.fillStyle = S.band;
    g.fillRect(0, 22, 512, 6);
    g.fillRect(0, 86, 512, 7);
    g.fillStyle = S.win;
    const doors = kind === 'loco' ? [] : style === 'metro' || style === 'city' ? [70, 236, 402] : [18, 470];
    for (let x = 14; x < 500; x += 34) {
      if (doors.some((d) => Math.abs(x + 12 - d - 16) < 34)) continue;
      if (kind === 'loco' && x > 120) break;
      g.fillRect(x, 34, 24, 36);
    }
    g.fillStyle = 'rgba(0,0,0,0.55)';
    for (const d of doors) g.fillRect(d, 30, 34, 72);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (const d of doors) g.fillRect(d + 16, 30, 2, 72);
  }
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(0, 0, 512, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeTrain(style, count) {
  const train = new THREE.Group(),
    cars = [],
    lamps = [];
  const metal = new THREE.MeshStandardMaterial({ color: '#2a2c2f', roughness: 0.7, metalness: 0.4 });
  const roofM = new THREE.MeshStandardMaterial({
    color: style === 'freight' ? '#4a3020' : '#8d9298',
    roughness: 0.6,
    metalness: 0.3,
  });
  const glass = new THREE.MeshStandardMaterial({ color: '#0e161e', roughness: 0.15, metalness: 0.6 });
  const head = new THREE.MeshBasicMaterial({ color: '#fff6d8' }),
    tail = new THREE.MeshBasicMaterial({ color: '#ff2a1a' });
  const sideFor = new Map();
  const side = (kind) => {
    if (!sideFor.has(kind))
      sideFor.set(
        kind,
        new THREE.MeshStandardMaterial({ map: paintSide(style, kind), roughness: 0.55, metalness: 0.15 }),
      );
    return sideFor.get(kind);
  };
  const plain = new THREE.MeshStandardMaterial({
    color: { metro: '#e9ebe6', city: '#c9ced4', regional: '#d63a2c', freight: '#7a4a2e', india: '#2b4f8e' }[style],
    roughness: 0.55,
  });
  for (let k = 0; k < count; k++) {
    const loco = (style === 'freight' || style === 'india') && k === 0,
      cab = !loco && (k === 0 || k === count - 1) && style !== 'freight' && style !== 'india';
    const kind = loco ? 'loco' : style === 'freight' ? 'wagon' : 'coach';
    const g = new THREE.Group();
    const H = kind === 'wagon' ? 3.0 : 3.25,
      W = 3.05;
    const mats = [side(kind), side(kind), roofM, metal, plain, plain];
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, CAR), mats);
    body.position.y = 1.15 + H / 2;
    body.castShadow = true;
    g.add(body);
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(W / 2, W / 2, CAR - 0.2, 14, 1, false, -Math.PI / 2, Math.PI)
        .rotateX(Math.PI / 2)
        .scale(1, 0.22, 1),
      roofM,
    );
    roof.position.y = 1.15 + H;
    g.add(roof);
    for (const z of [-CAR / 2 + 3.2, CAR / 2 - 3.2]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 3.2), metal);
      b.position.set(0, 0.62, z);
      g.add(b);
    }
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.45, CAR - 8), metal);
    skirt.position.y = 0.95;
    g.add(skirt);
    if (loco || cab) {
      // a driver's end: windscreen and lamps
      for (const end of loco ? [1, -1] : [k === 0 ? 1 : -1]) {
        const ws = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.1), glass);
        ws.position.set(0, 1.15 + H * 0.68, end * (CAR / 2 + 0.01));
        if (end < 0) ws.rotation.y = Math.PI;
        g.add(ws);
        for (const x of [-0.95, 0.95]) {
          const l = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), end > 0 ? head : tail);
          l.position.set(x, 1.55, end * (CAR / 2 + 0.02));
          if (end < 0) l.rotation.y = Math.PI;
          g.add(l);
          lamps.push(l);
        }
      }
    }
    if (style === 'metro' || style === 'city' || style === 'regional') {
      // a pantograph on the roof
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.4), metal);
      p.position.set(0, 1.15 + H + 0.95, 2);
      g.add(p);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), metal);
      arm.position.set(0, 1.15 + H + 0.45, 2.3);
      arm.rotation.x = 0.5;
      g.add(arm);
    }
    g.rotation.order = 'YXZ';
    train.add(g);
    cars.push(g);
  }
  // headlights that light the line ahead at night
  const beamL = new THREE.SpotLight('#fff2d0', 0, 120, 0.35, 0.5, 1.2);
  beamL.position.set(0, 2, CAR / 2);
  beamL.target.position.set(0, 0, CAR / 2 + 40);
  cars[0].add(beamL, beamL.target);
  return { group: train, cars, beam: beamL, length: count * (CAR + GAP) };
}

// ---------- the whole railway of a route ----------
export function buildRailway(track, info, colliders, routeIndex) {
  const group = new THREE.Group();
  const api = {
    group,
    gates: [],
    lines: [],
    trains: [],
    update() {
      return { hit: 0, horn: 0, bell: 0, rumble: 0, through: false };
    },
    setNight() {},
  };
  const R = ROUTES[routeIndex] || {};
  const lines = [];
  if (REAL?.rail)
    for (const l of REAL.rail)
      lines.push({ pts: l.pts.map((p) => [p[0], p[1]]), up: l.pts.map((p) => p[2]), kind: 'metro', style: 'metro' });
  else if (R.rail) {
    const pts = findCrossing(track, info, R.rail === 'metro' ? 900 : 760, R.rail === 'metro');
    if (pts) {
      if (R.rail === 'metro') {
        // two tracks side by side, each with its own trains
        const s0 = along(pts),
          off = (k, o) => {
            const a = pts[Math.max(0, k - 1)],
              b = pts[Math.min(pts.length - 1, k + 1)],
              L = Math.hypot(b[0] - a[0], b[1] - a[1]);
            return [pts[k][0] - ((b[1] - a[1]) / L) * o, pts[k][1] + ((b[0] - a[0]) / L) * o];
          };
        void s0;
        for (const o of [-2.3, 2.3])
          lines.push({ pts: pts.map((_, k) => off(k, o)), up: pts.map(() => 1), kind: 'metro', style: 'city' });
      } else lines.push({ pts, up: pts.map(() => 0), kind: 'level', style: R.railStyle || 'regional' });
    }
  }
  if (!lines.length) return api;

  const ballastM = new THREE.MeshStandardMaterial({ color: '#7d756b', roughness: 1 });
  const railM = new THREE.MeshStandardMaterial({ color: '#8a8f96', roughness: 0.35, metalness: 0.85 });
  const sleeperM = new THREE.MeshStandardMaterial({ color: '#9a958c', roughness: 0.95 });
  const concrete = new THREE.MeshStandardMaterial({ color: '#cfc9bd', roughness: 0.85 });
  const n = {};
  const T = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    V = new THREE.Vector3(),
    Sc = new THREE.Vector3(1, 1, 1),
    Y = new THREE.Vector3(0, 1, 0);

  for (const L of lines) {
    let pts = L.pts,
      s = along(pts),
      M = pts.length;
    // heights: the level line follows the ground, smoothed, and meets the road exactly where it crosses
    let ground = pts.map(([x, z]) => track.groundHeight(x, z));
    let nearRoad = pts.map(([x, z]) => {
      track.nearest(x, z, -1, n);
      return { d: n.d, y: n.y ?? track.py[n.i], i: n.i };
    });
    let y;
    L.portals = [];
    if (L.kind === 'level') {
      // follows the ground, but never steeper than a railway can climb: from the crossing outwards,
      // banks where the ground falls away and cuttings where it rises
      let kc = 0;
      for (let k = 0; k < M; k++) if (nearRoad[k].d < nearRoad[kc].d) kc = k;
      const want = smooth(ground, 5);
      y = new Array(M);
      y[kc] = nearRoad[kc].y;
      for (const dir of [1, -1])
        for (let k = kc + dir; k >= 0 && k < M; k += dir) {
          const step = GRADE * Math.abs(s[k] - s[k - dir]),
            flat = Math.abs(s[k] - s[kc]) < 14;
          y[k] = flat ? y[kc] : Math.max(y[k - dir] - step, Math.min(y[k - dir] + step, want[k]));
        }
      y = smooth(y, 2);
      for (let k = 0; k < M; k++) y[k] += nearRoad[k].d < ROAD_HALF + 1 ? 0.02 : 0.28;
      // where the cutting would get too deep, the line goes into a tunnel instead (and ends, for the game)
      let a = 0,
        b = M - 1;
      for (let k = kc; k >= 0; k--)
        if (ground[k] - y[k] > 11 || y[k] - ground[k] > 11) {
          a = k + 1;
          break;
        }
      for (let k = kc; k < M; k++)
        if (ground[k] - y[k] > 11 || y[k] - ground[k] > 11) {
          b = k - 1;
          break;
        }
      if (a > 0 || b < M - 1) {
        pts = pts.slice(a, b + 1);
        y = y.slice(a, b + 1);
        ground = ground.slice(a, b + 1);
        nearRoad = nearRoad.slice(a, b + 1);
        s = along(pts);
        M = pts.length;
        L.pts = pts;
      }
      for (const [k, k2] of [
        [0, 1],
        [M - 1, M - 2],
      ])
        if (ground[k] - y[k] > 5) L.portals.push([k, k2]);
      L.ground = ground;
    } else {
      // raised where the map says so, with long ramps down to ground level elsewhere; always well clear of the road
      const lift = smooth(
        L.up.map((u) => u * 9.5),
        18,
      );
      const base = smooth(ground, 10);
      y = base.map((b, k) => Math.max(b + lift[k], ground[k] + 0.3));
      for (let k = 0; k < M; k++) if (nearRoad[k].d < 14) y[k] = Math.max(y[k], nearRoad[k].y + 7.2);
      y = smooth(y, 3);
    }
    L.s = s;
    L.y = y;
    L.len = s[M - 1];
    L.ground0 = ground;
    // keep trees and houses off the line
    for (let k = 0; k < M; k += 2) colliders.addZone(pts[k][0], pts[k][1], L.kind === 'metro' ? 6 : 7);

    const parts = { ballast: [], rail: [], deck: [], pillar: [] };
    const sleepers = [];
    for (let k = 0; k < M - 1; k++) {
      const [x0, z0] = pts[k],
        [x1, z1] = pts[k + 1];
      const dx = x1 - x0,
        dz = z1 - z0,
        len = Math.hypot(dx, dz),
        ux = dx / len,
        uz = dz / len,
        lx = -uz,
        lz = ux;
      const onRoad = L.kind === 'level' && (nearRoad[k].d < ROAD_HALF + 1.5 || nearRoad[k + 1].d < ROAD_HALF + 1.5);
      if (L.kind === 'level' && !onRoad) {
        parts.ballast.push(beam(x0, y[k] - 0.55, z0, x1, y[k + 1] - 0.55, z1, 4.2, 0.62));
      }
      if (L.kind === 'metro') {
        parts.deck.push(beam(x0, y[k] - 1.3, z0, x1, y[k + 1] - 1.3, z1, 4.9, 1.25));
        for (const o of [-2.35, 2.35])
          parts.deck.push(
            beam(x0 + lx * o, y[k] - 0.05, z0 + lz * o, x1 + lx * o, y[k + 1] - 0.05, z1 + lz * o, 0.2, 1.05),
          );
      }
      // over the road the rails lie flush in the tarmac, so they are laid in short pieces that follow it
      const pieces = onRoad ? Math.ceil(len / 0.8) : 1;
      for (const o of [-GAUGE, GAUGE]) {
        const railAt = (f) => {
          const x = x0 + dx * f + lx * o,
            z = z0 + dz * f + lz * o,
            line = y[k] + (y[k + 1] - y[k]) * f + 0.12;
          if (!onRoad) return [x, line, z];
          track.nearest(x, z, nearRoad[k].i, n);
          const away = smoothstep(ROAD_HALF + 0.4, ROAD_HALF + 4, n.d);
          return [x, (n.y - 0.085) * (1 - away) + line * away, z];
        };
        for (let c = 0; c < pieces; c++)
          parts.rail.push(beam(...railAt(c / pieces), ...railAt((c + 1) / pieces), 0.08, 0.14));
      }
      if (!onRoad)
        for (let t = 0; t < len; t += 0.7) {
          const f = t / len;
          sleepers.push([x0 + dx * f, y[k] + (y[k + 1] - y[k]) * f + 0.06, z0 + dz * f, Math.atan2(ux, uz)]);
        }
    }
    if (L.kind === 'metro') {
      for (let k = 2; k < M; k += 4) {
        // pillars every 32 m where the line is up in the air
        const [x, z] = pts[k],
          h = y[k] - 1.3 - ground[k];
        if (h < 2.5) continue;
        track.nearest(x, z, -1, n);
        if (n.d < ROAD_HALF + 1.2) continue; // never on the road itself
        parts.pillar.push(
          new THREE.CylinderGeometry(0.85, 1.0, h + 1, 12).translate(x, ground[k] - 1 + (h + 1) / 2, z),
        );
        parts.pillar.push(
          new THREE.BoxGeometry(4.6, 0.9, 1.6)
            .translate(0, 0, 0)
            .applyMatrix4(
              new THREE.Matrix4().makeRotationY(
                Math.atan2(
                  pts[Math.min(M - 1, k + 1)][0] - pts[k - 1][0],
                  pts[Math.min(M - 1, k + 1)][1] - pts[k - 1][1],
                ),
              ),
            )
            .translate(x, y[k] - 1.7, z),
        );
        if (n.d < 30) colliders.addCircle(x, z, 1.1);
      }
    }
    // tunnel mouths: a stone face across the cutting with a dark arch the trains come out of
    for (const [k, k2] of L.portals) {
      const [x, z] = pts[k],
        [x2, z2] = pts[k2],
        a = Math.atan2(x2 - x, z2 - z);
      const face = new THREE.Group();
      face.position.set(x, y[k] - 0.6, z);
      face.rotation.y = a;
      const stone = new THREE.MeshStandardMaterial({ color: '#8c857a', roughness: 0.95 }),
        dark = new THREE.MeshBasicMaterial({ color: '#050505' });
      const w = 16,
        h = Math.max(9, ground[k] - y[k] + 3);
      const shape = new THREE.Shape([
        new THREE.Vector2(-w / 2, 0),
        new THREE.Vector2(w / 2, 0),
        new THREE.Vector2(w / 2, h),
        new THREE.Vector2(-w / 2, h),
      ]);
      const hole = new THREE.Path();
      hole.moveTo(-2.6, 0);
      hole.lineTo(-2.6, 4.2);
      hole.absarc(0, 4.2, 2.6, Math.PI, 0, true);
      hole.lineTo(2.6, 0);
      hole.lineTo(-2.6, 0);
      shape.holes.push(hole);
      const wall = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false }), stone);
      wall.castShadow = true;
      face.add(wall);
      const inside = new THREE.Mesh(new THREE.BoxGeometry(5.4, 7, 30).translate(0, 3.4, -15), dark);
      face.add(inside);
      group.add(face);
    }
    const add = (list, mat, shadow = true) => {
      if (!list.length) return;
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      group.add(m);
    };
    add(parts.ballast, ballastM, false);
    add(parts.rail, railM, false);
    add(parts.deck, concrete);
    add(parts.pillar, concrete);
    if (sleepers.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.12, 0.26), sleeperM, sleepers.length);
      sleepers.forEach(([x, yy, z, a], k) => {
        Q.setFromAxisAngle(Y, a);
        T.compose(V.set(x, yy, z), Q, Sc);
        im.setMatrixAt(k, T);
      });
      im.receiveShadow = true;
      group.add(im);
    }

    // where the level line crosses the road: barriers, lights, and a paved crossing
    if (L.kind === 'level') {
      let kc = 0;
      for (let k = 0; k < M; k++) if (nearRoad[k].d < nearRoad[kc].d) kc = k;
      const ic = nearRoad[kc].i,
        sc = s[kc];
      api.gates.push(buildGate(track, info, group, ic, pts, kc, L, colliders));
      L.cross = sc;
    }
    api.lines.push(L);
  }

  // one train on each line
  for (const [k, L] of api.lines.entries()) {
    const count =
      L.style === 'freight' ? 14 : L.style === 'india' ? 12 : L.style === 'metro' ? 9 : L.style === 'city' ? 6 : 5;
    const tr = makeTrain(L.style, count);
    tr.line = L;
    tr.dir = k % 2 ? -1 : 1;
    tr.speed = L.style === 'freight' ? 17 : L.kind === 'metro' ? 15 : 24;
    tr.wait = 6 + k * 17;
    tr.head = null;
    tr.honked = false;
    tr.group.visible = false;
    group.add(tr.group);
    api.trains.push(tr);
  }

  const P = new THREE.Vector3();
  function at(L, d, out) {
    // a point on the line, d metres from its start
    const s = L.s;
    let k = Math.max(0, Math.min(s.length - 2, Math.floor((d / L.len) * (s.length - 1))));
    while (k > 0 && s[k] > d) k--;
    while (k < s.length - 2 && s[k + 1] < d) k++;
    const t = Math.max(0, Math.min(1, (d - s[k]) / Math.max(1e-6, s[k + 1] - s[k])));
    return out.set(
      L.pts[k][0] + (L.pts[k + 1][0] - L.pts[k][0]) * t,
      L.y[k] + (L.y[k + 1] - L.y[k]) * t,
      L.pts[k][1] + (L.pts[k + 1][1] - L.pts[k][1]) * t,
    );
  }
  const A = new THREE.Vector3(),
    B = new THREE.Vector3();
  let night = 0,
    clock = 0;
  api.setNight = (k) => {
    night = k;
    for (const t of api.trains) t.beam.intensity = k * 60;
  };

  // dt: seconds. car: the player's car state. Returns how things went for the sound and the crash.
  api.update = (dt, s) => {
    clock += dt;
    const out = { hit: 0, horn: 0, bell: 0, rumble: 0, through: false };
    for (const tr of api.trains) {
      const L = tr.line;
      if (tr.head === null) {
        // between trains
        tr.wait -= dt;
        if (tr.wait > 0) {
          tr.group.visible = false;
          continue;
        }
        tr.head = tr.dir > 0 ? 0 : L.len;
        tr.honked = false;
        tr.group.visible = true;
      }
      // slow down into the crossing? no: a train never stops for the road
      tr.head += tr.dir * tr.speed * dt;
      const tailAt = tr.head - tr.dir * tr.length;
      if ((tr.dir > 0 && tailAt > L.len) || (tr.dir < 0 && tailAt < 0)) {
        tr.head = null;
        tr.group.visible = false;
        tr.wait = L.kind === 'metro' ? 35 + Math.random() * 40 : 45 + Math.random() * 50;
        if (L.kind === 'level' || api.lines.length === 1) tr.dir = -tr.dir; // the next one comes the other way
        tr.head = null;
        continue;
      }
      let first = true;
      for (const [k, c] of tr.cars.entries()) {
        const mid = tr.head - tr.dir * (k * (CAR + GAP) + CAR / 2);
        const fv = Math.max(-0.5 * CAR, Math.min(L.len + 0.5 * CAR, mid + tr.dir * 7)),
          bv = Math.max(-0.5 * CAR, Math.min(L.len + 0.5 * CAR, mid - tr.dir * 7));
        const outside = mid < -CAR / 2 || mid > L.len + CAR / 2;
        c.visible = !outside;
        if (outside) continue;
        at(L, Math.max(0, Math.min(L.len, fv)), A);
        at(L, Math.max(0, Math.min(L.len, bv)), B);
        c.position.set((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
        c.rotation.y = Math.atan2(A.x - B.x, A.z - B.z);
        c.rotation.x = -Math.atan2(A.y - B.y, Math.hypot(A.x - B.x, A.z - B.z));
        // the player's car against this carriage
        const dx = s.x - c.position.x,
          dz = s.z - c.position.z;
        if (Math.abs(dx) < 16 && Math.abs(dz) < 16 && Math.abs(s.y - c.position.y) < 4) {
          const fx = Math.sin(c.rotation.y),
            fz = Math.cos(c.rotation.y),
            lon = dx * fx + dz * fz,
            lat = dx * fz - dz * fx;
          if (Math.abs(lon) < CAR / 2 + 1.5 && Math.abs(lat) < 2.6)
            ((out.hit = Math.max(out.hit, 8 + tr.speed * 0.6)),
              (out.hitN = [Math.sign(lat || 1) * fz, -Math.sign(lat || 1) * fx]));
        }
        if (first) {
          first = false;
          P.copy(c.position);
        }
      }
      const d = Math.hypot(P.x - s.x, P.z - s.z);
      out.rumble = Math.max(out.rumble, Math.max(0, 1 - d / 260));
      // the horn before the crossing, and when it passes close to you
      if (L.cross !== undefined && !tr.honked) {
        const to = (L.cross - tr.head) * tr.dir;
        if (to > 0 && to < 260) {
          tr.honked = true;
          if (d < 600) out.horn = Math.max(out.horn, Math.max(0.15, 1 - d / 600));
        }
      } else if (L.kind === 'metro' && !tr.honked && d < 120) {
        tr.honked = true;
        out.horn = Math.max(out.horn, 0.35 * (1 - d / 120));
      }
    }
    // the crossings: barriers come down 12 s before a train arrives and lift once it has gone
    for (const g of api.gates) {
      let warn = false;
      for (const tr of api.trains) {
        if (tr.head === null || tr.line !== g.line) continue;
        const to = (g.line.cross - tr.head) * tr.dir,
          tailTo = to + tr.length;
        if (to < tr.speed * 13 && tailTo > -12) warn = true;
      }
      g.set(warn, dt, clock, night);
      const d = Math.hypot(g.x - s.x, g.z - s.z);
      if (g.lights && d < 320) out.bell = Math.max(out.bell, 1 - d / 320);
      if (g.closed && g.armsDown > 0.8 && g.crossed(s)) out.through = true;
    }
    return out;
  };
  // the ground beside the line: a flat bed under it, then slopes up into a cutting or down from a bank
  const CELL = 24,
    grid = new Map(),
    segs = [];
  for (const L of api.lines) {
    for (let k = 0; k < L.pts.length - 1; k++) {
      const y0 = L.y[k],
        y1 = L.y[k + 1];
      if (L.kind === 'metro' && Math.min(y0 - L.ground0[k], y1 - L.ground0[k + 1]) > 1.6) continue; // up on pillars: the ground stays
      const seg = [L.pts[k][0], L.pts[k][1], L.pts[k + 1][0], L.pts[k + 1][1], y0 - 0.5, y1 - 0.5];
      segs.push(seg);
      const x0 = Math.min(seg[0], seg[2]) - 26,
        x1 = Math.max(seg[0], seg[2]) + 26,
        z0 = Math.min(seg[1], seg[3]) - 26,
        z1 = Math.max(seg[1], seg[3]) + 26;
      for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
        for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
          const key = gx * 65536 + gz;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(seg);
        }
    }
  }
  if (segs.length) {
    track.addBed((x, z, h, road) => {
      const free = smoothstep(ROAD_HALF + 1, ROAD_HALF + 5, road); // the road itself goes straight over the line
      if (!free) return h;
      const list = grid.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
      if (!list) return h;
      let out = h,
        best = 1e9;
      for (const q of list) {
        const dx = q[2] - q[0],
          dz = q[3] - q[1],
          L2 = dx * dx + dz * dz;
        const t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (z - q[1]) * dz) / L2));
        const d = Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t);
        if (d > 26) continue;
        const yb = q[4] + (q[5] - q[4]) * t;
        const reach = 3 + Math.min(23, Math.abs(h - yb) * 1.6); // side slopes of about 1 in 1.6
        const w = d <= 3 ? 1 : d >= reach ? 0 : 1 - (d - 3) / (reach - 3);
        const v = h + (yb - h) * w * free;
        if (w > 0 && d < best) {
          best = d;
          out = v;
        }
      }
      return out;
    });
  }
  return api;
}

// The crossing: on each side of the line, a striped barrier across the whole road on a post,
// a pair of red lights that flash in turn, and a sign.
function buildGate(track, info, group, ic, pts, kc, L, colliders) {
  const { N, px, py, pz, spacing: ds } = track;
  const lx = pts[Math.min(pts.length - 1, kc + 1)][0] - pts[Math.max(0, kc - 1)][0],
    lz = pts[Math.min(pts.length - 1, kc + 1)][1] - pts[Math.max(0, kc - 1)][1];
  const Ll = Math.hypot(lx, lz),
    ux = lx / Ll,
    uz = lz / Ll;
  const cx = pts[kc][0],
    cz = pts[kc][1];
  // how far along the road the barriers stand: far enough that a car waiting there clears the train
  let k1 = 0;
  while (k1 < 40) {
    k1++;
    const j = (ic + k1) % N;
    if (Math.abs((px[j] - cx) * -uz + (pz[j] - cz) * ux) > 7.5) break;
  }
  let k0 = 0;
  while (k0 < 40) {
    k0++;
    const j = (ic - k0 + N) % N;
    if (Math.abs((px[j] - cx) * -uz + (pz[j] - cz) * ux) > 7.5) break;
  }
  const stripes = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 8;
    const g = c.getContext('2d');
    for (let x = 0; x < 256; x += 32) {
      g.fillStyle = (x / 32) % 2 ? '#d01818' : '#f6f4ee';
      g.fillRect(x, 0, 32, 8);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const armM = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 });
  const postM = new THREE.MeshStandardMaterial({ color: '#2c2f33', roughness: 0.7 });
  const signM = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.6 });
  const redOff = new THREE.MeshStandardMaterial({ color: '#3a0a08', emissive: '#ff2a10', emissiveIntensity: 0 });
  const redOff2 = redOff.clone();
  const arms = [],
    lamps = [redOff, redOff2];
  for (const [j, side] of [
    [(ic + k1) % N, 1],
    [(ic - k0 + N) % N, -1],
  ]) {
    const fx = info.fx[j],
      fz = info.fz[j];
    // the post stands at the road's edge on the left of traffic coming towards the line
    // its arm points across the road, and its lights face the traffic coming up to the line
    const lat = side * (ROAD_HALF + 1.1);
    const x = px[j] - fz * lat,
      z = pz[j] + fx * lat,
      y = track.groundHeight(x, z);
    const post = new THREE.Group();
    post.position.set(x, y, z);
    post.rotation.y = Math.atan2(side * fx, side * fz);
    post.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.3, 0.4).translate(0, 0.65, 0), postM));
    const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 8).translate(-0.6, 1.6, 0), postM);
    post.add(lampPole);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.06).translate(-0.6, 2.9, 0.08), postM);
    post.add(board);
    for (const [i, xx] of [
      [0, -1.05],
      [1, -0.15],
    ]) {
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.19, 16), lamps[i]);
      l.position.set(xx, 2.9, 0.12);
      post.add(l);
    }
    const cross = new THREE.Group();
    cross.position.set(-0.6, 3.55, 0.05); // the crossed-boards sign
    for (const a of [0.6, -0.6]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.04), signM);
      b.rotation.z = a;
      cross.add(b);
    }
    post.add(cross);
    const pivot = new THREE.Group();
    pivot.position.set(0, 1.15, 0);
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(ROAD_HALF * 2 + 0.6, 0.16, 0.12).translate(ROAD_HALF + 0.5, 0, 0),
      armM,
    );
    arm.castShadow = true;
    pivot.add(arm);
    post.add(pivot);
    pivot.rotation.z = Math.PI * 0.47; // up
    group.add(post);
    arms.push({ pivot, j, side });
    colliders.addCircle(x, z, 0.5);
  }
  const gate = {
    line: L,
    x: cx,
    z: cz,
    closed: false,
    armsDown: 0,
    lights: false,
    stops: [
      { u: (ic - k0 - 3 + N) % N, dir: 1 },
      { u: (ic + k1 + 3) % N, dir: -1 },
    ],
    span: [(ic - k0 + N) % N, (ic + k1) % N],
    set(warn, dt, clock, night) {
      if (warn) gate.closed = true;
      else if (gate.armsDown <= 0.01) gate.closed = false;
      gate.lights = warn || gate.armsDown > 0.05;
      // the lights start first; the barriers follow after 3 seconds, and go up once the train is gone
      gate.warnT = warn ? (gate.warnT || 0) + dt : 0;
      const target = warn && gate.warnT > 3 ? 1 : 0;
      gate.armsDown += Math.max(-dt / 4, Math.min(dt / 5, target - gate.armsDown));
      for (const a of arms) a.pivot.rotation.z = Math.PI * 0.47 * (1 - gate.armsDown);
      const on = gate.lights ? Math.floor(clock * 1.6) % 2 : -1;
      lamps[0].emissiveIntensity = on === 0 ? 3 + night * 3 : 0;
      lamps[1].emissiveIntensity = on === 1 ? 3 + night * 3 : 0;
    },
    // is the car driving through where a lowered barrier is?
    crossed(s) {
      for (const a of arms) {
        const j = a.j,
          dx = s.x - px[j],
          dz = s.z - pz[j];
        if (
          Math.abs(dx * info.fx[j] + dz * info.fz[j]) < 1.2 &&
          Math.abs(dx * -info.fz[j] + dz * info.fx[j]) < ROAD_HALF &&
          Math.abs(s.y - py[j]) < 3
        )
          return true;
      }
      return false;
    },
  };
  void ds;
  return gate;
}
