// Free drive: ordinary cars going both ways, each keeping to the right of its own direction.
import * as THREE from 'three';
import { buildFromTemplate, disposeCar, glowTexture } from '../vehicles/carModel.js';
import { loadTraffic } from '../vehicles/carAssets.js';
import { ROAD_LIFT } from '../vehicles/car.js';
import { touchCars, setPose, presentPose } from './race.js';
import { THEME, REAL, URBAN } from '../track/track.js';
import { makeAuto, makeBus, makeCart, makeWalker, makeScooter, makeCow } from '../world/indian.js';
import { makeParade } from '../world/festival.js';

const LANE = 2.25; // metres from the centre line, on the side the traffic keeps to, in the car's own direction of travel

export function createTraffic(scene, track, info, envMap) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const cars = [];
  // India keeps to the left. The driving below is worked out as if on the right, then mirrored.
  const INDIA = THEME === 'kerala' && !!REAL,
    SIDE = INDIA ? -1 : 1;
  let on = false,
    lit = false,
    envLevel = 1,
    run = 0,
    clock = 0;
  const walkers = [];
  let gates = [],
    humps = [],
    parade = false; // level crossings: traffic waits at the barriers                        // people hailing an auto, or walking off after a ride

  const slope = (i) => (py[(i + 1) % N] - py[(i - 1 + N) % N]) / (2 * ds);
  function pose(c, snap) {
    const u = ((c.u % N) + N) % N;
    const a = Math.floor(u) % N,
      b = (a + 1) % N,
      t = u - Math.floor(u);
    const fx = (info.fx[a] + (info.fx[b] - info.fx[a]) * t) * c.dir,
      fz = (info.fz[a] + (info.fz[b] - info.fz[a]) * t) * c.dir;
    c.fx = fx;
    c.fz = fz;
    c.x = px[a] + (px[b] - px[a]) * t - fz * c.lat;
    c.z = pz[a] + (pz[b] - pz[a]) * t + fx * c.lat;
    c.y = py[a] + (py[b] - py[a]) * t;
    setPose(
      c,
      c.x,
      c.y + ROAD_LIFT,
      c.z,
      -Math.atan(slope(a) + (slope(b) - slope(a)) * t) * c.dir,
      Math.atan2(fx, fz) - Math.atan2(c.latRate, Math.max(4, c.v)),
      snap,
    );
    if (snap) presentPose(c, 1);
  }

  async function start(count = 12, avoidIdx = 0) {
    stop();
    on = true;
    const mine = ++run; // a later start or stop cancels this one
    const templates = await loadTraffic(envMap);
    if (mine !== run) return;
    if (!templates.length) {
      on = false;
      return;
    }
    for (let i = 0; i < count; i++) {
      // on an Indian route, every third is an autorickshaw, every sixth a bus, and scooters and motorbikes in between
      // and away from the city, now and then a bullock cart
      const local = INDIA
        ? parade && i === 3
          ? makeParade(i)
          : !URBAN && i % 8 === 6
            ? makeCart(i)
            : i % 6 === 4
              ? makeBus(i)
              : i % 3 === 1
                ? makeAuto(i)
                : i % 4 === 2 || i % 5 === 0
                  ? makeScooter(i)
                  : null
        : null;
      const built = local ?? buildFromTemplate(templates[i % templates.length]);
      const mesh = new THREE.Group();
      mesh.rotation.order = 'YXZ';
      mesh.add(built.car);
      scene.add(mesh);
      // spread round the loop, but not on top of the start line
      let u = ((i + 0.5) / count) * N;
      if (Math.abs(u - avoidIdx) < 40 || Math.abs(u - avoidIdx) > N - 40) u += 80;
      const c = {
        mesh,
        built,
        u,
        dir: i % 2 ? -1 : 1,
        lat: LANE * SIDE,
        cruise: local?.cruise ?? 13 + ((i * 37) % 7),
        v: 0,
        wheelR: local?.wheelR ?? 0.33,
        extra: local?.parade ? 7.2 : ({ bus: 3.2, cart: 0.8 }[local?.kind] ?? 0),
        kind: local?.kind ?? 'car',
      };
      c.v = c.cruise;
      Object.assign(c, {
        latRate: 0,
        yieldT: 0,
        hurtT: 0,
        stopIn: c.kind === 'auto' ? 6 + Math.random() * 25 : c.kind === 'cart' ? 1e9 : 15 + Math.random() * 90,
        pass: null,
        fare: false,
        park: null,
        outT: 0,
        hornT: 0,
        stuck: 0,
        round: 0,
        honked: false,
        braking: false,
        phase: Math.random(),
      });
      addIndicators(c, local?.dims ?? templates[i % templates.length].dims);
      cars.push(c);
      pose(c, true);
    }
    // cows: standing or lying at the edge of the road, and now and then wandering slowly across it
    if (INDIA)
      for (let k = 0; k < (URBAN ? 2 : 4); k++) {
        const built = makeCow(k + run),
          mesh = new THREE.Group();
        mesh.rotation.order = 'YXZ';
        mesh.add(built.car);
        scene.add(mesh);
        let u = ((k + 0.27) / (URBAN ? 2 : 4)) * N + 17;
        if (Math.abs(u - avoidIdx) < 60 || Math.abs(u - avoidIdx) > N - 60) u += 90;
        const side = k % 2 ? 1 : -1;
        const c = {
          mesh,
          built,
          u: u % N,
          dir: 1,
          lat: side * 3.9,
          cruise: 0,
          v: 0,
          wheelR: 1,
          extra: 0.6,
          kind: 'cow',
          latRate: 0,
          mode: k % 3 === 2 ? 'lie' : 'graze',
          t: 10 + k * 13,
          face: (k % 2 ? 0.3 : -0.4) + (k % 3) * 1.4,
          crossDir: 0,
          phase: k * 0.31,
          hornT: 0,
          hurtT: 0,
          blink: [],
          blinkMats: [],
        };
        cars.push(c);
        cowStep(c, 0, null, null, true);
      }
    setLights(lit, envLevel);
  }
  function stop() {
    on = false;
    run++;
    for (const c of cars) {
      scene.remove(c.mesh);
      disposeCar(c.mesh);
    }
    cars.length = 0;
    for (const w of walkers) {
      scene.remove(w.p.mesh);
      w.p.dispose();
    }
    walkers.length = 0;
  }
  function setLights(head, env) {
    lit = head;
    envLevel = env;
    for (const c of cars) c.built.lights.set({ head, power: 0, env, brake: c.braking });
  }

  // amber lamps at the corners: which 0 none, 1 right, -1 left, 2 both (hazards)
  function addIndicators(c, dims) {
    const mats = [0, 1].map(() => {
      const m = new THREE.SpriteMaterial({
        map: glowTexture(),
        color: '#ff9a1f',
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
        opacity: 0,
      });
      m.userData.own = true;
      return m;
    });
    c.blink = mats.map((m, k) => {
      const g = new THREE.Group();
      g.visible = false;
      for (const z of [dims.noseZ - 0.1, dims.tailZ + 0.05]) {
        const p = new THREE.Sprite(m);
        p.position.set((k ? 1 : -1) * dims.halfW * 0.86, Math.min(0.85, dims.top * 0.52), z);
        p.scale.setScalar(0.5);
        g.add(p);
      }
      c.built.car.add(g);
      return g;
    });
    c.blinkMats = mats;
  }
  const LAYBY = 3.75; // how far right a car pulls over, two wheels on the edge
  const straight = (u, dir, m, r = 160) => {
    for (let d = 0; d < m; d += 10)
      if (Math.abs(info.curv[Math.floor((((u + (dir * d) / ds) % N) + N) % N)]) > 1 / r) return false;
    return true;
  };
  // a point beside the road at u, lat metres to the side the traffic keeps to (for a car going dir)
  function kerb(u, dir, lat) {
    const a = Math.floor(((u % N) + N) % N),
      fx = info.fx[a] * dir,
      fz = info.fz[a] * dir,
      l = lat * SIDE;
    return { x: px[a] - fz * l, y: py[a], z: pz[a] + fx * l, fx, fz };
  }
  function addWalker(x, y, z, k) {
    const p = makeWalker(k);
    p.mesh.position.set(x, y + 0.1, z);
    scene.add(p.mesh);
    const w = { p, t: 0, mode: 'wait', to: null, life: 0 };
    walkers.push(w);
    return w;
  }
  function dropWalker(w) {
    const k = walkers.indexOf(w);
    if (k >= 0) walkers.splice(k, 1);
    scene.remove(w.p.mesh);
    w.p.dispose();
  }
  function moveWalkers(dt, s) {
    for (const w of [...walkers]) {
      w.t += dt;
      const m = w.p.mesh;
      if (w.to) {
        const dx = w.to.x - m.position.x,
          dz = w.to.z - m.position.z,
          d = Math.hypot(dx, dz),
          v = 1.3;
        if (d > 0.08) {
          const k = Math.min(1, (v * dt) / d);
          m.position.x += dx * k;
          m.position.z += dz * k;
          m.rotation.y = Math.atan2(dx, dz);
          w.p.walk(w.t, v);
        } else {
          w.p.walk(0, 0);
          if (w.then) {
            const f = w.then;
            w.then = null;
            f();
          }
        }
      } else if (w.mode === 'wait') {
        w.p.wave(w.t);
        if (w.face) m.rotation.y = Math.atan2(w.face.x - m.position.x, w.face.z - m.position.z);
      }
      if (
        w.mode === 'gone' ||
        (w.mode === 'leave' && (w.life += dt) > 14 && Math.hypot(m.position.x - s.x, m.position.z - s.z) > 60)
      )
        dropWalker(w);
    }
  }
  const along = (c, u) => {
    let d = (((u - c.u) % N) + N) % N;
    if (d > N / 2) d -= N;
    return d * ds * c.dir;
  }; // metres ahead of c, by road

  const dYouPre = (c, s) => Math.hypot(s.x - c.x, s.z - c.z);
  // A cow does as it likes: grazes, lies down, and wanders across the road at walking pace, but
  // only when nobody is close enough to be surprised by it.
  function cowStep(c, dt, s, out, snap = false) {
    c.t -= dt;
    const dYou = s ? dYouPre(c, s) : 999;
    if (c.mode === 'cross') {
      c.lat += c.crossDir * 0.5 * dt;
      if (c.lat * c.crossDir >= 3.9) {
        c.lat = 3.9 * c.crossDir;
        c.mode = 'graze';
        c.t = 30 + Math.random() * 40;
        c.face = c.crossDir * (Math.random() - 0.5) * 2 + (Math.random() < 0.5 ? Math.PI : 0);
      }
    } else if (c.t < 0) {
      const busy = cars.some((o) => o !== c && o.kind !== 'cow' && Math.abs(along(c, o.u)) < 45);
      if (dYou > 90 && !busy && Math.random() < 0.45) {
        c.mode = 'cross';
        c.crossDir = -Math.sign(c.lat) || 1;
      } else {
        c.mode = Math.random() < 0.35 ? 'lie' : 'graze';
        c.t = 25 + Math.random() * 45;
      }
    }
    const u = ((c.u % N) + N) % N,
      a = Math.floor(u) % N,
      fx = info.fx[a],
      fz = info.fz[a];
    c.fx = fx;
    c.fz = fz;
    c.x = px[a] - fz * c.lat;
    c.z = pz[a] + fx * c.lat;
    c.y = py[a];
    c.v = 0;
    const yaw = Math.atan2(fx, fz) + (c.mode === 'cross' ? (-c.crossDir * Math.PI) / 2 : c.face);
    setPose(c, c.x, c.y, c.z, 0, yaw, snap);
    if (snap) presentPose(c, 1);
    c.built.anim(dt, c.mode === 'cross' ? 0.5 : 0, c.mode === 'lie' ? 1 : 0);
    if (out && dYou < 8) {
      const hit = touchCars(car0, c);
      c.lat = Math.max(-4.3, Math.min(4.3, c.lat));
      out.impact = Math.max(out.impact, hit);
      if (hit > 3 && c.mode !== 'cross') c.mode = 'graze';
    }
  }
  let car0 = null;
  // One physics step. patrol: the patrol cars, while a chase is on.
  // Returns the hardest knock against your car (m/s), and how loudly someone is sounding the horn.
  function update(dt, car, patrol = null) {
    const out = { impact: 0, horn: 0 };
    const s = car.state;
    clock += dt;
    car0 = car;
    for (const c of cars) {
      if (c.kind === 'cow') {
        cowStep(c, dt, s, out);
        continue;
      }
      c.lat *= SIDE;
      c.latRate *= SIDE; // as if keeping right, until it is posed
      const i = Math.floor(((c.u % N) + N) % N);
      let target = Math.min(c.cruise, Math.sqrt(5 / Math.max(1e-4, Math.abs(info.curv[i]))));
      let lamp = 0;
      const ahead = (x, z) => {
        const dx = x - c.x,
          dz = z - c.z;
        const f = dx * c.fx + dz * c.fz - c.extra,
          side = Math.abs(dx * -c.fz + dz * c.fx);
        return side < 1.9 && f > 0 && f < 9 + c.v * 1.2 ? f : -1;
      };
      const you = ahead(s.x, s.z);
      let block = you;
      // the other cars, measured along the road: one stopped at the edge is passed with a little room,
      // anything in the way is followed or waited for
      let ease = LANE,
        bo = null;
      for (const o of cars) {
        if (o === c) continue;
        const f = along(c, o.u) - c.extra - o.extra;
        if (f <= 0 || f > 16 + c.v * 2) continue;
        const oLat = o.lat * o.dir * c.dir * SIDE;
        if (o.v < 3 && oLat > 3.1) ease = Math.min(ease, oLat - 2.35);
        if (c.pass && o === c.pass.o) continue; // the one being overtaken
        if (Math.abs(oLat - c.lat) < 1.85 && f < 9 + c.v * 1.2 && (block < 0 || f < block)) {
          block = f;
          bo = o;
        }
      }
      let want = ease;
      const blockedByYou = you > 0 && you <= block;
      if (c.kind === 'bike') want = Math.min(ease + 0.9, LAYBY - 0.25); // two wheels keep well to the side
      if (bo && bo.kind === 'cow' && block < 16 && !c.honked) {
        c.honked = true;
        c.hornT = 0.45;
      }
      // stuck behind something slow (a bullock cart, a bus on a hill): overtake when the road ahead is
      // straight and nothing is coming the other way
      if (
        !c.pass &&
        bo &&
        c.kind !== 'cart' &&
        bo.dir === c.dir &&
        bo.v < c.cruise - 3 &&
        block < 20 &&
        !c.park &&
        !(c.yieldT > 0) &&
        !(c.hurtT > 0) &&
        (bo.v < 4 ? straight(c.u, c.dir, c.slowT > 20 ? 80 : 110, c.slowT > 20 ? 45 : 70) : straight(c.u, c.dir, 170))
      ) {
        const youAhead = along(c, s.idx);
        const reach = bo.v < 4 ? (c.slowT > 20 ? 120 : 160) : 230;
        const clear =
          !cars.some(
            (o) =>
              o !== c &&
              o.dir !== c.dir &&
              !(o.kind === 'cow' && o.mode !== 'cross') &&
              along(c, o.u) > -5 &&
              along(c, o.u) < reach,
          ) && !(youAhead > -10 && youAhead < reach + 10 && dYouPre(c, s) < reach + 20);
        if (clear) c.pass = { o: bo, t: 16 };
      }
      c.slowT = bo && bo.v < 4 && block < 20 ? (c.slowT || 0) + dt : 0; // how long it has been stuck behind something slow
      if (c.pass) {
        const P = c.pass,
          behind = along(c, P.o.u);
        P.t -= dt;
        const oncoming = cars.some(
          (o) =>
            o !== c &&
            o.dir !== c.dir &&
            !(o.kind === 'cow' && o.mode !== 'cross') &&
            along(c, o.u) > 0 &&
            along(c, o.u) < 70,
        );
        if (behind < -(7 + P.o.extra + c.extra) || P.t < 0 || !cars.includes(P.o) || (oncoming && behind > 4))
          c.pass = null;
        else {
          want = -LANE + 0.25;
          if (c.lat > 0.6 && behind - c.extra - P.o.extra < 9) target = Math.min(target, P.o.v + 2.5);
          else target = Math.min(target, c.cruise + 2);
          lamp = c.lat > 0.6 ? -1 : 0;
        }
      }
      const dYou = dYouPre(c, s);

      // a siren coming: indicate, pull over to the edge and wait until it has gone by
      if (patrol) {
        for (const p of patrol) {
          const d = along(c, p.u),
            f = ahead(p.x, p.z);
          if (Math.abs(p.lat * p.dir - c.lat * SIDE * c.dir) < 2 && f > 0 && (block < 0 || f < block)) block = f;
          if (d > -150 && d < 110) c.yieldT = 2.5;
        }
      }
      if (c.yieldT > 0) {
        c.yieldT -= dt;
        want = LAYBY;
        lamp = 1;
        target = c.lat > LAYBY - 0.35 ? 0 : Math.min(target, 9);
      } else if (c.hurtT > 0) {
        c.hurtT -= dt;
        target = 0;
        lamp = 2;
      } // someone has driven into it: hazard lights
      else {
        // stopping at the roadside for a little while
        c.stopIn -= dt;
        const fare = c.kind === 'auto';
        if (!c.park && !c.pass && c.stopIn < 0 && c.v > (fare ? 6 : 8) && straight(c.u, c.dir, 90)) {
          c.park = { t: fare ? 1.2 : 5 + Math.random() * 8, out: 0 };
          if (fare) {
            // an auto stops for someone waving at the kerb ahead, or to let its passenger off
            const P = c.park;
            P.u = c.u + (c.dir * 45) / ds;
            if (!c.fare) {
              const k = kerb(P.u, c.dir, LAYBY + 1.9);
              P.who = addWalker(k.x, k.y, k.z, Math.floor(c.phase * 97) + run);
              const r = kerb(P.u, c.dir, 0);
              P.who.face = { x: r.x, z: r.z };
            }
          }
        }
        if (c.park) {
          const P = c.park;
          want = LAYBY;
          const toStop = P.u === undefined ? 0 : along(c, P.u);
          if (P.u !== undefined && !P.there)
            target = Math.min(target, Math.sqrt(2 * 2.2 * Math.max(0, toStop - 0.6)) + 0.4);
          if ((c.lat < LAYBY - 0.3 || toStop > 1.2) && !P.there) {
            lamp = 1;
            target = Math.min(target, 8);
            if (P.u !== undefined && toStop < -6) P.u = c.u;
          } else if (P.u !== undefined && !P.met) {
            // stopped beside the person: they get in, or the passenger gets out
            P.there = true;
            target = 0;
            lamp = 0;
            if (c.v < 0.4) {
              P.met = true;
              const k = kerb(c.u, c.dir, LAYBY + 0.95);
              if (c.fare) {
                // the passenger climbs out and walks off along the footpath
                c.fare = false;
                c.built.rider.visible = false;
                const w = addWalker(k.x, k.y, k.z, Math.floor(c.phase * 53) + run);
                w.mode = 'leave';
                const away = kerb(c.u, c.dir, LAYBY + 2.2);
                w.to = { x: away.x, z: away.z };
                w.then = () => {
                  const far = kerb(c.u - c.dir * (40 / ds), c.dir, LAYBY + 2.2);
                  w.to = { x: far.x, z: far.z };
                };
                P.t = 1.6;
              } else if (P.who) {
                const w = P.who;
                w.mode = 'board';
                w.to = { x: k.x, z: k.z };
                w.then = () => {
                  w.mode = 'gone';
                  c.fare = true;
                  c.built.rider.visible = true;
                  P.t = Math.min(P.t, 0.8);
                };
                P.t = 99;
              } else P.t = 1;
            }
          } else if (P.t > 0) {
            P.there = true;
            P.t -= dt;
            target = 0;
            lamp = c.v > 0.5 ? 1 : 0;
          } else {
            // looks back, indicates, and pulls out when it is clear
            lamp = -1;
            target = 0;
            P.out += dt;
            const coming = (u, v) => {
              const d = along(c, u);
              return d < 4 && d > -(25 + v * 3);
            };
            const busy =
              (dYou < 90 && coming(s.idx, Math.abs(s.speed))) ||
              cars.some((o) => o !== c && o.dir === c.dir && o.v > 1 && coming(o.u, o.v));
            if (P.out > 1.6 && !busy) {
              if (P.who && P.who.mode === 'wait') {
                P.who.mode = 'leave';
                P.who.to = null;
              }
              c.park = null;
              c.stopIn = fare ? 25 + Math.random() * 40 : 40 + Math.random() * 80;
              c.outT = 2;
            }
          }
        }
        if (c.outT > 0) {
          c.outT -= dt;
          lamp = -1;
        }
      }
      // you, coming the other way in its lane: brake, swerve to the edge, horn
      const closing = -(s.vx * c.fx + s.vz * c.fz),
        fx2 = (s.x - c.x) * c.fx + (s.z - c.z) * c.fz;
      if (closing > 4 && fx2 > 0 && fx2 < (closing + c.v) * 2 && fx2 < 110) {
        const side = (s.x - c.x) * -c.fz + (s.z - c.z) * c.fx;
        if (Math.abs(side) < 2) {
          want = LAYBY;
          target = Math.min(target, 5);
          c.hornT = c.hornT > 0 ? c.hornT : 0.9;
        }
      }
      // stuck behind something that does not move: sound the horn, then go round it when nothing is coming
      if (block > 0 && block < 12 && c.v < 1 && !c.park && !(c.yieldT > 0) && !(c.hurtT > 0)) {
        c.stuck += dt;
        if (c.stuck > 2 && you > 0 && !c.honked) {
          c.honked = true;
          c.hornT = 0.7;
        }
        if (c.stuck > 4.5 && blockedByYou && !(c.round > 0)) {
          const clear = !cars.some((o) => o !== c && o.dir !== c.dir && along(c, o.u) > 0 && along(c, o.u) < 130);
          if (clear) {
            c.round = 11;
            c.back = true;
            c.stuck = 2.5;
          }
        }
      } else if (c.round <= 0) {
        c.stuck = Math.max(0, c.stuck - dt);
        if (!c.stuck) c.honked = false;
      }
      if (c.round > 0) {
        // backs up for room first, then pulls out round it
        c.round -= dt;
        lamp = -1;
        const tail = cars.some((o) => o !== c && along(c, o.u) < 0 && along(c, o.u) > -8);
        if (c.back && (block < 0 || block > 11.5 || tail)) c.back = false;
        want = c.back ? c.lat : -1.7;
        target = Math.min(target, 6);
        if (!c.back && block > 4.4) block = Math.max(block, 10.5);
        if (block < 0 && c.lat < -1) c.round = Math.min(c.round, 1.2);
      } else c.back = false;

      // hopelessly blocked, and nobody is looking: it carries on somewhere else on the loop
      if (c.stuck > 20 && dYou > 160) {
        const u = (c.u + N * 0.37) % N;
        if (
          Math.hypot(px[Math.floor(u)] - s.x, pz[Math.floor(u)] - s.z) > 160 &&
          !cars.some((o) => o !== c && Math.abs(along(o, u)) < 25)
        ) {
          c.u = u;
          c.stuck = 0;
          c.round = 0;
          c.lat = LANE * SIDE;
          c.latRate = 0;
          c.v = 8;
          pose(c, true);
          continue;
        }
      }
      // a level crossing closed ahead: stop at the line until the barriers go up
      for (const g of gates) {
        if (!g.closed) continue;
        for (const st of g.stops) {
          if (st.dir !== c.dir) continue;
          const d = along(c, st.u);
          // brakes gently to stop at the line (a car that ran a little over it still waits)
          if (d > -6 && d < 110) {
            target = Math.min(target, Math.sqrt(2 * 2.6 * Math.max(0, d - 0.5)));
            lamp = lamp || 0;
          }
        }
      }
      for (const h of humps) {
        const d = along(c, h.i);
        if (d > -2 && d < 30) target = Math.min(target, c.kind === 'cart' ? target : 3.5 + Math.max(0, d - 4) * 0.35);
      } // slows right down for a speed hump
      if (block > 0) target = Math.min(target, Math.max(0, (block - 7) * 1.2));
      if (c.back) target = -1.8;
      const acc = Math.max(-8, Math.min(2.5, (target - c.v) / dt));
      c.v = Math.max(c.back ? -1.8 : Math.min(0, c.v), c.v + acc * dt);
      const braking = !c.back && (acc < -0.9 || c.v < 0.3);
      if (braking !== c.braking) {
        c.brakeT = (c.brakeT || 0) + dt;
        if (c.brakeT > 0.08) {
          c.braking = braking;
          c.brakeT = 0;
          c.built.lights.set({ head: lit, power: 0, env: envLevel, brake: braking });
        }
      } else c.brakeT = 0;
      const rate = Math.max(-1.7, Math.min(1.7, (want - c.lat) * 1.5)) * Math.min(1, c.v / 4);
      c.latRate += Math.max(-4 * dt, Math.min(4 * dt, rate - c.latRate));
      c.lat += c.latRate * dt;
      if (Math.abs(c.lat) > 4.3) c.lat = Math.sign(c.lat) * 4.3;
      c.u += (c.dir * c.v * dt) / ds;
      c.lat *= SIDE;
      c.latRate *= SIDE;
      pose(c);
      const lit2 = (clock * 1.5 + c.phase) % 1 < 0.55;
      c.lamp = lamp;
      for (const k of [0, 1]) {
        const on2 = lit2 && (lamp === 2 || lamp === (k ? -1 : 1));
        c.blink[k].visible = on2;
        c.blinkMats[k].opacity = on2 ? 0.95 : 0;
      }
      for (const w of c.built.wheels) w.rotation.x += (c.v / c.wheelR) * dt;
      c.built.anim?.(dt, c.v);
      if (c.kind === 'cart') c.hornT = 0; // a bullock cart has no horn
      if (c.hornT > 0) {
        if (!c.horning) {
          c.horning = true;
          out.horn = Math.max(out.horn, Math.max(0, 1 - dYou / 120));
        }
        c.hornT -= dt;
      } else c.horning = false;
      if (dYou < 11 + c.extra * 2) {
        // a bus is long: it is touched at its front, middle and back
        let hit = 0;
        if (c.extra)
          for (const o of [-c.extra - 1, 0, c.extra + 1]) {
            const p = { x: c.x + c.fx * o, z: c.z + c.fz * o, fx: c.fx, fz: c.fz, lat: c.lat, v: c.v };
            hit = Math.max(hit, touchCars(car, p));
            c.lat += (p.lat - c.lat) * 0.3;
            c.v = Math.min(c.v, p.v);
          }
        else hit = touchCars(car, c);
        out.impact = Math.max(out.impact, hit);
        if (hit > 3) c.hurtT = 5;
      }
    }
    moveWalkers(dt, s);
    return out;
  }

  return {
    get walkers() {
      return walkers;
    },
    setGates(g) {
      gates = g || [];
    },
    setBumps(b) {
      humps = b || [];
    },
    setParade(on) {
      parade = !!on;
    },
    start,
    stop,
    update,
    setLights,
    present(a) {
      for (const c of cars) presentPose(c, a);
    },
    get cars() {
      return cars;
    },
    get active() {
      return on;
    },
  };
}
