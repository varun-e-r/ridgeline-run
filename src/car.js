// The car's hand-written driving physics. The 3D model itself is built in carModel.js.
import * as THREE from 'three';
import { ROAD_HALF } from './track.js';
import { buildCarModel, CARS } from './carModel.js';
import { RAIL_OFFSET } from './scenery.js';

// The tarmac is drawn a few centimetres above the ground the physics uses; lift the car to match.
export const ROAD_LIFT = 0.045;

const TRACK_W = 1.6;
// Speed at which each gear runs out, as a share of the car's top speed.
const GEAR_SHARE = [0, 0.24, 0.41, 0.59, 0.78, 1.04];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createCar(track, envMap, startIndex = 0, colliders = null) {
  const mesh = new THREE.Group(); // holder that moves; the visible model sits inside it
  mesh.rotation.order = 'YXZ';
  let wheels = [], pivots = [], lights = null, model = null;
  let spec = CARS[0];
  let H = spec.handling;          // engine, vmax, grip, brake, lock, wheelbase
  let gearTop = [];

  // Swap to another car from the garage. Position and speed are kept.
  function setCar(index) {
    index = ((index % CARS.length) + CARS.length) % CARS.length;
    spec = CARS[index];
    H = spec.handling;
    gearTop = GEAR_SHARE.map((g) => g * H.vmax);
    if (model) {
      mesh.remove(model);
      model.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isLight) o.dispose(); });
    }
    const built = buildCarModel(envMap, spec, api?.paint ?? 0);
    model = built.car;
    model.rotation.set(0, 0, 0);
    wheels = built.wheels; pivots = built.pivots; lights = built.lights;
    api.noseZ = built.noseZ; api.tailZ = built.tailZ;
    mesh.add(model);
    api.index = index;
    api.spec = spec;
    sync(0); // so the new car's lights match the current settings straight away
    return spec;
  }
  const n = {};
  const prev = {}, view = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  const s = {
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0,
    vx: 0, vz: 0, speed: 0, steer: 0, idx: 0,
    rpm: 900, gear: 1, offRoad: false, slip: 0,
    lat: 0,      // metres to the right of the road centre line
    impact: 0,   // how hard the car hit something this step (m/s), 0 if nothing
  };

  // i: road sample; side: metres to the right of the centre line (used for the starting grid)
  function placeOnRoad(i, side = 0) {
    const { N, px, pz } = track;
    i = ((i % N) + N) % N;
    const b = (i + 1) % N;
    s.yaw = Math.atan2(px[b] - px[i], pz[b] - pz[i]);
    s.x = px[i] - Math.cos(s.yaw) * side; s.z = pz[i] + Math.sin(s.yaw) * side;
    s.vx = s.vz = 0; s.speed = 0; s.steer = 0; s.idx = i;
    s.pitch = s.roll = 0; s.lat = 0; s.impact = 0;
    s.y = track.groundHeight(s.x, s.z);
    Object.assign(prev, s);
    sync(0);
  }

  // Put the car back on the nearest bit of road, facing the right way.
  function reset() {
    track.nearestExact(s.x, s.z, n);
    placeOnRoad(n.i);
  }

  // One physics step. inp = { throttle 0..1, brake 0..1, steer -1..1 (right is +), handbrake bool }
  function step(dt, inp) {
    prev.x = s.x; prev.y = s.y; prev.z = s.z; prev.yaw = s.yaw; prev.pitch = s.pitch; prev.roll = s.roll;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); // forward
    const rx = -fz, rz = fx;                          // right
    let vf = s.vx * fx + s.vz * fz;                   // forward speed
    let vl = s.vx * rx + s.vz * rz;                   // sideways speed

    track.nearest(s.x, s.z, s.idx, n);
    if (n.d > 40) track.nearestExact(s.x, s.z, n);
    s.idx = n.i;
    const off = Math.abs(n.lat) > ROAD_HALF + 0.4;
    s.offRoad = off;

    // Steering: less lock at speed, and the wheel turns smoothly rather than instantly.
    // The lock is also capped by what the tyres can hold, so tapping a key at speed
    // gives a firm turn rather than an instant slide.
    const hurt = api.damage, grip = H.grip * api.mods.grip;
    const gripSteer = Math.atan((H.wheelbase * grip * 1.15) / Math.max(1, vf * vf));
    const maxSteer = Math.min(H.lock / (1 + Math.abs(vf) / 14), gripSteer);
    // a badly damaged car pulls to one side
    const pull = hurt > 0.5 ? (hurt - 0.5) * 0.25 * Math.min(1, Math.abs(vf) / 15) : 0;
    s.steer += ((inp.steer + pull) * maxSteer - s.steer) * (1 - Math.exp(-10 * dt));

    // Forward forces.
    let a = 0;
    // damage costs power and top speed
    if (inp.throttle > 0) a += inp.throttle * H.engine * api.mods.power * (1 - 0.4 * hurt) * (1 - Math.max(0, vf) / (H.vmax * (1 - 0.3 * hurt)));
    if (inp.brake > 0) {
      if (vf > 0.5) a -= inp.brake * H.brake;                              // braking
      else a -= inp.brake * 5 * (1 - Math.min(1, -vf / 9));           // reversing
    }
    a -= 0.0011 * vf * Math.abs(vf);                                  // air drag
    if (Math.abs(vf) > 0.2) a -= 0.25 * Math.sign(vf);                // rolling resistance
    if (off) a -= vf * 0.9;                                           // grass slows you down
    a -= 9.81 * Math.sin(s.pitch);                                    // hills
    if (inp.handbrake) a -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 7);
    vf += a * dt;
    // Hill hold: with no pedals pressed, a nearly stopped car stays put instead of rolling away.
    if (inp.throttle === 0 && inp.brake === 0 && Math.abs(vf) < 0.5) vf = 0;

    // Tyre grip pulls sideways motion back to zero, but only up to a limit.
    // Go into a corner too fast and the car slides wide.
    const gripLimit = (inp.handbrake ? 5 : grip) * (off ? 0.55 : 1);
    const want = -vl * (1 - Math.exp(-(inp.handbrake ? 3 : 12) * dt));
    const dvl = clamp(want, -gripLimit * dt, gripLimit * dt);
    s.slip = Math.abs(want) > gripLimit * dt ? Math.min(1, Math.abs(vl) / 6) : 0;
    vl += dvl;

    s.vx = fx * vf + rx * vl;
    s.vz = fz * vf + rz * vl;
    // Positive steer = right = yaw decreasing (see the forward vector above).
    s.yaw -= (vf / H.wheelbase) * Math.tan(s.steer) * dt;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    collide(n.lat);
    if (s.impact > 3) api.damage = Math.min(1, api.damage + (s.impact - 3) * 0.012); // hard knocks hurt the car
    s.speed = s.vx * fx + s.vz * fz;

    // Sit on the ground: height from the centre, tilt from four points around the car.
    // Uses the same global lookup as the terrain mesh, so the car and the ground always agree,
    // even off-road inside a hairpin where two arms of the road are close.
    const g = (dx, dz) => track.groundHeight(s.x + dx, s.z + dz);
    const hw = H.wheelbase / 2, ht = TRACK_W / 2;
    s.y = g(0, 0);
    const pitch = Math.atan2(g(fx * hw, fz * hw) - g(-fx * hw, -fz * hw), H.wheelbase);
    const roll = Math.atan2(g(rx * ht, rz * ht) - g(-rx * ht, -rz * ht), TRACK_W);
    const k = 1 - Math.exp(-12 * dt);
    s.pitch += (pitch - s.pitch) * k;
    s.roll += (roll - s.roll) * k;

    // Fake gearbox for the HUD and the engine note.
    const sp = Math.abs(vf);
    let gear = 1;
    while (gear < 5 && sp > gearTop[gear]) gear++;
    const lo = gearTop[gear - 1] * 0.55;
    s.gear = vf < -0.5 ? -1 : gear;
    s.rpm = 900 + 6100 * clamp((sp - lo) / (gearTop[gear] - lo), 0, 1);

    sync(dt, inp);
  }

  // Solid things: guardrails, tree trunks, rocks, houses, gantry legs.
  // The car is treated as two circles, one over each axle.
  const CAR_R = 0.92;
  const n2 = {};
  function bounce(nx, nz, depth) {
    // (nx, nz) points from the obstacle to the car
    s.x += nx * depth; s.z += nz * depth;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) {
      s.vx -= nx * vn * 1.15; s.vz -= nz * vn * 1.15;   // stop moving into it, with a small bounce
      s.vx *= 0.985; s.vz *= 0.985;                      // scraping friction
      s.impact = Math.max(s.impact, -vn);
    }
  }
  function collide(prevLat) {
    s.impact = 0;
    if (!colliders) return;
    // Guardrail: only stops a car that is crossing it from the road side, so a car
    // that is already behind a rail is never yanked through it.
    track.nearest(s.x, s.z, s.idx, n2);
    const lim = RAIL_OFFSET - CAR_R;
    const side = n2.lat > 0 ? 2 : 1;
    if (n2.i >= 0 && (colliders.railSide[n2.i] & side) && Math.abs(prevLat) < lim + 0.05 && Math.abs(n2.lat) > lim) {
      const sg = Math.sign(n2.lat);
      bounce(n2.fz * sg, -n2.fx * sg, Math.abs(n2.lat) - lim); // push back towards the road
      s.lat = sg * lim;
      // nose swings along the rail
      const along = Math.atan2(n2.fx, n2.fz);
      let d = along - s.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > Math.PI / 2) d = Math.atan2(Math.sin(d + Math.PI), Math.cos(d + Math.PI));
      s.yaw += d * 0.12;
    } else {
      s.lat = n2.lat;
    }
    const half = H.wheelbase / 2;
    for (const e of [half, -half]) {
      const cx = s.x + Math.sin(s.yaw) * e, cz = s.z + Math.cos(s.yaw) * e;
      colliders.near(cx, cz, (ox, oz, r) => {
        const dx = cx - ox, dz = cz - oz, d = Math.hypot(dx, dz), min = r + CAR_R;
        if (d < min && d > 1e-4) bounce(dx / d, dz / d, min - d);
      });
    }
  }

  // Copy the physics state onto the 3D model.
  // Draw the car part-way between the last two physics steps (k = 0..1), so it moves smoothly
  // on any screen refresh rate. Everything that follows the car on screen reads `view`.
  function present(k = 1) {
    if (Math.hypot(s.x - prev.x, s.z - prev.z) > 3) k = 1; // teleported (reset): do not slide there
    const mix = (a, b) => a + (b - a) * k;
    let dy = s.yaw - prev.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    view.x = mix(prev.x, s.x); view.y = mix(prev.y, s.y); view.z = mix(prev.z, s.z);
    view.yaw = prev.yaw + dy * k; view.pitch = mix(prev.pitch, s.pitch); view.roll = mix(prev.roll, s.roll);
    mesh.position.set(view.x, view.y + ROAD_LIFT, view.z);
    // small body lean in corners, on top of the ground tilt
    const lean = clamp(s.steer * s.speed * 0.012, -0.06, 0.06);
    mesh.rotation.set(-view.pitch, view.yaw, -view.roll - lean); // body rolls to the outside of the corner
  }
  function sync(dt, inp) {
    present(1);
    for (const p of pivots) p.rotation.y = -s.steer;
    for (const w of wheels) w.rotation.x += (s.speed / spec.wheelR) * dt;
    lights.set({
      head: api.headlights, power: api.beamPower, env: api.envLevel,
      brake: !!inp && (inp.brake > 0 && s.speed > 0.5 || inp.handbrake),
      reverse: s.speed < -0.3,
    });
  }

  const api = { paint: 0, setPaint(p) { api.paint = p; setCar(api.index); }, damage: 0, mods: { power: 1, grip: 1 }, mesh, state: s, view, present, step, reset, placeOnRoad, setCar, index: 0, spec, headlights: false, beamPower: 300, envLevel: 1 };
  setCar(startIndex);
  placeOnRoad(track.N - 14); // just before the start line
  return api;
}
