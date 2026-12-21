// Police on foot: two officers who get out of the nearest patrol cars and come to your door when you are
// busted, and one who throws a spike strip across half the road at the higher levels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadFigure, makePerson } from './people.js';

const RUN = 2.9; // metres a second the running movement covers at its normal speed
const COVER = 4.7; // metres of road the strip covers, from the edge

export function createOfficers(scene, track, info) {
  const { N, px, py, pz } = track,
    ds = track.spacing;
  const men = [];
  let ready = false,
    arrest = null,
    strip = null,
    guard = null;
  const steel = new THREE.MeshStandardMaterial({ color: '#aeb6bd', roughness: 0.35, metalness: 0.8 }),
    black = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.8 });
  const stripMesh = new THREE.Group();
  {
    const spikes = [];
    for (let k = 0; k < 30; k++)
      for (const z of [-0.13, 0.13])
        spikes.push(
          new THREE.ConeGeometry(0.018, 0.11, 5).translate(-COVER / 2 + 0.1 + (k * (COVER - 0.2)) / 29, 0.085, z),
        );
    const base = new THREE.Mesh(new THREE.BoxGeometry(COVER, 0.035, 0.42).translate(0, 0.018, 0), black),
      teeth = new THREE.Mesh(mergeGeometries(spikes), steel);
    const marks = [];
    for (let k = 0; k < 8; k++)
      marks.push(new THREE.BoxGeometry(0.26, 0.004, 0.42).translate(-COVER / 2 + 0.3 + k * 0.59, 0.038, 0));
    stripMesh.add(
      base,
      teeth,
      new THREE.Mesh(mergeGeometries(marks), new THREE.MeshStandardMaterial({ color: '#e8c420', roughness: 0.7 })),
    );
    stripMesh.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
    });
    stripMesh.visible = false;
    scene.add(stripMesh);
  }

  const loaded = Promise.all(['Police_Male_01', 'Police_Male_07'].map(loadFigure))
    .then(([a, b]) => {
      for (const [k, fig] of [a, b, b].entries()) {
        const p = makePerson(fig),
          m = { p, root: p.root, path: [], yaw: 0, wantYaw: 0, then: 'idle', there: false, on: false };
        p.play('idle', 0);
        p.update(k * 0.9);
        p.root.visible = false;
        scene.add(p.root);
        men.push(m);
      }
      guard = men[2];
      ready = true;
    })
    .catch((e) => console.warn('Police officers could not be loaded', e));

  const turn = (a, b, k) => {
    let d = b - a;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    return a + d * Math.min(1, k);
  };
  function walk(m, dt) {
    const p = m.root.position;
    if (m.path.length) {
      const [qx, qz] = m.path[0],
        dx = qx - p.x,
        dz = qz - p.z,
        d = Math.hypot(dx, dz),
        step = RUN * 1.35 * dt;
      m.p.play('run', 0.12, 1.35);
      m.there = false;
      if (d <= step) {
        p.x = qx;
        p.z = qz;
        m.path.shift();
      } else {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        m.yaw = turn(m.yaw, Math.atan2(dx, dz), dt * 14);
      }
    } else {
      if (!m.there) {
        m.there = true;
        m.p.play(m.then, 0.25, m.pace || 1);
      }
      m.yaw = turn(m.yaw, m.wantYaw, dt * 9);
    }
    p.y = track.groundHeight(p.x, p.z) + 0.05;
    m.root.rotation.y = m.yaw;
    m.p.update(dt);
  }

  // ----- finding the way round the parked cars -----
  const local = (b, x, z) => {
    const dx = x - b.x,
      dz = z - b.z,
      s = Math.sin(b.yaw),
      c = Math.cos(b.yaw);
    return [dx * c - dz * s, dx * s + dz * c];
  }; // metres to its left, metres ahead
  const at = (b, l, f) => {
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw);
    return [b.x + c * l + s * f, b.z - s * l + c * f];
  };
  function crosses(b, p, q) {
    // does the straight way from p to q go through car b?
    const [x0, y0] = local(b, ...p),
      [x1, y1] = local(b, ...q),
      hx = 1.15,
      hy = 2.5;
    let t0 = 0,
      t1 = 1;
    for (const [s, d, h] of [
      [x0, x1 - x0, hx],
      [y0, y1 - y0, hy],
    ]) {
      if (Math.abs(d) < 1e-6) {
        if (Math.abs(s) > h) return false;
        continue;
      }
      const a = (-h - s) / d,
        c = (h - s) / d;
      t0 = Math.max(t0, Math.min(a, c));
      t1 = Math.min(t1, Math.max(a, c));
      if (t0 >= t1) return false;
    }
    return true;
  }
  function route(from, to, boxes) {
    const inside = (b, p) => {
      const [l, f] = local(b, ...p);
      return Math.abs(l) < 1.15 && Math.abs(f) < 2.5;
    };
    const pts = [from, to];
    for (const b of boxes)
      for (const l of [-1.5, 1.5])
        for (const f of [-2.9, 2.9]) {
          const p = at(b, l, f);
          if (!boxes.some((o) => inside(o, p))) pts.push(p);
        }
    const best = pts.map(() => 1e9),
      prev = pts.map(() => -1),
      done = new Set();
    best[0] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < pts.length; i++) if (!done.has(i) && best[i] < 1e9 && (u < 0 || best[i] < best[u])) u = i;
      if (u < 0 || u === 1) break;
      done.add(u);
      for (let v = 0; v < pts.length; v++) {
        if (done.has(v) || boxes.some((b) => crosses(b, pts[u], pts[v]))) continue;
        const d = best[u] + Math.hypot(pts[v][0] - pts[u][0], pts[v][1] - pts[u][1]);
        if (d < best[v]) {
          best[v] = d;
          prev[v] = u;
        }
      }
    }
    if (best[1] >= 1e9) return [to];
    const out = [];
    for (let v = 1; v > 0; v = prev[v]) out.unshift(pts[v]);
    return out;
  }

  function hide(m) {
    m.on = m.root.visible = false;
    m.path = [];
  }
  return {
    loaded,
    men,
    get ready() {
      return ready;
    },
    get strip() {
      return strip;
    },
    get arrest() {
      return arrest;
    },
    reset() {
      arrest = null;
      for (const m of men) hide(m);
      strip = null;
      stripMesh.visible = false;
    },
    // you are busted: the officers get out as soon as their cars have stopped
    bust(units, car) {
      if (ready)
        arrest = {
          units: [...units].sort((a, b) => a.far - b.far),
          car,
          t: 0,
          sent: 0,
          near: [...units].sort((a, b) => a.far - b.far).slice(0, 2),
        };
    },
    update(dt) {
      if (!ready || dt <= 0) return;
      if (arrest) {
        arrest.t += dt;
        const s = arrest.car.state,
          you = { x: s.x, z: s.z, yaw: s.yaw };
        if (
          !arrest.sent &&
          ((arrest.near.every((c) => c.v < 0.4) && Math.abs(s.speed) < 0.6 && arrest.t > 0.5) || arrest.t > 2.5)
        ) {
          arrest.sent = 1;
          const boxes = [
            you,
            ...arrest.units.filter((c) => c.far < 30).map((c) => ({ x: c.x, z: c.z, yaw: c.pose[4] })),
          ];
          const spots = [at(you, 1.55, 0.35), at(you, 1.75, 2.9)];
          for (let k = 0; k < 2; k++) {
            const m = men[k],
              c = arrest.near[k] || arrest.near[0],
              b = { x: c.x, z: c.z, yaw: c.pose[4] };
            const start = at(b, k < arrest.near.length ? 1.5 : -1.5, 0.3);
            m.path = route(start, spots[k], boxes);
            m.root.position.set(start[0], 0, start[1]);
            m.yaw = b.yaw + Math.PI / 2;
            m.wantYaw = Math.atan2(
              s.x + Math.sin(s.yaw) * (k ? 0.6 : 0.2) - spots[k][0],
              s.z + Math.cos(s.yaw) * (k ? 0.6 : 0.2) - spots[k][1],
            );
            m.then = 'angry';
            m.pace = k ? 0.8 : 1;
            m.there = false;
            m.on = m.root.visible = true;
          }
        }
        for (let k = 0; k < 2; k++) if (men[k].on) walk(men[k], dt);
      }
      if (strip && guard.on) walk(guard, dt);
    },
    // metres ahead of you, in the direction you are travelling. Returns which side of the road is free.
    lay(idx, ahead, sense) {
      if (!ready || strip) return null;
      const i = (((idx + sense * Math.round(ahead / ds)) % N) + N) % N,
        side = Math.random() < 0.5 ? 1 : -1,
        fx = info.fx[i],
        fz = info.fz[i];
      const mid = side * (4.45 - COVER / 2);
      strip = {
        i,
        side,
        sense,
        x: px[i] - fz * mid,
        z: pz[i] + fx * mid,
        fx,
        fz,
        from: Math.min(side * 4.45, side * (4.45 - COVER)),
        to: Math.max(side * 4.45, side * (4.45 - COVER)),
        cx: px[i],
        cz: pz[i],
        was: null,
        hit: false,
      };
      stripMesh.position.set(strip.x, py[i] + 0.045, strip.z);
      stripMesh.rotation.y = Math.atan2(fx, fz);
      stripMesh.visible = true;
      const g = side * 5.2;
      guard.root.position.set(px[i] - fz * g, 0, pz[i] + fx * g);
      guard.on = guard.root.visible = true;
      guard.path = [];
      guard.there = false;
      guard.then = 'angry';
      guard.yaw = guard.wantYaw = Math.atan2(-fx * sense, -fz * sense); // facing you as you come
      return side * sense > 0 ? 'left' : 'right';
    },
    // One physics step: how many of your wheel tracks (0..2) have just gone over the spikes.
    check(s) {
      if (!strip) return 0;
      const dx = s.x - strip.cx,
        dz = s.z - strip.cz,
        f = dx * strip.fx + dz * strip.fz,
        lat = dx * -strip.fz + dz * strip.fx;
      const was = strip.was;
      strip.was = f;
      let n = 0;
      if (!strip.hit && was !== null && Math.abs(f) < 4 && Math.sign(was) !== Math.sign(f) && Math.abs(lat) < 6) {
        for (const w of [-0.8, 0.8]) if (lat + w > strip.from && lat + w < strip.to) n++;
        if (n) strip.hit = true;
      }
      if ((f * strip.sense > 130 && f * strip.sense < 2000) || Math.hypot(dx, dz) > 900) {
        strip = null;
        stripMesh.visible = false;
        hide(guard);
      }
      return n;
    },
  };
}
