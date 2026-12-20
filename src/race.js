// Race mode: three rival cars that drive the road by themselves, a start countdown,
// positions, laps and the finishing order.
import * as THREE from 'three';
import { buildCarModel, CARS } from './carModel.js';
import { ROAD_LIFT, powertrain } from './car.js';

const DRIVERS = [
  { name: 'Marlow', skill: 1.0, home: -1.5 },
  { name: 'Okafor', skill: 0.95, home: 1.4 },
  { name: 'Lindqvist', skill: 0.9, home: -0.6 },
];
// Rivals are given the same performance as the car you chose, so a faster car does not make the
// race a walkover. The level is how much of the car's cornering grip the best rival dares to use.
const LEVELS = [0.5, 0.62, 0.78];        // easy, normal, hard
const GRID = [[10, -1.8], [17, 1.8], [24, -1.8], [31, 1.8]]; // [samples before the line, metres to the right]; the last slot is yours
const BRAKE = 9;                          // m/s^2 the rivals brake at
const LEN = 1.15, RADIUS = 1.0;           // each car is two circles, this far ahead of / behind its centre

// Keeps your car and another car (r: x, z, fx, fz, v, lat) from driving through each other.
// Returns how hard they touched (m/s).
export function touchCars(car, r) {
    const s = car.state;
    const pfx = Math.sin(s.yaw), pfz = Math.cos(s.yaw);
    let hit = 0;
    for (const pa of [LEN, -LEN]) {
      for (const ra of [LEN, -LEN]) {
        const dx = (s.x + pfx * pa) - (r.x + r.fx * ra), dz = (s.z + pfz * pa) - (r.z + r.fz * ra);
        const d = Math.hypot(dx, dz);
        if (d >= RADIUS * 2 || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, over = RADIUS * 2 - d;
        s.x += nx * over * 0.6; s.z += nz * over * 0.6;          // you are pushed out most of the way
        r.lat -= (nx * -r.fz + nz * r.fx) * over * 0.4;          // the rival gives a little too
        const rvx = r.fx * r.v, rvz = r.fz * r.v;
        const closing = (s.vx - rvx) * nx + (s.vz - rvz) * nz;
        if (closing < 0) {
          s.vx -= closing * nx * 0.8; s.vz -= closing * nz * 0.8;
          r.v = Math.max(0, r.v + closing * (r.fx * nx + r.fz * nz) * 0.25);
          hit = Math.max(hit, -closing);
        }
      }
    }
    return hit;
  }

// The cars are moved 60 times a second, but the screen may draw more or less often than that.
// Each car remembers where it was one step ago and is drawn part-way between the two, the same
// way your own car is, so it does not shake against the camera.
export function setPose(o, x, y, z, pitch, yaw, snap) {
  if (!o.pose) { o.pose = new Float64Array(5); o.prev = new Float64Array(5); snap = true; }
  const t = o.prev; o.prev = o.pose; o.pose = t;
  t[0] = x; t[1] = y; t[2] = z; t[3] = pitch; t[4] = yaw;
  if (snap) o.prev.set(t);
}
export function presentPose(o, a) {
  const p = o.prev, q = o.pose;
  if (!q) return;
  o.mesh.position.set(p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a, p[2] + (q[2] - p[2]) * a);
  let d = q[4] - p[4];
  d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  o.mesh.rotation.set(p[3] + (q[3] - p[3]) * a, p[4] + d * a, 0);
}

export function createRace(scene, track, info, envMap) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const rivals = [];
  let state = 'off';                      // off | countdown | racing | finished
  let clock = 0, count = 0, laps = 1, lit = false, envLevel = 1, gripK = 1;
  const meCar = { prog: 0, lat: 0, v: 0 };  // your car, as the rivals see it
  const me = { lap: -1, lastIdx: 0, prog: 0, time: 0, done: false };
  let results = null;

  // How fast each bit of road can be taken: limited by the bend, and by having to brake for the next one.
  function speedProfile(aLat, top) {
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let c = 0;
      for (let k = -3; k <= 6; k++) c = Math.max(c, Math.abs(info.curv[(i + k + N) % N]));
      v[i] = Math.min(top, Math.sqrt(aLat / Math.max(1e-4, c)));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = N - 1; i >= 0; i--) {
        const next = v[(i + 1) % N];
        v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * BRAKE * ds));
      }
    }
    return v;
  }

  function clear() {
    for (const r of rivals) {
      scene.remove(r.mesh);
      r.mesh.traverse((o) => { if (o.isLight) o.dispose(); });
    }
    rivals.length = 0;
  }

  const slope = (i) => (py[(i + 1) % N] - py[(i - 1 + N) % N]) / (2 * ds);
  function pose(r, snap) {
    const a = Math.floor(r.u) % N, b = (a + 1) % N, t = r.u - Math.floor(r.u);
    const fx = info.fx[a] + (info.fx[b] - info.fx[a]) * t, fz = info.fz[a] + (info.fz[b] - info.fz[a]) * t;
    r.fx = fx; r.fz = fz;
    r.x = px[a] + (px[b] - px[a]) * t - fz * r.lat;
    r.z = pz[a] + (pz[b] - pz[a]) * t + fx * r.lat;
    r.y = py[a] + (py[b] - py[a]) * t;
    const drift = Math.atan2(r.latRate, Math.max(4, r.v));       // nose points where the car is heading
    r.yaw = Math.atan2(fx, fz) - drift;
    setPose(r, r.x, r.y + ROAD_LIFT, r.z, -Math.atan(slope(a) + (slope(b) - slope(a)) * t), r.yaw, snap);
    if (snap) presentPose(r, 1);
  }

  // level: 0 easy, 1 normal, 2 hard. playerCar: which car you drive (rivals take the others).
  function start({ laps: n = 1, level = 1, playerCar = 0 } = {}) {
    clear();
    laps = n;
    const k = LEVELS[level] ?? LEVELS[1];
    const H = CARS[playerCar].handling;
    DRIVERS.forEach((d, i) => {
      const spec = CARS[(playerCar + 1 + (i % 2)) % CARS.length];
      const built = buildCarModel(envMap, spec);
      const mesh = new THREE.Group();
      mesh.rotation.order = 'YXZ';
      mesh.add(built.car);
      scene.add(mesh);
      const r = {
        name: d.name, car: spec.name, d, mesh, built,
        profile: speedProfile(H.grip * k * d.skill * gripK, H.vmax * (0.9 + 0.08 * d.skill)),
        pull: powertrain(H), power: 0.84 + 0.1 * d.skill, grip: H.grip * gripK, vmax: H.vmax,
        u: N - GRID[i][0], lat: GRID[i][1], latRate: 0, passing: null, passSide: 1, v: 0, lap: -1, prog: -GRID[i][0], time: 0, done: false, wheelR: spec.wheelR,
      };
      rivals.push(r);
      pose(r, true);
    });
    setLights(lit, envLevel);
    meCar.prog = -GRID[3][0]; meCar.lat = GRID[3][1]; meCar.v = 0;
    me.lap = -1; me.done = false; me.time = 0; me.prog = -GRID[3][0];
    state = 'countdown'; clock = 0; count = 3; results = null;
    return { index: N - GRID[3][0], side: GRID[3][1] };   // where your car starts
  }

  function stop() { clear(); state = 'off'; results = null; }

  function setGrip(k) { gripK = k; }
  function setLights(head, env) {
    lit = head; envLevel = env;
    for (const r of rivals) r.built.lights.set({ head, power: 0, env });
  }

  const touch = touchCars;

  // One physics step. Returns { locked, beep, impact, finished }.
  function update(dt, car) {
    const out = { locked: false, beep: 0, impact: 0, finished: false };
    if (state === 'off') return out;
    const s = car.state;
    if (state === 'countdown') {
      clock += dt;
      const left = 3 - Math.floor(clock / 0.9);
      if (left !== count) { count = left; out.beep = left > 0 ? 440 : 880; }
      if (left <= 0) { state = 'racing'; clock = 0; me.lastIdx = s.idx; } else if (clock < dt * 1.5) out.beep = 440;
      out.locked = state === 'countdown';
      return out;
    }
    clock += dt;

    // your own lap count: the road index wraps round at the start line
    if (me.lastIdx > N * 0.9 && s.idx < N * 0.1) me.lap++;
    else if (me.lastIdx < N * 0.1 && s.idx > N * 0.9) me.lap--;
    me.lastIdx = s.idx;
    me.prog = me.lap * N + s.idx;
    if (!me.done) me.time = clock;
    if (!me.done && me.lap >= laps) { me.done = true; out.finished = true; state = 'finished'; finish(); }

    meCar.prog = me.prog; meCar.lat = s.lat; meCar.v = Math.abs(s.speed);
    const everyone = [meCar, ...rivals];
    for (const r of rivals) {
      // a little help for whoever is far behind, so the race stays close
      const gapToMe = (r.prog - me.prog) * ds;
      const band = gapToMe > 120 ? 0.94 : gapToMe < -120 ? 1.05 : 1;
      let target = r.profile[Math.floor(r.u) % N] * band;
      if (r.done) target = Math.min(target, 20);               // cruise after the flag
      let want = r.d.home;
      // once it has pulled out to pass a car it stays out until it is clear, instead of weaving
      if (r.passing) {
        const gap = (r.passing.prog - r.prog) * ds;
        if (gap < -7 || gap > 22) r.passing = null;
      }
      for (const o of everyone) {
        if (o === r) continue;
        const gap = (o.prog - r.prog) * ds;                    // metres the other car is ahead
        if (gap <= 0 || gap > 16) continue;
        if (Math.abs(o.lat - r.lat) < 2.2) {
          if (!r.passing) { r.passing = o; r.passSide = o.lat > 0 ? -1 : 1; } // pass on the emptier side
          if (gap < 7) target = Math.min(target, o.v * 0.98);   // no room yet: sit behind
        }
      }
      if (r.passing) want = r.passing.lat + r.passSide * 2.5;
      want = Math.max(-3.1, Math.min(3.1, want));
      r.v += Math.max(-BRAKE * dt, Math.min(Math.max(0.3, r.pull.best(r.v, r.grip) * r.power - 0.0011 * r.v * r.v) * dt, target - r.v));
      const rate = Math.max(-1.7, Math.min(1.7, (want - r.lat) * 1.5));
      r.latRate += Math.max(-3 * dt, Math.min(3 * dt, rate - r.latRate));   // steer gently, no snatching
      r.lat += r.latRate * dt;
      r.u += (r.v * dt) / ds;
      if (r.u >= N) { r.u -= N; r.lap++; }
      r.prog = r.lap * N + r.u;
      if (!r.done) { r.time = clock; if (r.lap >= laps) r.done = true; }
      pose(r);
      for (const w of r.built.wheels) w.rotation.x += (r.v / r.wheelR) * dt;
      out.impact = Math.max(out.impact, touch(car, r));
    }
    return out;
  }

  // Everyone in race order: finishers by time, then the rest by distance covered.
  function standings() {
    const all = [{ name: 'You', you: true, prog: me.prog, done: me.done, time: me.time }, ...rivals.map((r) => ({ name: r.name, car: r.car, prog: r.prog, done: r.done, time: r.time, v: r.v }))];
    all.sort((a, b) => (a.done && b.done ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.prog - a.prog));
    return all;
  }
  function finish() {
    results = standings().map((e, i) => {
      // rivals still on the road get a predicted time from the distance they have left
      const time = e.done ? e.time : clock + ((laps * N - e.prog) * ds) / Math.max(18, e.v || 18);
      return { ...e, place: i + 1, time, predicted: !e.done };
    });
  }

  return {
    start, stop, update, standings, setLights, setGrip,
    repose() { for (const r of rivals) pose(r, true); },
    present(a) { for (const r of rivals) presentPose(r, a); },
    get state() { return state; },
    get active() { return state !== 'off'; },
    get count() { return state === 'countdown' ? count : 0; },
    get laps() { return laps; },
    get lap() { return Math.min(laps, Math.max(1, me.lap + 1)); },
    get position() { return standings().findIndex((e) => e.you) + 1; },
    get total() { return rivals.length + 1; },
    get results() { return results; },
    get rivals() { return rivals; },
    get time() { return state === 'racing' || state === 'finished' ? me.time : 0; },
  };
}
