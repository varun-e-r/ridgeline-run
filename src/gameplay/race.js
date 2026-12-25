// Race mode: three rival cars that drive the road by themselves, a start countdown,
// positions, laps and the finishing order.
import { racingLine } from '../track/line.js';
import * as THREE from 'three';
import { buildCarModel, disposeCar, CARS } from '../vehicles/carModel.js';
import { ROAD_LIFT, powertrain } from '../vehicles/car.js';
import { buildDriver } from '../people/people.js';

const DRIVERS = [
  // temper: 'hard' leans on you and shuts the door, 'clean' leaves room, 'grudge' comes after whoever hit it
  { looks: [2, 0, 11, 2, 3], name: 'Marlow', skill: 1.0, home: -1.5, temper: 'hard' },
  { looks: [1, 1, 27, 3, 4], name: 'Okafor', skill: 0.95, home: 1.4, temper: 'grudge' },
  { looks: [3, 0, 5, 0, 0], name: 'Lindqvist', skill: 0.9, home: -0.6, temper: 'clean' },
  { looks: [5, 3, 64, 2, 1], name: 'Sorrel', skill: 0.97, home: 0.8, temper: 'hard' },
  { looks: [4, 1, 8, 4, 0], name: 'Takeda', skill: 0.93, home: -1.1, temper: 'clean' },
  { looks: [1, 2, 33, 1, 3], name: 'Brandt', skill: 0.91, home: 1.7, temper: 'grudge' },
  { looks: [3, 1, 19, 3, 2], name: 'Iyer', skill: 0.96, home: 0.2, temper: 'clean' },
];
export const MAX_RIVALS = DRIVERS.length;
// Rivals are given the same performance as the car you chose, so a faster car does not make the
// race a walkover. The level is how much of the car's cornering grip the best rival dares to use.
const LEVELS = [0.5, 0.62, 0.78]; // easy, normal, hard
const BRAKE = 9; // m/s^2 the rivals brake at
const slotOf = (k) => [10 + 7 * k, k % 2 ? 1.8 : -1.8]; // [samples before the line, metres to the right]; against the computer the last slot is yours
const LEN = 1.15,
  RADIUS = 1.0; // each car is two circles, this far ahead of / behind its centre

// Keeps your car and another car (r: x, z, fx, fz, v, lat) from driving through each other.
// Returns how hard they touched (m/s).
export function touchCars(car, r) {
  const s = car.state;
  const pfx = Math.sin(s.yaw),
    pfz = Math.cos(s.yaw);
  let hit = 0,
    pushed = false;
  for (const pa of [LEN, -LEN]) {
    for (const ra of [LEN, -LEN]) {
      const dx = s.x + pfx * pa - (r.x + r.fx * ra),
        dz = s.z + pfz * pa - (r.z + r.fz * ra);
      const d = Math.hypot(dx, dz);
      if (d >= RADIUS * 2 || d < 1e-4) continue;
      const nx = dx / d,
        nz = dz / d,
        over = RADIUS * 2 - d;
      const heavy = car.spec?.heavy ? 0.5 : 1; // the truck pushes the others aside
      s.x += nx * over * 0.6 * heavy;
      s.z += nz * over * 0.6 * heavy; // you are pushed out most of the way
      pushed = true;
      r.lat -= (nx * -r.fz + nz * r.fx) * over * (0.4 + (1 - heavy) * 0.6); // the rival gives a little too
      const rvx = r.fx * r.v,
        rvz = r.fz * r.v;
      const closing = (s.vx - rvx) * nx + (s.vz - rvz) * nz;
      if (closing < 0) {
        s.vx -= closing * nx * 0.8 * heavy;
        s.vz -= closing * nz * 0.8 * heavy;
        r.v = Math.max(0, r.v + closing * (r.fx * nx + r.fz * nz) * 0.25);
        if (-closing > hit) {
          hit = -closing;
          car.touchN = [nx, nz];
        }
      }
    }
  }
  if (pushed) car.keepInRail?.(); // a shove must not put you through a guardrail
  return hit;
}

// The cars are moved 60 times a second, but the screen may draw more or less often than that.
// Each car remembers where it was one step ago and is drawn part-way between the two, the same
// way your own car is, so it does not shake against the camera.
export function setPose(o, x, y, z, pitch, yaw, snap, roll = 0) {
  if (!o.pose) {
    o.pose = new Float64Array(6);
    o.prev = new Float64Array(6);
    snap = true;
  }
  const t = o.prev;
  o.prev = o.pose;
  o.pose = t;
  t[0] = x;
  t[1] = y;
  t[2] = z;
  t[3] = pitch;
  t[4] = yaw;
  t[5] = roll;
  if (snap) o.prev.set(t);
}
export function presentPose(o, a) {
  const p = o.prev,
    q = o.pose;
  if (!q) return;
  o.mesh.position.set(p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a, p[2] + (q[2] - p[2]) * a);
  let d = q[4] - p[4];
  d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  o.mesh.rotation.set(p[3] + (q[3] - p[3]) * a, p[4] + d * a, p[5] + (q[5] - p[5]) * a);
}

export function createRace(scene, track, info, envMap) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const rivals = [];
  const cast = []; // every car that started, in the same order all race, for the replay
  // a hill climb: everyone starts at the bottom, the climb's length before the line, and it is over at the line (no laps)
  const CB = track.climb ? track.climb.samples : 0;
  const slot = (k) => {
    const [b, l] = slotOf(k);
    return [b + CB, l];
  };
  let state = 'off'; // off | countdown | racing | finished
  let clock = 0,
    count = 0,
    laps = 1,
    lit = false,
    envLevel = 1,
    gripK = 1;
  const meCar = { prog: 0, lat: 0, v: 0 }; // your car, as the rivals see it
  let cutT = 0,
    startK = 1,
    live = 1,
    waitT = 0;
  const DNF_AFTER = 45; // seconds you get to finish after the last rival
  const me = { pen: 0, lap: -1, lastIdx: 0, prog: 0, time: 0, done: false };
  let results = null;
  let rule = null,
    ruleT = 0; // 'knockout': the last car goes out every so often. 'last': the last car running wins
  let huntLevel = 1;
  const EVERY = 30,
    HUNT_TIME = 240,
    HOLD = 3,
    AWAY = 650; // a pursuit: four minutes; three seconds held close to bust a racer; this far ahead and they have got away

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

  const line = racingLine(info, N, ds);

  function scrap(r) {
    scene.remove(r.mesh);
    if (r.tag) {
      r.tag.material.map.dispose();
      r.mesh.remove(r.tag);
      r.tag.material.dispose();
    }
    disposeCar(r.mesh);
  }
  function clear() {
    for (const r of cast) scrap(r);
    rivals.length = cast.length = 0;
    lost.length = 0;
    online = null;
    rule = null;
  }

  // ----- online: the other cars are driven by real people -----
  let online = null; // { time } while an online race is on
  const lost = []; // players who have gone, kept for the running order
  // team: 0 red, 1 blue, or none
  function drawTag(c, name, team) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const font = '700 52px ui-sans-serif, system-ui, sans-serif';
    g.font = font;
    const w = Math.min(490, g.measureText(name).width + 48);
    g.fillStyle = team === 0 ? 'rgba(170,30,30,0.75)' : team === 1 ? 'rgba(30,70,180,0.75)' : 'rgba(8,14,20,0.62)';
    g.beginPath();
    g.roundRect(256 - w / 2, 10, w, 76, 22);
    g.fill();
    g.font = font;
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, 256, 50, 440);
  }
  function nameTag(name, team) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    drawTag(c, name, team);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    );
    s.scale.set(3.2, 0.6, 1);
    s.renderOrder = 5;
    s.userData.canvas = c;
    return s;
  }
  // a quick message shows on the sender's name tag for a few seconds
  function say(n, text) {
    const r = rivals.find((o) => o.n === n);
    if (!r?.tag) return;
    const c = r.tag.userData.canvas;
    drawTag(c, `${r.name} ${text}`, r.team);
    r.tag.material.map.needsUpdate = true;
    clearTimeout(r.sayT);
    r.sayT = setTimeout(() => {
      drawTag(c, r.name, r.team);
      r.tag.material.map.needsUpdate = true;
    }, 3500);
  }
  // cars: [{ n, name, car, paint }] in grid order. myN: which of them is you. time(): seconds since the green light.
  // chase: the police car's number in a pursuit. The police has no finish line to reach.
  // rule: cars go out one by one, and next() says when. ghosts: cars pass through each other. endless: no finish line.
  function startOnline({
    laps: n = 1,
    cars,
    myN,
    time,
    from = null,
    teams = false,
    chase = 0,
    rule: how = null,
    next = null,
    ghosts = false,
    endless = false,
  }) {
    clear();
    rule = how;
    laps = CB ? 0 : how || endless || (chase && chase === myN) ? 99 : n;
    let mine = cars.length - 1;
    me.team = teams ? (cars.find((c) => c.n === myN)?.team ?? 0) : undefined;
    cars.forEach((c, k) => {
      if (c.n === myN) {
        mine = k;
        return;
      }
      const spec = CARS[c.car],
        built = buildCarModel(envMap, spec, c.paint, false, c.looks),
        mesh = new THREE.Group(),
        [back, lat] = slot(k);
      mesh.rotation.order = 'YXZ';
      mesh.add(built.car);
      const tag = nameTag(c.n === chase ? `POLICE · ${c.name}` : c.name, teams ? c.team : undefined);
      tag.position.y = (built.dims?.top ?? 1.25) + 0.75;
      mesh.add(tag);
      const hasDriver = seatDriver(built, spec, k);
      scene.add(mesh);
      const r = {
        remote: true,
        team: teams ? c.team : undefined,
        looks: c.looks,
        paint: c.paint,
        n: c.n,
        name: c.name,
        car: spec.name,
        mesh,
        built,
        spec,
        tag,
        hasDriver,
        turn: 0,
        trouble: null,
        out: false,
        ko: null,
        wide: 0,
        braking: false,
        u: N - back,
        lat,
        latRate: 0,
        v: 0,
        lap: -1,
        prog: -back,
        time: 0,
        done: false,
        wheelR: spec.wheelR,
        net: null,
        ex: 0,
        ez: 0,
        ey: 0,
        steer: 0,
        d: { home: 0, skill: 1 },
      };
      rivals.push(r);
      cast.push(r);
      pose(r, true);
    });
    online = { time, next, ghosts };
    setLights(lit, envLevel);
    const [back, lat] = slot(mine);
    me.pen = 0;
    cutT = 0;
    me.lap = -1;
    me.done = false;
    me.time = 0;
    me.ko = null;
    me.best = me.lapAt = me.lapPen = me.top = 0;
    me.prog = -back;
    waitT = 0;
    state = 'countdown';
    clock = 0;
    count = 9;
    results = null;
    if (from) {
      // back after the page was loaded again: carry on from where you were
      me.lap = Math.floor(from.prog / N);
      me.prog = from.prog;
      me.pen = from.pen;
      me.best = from.best > 0 ? from.best : 0;
      me.lapAt = from.lapAt > 0 ? from.lapAt : 0;
      me.lapPen = from.lapPen > 0 ? from.lapPen : 0;
      me.top = Math.max(0, me.lap);
      return { index: from.prog - me.lap * N, side: from.lat };
    }
    return { index: N - back, side: lat };
  }
  // where a car must be now, worked on from the last thing heard of it: positions take a moment to arrive
  const guess = { x: 0, z: 0, yaw: 0, run: 0, age: 0 };
  function reckon(p) {
    const age = Math.max(0, online.time() - p.t),
      k = age < 0.45 ? age : 0.45 + 0.3 * (1 - Math.exp(-(age - 0.45) / 0.3));
    const a = (p.yr * k) / 2,
      c = Math.cos(a),
      s = Math.sin(a);
    guess.x = p.x + (p.vx * c + p.vz * s) * k;
    guess.z = p.z + (p.vz * c - p.vx * s) * k;
    guess.yaw = p.yaw + p.yr * k;
    guess.run = k;
    guess.age = age;
    return guess;
  }
  const turnTo = (d) => d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  // p: [race, time, x, z, yaw, vx, vz, turning, speed, progress, steering, flags]. at: when the race began, on the same clock
  function place(n, p, at) {
    const r = online && rivals.find((o) => o.n === n);
    if (!r) return;
    const t = (p[1] - at) / 1000;
    if (t > online.time() + 2 || (r.net && t <= r.net.t)) return; // an old one that took the long way
    const lim = (v, m) => Math.max(-m, Math.min(m, v));
    const first = !r.net;
    r.net = {
      t,
      x: p[2],
      z: p[3],
      yaw: p[4],
      vx: lim(p[5], 120),
      vz: lim(p[6], 120),
      yr: lim(p[7], 4),
      v: lim(p[8], 120),
      prog: Math.min(lim(p[9], N * 99), (Math.max(0, t) * 95) / ds), // nobody is further on than a car can go
      steer: lim(p[10], 1),
      flags: p[11] | 0,
    };
    const g = reckon(r.net);
    // the car is eased over to where it should be, never jumped, unless it is a long way out
    r.ex = r.x - g.x;
    r.ez = r.z - g.z;
    r.ey = turnTo(r.yaw - g.yaw);
    if (Math.hypot(r.ex, r.ez) > 14) {
      r.ex = r.ez = r.ey = 0;
      r.jump = true;
      track.nearestExact(g.x, g.z, spot);
      r.u = spot.i;
    }
    if (first && state === 'countdown') r.ex = r.ez = r.ey = 0;
  }
  const spot = {};
  function follow(r, dt) {
    const p = r.net;
    if (!p) return;
    const g = reckon(p),
      fade = Math.exp(-dt * 7);
    r.ex *= fade;
    r.ez *= fade;
    r.ey *= fade;
    const x0 = r.x,
      z0 = r.z;
    r.x = g.x + r.ex;
    r.z = g.z + r.ez;
    r.yaw = g.yaw + r.ey;
    track.nearest(r.x, r.z, Math.floor(r.u) % N, spot);
    if (spot.d > 40) track.nearestExact(r.x, r.z, spot);
    r.u = spot.i;
    r.lat = spot.lat;
    r.fx = Math.sin(r.yaw);
    r.fz = Math.cos(r.yaw);
    const stale = g.age > 1.2;
    r.stale = stale;
    r.v = stale ? 0 : p.v;
    r.prog = p.prog + (p.v * g.run) / ds;
    r.lap = Math.floor(p.prog / N);
    const h = (f, l) => track.groundHeight(r.x + r.fx * f + r.fz * l, r.z + r.fz * f - r.fx * l, spot.i);
    const pitch = -Math.atan((h(1.3, 0) - h(-1.3, 0)) / 2.6),
      slopeL = Math.atan((h(0, 0.8) - h(0, -0.8)) / 1.6);
    const lean = Math.max(-0.05, Math.min(0.05, -p.v * p.yr * 0.0032));
    r.lean += (lean - r.lean) * 0.12;
    r.y = h(0, 0);
    setPose(r, r.x, r.y + ROAD_LIFT + (r.hop || 0), r.z, pitch, r.yaw + (r.turn || 0), !!r.jump, slopeL + r.lean);
    r.jump = false;
    const moved = (r.x - x0) * r.fx + (r.z - z0) * r.fz;
    if (Math.abs(moved) < 4) for (const w of r.built.wheels) w.rotation.x += moved / r.wheelR;
    r.steer += (p.steer - r.steer) * 0.2;
    for (const q of r.built.pivots || []) q.rotation.y = -r.steer;
    const brake = !!(p.flags & 1) || stale;
    if (brake !== r.braking) {
      r.braking = brake;
      r.built.lights.set({ head: lit, power: 0, env: envLevel, brake });
    }
  }
  // what the room says: who is home, who has gone. Returns true once your own race is over.
  function sync(R, myN) {
    if (!online) return;
    for (let k = rivals.length - 1; k >= 0; k--) {
      const r = rivals[k],
        t = R.done[r.n];
      if (t !== undefined) {
        r.done = true;
        r.time = t;
      }
      if (R.out.includes(r.n)) {
        r.mesh.visible = false; // gone from the road, but kept for the replay
        rivals.splice(k, 1);
        lost.push({ name: r.name, car: r.car, prog: r.prog, done: false, time: 0, v: 0, dnf: true });
      }
    }
    if ((R.out.includes(myN) || R.final) && state !== 'off') {
      if (!me.done) me.time = Math.max(0, clock);
      me.done = true;
      state = 'finished';
    }
  }

  // ----- when it goes wrong for a rival -----
  // kind 'spin': goes round once, stops, sets off again. kind 'crash': slides off into the side of the road;
  // it then limps on with less power, or is out of the race (retire) and waits there with its hazard lights on.
  function upset(r, kind, retire = false) {
    if (r.done || r.out || r.trouble || (r.stopAt !== null && r.waitT > 0)) return;
    const c = info.curv[Math.floor(r.u) % N];
    r.trouble = { kind, retire, t: 0, side: -Math.sign(c || r.lat || 1), hit: false, held: 0, from: r.turn || 0 };
    r.wide = 0;
    r.passing = null;
  }
  const ease = (k) => 1 - (1 - k) ** 2;
  function suffer(r, dt, out) {
    const T = r.trouble;
    T.t += dt;
    if (T.kind === 'whirl') {
      // hit in a battle race: once round, and on again
      r.v = Math.max(Math.min(r.v, 8), r.v - 13 * dt);
      r.turn = T.side * Math.PI * 2 * ease(Math.min(1, T.t / 1.25));
      if (T.t > 1.3) {
        r.turn = 0;
        r.trouble = null;
      }
    } else if (T.kind === 'spin') {
      r.v = Math.max(0, r.v - 8.5 * dt);
      r.turn = T.side * Math.PI * 2 * ease(Math.min(1, T.t / 2.3));
      r.lat = Math.max(-4.2, Math.min(4.2, r.lat + T.side * Math.min(1.1, r.v * 0.06) * dt));
      if (T.t > 2.3 && r.v < 1) {
        T.held += dt;
        r.turn = 0;
        if (T.held > 0.8) r.trouble = null;
      }
    } else {
      const edge = 4.75;
      if (!T.hit) {
        r.v = Math.max(6, r.v - 6 * dt);
        r.turn = -T.side * Math.min(0.35, T.t * 0.5);
        r.lat += T.side * Math.min(6, 1 + T.t * 5) * dt;
        if (Math.abs(r.lat) >= edge) {
          r.lat = T.side * edge;
          T.hit = true;
          T.v = r.v;
          out.crash = { r, v: r.v, side: T.side };
          r.v *= 0.55;
          T.t = 0;
        }
      } else {
        r.v = Math.max(0, r.v - 11 * dt);
        r.lat = T.side * edge;
        r.turn = T.side * Math.min(0.5, T.t * 1.4);
        if (r.v === 0) {
          T.held += dt;
          if (T.retire && T.held > 0.5) {
            r.out = true;
            r.trouble = null;
          } else if (T.held > 2.4) {
            r.trouble = null;
            r.power *= 0.93;
          }
        }
      }
    }
    r.latRate = 0;
    const slowing = T.kind !== 'whirl' && (r.v > 0.5 || T.held > 0);
    if (slowing !== r.braking) {
      r.braking = slowing;
      r.built.lights.set({ head: lit, power: 0, env: envLevel, brake: slowing });
    }
  }

  const slope = (i) => (py[(i + 1) % N] - py[(i - 1 + N) % N]) / (2 * ds);
  function pose(r, snap) {
    const a = Math.floor(r.u) % N,
      b = (a + 1) % N,
      t = r.u - Math.floor(r.u);
    const fx = info.fx[a] + (info.fx[b] - info.fx[a]) * t,
      fz = info.fz[a] + (info.fz[b] - info.fz[a]) * t;
    r.fx = fx;
    r.fz = fz;
    r.x = px[a] + (px[b] - px[a]) * t - fz * r.lat;
    r.z = pz[a] + (pz[b] - pz[a]) * t + fx * r.lat;
    r.y = py[a] + (py[b] - py[a]) * t;
    const drift = Math.atan2(r.latRate, Math.max(4, r.v)); // nose points where the car is heading
    r.yaw = Math.atan2(fx, fz) - drift + (r.turn || 0);
    // lean to the outside of the bend, as your own car does
    const lean = Math.max(-0.05, Math.min(0.05, r.v * r.v * info.curv[a] * 0.0032));
    r.lean = (r.lean || 0) + (lean - (r.lean || 0)) * 0.12;
    // a car that has turned round on a hill leans sideways with the slope instead of pitching
    const hill = -Math.atan(slope(a) + (slope(b) - slope(a)) * t),
      turn = r.turn || 0;
    setPose(
      r,
      r.x,
      r.y + ROAD_LIFT + (r.hop || 0),
      r.z,
      hill * Math.cos(turn),
      r.yaw,
      snap,
      -r.lean + hill * Math.sin(turn),
    );
    if (snap) presentPose(r, 1);
  }

  // level: 0 easy, 1 normal, 2 hard. playerCar: which car you drive (rivals take the others).
  // count: how many rivals. boss: { name, skill, car, paint }, who starts at the front
  function start({ laps: n = 1, level = 1, playerCar = 0, count: many = 3, rule: how = null, boss = null } = {}) {
    clear();
    me.team = undefined;
    huntLevel = Math.max(0, Math.min(2, level));
    rule = CB ? null : how;
    ruleT = rule === 'hunt' ? HUNT_TIME : EVERY + 12;
    ended = false;
    laps = CB ? 0 : rule ? 99 : n;
    const stopLap = !rule && n >= 7 ? Math.floor(n / 2) : 0; // rivals stop once, on different laps
    const k = LEVELS[level] ?? LEVELS[1];
    const H = CARS[playerCar].handling;
    const field = [...(boss ? [{ home: 0, temper: 'hard', boss: true, ...boss }] : []), ...DRIVERS].slice(
      0,
      Math.max(1, Math.min(MAX_RIVALS, many)),
    );
    const mySlot = slot(field.length);
    field.forEach((d, i) => {
      const GRID = { [i]: slot(i) };
      const pool = CARS.map((c, k) => k).filter((k) => k !== playerCar && !CARS[k].heavy); // rivals do not race in the truck
      const spec = CARS[d.boss ? d.car : pool[i % pool.length]];
      const built = buildCarModel(envMap, spec, d.paint ?? (i < 3 ? 0 : [4, 7, 3, 6][i - 3]), false, d.looks);
      const mesh = new THREE.Group();
      mesh.rotation.order = 'YXZ';
      mesh.add(built.car);
      const hasDriver = seatDriver(built, spec, i);
      scene.add(mesh);
      const r = {
        looks: d.looks,
        name: d.name,
        car: spec.name,
        d,
        mesh,
        built,
        spec,
        hasDriver,
        profile: speedProfile(H.grip * k * d.skill * gripK, H.vmax * (0.9 + 0.08 * d.skill)),
        pull: powertrain(H),
        power: 0.84 + 0.1 * d.skill,
        grip: H.grip * gripK,
        vmax: H.vmax,
        turn: 0,
        trouble: null,
        out: false,
        upsets: d.boss ? 9 : 0,
        hop: 0,
        sore: 0,
        ko: null,
        stopAt: stopLap
          ? (stopLap + (i % 3) - 1) * N + 26 + [Math.round(11 / ds), Math.round(22 / ds), -Math.round(11 / ds)][i % 3]
          : null,
        waitT: 0,
        fresh: 0,
        u: N - GRID[i][0],
        lat: GRID[i][1],
        latRate: 0,
        passing: null,
        passSide: 1,
        slipIn: 20 + Math.random() * 40 * d.skill,
        wide: 0,
        braking: false,
        v: 0,
        lap: -1,
        prog: -GRID[i][0],
        time: 0,
        done: false,
        wheelR: spec.wheelR,
      };
      rivals.push(r);
      cast.push(r);
      if (rule === 'hunt') {
        const k = (70 + i * 35) / ds;
        r.u = (r.u + k) % N;
        r.prog += k;
      } // the racers get a head start on the patrol car
      pose(r, true);
    });
    setLights(lit, envLevel);
    meCar.prog = -mySlot[0];
    meCar.lat = mySlot[1];
    meCar.v = 0;
    me.ko = null;
    me.pen = 0;
    cutT = 0;
    startK = gripK;
    live = 1;
    waitT = 0;
    me.lap = -1;
    me.done = false;
    me.time = 0;
    me.prog = -mySlot[0];
    state = 'countdown';
    clock = 0;
    count = 3;
    results = null;
    return { index: N - mySlot[0], side: mySlot[1] }; // where your car starts
  }

  // Puts a driver in a rival's seat, if the people models have loaded.
  function seatDriver(built, spec, i) {
    if (!api.people || !spec.seat) return false;
    const [sx, sy, sz] = spec.seat;
    built.car.add(
      buildDriver(
        api.people,
        spec.seat,
        spec.wheelDef ?? { c: [sx, sy - 0.36, sz + 0.5], up: [0, 0.94, 0.34], r: 0.17 },
        1 + (i % 3),
      ),
    );
    return true;
  }
  // ----- races that end car by car -----
  const running = () => rivals.filter((r) => !r.out && r.ko === null);
  // who: a rival, or me. Returns true if that ended the race
  function eliminate(who, out) {
    if (state !== 'racing' || (who === me ? me.done : who.ko !== null)) return false;
    who.ko = clock;
    if (who === me) {
      me.done = true;
      me.time = clock;
      if (online) {
        state = 'finished'; // the host sees that no lives are left, and works out the places
        return true;
      }
    } else {
      who.turn = 0;
      who.trouble = { kind: 'crash', retire: true, t: 0, side: who.lat < 0 ? -1 : 1, hit: false, held: 0, from: 0 };
      who.wide = 0;
      who.passing = null;
      if (running().length) return false;
      me.done = true;
      me.time = clock; // nobody else is left
    }
    state = 'finished';
    finish();
    if (out) out.finished = true;
    else ended = true;
    return true;
  }
  let ended = false; // the race was ended from outside update(): reported at the next step
  function stop() {
    clear();
    state = 'off';
    results = null;
  }

  // called before the start, and again whenever the road gets wetter or drier during a race
  function setGrip(k) {
    gripK = k;
    live = state === 'off' ? 1 : Math.sqrt(k / startK);
  }
  function setLights(head, env) {
    lit = head;
    envLevel = env;
    for (const r of rivals) r.built.lights.set({ head, power: 0, env, brake: r.braking });
  }

  const touch = touchCars;
  const lapGap = (d) => d - Math.round(d / N) * N;

  // One physics step. Returns { locked, beep, impact, finished }.
  function update(dt, car) {
    const out = { locked: false, beep: 0, impact: 0, finished: false };
    if (state === 'off') return out;
    if (ended) {
      ended = false;
      out.finished = true;
    }
    const s = car.state;
    if (online && state === 'countdown') {
      clock = online.time();
      const left = clock < 0 ? Math.min(3, Math.ceil(-clock / 0.9)) : 0;
      if (clock > -2.7 && left !== count) {
        count = left;
        out.beep = left > 0 ? 440 : 880;
      }
      for (const r of rivals) follow(r, dt);
      if (clock >= 0) {
        state = 'racing';
        me.lastIdx = s.idx;
        out.go = true;
      }
      out.locked = state === 'countdown';
      return out;
    }
    if (state === 'countdown') {
      clock += dt;
      const left = 3 - Math.floor(clock / 0.9);
      if (left !== count) {
        count = left;
        out.beep = left > 0 ? 440 : 880;
      }
      if (left <= 0) {
        state = 'racing';
        clock = 0;
        me.lastIdx = s.idx;
        out.go = true;
      } else if (clock < dt * 1.5) out.beep = 440;
      out.locked = state === 'countdown';
      return out;
    }
    if (online) clock = online.time();
    else clock += dt;

    // your own lap count: the road index wraps round at the start line
    if (me.lastIdx > N * 0.9 && s.idx < N * 0.1) {
      me.lap++;
      if (online && !me.done) {
        // the best lap, for a time trial with friends
        const took = clock - me.lapAt + me.pen - me.lapPen;
        if (me.lap > me.top) {
          me.top = me.lap;
          me.best = me.best ? Math.min(me.best, took) : took;
        }
        me.lapAt = clock;
        me.lapPen = me.pen;
      }
      if (laps > 1 && me.lap === laps - 1) out.finalLap = true;
    } else if (me.lastIdx < N * 0.1 && s.idx > N * 0.9) me.lap--;
    me.lastIdx = s.idx;
    me.prog = me.lap * N + s.idx;
    if (!me.done) me.time = clock;
    // Track limits: driving across the grass on the inside of a bend costs two seconds.
    const c = info.curv[s.idx];
    if (!me.done && s.offRoad && Math.abs(c) > 1 / 150 && Math.sign(s.lat) === Math.sign(c) && Math.abs(s.speed) > 12) {
      cutT += dt;
      if (cutT > 0.35 && cutT - dt <= 0.35) {
        me.pen += 2;
        out.penalty = 2;
      }
    } else cutT = 0;
    if (!me.done && me.lap >= laps) {
      me.done = true;
      out.finished = true;
      state = 'finished';
      if (!online) finish();
    }
    // every rival is home and you are not: the race is called after a while, with you last
    if (online) {
      for (const r of rivals) {
        follow(r, dt);
        if (!online.ghosts && r.net && !r.stale && !r.done && !me.done) {
          const hit = touch(car, r);
          out.impact = Math.max(out.impact, hit);
          if (hit) api.onTouch?.(r, hit);
        } // cars that are home, or not answering, are not solid
      }
      return out;
    }
    if (!me.done && rivals.some((r) => r.done) && rivals.every((r) => r.done || r.out)) {
      if (waitT === 0) out.hurry = DNF_AFTER;
      waitT += dt;
      if (waitT > DNF_AFTER) {
        me.done = true;
        me.time = clock;
        out.finished = true;
        out.dnf = true;
        state = 'finished';
        finish();
      }
    }

    if (rule === 'hunt' && state === 'racing') {
      ruleT -= dt;
      const close = running().reduce(
        (a, r) => {
          const d = Math.hypot(r.x - s.x, r.z - s.z);
          return d < a.d ? { r, d } : a;
        },
        { r: null, d: 1e9 },
      ).r;
      for (const r of running()) {
        const d = Math.hypot(r.x - s.x, r.z - s.z),
          gap = (r.prog - me.prog) * ds;
        // stay right on a racer and it gives up and pulls over; slow it down and it gives up sooner. One at a time.
        if (d < 9 && r === close) r.held = (r.held || 0) + dt * (d < 4.5 ? 1.5 : 1) * (r.v < 12 ? 1.6 : 1);
        else r.held = Math.max(0, (r.held || 0) - dt * 0.6);
        if (r.held >= HOLD) {
          r.busted = true;
          out.bust = r;
          eliminate(r, out);
        } else if (gap > AWAY) {
          r.escaped = true;
          r.mesh.visible = false;
          out.escape = r;
          eliminate(r, out);
        }
        if (state !== 'racing') return out;
      }
      if (ruleT <= 0) {
        me.done = true;
        me.time = clock;
        state = 'finished';
        finish();
        out.finished = true;
        return out;
      }
    }
    if (rule === 'knockout' && state === 'racing') {
      const was = ruleT;
      ruleT -= dt;
      for (const k of [5, 3, 2, 1]) if (was > k && ruleT <= k) out.beep = 520;
      if (ruleT <= 0) {
        ruleT = EVERY;
        const last = [me, ...running()].reduce((a, b) => (b.prog < a.prog ? b : a));
        out.ko = last === me ? { you: true } : last;
        eliminate(last, out);
        if (state !== 'racing') return out;
      }
    }
    meCar.prog = me.prog;
    meCar.lat = s.lat;
    meCar.v = Math.abs(s.speed);
    const everyone = [meCar, ...rivals];
    for (const r of rivals) {
      if (r.trouble || r.out) {
        if (r.trouble) suffer(r, dt, out);
        else if (r.out) {
          // parked up: hazard lights
          const on = Math.floor(clock * 2.6) % 2 === 0;
          if (on !== r.braking) {
            r.braking = on;
            r.built.lights.set({ head: lit, power: 0, env: envLevel, brake: on });
          }
        }
        if (r.turn && !r.trouble && !r.out) r.turn = 0;
        r.u += (r.v * dt) / ds;
        if (r.u >= N) {
          r.u -= N;
          r.lap++;
        }
        r.prog = r.lap * N + r.u;
        if (!r.done && r.lap >= laps) {
          r.done = true;
          r.time = clock;
        }
        pose(r);
        for (const w of r.built.wheels) w.rotation.x += (r.v / r.wheelR) * dt;
        out.impact = Math.max(out.impact, touch(car, r));
        continue;
      }
      r.turn += (0 - r.turn) * Math.min(1, dt * 3); // straightens up as it drives away
      // a little help for whoever is far behind, so the race stays close
      const gapToMe = (r.prog - me.prog) * ds;
      const band =
        rule === 'hunt'
          ? (gapToMe > 320 ? 0.95 : gapToMe < 50 ? 1.12 : 1.06) * [0.9, 1, 1.04][huntLevel]
          : rule === 'last'
            ? gapToMe > 45
              ? 0.8
              : gapToMe < -45
                ? 1.12
                : 1
            : gapToMe > 120
              ? 0.94
              : gapToMe < -120
                ? 1.05
                : 1; // the last car running: everyone stays together
      // tyres lose a little with every lap since the last stop
      let target =
        r.profile[Math.floor(r.u) % N] *
        band *
        live *
        (1 - 0.03 * Math.min(1, Math.max(0, r.prog - r.fresh) / (6 * N)));
      if (r.b) target *= r.b.drain > 0 ? 0.7 : r.b.surge > 0 ? 1.12 : 1; // battle: nitro stolen, or a bottle to burn
      if (r.done) target = Math.min(target, 20); // cruise after the flag
      let want = line[Math.floor(r.u) % N] + r.d.home * 0.35;
      // Now and then a driver brakes too late, runs wide and loses time. Better drivers do it less.
      if (r.wide > 0) {
        r.wide -= dt;
        const cHere = info.curv[Math.floor(r.u) % N];
        want = -Math.sign(cHere || 1) * 3.5;
        target *= r.wide > 1.4 ? 1.07 : 0.78;
      } else if (!r.done) {
        r.slipIn -= dt;
        if (r.slipIn <= 0 && Math.abs(info.curv[(Math.floor(r.u) + Math.round(30 / ds)) % N]) > 1 / 90) {
          r.slipIn = (25 + Math.random() * 45) * (0.6 + r.d.skill * 0.8);
          // usually it only runs wide; now and then it spins, and once in a while it crashes
          const luck = Math.random();
          if (r.upsets < 2 && r.v > 14 && luck < 0.05) {
            r.upsets++;
            upset(r, 'crash', laps > 1 && Math.random() < 0.4 && rivals.filter((o) => o.out).length < 1);
          } else if (r.upsets < 2 && r.v > 12 && luck < 0.16) {
            r.upsets++;
            upset(r, 'spin');
          } else r.wide = 2.6;
          if (r.trouble) {
            pose(r);
            continue;
          }
        }
      }
      // Defend: with you close behind and alongside-ish, cover the side you are going for.
      const back = (r.prog - meCar.prog) * ds;
      if (r.sore > 0) r.sore -= dt;
      const temper = r.d.temper;
      // a driver you have hit, or one who is rough by nature, leans on you when alongside
      if (
        !r.done &&
        !me.done &&
        Math.abs(back) < 4.5 &&
        Math.abs(meCar.lat - r.lat) < 3.8 &&
        Math.abs(info.curv[Math.floor(r.u) % N]) < 1 / 140 &&
        (r.sore > 0 || (temper === 'hard' && Math.sin(clock * 0.7 + r.d.home * 3) > 0.45))
      )
        want += (meCar.lat - want) * 0.75;
      else if (temper === 'clean') {
        if (Math.abs(back) < 8 && Math.abs(meCar.lat - r.lat) < 2.6) want += r.lat > meCar.lat ? 0.9 : -0.9;
      } else if (
        back > 2 &&
        back < 13 &&
        !r.passing &&
        r.wide <= 0 &&
        Math.abs(meCar.lat - r.lat) > 1.2 &&
        meCar.v > r.v - 2
      )
        want += (meCar.lat - want) * 0.5;
      else if (
        back > 2 &&
        back < 26 &&
        !r.passing &&
        r.wide <= 0 &&
        !r.done &&
        Math.abs(info.curv[Math.floor(r.u) % N]) < 1 / 300
      ) {
        // with a bend coming up and you close behind, it takes the inside early and makes you go the long way round
        const bend = info.curv[(Math.floor(r.u) + Math.round(45 / ds)) % N];
        if (Math.abs(bend) > 1 / 120) want = Math.sign(bend) * 1.9;
      }
      // once it has pulled out to pass a car it stays out until it is clear, instead of weaving
      if (r.passing) {
        const gap = lapGap(r.passing.prog - r.prog) * ds;
        if (gap < -7 || gap > 22) r.passing = null;
      }
      for (const o of everyone) {
        if (o === r) continue;
        const gap = lapGap(o.prog - r.prog) * ds; // metres the other car is ahead, whatever lap it is on
        // in the slipstream of the car in front it is a little quicker
        if (gap > 6 && gap < 26 && o.v > 25 && Math.abs(o.lat - r.lat) < 1.3) target *= 1.025;
        if (gap <= 0 || gap > 16 + Math.max(0, r.v - o.v - 4) * 1.7) continue; // a stopped car is seen from further away
        if (Math.abs(o.lat - r.lat) < 2.2) {
          if (!r.passing) {
            r.passing = o;
            r.passSide = o.lat > 0 ? -1 : 1;
          } // pass on the emptier side
          if (gap < 7) target = Math.min(target, o.v * 0.98); // no room yet: sit behind
        }
      }
      if (r.passing) want = r.passing.lat + r.passSide * 2.5;
      if (api.guide && r.wide <= 0) want = api.guide(r) ?? want; // battle: after a crate, round the oil, or at you
      // A long race needs a stop for fuel and tyres: brake for its own box beside the pits, wait, rejoin.
      if (r.stopAt !== null && !r.done) {
        const d = (r.stopAt - r.prog) * ds;
        if (d < 160) {
          target = Math.min(target, Math.sqrt(Math.max(0, d) * 2 * BRAKE * 0.55));
          if (d < 75) {
            want = 3.1;
            r.passing = null;
          }
          if (d < 0.8) {
            target = 0;
            r.v = Math.min(r.v, 0.4);
            r.latRate = 0;
          }
          if (d < 1.2 && r.v < 0.6) {
            r.v = 0;
            r.waitT += dt;
            if (r.waitT > 5.4 + r.d.home * 0.3) {
              r.stopAt = null;
              r.fresh = r.prog;
            }
          }
        }
      }
      if (CB && r.done) target = 0; // at the top of a hill climb: pull up
      want = Math.max(-3.1, Math.min(3.1, want));
      const slowing = target < r.v - 0.6;
      if (slowing !== r.braking) {
        r.braking = slowing;
        r.built.lights.set({ head: lit, power: 0, env: envLevel, brake: slowing });
      }
      r.v += Math.max(
        -BRAKE * dt,
        Math.min(
          Math.max(0.3, r.pull.best(r.v, r.grip) * r.power * (r.b?.surge > 0 ? 1.4 : 1) - 0.0011 * r.v * r.v) * dt,
          target - r.v,
        ),
      );
      const rate = Math.max(-1.7, Math.min(1.7, (want - r.lat) * 1.5));
      r.latRate += Math.max(-3 * dt, Math.min(3 * dt, rate - r.latRate)); // steer gently, no snatching
      r.lat += r.latRate * dt;
      r.u += (r.v * dt) / ds;
      if (r.u >= N) {
        r.u -= N;
        r.lap++;
      }
      r.prog = r.lap * N + r.u;
      if (!r.done) {
        r.time = clock;
        if (r.lap >= laps) r.done = true;
      }
      pose(r);
      for (const w of r.built.wheels) w.rotation.x += (r.v / r.wheelR) * dt;
      const knocked = touch(car, r);
      if (knocked > 2.5 && !me.done && r.sore <= 0 && r.d.temper === 'grudge') {
        r.sore = 14;
        out.sore = r;
      }
      out.impact = Math.max(out.impact, knocked);
      if (knocked && api.onTouch) api.onTouch(r, knocked);
      else if (knocked > 5 && r.v > 10 && Math.random() < 0.5) upset(r, 'spin'); // a hard shove can turn it round
    }
    return out;
  }

  // Everyone in race order: finishers by time, then the rest by distance covered.
  function standings() {
    const all = [
      { name: 'You', you: true, prog: me.prog, done: me.done, time: me.time + me.pen, penalty: me.pen },
      ...rivals.map((r) => ({
        name: r.name,
        car: r.car,
        prog: r.prog,
        done: r.done,
        time: r.time,
        v: r.v,
        dnf: r.out && !r.done,
      })),
    ];
    all.push(...lost);
    all.sort((a, b) =>
      !!a.dnf !== !!b.dnf
        ? a.dnf
          ? 1
          : -1
        : a.done && b.done
          ? a.time - b.time
          : a.done
            ? -1
            : b.done
              ? 1
              : b.prog - a.prog,
    );
    return all;
  }
  function finish() {
    if (rule === 'hunt') {
      // a pursuit: who was caught, and who got away
      const caught = rivals.filter((r) => r.busted).length;
      results = [
        { name: 'You', you: true, ko: null, time: clock, place: caught === rivals.length ? 1 : 2, caught },
        ...rivals.map((r) => ({
          place: '–',
          name: r.name,
          car: r.car,
          ko: r.busted || r.escaped ? r.ko : null,
          busted: !!r.busted,
          escaped: !!r.escaped,
          time: r.ko ?? clock,
        })),
      ];
      return;
    }
    if (rule) {
      // the longer you lasted, the better your place
      results = [
        { name: 'You', you: true, ko: me.ko, prog: me.prog },
        ...rivals.map((r) => ({ name: r.name, car: r.car, ko: r.ko ?? (r.out ? 0 : null), prog: r.prog })),
      ]
        .sort((a, b) => (b.ko ?? Infinity) - (a.ko ?? Infinity) || b.prog - a.prog)
        .map((e, i) => ({ ...e, time: e.ko ?? clock, place: i + 1 }));
      return;
    }
    // rivals still on the road get a predicted time from the distance they have left;
    // the order is by time, so a penalty can cost you a place
    results = standings()
      .map((e) => ({
        ...e,
        time: e.dnf ? Infinity : e.done ? e.time : clock + ((laps * N - e.prog) * ds) / Math.max(18, e.v || 18),
        predicted: !e.done,
      }))
      .sort((a, b) => (a.time === b.time ? b.prog - a.prog : a.time - b.time))
      .map((e, i) => ({ ...e, place: i + 1 }));
  }

  const api = {
    people: null,
    guide: null,
    onTouch: null, // set by a battle race
    // the people models arrive a moment after the page: cars already on the grid get their drivers then
    setPeople(p) {
      api.people = p;
      rivals.forEach((r, i) => {
        if (!r.hasDriver) r.hasDriver = seatDriver(r.built, r.spec, i);
      });
    },
    start,
    startOnline,
    place,
    sync,
    stop,
    update,
    eliminate: (r) => eliminate(r.you ? me : r, null),
    get rule() {
      return rule;
    },
    get next() {
      return online ? Math.max(0, (online.next?.() ?? 0) - clock) : Math.max(0, ruleT);
    },
    get hunted() {
      return running().map((r) => ({
        name: r.name,
        held: (r.held || 0) / HOLD,
        d: Math.hypot(r.x - meCar.x, r.z - meCar.z),
      }));
    },
    get caught() {
      return rivals.filter((r) => r.busted).length;
    },
    get left() {
      return running().length + (me.done && me.ko !== null ? 0 : 1);
    },
    get online() {
      return !!online;
    },
    get mine() {
      return me;
    },
    say,
    standings,
    upset,
    setLights,
    setGrip,
    repose() {
      for (const r of rivals) pose(r, true);
    },
    present(a) {
      for (const r of rivals) presentPose(r, a);
    },
    get state() {
      return state;
    },
    get clock() {
      return clock;
    },
    get active() {
      return state !== 'off';
    },
    get count() {
      return state === 'countdown' ? Math.min(3, count) : 0;
    },
    get laps() {
      return laps;
    },
    get lap() {
      return Math.min(laps, Math.max(1, me.lap + 1));
    },
    get position() {
      return rule
        ? state === 'finished' && results
          ? results.find((e) => e.you).place
          : me.ko !== null
            ? running().length + 1
            : 1 + running().filter((r) => r.prog > me.prog).length
        : standings().findIndex((e) => e.you) + 1;
    },
    get total() {
      return rivals.length + lost.length + 1;
    },
    get results() {
      return results;
    },
    get penalty() {
      return me.pen;
    },
    get rivals() {
      return rivals;
    },
    get cast() {
      return cast;
    },
    get time() {
      return state === 'racing' || state === 'finished' ? Math.max(0, me.time) : 0;
    },
  };
  return api;
}
