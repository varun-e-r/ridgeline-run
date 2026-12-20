// Free drive: ordinary cars going both ways, each keeping to the right of its own direction.
import * as THREE from 'three';
import { buildFromTemplate, disposeCar } from './carModel.js';
import { loadTraffic } from './carAssets.js';
import { ROAD_LIFT } from './car.js';
import { touchCars, setPose, presentPose } from './race.js';

const LANE = 2.25; // metres right of the centre line, in the car's own direction of travel

export function createTraffic(scene, track, info, envMap) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const cars = [];
  let on = false, lit = false, envLevel = 1, run = 0;

  const slope = (i) => (py[(i + 1) % N] - py[(i - 1 + N) % N]) / (2 * ds);
  function pose(c, snap) {
    const u = ((c.u % N) + N) % N;
    const a = Math.floor(u) % N, b = (a + 1) % N, t = u - Math.floor(u);
    const fx = (info.fx[a] + (info.fx[b] - info.fx[a]) * t) * c.dir, fz = (info.fz[a] + (info.fz[b] - info.fz[a]) * t) * c.dir;
    c.fx = fx; c.fz = fz;
    c.x = px[a] + (px[b] - px[a]) * t - fz * c.lat;
    c.z = pz[a] + (pz[b] - pz[a]) * t + fx * c.lat;
    c.y = py[a] + (py[b] - py[a]) * t;
    setPose(c, c.x, c.y + ROAD_LIFT, c.z, -Math.atan(slope(a) + (slope(b) - slope(a)) * t) * c.dir, Math.atan2(fx, fz), snap);
    if (snap) presentPose(c, 1);
  }

  async function start(count = 12, avoidIdx = 0) {
    stop();
    on = true;
    const mine = ++run;                       // a later start or stop cancels this one
    const templates = await loadTraffic(envMap);
    if (mine !== run) return;
    if (!templates.length) { on = false; return; }
    for (let i = 0; i < count; i++) {
      const built = buildFromTemplate(templates[i % templates.length]);
      const mesh = new THREE.Group();
      mesh.rotation.order = 'YXZ';
      mesh.add(built.car);
      scene.add(mesh);
      // spread round the loop, but not on top of the start line
      let u = ((i + 0.5) / count) * N;
      if (Math.abs(u - avoidIdx) < 40 || Math.abs(u - avoidIdx) > N - 40) u += 80;
      const c = { mesh, built, u, dir: i % 2 ? -1 : 1, lat: LANE, cruise: 13 + (i * 37 % 7), v: 0, wheelR: 0.33 };
      c.v = c.cruise;
      cars.push(c);
      pose(c, true);
    }
    setLights(lit, envLevel);
  }
  function stop() {
    on = false; run++;
    for (const c of cars) { scene.remove(c.mesh); disposeCar(c.mesh); }
    cars.length = 0;
  }
  function setLights(head, env) {
    lit = head; envLevel = env;
    for (const c of cars) c.built.lights.set({ head, power: 0, env });
  }

  // One physics step. Returns the hardest knock against your car (m/s).
  function update(dt, car) {
    let impact = 0;
    const s = car.state;
    for (const c of cars) {
      // slow for bends, and stop rather than drive into you or the car in front
      const i = Math.floor(((c.u % N) + N) % N);
      let target = Math.min(c.cruise, Math.sqrt(5 / Math.max(1e-4, Math.abs(info.curv[i]))));
      const ahead = (x, z) => { const dx = x - c.x, dz = z - c.z; const f = dx * c.fx + dz * c.fz, side = Math.abs(dx * -c.fz + dz * c.fx); return side < 1.9 && f > 0 && f < 9 + c.v * 1.2 ? f : -1; };
      let block = ahead(s.x, s.z);
      for (const o of cars) if (o !== c && o.dir === c.dir) { const f = ahead(o.x, o.z); if (f > 0 && (block < 0 || f < block)) block = f; }
      if (block > 0) target = Math.min(target, Math.max(0, (block - 7) * 1.2));
      c.v += Math.max(-8 * dt, Math.min(2.5 * dt, target - c.v));
      c.lat += (LANE - c.lat) * Math.min(1, dt * 1.5);   // drift back into lane after a nudge
      c.u += (c.dir * c.v * dt) / ds;
      pose(c);
      for (const w of c.built.wheels) w.rotation.x += (c.v / c.wheelR) * dt;
      if (Math.abs(c.x - s.x) < 8 && Math.abs(c.z - s.z) < 8) impact = Math.max(impact, touchCars(car, c));
    }
    return impact;
  }

  return { start, stop, update, setLights, present(a) { for (const c of cars) presentPose(c, a); }, get cars() { return cars; }, get active() { return on; } };
}
