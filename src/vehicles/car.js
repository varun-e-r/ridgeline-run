// The car's hand-written driving physics. The 3D model itself is built in carModel.js.
import * as THREE from 'three';
import { ROAD_HALF, WATER_Y } from '../track/track.js';
import { buildCarModel, disposeCar, splitBody, glowTexture, CARS } from './carModel.js';
import { RAIL_OFFSET } from '../world/scenery.js';
import { buildDriver } from '../people/people.js';
import { cutGeometry } from './wreck.js';

// The tarmac is drawn a few centimetres above the ground the physics uses; lift the car to match.
export const ROAD_LIFT = 0.045;

const TRACK_W = 1.6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ----- Engine and gearbox -----
// Speed at which each of the six gears reaches the red line, as a share of the car's top speed.
const GEAR_SHARE = [0, 0.26, 0.41, 0.57, 0.73, 0.89, 1.06];
export const GEARS = 6,
  REDLINE = 7200,
  IDLE = 900;
// How hard the engine pulls across its rev range (r = revs / red line): weak low down, best near 2/3.
const torque = (r) => clamp(0.5 + 1.45 * r - 1.1 * r * r, 0, 1);
const DRAG = 0.0011,
  ROLL = 0.25;
// Works out a car's pull in every gear from its top speed, so the top gear just reaches that speed.
// gearing: 1 = standard; below 1 = shorter gears (quicker off the line, lower top speed).
export function powertrain(H, gearing = 1) {
  const tops = GEAR_SHARE.map((g) => g * H.vmax * gearing);
  const c = ((DRAG * H.vmax * H.vmax + ROLL) * GEAR_SHARE[GEARS]) / (H.engine * torque(1 / GEAR_SHARE[GEARS]));
  const thrust = (g, v) =>
    v >= tops[g] ? 0 : ((H.engine * c) / (GEAR_SHARE[g] * gearing)) * torque(Math.max(0.14, v / tops[g]));
  // the best the car can do at this speed in any gear, limited by what the rear tyres can put down
  const best = (v, grip = H.grip) => {
    let b = 0;
    for (let g = 1; g <= GEARS; g++) b = Math.max(b, thrust(g, v));
    return Math.min(b, grip * 0.82);
  };
  return { tops, thrust, best };
}
// Setup choices. Each list is [first option, standard, last option].
const GEARING = [0.9, 1, 1.09]; // short, standard, long
const SPRING = [1.45, 1, 0.62]; // soft, normal, stiff: how far the body moves
const TURN_IN = [8, 10, 13]; // soft, normal, stiff: how quickly the car answers the wheel
const BIAS = [0.16, 0.08, 0.0]; // brakes to the front, even, to the rear: front grip lost under braking
// Small ripples in the road surface, in metres before scaling.
const rough = (x, z) => Math.sin(x * 1.9 + z * 0.7) + Math.sin(x * 0.53 - z * 2.1) + Math.sin((x + z) * 3.7) * 0.5;

export function createCar(track, envMap, startIndex = 0, colliders = null) {
  const mesh = new THREE.Group(); // holder that moves; the visible model sits inside it
  mesh.rotation.order = 'YXZ';
  let wheels = [],
    axles = [], // what each wheel hangs on, and how high it sits on a flat road
    pivots = [],
    lights = null,
    model = null,
    bodyG = null;
  let spec = CARS[0];
  let H = spec.handling; // engine, vmax, grip, brake, lock, wheelbase
  let PT = powertrain(H);
  let paintMats = [],
    heatGlow = [],
    shownDirt = -1,
    cockpit = null,
    steerWheel = null,
    driver = null,
    wheelParts = [],
    wheelAt = null,
    firstPerson = false;
  const _wq = new THREE.Quaternion(),
    _wv = new THREE.Vector3();
  // Turns the steering wheel, and the driver's hands with it. steer: the road wheels' angle.
  function turnWheel(steer) {
    const turn = (steer / H.lock) * 2.6; // the wheel in your hands turns further than the road wheels
    if (steerWheel) steerWheel.rotation.z = turn;
    for (const w of wheelParts) {
      _wq.setFromAxisAngle(w.axis, turn);
      w.o.position.copy(_wv.copy(w.pos).sub(w.pivot).applyQuaternion(_wq).add(w.pivot));
      w.o.quaternion.copy(_wq).multiply(w.quat);
    }
    driver?.userData.update(turn, firstPerson);
  }
  const DIRT = new THREE.Color(0.36, 0.29, 0.21);
  let gear = 1,
    shiftT = 0; // forward gear in use, and seconds left of the current gear change
  // The body rides on springs above the wheels: lean in corners, dive under braking, squat under power.
  const B = { roll: 0, pitch: 0, heave: 0, vr: 0, vp: 0, vh: 0 },
    B0 = { roll: 0, pitch: 0, heave: 0 };

  // Swap to another car from the garage. Position and speed are kept.
  function setCar(index) {
    index = ((index % CARS.length) + CARS.length) % CARS.length;
    spec = CARS[index];
    H = spec.handling;
    PT = powertrain(H, GEARING[api?.setup.gearing ?? 1]);
    if (model) {
      repairBody();
      mesh.remove(model);
      disposeCar(model);
    }
    const built = buildCarModel(envMap, spec, api?.paint ?? 0, true, api?.looks);
    shownDirt = -1; // the new paint is clean: put the dirt back on it
    model = built.car;
    model.rotation.set(0, 0, 0);
    wheels = built.wheels;
    pivots = built.pivots;
    axles = wheels.map((w) => ({ hub: w.parent, y: w.parent.position.y }));
    lights = built.lights;
    bodyG = splitBody(built);
    paintMats = built.paintMats || [];
    // a dull red glow inside each front wheel that shows when the brakes are hot
    heatGlow = [];
    for (const pv of pivots) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture(),
          color: '#ff5a1c',
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: 0,
        }),
      );
      sp.scale.setScalar(spec.wheelR * 1.25);
      pv.getWorldPosition(sp.position);
      model.worldToLocal(sp.position);
      model.add(sp);
      heatGlow.push(sp);
    }
    shownDirt = -1;
    // the driver, once the people models have loaded
    // A plain dashboard and a steering wheel for the driver's view, for cars whose model has no cabin.
    cockpit = null;
    steerWheel = null;
    if (spec.seat && index === 1) {
      // the other two models have their own cabins
      const [sx, sy, sz] = spec.seat;
      cockpit = new THREE.Group();
      const dark = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.85 });
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 0.5), dark);
      dash.position.set(0, sy - 0.3, sz + 0.78);
      dash.rotation.x = -0.25;
      const hood = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.22, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2),
        dark,
      );
      hood.position.set(sx, sy - 0.25, sz + 0.68);
      hood.scale.setScalar(0.75);
      const face = new THREE.MeshStandardMaterial({
        color: '#0a0b0c',
        emissive: '#c97a2a',
        emissiveIntensity: 0.22,
        roughness: 0.5,
      });
      for (const dx of [-0.085, 0.085]) {
        const d = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), face);
        d.position.set(sx + dx * 0.7, sy - 0.2, sz + 0.62);
        d.rotation.y = Math.PI;
        cockpit.add(d);
      }
      steerWheel = new THREE.Group();
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.17, 0.018, 10, 36),
        new THREE.MeshStandardMaterial({ color: '#1c1d20', roughness: 0.6 }),
      );
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.035, 0.015), dark),
        spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.015), dark);
      spoke2.position.y = -0.085;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 20).rotateX(Math.PI / 2), dark);
      steerWheel.add(rim, spoke, spoke2, hub);
      const column = new THREE.Group();
      column.position.set(sx, sy - 0.31, sz + 0.54);
      column.rotation.x = 0.35;
      column.add(steerWheel);
      cockpit.add(dash, hood, column);
      cockpit.visible = false;
      bodyG.add(cockpit);
    }
    // Where the steering wheel is, so the driver can hold it. One model has a real wheel that can turn;
    // the others get one built here.
    wheelParts = [];
    wheelAt = null;
    driver = null;
    if (spec.seat) {
      const [sx, sy, sz] = spec.seat;
      model.updateWorldMatrix(true, true);
      const rim = model.getObjectByName('steering-wheel-rim');
      if (rim) {
        const inv = new THREE.Matrix4().copy(bodyG.matrixWorld).invert(),
          box = new THREE.Box3(),
          v = new THREE.Vector3();
        let top = null,
          bot = null;
        rim.traverse((o) => {
          if (!o.isMesh) return;
          const p = o.geometry.attributes.position;
          for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
            box.expandByPoint(v);
            if (!top || v.y > top.y) top = v.clone();
            if (!bot || v.y < bot.y) bot = v.clone();
          }
        });
        const c = top.clone().add(bot).multiplyScalar(0.5),
          up = top.clone().sub(bot);
        const r = up.length() / 2 - 0.012;
        up.x = 0;
        up.normalize();
        wheelAt = { c: c.toArray(), up: up.toArray(), r };
        // the parts that turn, with the pivot and axis in their parent's own space
        const parent = rim.parent,
          pinv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
        const pivot = c.clone().applyMatrix4(bodyG.matrixWorld).applyMatrix4(pinv);
        const axis = new THREE.Vector3()
          .crossVectors(new THREE.Vector3(1, 0, 0), up)
          .transformDirection(bodyG.matrixWorld)
          .transformDirection(pinv);
        for (const nm of ['steering-wheel-rim', 'steering-wheel-frame', 'steering-wheel-center']) {
          const o = model.getObjectByName(nm);
          if (o && o.parent === parent)
            wheelParts.push({ o, pos: o.position.clone(), quat: o.quaternion.clone(), pivot, axis });
        }
      } else if (spec.wheelDef) {
        wheelAt = spec.wheelDef;
      } else {
        const tilt = 0.35;
        wheelAt = { c: [sx, sy - 0.31, sz + 0.54], up: [0, Math.cos(tilt), Math.sin(tilt)], r: 0.17 };
      }
      if (api.people) {
        driver = buildDriver(api.people, spec.seat, wheelAt);
        bodyG.add(driver);
      }
    }
    api.noseZ = built.noseZ;
    api.tailZ = built.tailZ;
    findParts();
    mesh.add(model);
    api.index = index;
    api.spec = spec;
    sync(0); // so the new car's lights match the current settings straight away
    return spec;
  }
  const n = {};
  const prev = {},
    view = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, bodyRoll: 0, bodyPitch: 0, bodyHeave: 0 };
  const s = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    steer: 0,
    idx: 0,
    rpm: 900,
    gear: 1,
    offRoad: false,
    slip: 0,
    boost: false,
    thr: 0,
    brk: 0, // pedal positions after the foot has moved (0..1)
    spin: 0, // rear wheels spinning under power (0..1)
    heat: 0, // how hot the brakes are (0..1)
    kerb: 0, // wheels on a kerb (0..1)
    shifting: false,
    limiter: false,
    aLong: 0,
    aLat: 0,
    air: 0,
    rise: 0,
    landed: 0, // a jump: height above the road, upward speed, and how hard it came down
    lat: 0, // metres to the right of the road centre line
    impact: 0, // how hard the car hit something this step (m/s), 0 if nothing
  };

  // How the ground under the car slopes, from four points around it.
  // Uses the same global lookup as the terrain mesh, so the car and the ground always agree,
  // even off-road inside a hairpin where two arms of the road are close.
  function slopeHere() {
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw),
      hw = H.wheelbase / 2,
      ht = TRACK_W / 2;
    const g = (f, r) => track.groundHeight(s.x + fx * f - fz * r, s.z + fz * f + fx * r);
    return {
      pitch: Math.atan2(g(hw, 0) - g(-hw, 0), H.wheelbase),
      roll: Math.atan2(g(0, ht) - g(0, -ht), TRACK_W),
    };
  }

  // Each wheel moves up and down by itself to stay on the ground, as far as real springs let it.
  // Works from where the car is drawn, so it holds in replays too.
  const hubAt = new THREE.Vector3();
  function settleWheels() {
    mesh.updateMatrix();
    for (const { hub, y } of axles) {
      hubAt.set(hub.position.x, 0, hub.position.z).applyMatrix4(mesh.matrix);
      const gap = track.groundHeight(hubAt.x, hubAt.z) + ROAD_LIFT - hubAt.y;
      hub.position.y = y + clamp(gap, -0.07, 0.14);
    }
  }

  // i: road sample; side: metres to the right of the centre line (used for the starting grid)
  function placeOnRoad(i, side = 0) {
    const { N, px, pz } = track;
    i = ((i % N) + N) % N;
    const b = (i + 1) % N;
    s.yaw = Math.atan2(px[b] - px[i], pz[b] - pz[i]);
    s.x = px[i] - Math.cos(s.yaw) * side;
    s.z = pz[i] + Math.sin(s.yaw) * side;
    s.vx = s.vz = 0;
    s.speed = 0;
    s.steer = 0;
    s.idx = i;
    Object.assign(s, slopeHere()); // stand with the slope, not flat: the start may be on a hill
    s.lat = 0;
    s.impact = 0;
    s.air = s.rise = s.landed = 0;
    s.thr = s.brk = s.spin = s.kerb = 0;
    gear = 1;
    shiftT = 0;
    s.gear = 1;
    s.rpm = IDLE;
    B.roll = B.pitch = B.heave = B.vr = B.vp = B.vh = 0;
    Object.assign(B0, B);
    s.y = track.groundHeight(s.x, s.z);
    Object.assign(prev, s);
    sync(0);
  }

  // Put the car back on the nearest bit of road, facing the right way.
  function reset() {
    track.nearestExact(s.x, s.z, n);
    placeOnRoad(n.i);
  }

  // ----- Tyres and fuel -----
  // Tyres grip best warm (about 65 to 105 degrees). Cold ones slide, overheated ones go greasy, and
  // worn ones lose grip slowly at first and quickly at the end. Each kind warms and wears differently.
  const RUBBER = [
    { heat: 1, wear: 1 },
    { heat: 1.12, wear: 1.55 },
    { heat: 1.25, wear: 2.1 },
  ]; // road, sport, wet-weather (on a dry road)
  function tyreGrip() {
    const T = api.tyres,
      t = T.temp;
    const temp = t < 65 ? 0.9 + 0.1 * Math.max(0, (t - 20) / 45) : t > 105 ? Math.max(0.86, 1 - (t - 105) * 0.0045) : 1;
    const worn = 1 - 0.13 * T.wear * T.wear - (T.wear > 0.85 ? (T.wear - 0.85) * 0.8 : 0);
    return temp * worn * (1 - 0.35 * T.flat);
  }
  function wearTyres(dt, vf, vl, yawRate, off) {
    const T = api.tyres,
      v = Math.abs(vf),
      kind = RUBBER[T.kind] || RUBBER[0];
    const corner = Math.min(1.2, Math.abs(vf * yawRate) / H.grip),
      slide = Math.min(1, Math.abs(vl) / 5);
    const work = corner * corner * 0.75 + s.brk * Math.min(1, v / 18) * 0.4 + s.spin * 0.7 + slide * 1.1;
    const wet = api.wetRoad,
      warm = 22 + (v > 1 ? 34 + 20 * Math.min(1, v / 40) : 0); // rolling alone keeps them warm
    const aim = (warm + work * 46 * kind.heat) * (1 - 0.38 * wet);
    T.temp += (Math.min(150, aim) - T.temp) * (1 - Math.exp(-dt / (aim > T.temp ? 9 : 20)));
    if (T.rate > 0) {
      const hot = T.temp > 105 ? 1 + Math.min(0.5, (T.temp - 105) * 0.015) : 1;
      const dryWet = T.kind === 2 ? lerpN(kind.wear, 0.7, Math.min(1, wet * 1.5)) : kind.wear * (1 - 0.4 * wet);
      T.wear = Math.min(1, T.wear + T.rate * dt * (v / 30) * (0.0004 + work * 0.0019) * hot * dryWet * (off ? 0.6 : 1));
      // a tank lasts about six and a half laps of hard driving
      api.fuel = Math.max(
        0,
        api.fuel - (T.rate * dt * ((v / track.length) * (0.45 + 0.75 * s.thr + (s.boost ? 0.8 : 0)) + 0.00006)) / 6.4,
      );
    }
  }
  const lerpN = (a, b, k) => a + (b - a) * k;
  function freshTyres(temp = 45) {
    const T = api.tyres;
    T.wear = 0;
    T.temp = temp;
    T.flat = T.goal = 0;
  }
  // spikes: the air is out of the tyres in about a second. tracks: one or both sides of the car
  function puncture(tracks) {
    const T = api.tyres;
    T.goal = Math.min(1, (T.goal || 0) + 0.5 * tracks);
  }

  function hurtBy(k) {
    api.damage = Math.min(1, api.damage + k * api.tune.armour);
  }
  let flatT = 0;
  // One physics step.
  // inp = { throttle 0..1, brake 0..1, steer -1..1 (right is +), handbrake, shiftUp, shiftDown, hold }
  function step(dt, inp) {
    prev.x = s.x;
    prev.y = s.y;
    prev.z = s.z;
    prev.yaw = s.yaw;
    prev.pitch = s.pitch;
    prev.roll = s.roll;
    B0.roll = B.roll;
    B0.pitch = B.pitch;
    B0.heave = B.heave;
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw); // forward
    const rx = -fz,
      rz = fx; // right
    let vf = s.vx * fx + s.vz * fz; // forward speed
    let vl = s.vx * rx + s.vz * rz; // sideways speed
    const vf0 = vf;

    track.nearest(s.x, s.z, s.idx, n);
    if (n.d > 40) track.nearestExact(s.x, s.z, n);
    s.idx = n.i;
    const kerbs = track.kerb ? track.kerb[n.i] : 0; // 1: kerb on the right edge, 2: on the left
    const onKerbSide = (kerbs & 1 && n.lat > 0) || (kerbs & 2 && n.lat < 0);
    const off = Math.abs(n.lat) > ROAD_HALF + 0.4 + (onKerbSide ? 0.5 : 0);
    s.offRoad = off;

    // Pedals: a foot moves fast, but not instantly.
    s.thr += clamp(inp.throttle - s.thr, -8 * dt, 6 * dt);
    s.brk += clamp(inp.brake - s.brk, -10 * dt, 8 * dt);
    // Standing water: at speed the tyres ride up on it, so the car loses grip and is pulled to the wet side.
    const wl = api.waterAt ? api.waterAt(n.i, n.lat - TRACK_W / 2) : 0,
      wr = api.waterAt ? api.waterAt(n.i, n.lat + TRACK_W / 2) : 0;
    s.waterL = wl;
    s.waterR = wr;
    const float = wl + wr > 0.1 ? clamp((Math.abs(vf) - 15) / 24, 0, 1) * (api.tyres.kind === 2 ? 0.4 : 1) : 0;
    if (float) s.yaw -= (wr - wl) * float * 0.22 * dt * Math.sign(vf);
    // the racing line dries before the rest of the road
    const onLine = api.lineDry > 0 ? Math.max(0, 1 - Math.abs(n.lat - api.lineLat[n.i]) / 1.6) * api.lineDry : 0,
      loss = api.mods.wetLoss || 0;
    const hurt = api.damage,
      grip =
        (s.air > 0.05 ? 0.02 : 1) *
        H.grip *
        api.mods.grip *
        api.tune.tyres *
        tyreGrip() *
        (1 - 0.3 * float * (wl + wr) * 0.5) *
        (onLine ? (1 - loss * (1 - onLine)) / (1 - loss) : 1);
    if (api.fuel <= 0) s.thr = Math.min(s.thr, 0.22); // running on the last drops: just enough to crawl to the pits
    const sp = Math.abs(vf);
    const reversing = vf < -0.5 || (vf <= 0.5 && s.brk > 0 && s.thr < 0.05);

    // Gearbox. Automatic changes up near the red line and down when the revs fall; manual waits for you.
    if (shiftT > 0) shiftT -= dt;
    else if (!reversing && !inp.hold) {
      let to = gear;
      if (api.manual) {
        if (inp.shiftUp && gear < GEARS) to = gear + 1;
        if (inp.shiftDown && gear > 1 && sp < PT.tops[gear - 1] * 1.02) to = gear - 1;
      } else {
        const r = sp / PT.tops[gear];
        if (gear < GEARS && r > 0.62 + 0.33 * s.thr) to = gear + 1;
        else if (gear > 1 && sp / PT.tops[gear - 1] < 0.45 + 0.3 * s.thr) to = gear - 1;
      }
      if (to !== gear) {
        shiftT = to > gear ? 0.16 : 0.1;
        gear = to;
      }
    }
    if (reversing || (sp < 0.3 && !api.manual)) {
      if (!api.manual || reversing) gear = 1;
    }
    const rev = sp / PT.tops[gear]; // 1 = red line in this gear

    // Steering: less lock at speed, and the wheel turns smoothly rather than instantly.
    // The lock is also capped by what the front tyres can hold. Hard braking and hard power
    // both take some of that away, so the car runs wide if you ask for everything at once.
    const U = api.setup;
    const frontShare = 1 - 0.1 * s.spin - BIAS[U.balance] * s.brk * s.brk;
    const gripSteer = Math.atan((H.wheelbase * grip * frontShare * 1.15) / Math.max(1, vf * vf));
    const maxSteer = Math.min(H.lock / (1 + Math.abs(vf) / 14), gripSteer);
    // a badly damaged car pulls to one side
    const pull = hurt > 0.5 ? (hurt - 0.5) * 0.25 * Math.min(1, Math.abs(vf) / 15) : 0;
    s.steer += ((inp.steer + pull) * maxSteer - s.steer) * (1 - Math.exp(-TURN_IN[U.springs] * dt));

    // Nitro: about four seconds of extra shove from a full bottle, which then refills slowly.
    s.boost = !!inp.boost && api.nitro > 0 && s.thr > 0.5 && !inp.hold && vf > 3 && shiftT <= 0;
    api.nitro = clamp(api.nitro + (s.boost ? -dt / (4.2 * api.tune.nitro) : dt / 24), 0, 1);

    // Forward forces.
    let a = 0,
      drive = 0,
      spin = 0;
    const loose = spec.rally ? 0.82 : 0.55; // a rally car keeps more of its grip on dirt
    const traction = grip * (s.boost ? 0.95 : 0.82) * (off ? loose : 1) * (1 + (api.tune.engine - 1) * 0.9); // a tuned engine comes with the gearing to use it
    // the most the rear tyres can put down
    s.limiter = false;
    if (s.thr > 0 && !inp.hold) {
      if (vf < -0.5)
        a += s.thr * 6; // rolling backwards: the throttle stops the car first
      else if (shiftT <= 0) {
        if (rev >= 1)
          s.limiter = true; // on the rev limiter: no more pull in this gear
        else {
          let d = s.thr * PT.thrust(gear, sp) * api.mods.power * api.tune.engine * (1 - 0.4 * hurt); // damage costs power
          if (s.boost) d = d * 1.45 + 1.2; // nitro: a big shove while the bottle lasts
          if (d > traction) {
            spin = Math.min(1, ((d - traction) / traction) * 1.5);
            d = traction * (1 - 0.1 * spin);
          }
          drive = d;
        }
      }
    }
    a += drive;
    s.spin += (spin - s.spin) * (1 - Math.exp(-14 * dt));
    if (s.brk > 0) {
      if (vf > 0.5)
        a -= s.brk * H.brake * api.tune.brakes * Math.min(1.1 * api.tune.tyres, grip / H.grip) * (off ? 0.6 : 1); // braking: only as hard as the tyres can hold
      else if (s.thr < 0.05) a -= s.brk * 5 * (1 - Math.min(1, -vf / 9)); // reversing
    }
    if (s.thr < 0.05 && vf > 1) a -= (0.4 + 1.2 * Math.min(1, rev)) * Math.min(2, GEAR_SHARE[3] / GEAR_SHARE[gear]); // engine braking
    a -= DRAG * vf * Math.abs(vf); // air drag
    if (Math.abs(vf) > 0.2) a -= ROLL * Math.sign(vf); // rolling resistance
    if (api.tyres.goal) {
      // flat tyres drag, wander and will not go fast
      const T = api.tyres;
      T.flat = Math.min(T.goal, T.flat + dt / 1.3);
      if (Math.abs(vf) > 2) {
        a -= Math.sign(vf) * T.flat * (1 + Math.abs(vf) * 0.11);
        flatT += dt;
        s.yaw += Math.sin(flatT * 5.3) * 0.05 * T.flat * dt * Math.min(1, Math.abs(vf) / 15);
      }
    }
    if (wl + wr > 0.1) a -= vf * 0.035 * (wl + wr); // ploughing through water
    if (s.y < WATER_Y - 0.35) a -= vf * 4 + (Math.abs(vf) > 1 ? Math.sign(vf) * 9 : vf * 9); // in the lake or the sea
    if (off) a -= vf * (spec.rally ? 0.45 : 0.9); // grass slows you down
    a -= 9.81 * Math.sin(s.pitch); // hills
    if (inp.handbrake || inp.hold) a -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 7);
    vf += a * dt;
    // Hill hold: with no pedals pressed, a nearly stopped car stays put instead of rolling away.
    if ((inp.throttle === 0 && inp.brake === 0 && Math.abs(vf) < 0.5) || inp.hold) vf = 0;

    // Tyre grip pulls sideways motion back to zero, but only up to a limit, and a tyre that is
    // already braking or driving hard has less left for cornering. Once the car is sliding the
    // grip fades a little more, so a slide builds and recovers gradually.
    const use = Math.max(vf > 0.5 ? s.brk * 0.9 : 0, traction > 0 ? Math.min(1, drive / traction) : 0);
    const sliding = Math.min(1, Math.abs(vl) / 7);
    // brakes set to the rear leave the back of the car light under braking, so it turns in more keenly but slides sooner
    const rearLight = vf > 0.5 ? (U.balance - 1) * 0.1 * s.brk : 0;
    const share =
      Math.sqrt(1 - 0.3 * use * use) * (1 - 0.3 * s.spin) * (1 - 0.18 * sliding) * (1 - Math.max(0, rearLight));
    const gripLimit = (inp.handbrake ? 5 : grip * share) * (off ? loose : 1);
    const want = -vl * (1 - Math.exp(-(inp.handbrake ? 3 : 12) * dt));
    const dvl = clamp(want, -gripLimit * dt, gripLimit * dt);
    const lateral = Math.abs(want) > gripLimit * dt ? Math.min(1, Math.abs(vl) / 6) : 0;
    s.slip = Math.max(lateral, sp < 30 ? s.spin * 0.8 : 0);
    vl += dvl;

    s.vx = fx * vf + rx * vl;
    s.vz = fz * vf + rz * vl;
    // Positive steer = right = yaw decreasing (see the forward vector above).
    const yawRate = (vf / H.wheelbase) * Math.tan(s.steer);
    s.yaw -= yawRate * dt;
    s.yawRate = -yawRate; // sent to the other players online
    // Too much power in a corner swings the tail out further.
    if (s.spin > 0.1 && Math.abs(vl) > 0.8) s.yaw += clamp(vl, -5, 5) * 0.06 * s.spin * dt;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    collide(n.lat);
    if (s.impact > 3) {
      hurtBy((s.impact - 3) * 0.012);
      dentFrom(hitNx, hitNz, s.impact);
    } // hard knocks hurt the car
    s.speed = s.vx * fx + s.vz * fz;
    wearTyres(dt, vf, vl, yawRate, off);

    // Sit on the ground: height from the centre, tilt from the slope.
    const hw = H.wheelbase / 2,
      ht = TRACK_W / 2;
    // in the air after a jump: nothing to steer or drive with until the wheels are down again
    if (s.air > 0 || s.rise > 0) {
      s.air += s.rise * dt;
      s.rise -= 9.81 * dt;
      if (s.air <= 0) {
        s.landed = -s.rise;
        s.air = s.rise = 0;
        B.vh -= 0.5;
      }
    }
    s.y = track.groundHeight(s.x, s.z) + s.air;
    const { pitch, roll } = slopeHere();
    const k = 1 - Math.exp(-12 * dt);
    s.pitch += (pitch - s.pitch) * k;
    s.roll += (roll - s.roll) * k;

    // Suspension. The forces on the car and the bumps under each wheel push the body about.
    s.aLong = clamp((vf - vf0) / dt, -25, 25);
    s.aLat = clamp(vf * yawRate, -grip * 1.1, grip * 1.1); // + = turning right
    const amp = off ? 0.03 : 0.0035;
    let hF = 0,
      hR = 0,
      hRight = 0,
      hLeft = 0,
      onKerb = 0;
    const along = s.x * n.fx + s.z * n.fz; // distance along the road, for the kerb ridges
    for (let w = 0; w < 4; w++) {
      const e = w < 2 ? hw : -hw,
        sd = w % 2 ? ht : -ht;
      let h = rough(s.x + fx * e + rx * sd, s.z + fz * e + rz * sd) * amp;
      const wl = n.lat + sd;
      if (
        ((kerbs & 1 && wl > 0) || (kerbs & 2 && wl < 0)) &&
        Math.abs(wl) > ROAD_HALF - 0.15 &&
        Math.abs(wl) < ROAD_HALF + 0.85 &&
        sp > 1
      ) {
        h += Math.sin((along + e) * 7) > 0 ? 0.03 : 0.008; // ridged kerb
        onKerb++;
      }
      if (w < 2) hF += h / 2;
      else hR += h / 2;
      if (w % 2) hRight += h / 2;
      else hLeft += h / 2;
    }
    s.kerb += (Math.min(1, onKerb / 2) - s.kerb) * (1 - Math.exp(-20 * dt));
    const still = Math.min(1, sp / 2); // a parked car sits level
    const springTo = (key, vk, target, w, z) => {
      B[vk] += (w * w * (target - B[key]) - 2 * z * w * B[vk]) * dt;
      B[key] += B[vk] * dt;
    };
    const soft = SPRING[U.springs],
      bump = 1 / soft; // stiff springs lean less but pass on more of each bump
    springTo(
      'roll',
      'vr',
      s.aLat * 0.0034 * soft + ((hRight - hLeft) / TRACK_W) * still * bump,
      13 / Math.sqrt(soft),
      0.5,
    );
    springTo(
      'pitch',
      'vp',
      -s.aLong * 0.0021 * soft - ((hF - hR) / H.wheelbase) * still * bump,
      12 / Math.sqrt(soft),
      0.5,
    );
    springTo('heave', 'vh', ((hF + hR) / 2 - 0.003) * still, 16, 0.4);
    B.roll = clamp(B.roll, -0.07, 0.07);
    B.pitch = clamp(B.pitch, -0.06, 0.06);
    B.heave = clamp(B.heave, -0.05, 0.06);

    // Engine revs follow the road speed in the chosen gear; on the start line they follow your foot.
    let rpm;
    if (inp.hold) rpm = IDLE + s.thr * (REDLINE - IDLE - 500) * (0.94 + 0.06 * Math.sin(performance.now() * 0.05));
    else {
      rpm = Math.max(IDLE, REDLINE * Math.min(1.01, rev));
      if (gear === 1 || reversing) rpm = Math.max(rpm, IDLE + s.thr * 2400); // clutch slipping as the car pulls away
      rpm = Math.min(REDLINE, rpm + s.spin * 1200);
      if (s.limiter) rpm = REDLINE - 250 + 250 * Math.sin(performance.now() * 0.06);
    }
    s.rpm += (rpm - s.rpm) * (1 - Math.exp(-(inp.hold ? 9 : 16) * dt));
    // brakes heat up when used hard at speed and cool in the air; mud and spray build up on the paint
    s.heat = clamp(s.heat + (vf > 8 ? s.brk * sp * 0.012 : 0) * dt * 3 - s.heat * 0.35 * dt, 0, 1);
    if (off && sp > 3) api.dirt = Math.min(1, api.dirt + dt * 0.05);
    else if (api.wet && sp > 8) api.dirt = Math.min(0.6, api.dirt + dt * 0.006);
    s.gear = inp.hold ? 0 : reversing ? -1 : gear;
    s.shifting = shiftT > 0;

    sync(dt, inp);
  }

  // Solid things: guardrails, tree trunks, rocks, houses, gantry legs.
  // The car is treated as two circles, one over each axle.
  const CAR_R = 0.92;
  let hitNx = 0,
    hitNz = 0;
  const n2 = {};
  function bounce(nx, nz, depth) {
    // (nx, nz) points from the obstacle to the car
    s.x += nx * depth;
    s.z += nz * depth;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) {
      s.vx -= nx * vn * 1.15;
      s.vz -= nz * vn * 1.15; // stop moving into it, with a small bounce
      s.vx *= 0.985;
      s.vz *= 0.985; // scraping friction
      if (-vn > s.impact) {
        s.impact = -vn;
        hitNx = nx;
        hitNz = nz;
      }
    }
  }
  // Another car has just pushed this one sideways: the rail still holds.
  function keepInRail() {
    if (!colliders) return;
    track.nearest(s.x, s.z, s.idx, n2);
    const lim = RAIL_OFFSET - CAR_R,
      side = n2.lat > 0 ? 2 : 1;
    if (n2.i >= 0 && colliders.railSide[n2.i] & side && Math.abs(s.lat) < lim + 0.05 && Math.abs(n2.lat) > lim) {
      const sg = Math.sign(n2.lat),
        was = s.impact;
      bounce(n2.fz * sg, -n2.fx * sg, Math.abs(n2.lat) - lim);
      s.impact = was;
      s.lat = sg * lim;
    }
  }
  function collide(prevLat) {
    s.impact = 0;
    s.rub = null;
    if (!colliders) return;
    // Guardrail: only stops a car that is crossing it from the road side, so a car
    // that is already behind a rail is never yanked through it.
    track.nearest(s.x, s.z, s.idx, n2);
    const lim = RAIL_OFFSET - CAR_R;
    const side = n2.lat > 0 ? 2 : 1;
    if (n2.i >= 0 && colliders.railSide[n2.i] & side && Math.abs(prevLat) < lim + 0.05 && Math.abs(n2.lat) > lim) {
      const sg = Math.sign(n2.lat);
      bounce(n2.fz * sg, -n2.fx * sg, Math.abs(n2.lat) - lim); // push back towards the road
      s.rub = [n2.fz * sg, -n2.fx * sg]; // metal on metal: sparks (see main.js)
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
      const cx = s.x + Math.sin(s.yaw) * e,
        cz = s.z + Math.cos(s.yaw) * e;
      colliders.near(cx, cz, (ox, oz, r) => {
        const dx = cx - ox,
          dz = cz - oz,
          d = Math.hypot(dx, dz),
          min = r + CAR_R;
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
    let dy = s.yaw - prev.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    view.x = mix(prev.x, s.x);
    view.y = mix(prev.y, s.y);
    view.z = mix(prev.z, s.z);
    view.yaw = prev.yaw + dy * k;
    view.pitch = mix(prev.pitch, s.pitch);
    view.roll = mix(prev.roll, s.roll);
    mesh.position.set(view.x, view.y + ROAD_LIFT + api.lift - 0.045 * api.tyres.flat, view.z);
    mesh.rotation.set(-view.pitch, view.yaw + api.whirl, -view.roll);
    settleWheels();
    // the body moves on its springs
    view.bodyRoll = mix(B0.roll, B.roll);
    view.bodyPitch = mix(B0.pitch, B.pitch);
    view.bodyHeave = mix(B0.heave, B.heave);
    // a damaged car sits low and crooked on its springs
    const d = api.damage;
    if (bodyG) {
      bodyG.position.y = view.bodyHeave - d * 0.025;
      bodyG.rotation.set(view.bodyPitch + d * 0.012, 0, -view.bodyRoll - d * 0.03);
    }
  }
  // ----- Dents: a hard knock pushes the bodywork in where it was hit -----
  const dented = new Map(); // mesh -> its undamaged shape, kept so the car can be repaired
  let lastDent = 0;
  const _m = new THREE.Matrix4(),
    _mi = new THREE.Matrix4(),
    _v = new THREE.Vector3();
  // (nx, nz): direction from the thing that was hit towards the car, in the world. impact in m/s.
  function dentFrom(nx, nz, impact) {
    const now = performance.now();
    if (!bodyG || impact < 4 || now - lastDent < 250) return;
    lastDent = now;
    // where on the body: the point of the car's outline facing the obstacle
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw);
    const lz = -(nx * fx + nz * fz),
      lx = -(nx * fz - nz * fx); // towards the obstacle, in the car's own axes (x = left)
    api.onDent?.(lx, lz, impact);
    dent(lx, lz, impact);
  }
  // lx, lz: where the knock came from, in the car's own axes. The replay calls this again at the same moment.
  function dent(lx, lz, impact) {
    if (!bodyG) return;
    const halfW = 0.95,
      mid = (api.noseZ + api.tailZ) / 2,
      halfL = (api.noseZ - api.tailZ) / 2;
    const k = Math.min(halfW / Math.max(1e-3, Math.abs(lx)), halfL / Math.max(1e-3, Math.abs(lz)));
    const px = lx * k,
      pz = mid + lz * k,
      py = 0.55;
    const depth = Math.min(0.32, 0.08 + (impact - 4) * 0.03),
      R = 0.95;
    loosen(lx, lz, impact);
    model.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    bodyG.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry?.attributes.position || o.name === 'ground-shadow') return;
      _m.multiplyMatrices(inv, o.matrixWorld);
      _mi.copy(_m).invert();
      // quick skip: is this part anywhere near the knock?
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      _v.copy(o.geometry.boundingSphere.center).applyMatrix4(_m);
      const reach = o.geometry.boundingSphere.radius * _m.getMaxScaleOnAxis() + R;
      if (Math.hypot(_v.x - px, _v.y - py, _v.z - pz) > reach) return;
      if (!dented.has(o)) {
        const shared = o.geometry;
        o.geometry = shared.clone();
        dented.set(o, shared);
      } // this car's own copy
      const pos = o.geometry.attributes.position;
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
        const d = Math.hypot(_v.x - px, (_v.y - py) * 0.7, _v.z - pz);
        if (d > R) continue;
        const f = (1 - d / R) ** 1.5 * depth * (0.6 + 0.8 * Math.abs(Math.sin(_v.x * 9 + _v.y * 13 + _v.z * 7))); // crumpled, not smooth
        _v.x -= lx * f;
        _v.z -= lz * f;
        _v.y -= f * 0.15;
        _v.applyMatrix4(_mi);
        pos.setXYZ(i, _v.x, _v.y, _v.z);
        changed = true;
      }
      if (changed) {
        pos.needsUpdate = true;
        o.geometry.computeVertexNormals();
      }
    });
  }
  // ----- Parts that work loose: the bumpers (and the bonnet, on the car that has a separate one), and the windows -----
  let parts = {},
    windows = {};
  const inBody = (o) => {
    _m.copy(bodyG.matrixWorld).invert().multiply(o.matrixWorld);
    return _m;
  };
  function findParts() {
    parts = {};
    windows = {};
    model.updateWorldMatrix(true, true);
    const solid = [],
      panes = [];
    bodyG.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.name === 'ground-shadow') return;
      for (let p = o; p && p !== bodyG; p = p.parent) if (p === cockpit || p.name === 'driver') return;
      const mat = o.material?.name || '';
      if (/glass/i.test(mat) && !/red|clear/i.test(mat)) panes.push(o);
      else solid.push(o);
    });
    const NZ = api.noseZ,
      TZ = api.tailZ,
      belongs = { front: [], rear: [], hood: [] };
    const split = (o, key, test, use) => {
      const g = cutGeometry(o.geometry, key, inBody(o), test);
      const made = {};
      for (const name in g) {
        const m = o.clone(false);
        m.geometry = g[name];
        m.userData.piece = true;
        o.parent.add(m);
        made[name] = m;
      }
      o.parent.remove(o);
      use(made);
    };
    const named = solid.some((o) => /^front-bumper/.test(o.name));
    if (named) {
      for (const o of solid) {
        if (/^front-(bumper|grille)/.test(o.name)) belongs.front.push(o);
        else if (/^rear-(bumper|diffusor)/.test(o.name)) belongs.rear.push(o);
        else if (/^hood/.test(o.name)) belongs.hood.push(o);
      }
    } else if (solid.length) {
      const size = (o) => o.geometry.index?.count ?? o.geometry.attributes.position.count;
      const shell = solid.reduce((a, b) => (size(b) > size(a) ? b : a));
      split(
        shell,
        'shell',
        (c) => (c.z > NZ - 0.4 && c.y < 0.47 ? 'front' : c.z < TZ + 0.36 && c.y < 0.5 ? 'rear' : 'rest'),
        (m) => {
          if (m.front) belongs.front.push(m.front);
          if (m.rear) belongs.rear.push(m.rear);
        },
      );
    }
    const mid = (NZ + TZ) / 2;
    for (const o of panes)
      split(
        o,
        'pane',
        (c, n) => (Math.abs(n.x) > 0.6 ? (c.x > 0 ? 'left' : 'right') : c.z > mid - 0.1 ? 'front' : 'rear'),
        (m) => {
          for (const k in m) (windows[k] ??= []).push(m[k]);
        },
      );
    for (const k in belongs) {
      if (!belongs[k].length) continue;
      const g = new THREE.Group(),
        end = k === 'rear' ? -1 : 1;
      g.position.set(0, k === 'hood' ? 0.8 : 0.45, k === 'hood' ? NZ * 0.42 : end > 0 ? NZ - 0.3 : TZ + 0.3);
      bodyG.add(g);
      g.updateWorldMatrix(true, false);
      for (const o of belongs[k]) g.attach(o);
      let beam = null;
      if (k !== 'hood') {
        // the steel beam behind the bumper, seen once it has gone
        beam = new THREE.Mesh(
          new THREE.BoxGeometry(1.35, 0.16, 0.09),
          new THREE.MeshStandardMaterial({ color: '#26282b', roughness: 0.6, metalness: 0.6 }),
        );
        beam.material.userData.own = true;
        beam.position.set(0, 0.42, end > 0 ? NZ - 0.42 : TZ + 0.4);
        beam.visible = false;
        bodyG.add(beam);
      }
      parts[k] = {
        g,
        at: g.position.clone(),
        beam,
        state: 0,
        hurt: 0,
        side: 1,
        half: k === 'hood' ? [0.7, 0.06, 0.5] : [0.85, 0.16, 0.2],
      };
    }
  }
  // lx, lz: which way the knock came from, in the car's own axes (x = left, z = forward)
  function loosen(lx, lz, impact) {
    const hit = (k, hurt) => {
      const p = parts[k];
      if (!p || p.state === 2) return;
      p.hurt += hurt;
      if (p.hurt > 22 || hurt > 17) {
        p.state = 2;
        const a = Math.sin(mesh.rotation.y),
          b = Math.cos(mesh.rotation.y),
          z = k === 'rear' ? -1 : 1;
        api.onBreak?.('part', p.g, p.half, { x: a * z, z: b * z });
        p.g.visible = false;
        if (p.beam) p.beam.visible = true;
      } else if (p.hurt > 8 && p.state === 0) {
        p.state = 1;
        p.side = lx > 0 ? 1 : -1; // the end that was hit drops
        if (p.beam) p.beam.visible = true;
        api.onBreak?.('hang');
      }
    };
    if (lz > 0.45) {
      hit('front', impact);
      if (impact > 8) hit('hood', impact * 0.8);
    } else if (lz < -0.45) hit('rear', impact);
    const pane = Math.abs(lx) > 0.75 ? (lx > 0 ? 'left' : 'right') : lz > 0 ? 'front' : 'rear';
    if (impact > (pane === 'front' ? 15 : 8.5) && windows[pane]?.some((m) => m.visible)) {
      for (const m of windows[pane]) m.visible = false;
      _v.set(
        pane === 'left' ? 0.8 : pane === 'right' ? -0.8 : 0,
        0.95,
        pane === 'front' ? 0.8 : pane === 'rear' ? -1.1 : 0,
      ).applyMatrix4(bodyG.matrixWorld);
      api.onBreak?.('glass', _v.clone());
    }
  }
  // hanging parts shake as the car moves; returns true while one drags along the road
  function shakeParts(speed = s.speed) {
    const t = performance.now() / 1000,
      v = Math.min(1, Math.abs(speed) / 30);
    let drag = null;
    for (const k in parts) {
      const p = parts[k];
      if (p.state !== 1) continue;
      const j = Math.sin(t * 31) * 0.018 * v + Math.sin(t * 47) * 0.012 * v;
      if (k === 'hood') {
        p.g.rotation.set(-0.16 - j * 2 - v * 0.1, 0, p.side * 0.02);
        p.g.position.y = p.at.y + 0.05;
      } else {
        p.g.rotation.set(j * 1.5, p.side * 0.05, -p.side * (0.12 + j));
        p.g.position.set(p.at.x, p.at.y - 0.09 - Math.abs(j), p.at.z + (k === 'front' ? 0.05 : -0.05));
        if (v > 0.2) drag = { k, side: p.side, z: p.at.z };
      }
    }
    return drag;
  }
  function repairBody() {
    for (const k in parts) {
      const p = parts[k];
      p.state = 0;
      p.hurt = 0;
      p.g.visible = true;
      p.g.rotation.set(0, 0, 0);
      p.g.position.copy(p.at);
      if (p.beam) p.beam.visible = false;
    }
    for (const k in windows) for (const m of windows[k]) m.visible = true;
    for (const [mesh, original] of dented) {
      mesh.geometry.dispose();
      mesh.geometry = original;
    }
    dented.clear();
  }

  // Paint shows the mud picked up off the road and the scuffs from knocks.
  function showWear() {
    const level = Math.round((api.dirt * 0.55 + api.damage * 0.3) * 40) / 40;
    if (level === shownDirt) return;
    shownDirt = level;
    for (const m of paintMats) {
      const c = m.userData.clean;
      if (!c) continue;
      m.color
        .copy(c.color)
        .lerp(DIRT, Math.min(0.75, api.dirt * 0.6))
        .multiplyScalar(1 - api.damage * 0.25);
      m.roughness = Math.min(1, c.roughness + api.dirt * 0.5 + api.damage * 0.2);
    }
  }
  // the replay: the wear and the crooked stance as they were at that moment
  function showHurt(damage, dirt) {
    api.damage = damage;
    api.dirt = dirt;
    showWear();
    if (bodyG) {
      bodyG.position.y = -damage * 0.025;
      bodyG.rotation.set(damage * 0.012, 0, -damage * 0.03);
    }
  }
  function sync(dt, inp) {
    present(1);
    for (const p of pivots) p.rotation.y = -s.steer;
    turnWheel(s.steer);
    // a bent front wheel wobbles as it turns
    if (pivots[0] && wheels[0])
      pivots[0].rotation.z = api.damage > 0.35 ? Math.sin(wheels[0].rotation.x) * 0.07 * api.damage : 0;
    // on the top quality setting the paint mirrors the real surroundings instead of just the sky
    for (const m of paintMats) {
      if (m.envMap !== api.liveEnv) {
        m.envMap = api.liveEnv;
        m.needsUpdate = true;
      }
      if (api.liveEnv) m.envMapIntensity = 1;
    }
    for (const g of heatGlow) g.material.opacity = Math.max(0, s.heat - 0.25) * 1.2;
    showWear();
    for (const w of wheels) w.rotation.x += (s.speed / spec.wheelR) * dt;
    lights.set({
      head: api.headlights,
      power: api.beamPower,
      env: api.envLevel,
      brake: !!inp && ((inp.brake > 0 && s.speed > 0.5) || inp.handbrake),
      reverse: s.speed < -0.3,
    });
  }

  const api = {
    hurtBy,
    tune: { engine: 1, tyres: 1, brakes: 1, nitro: 1, armour: 1 }, // upgrades
    whirl: 0, // how far round a hit in a battle race has turned the car, for the eye only
    waterAt: null,
    lineDry: 0,
    lineLat: null,
    lift: 0,
    get wheels() {
      return wheels;
    },
    tyres: { temp: 45, wear: 0, flat: 0, kind: 0, rate: 1 },
    fuel: 1,
    wetRoad: 0,
    freshTyres,
    puncture,
    tyreGrip,
    keepInRail,
    shakeParts,
    onBreak: null,
    onDent: null,
    dent,
    showHurt,
    get parts() {
      return parts;
    },
    get windows() {
      return windows;
    },
    people: null,
    setPeople(p) {
      api.people = p;
      setCar(api.index);
    },
    liveEnv: null,
    showCockpit(on) {
      if (cockpit) cockpit.visible = on;
      firstPerson = on;
    },
    dentFrom,
    repairBody,
    nitro: 1,
    settleWheels,
    spinWheels(dist, steer = 0) {
      for (const w of wheels) w.rotation.x += dist / spec.wheelR;
      for (const p of pivots) p.rotation.y = -steer;
      turnWheel(steer);
    },
    setup: { gearing: 1, springs: 1, balance: 1 },
    setSetup(u) {
      Object.assign(api.setup, u);
      PT = powertrain(H, GEARING[api.setup.gearing]);
    },
    dirt: 0,
    wet: false,
    manual: false,
    get powertrain() {
      return PT;
    },
    paint: 0,
    looks: [0, 0, 0, 0, 0],
    setLooks(a) {
      api.looks = a;
      setCar(api.index);
    },
    setPaint(p) {
      api.paint = p;
      setCar(api.index);
    },
    damage: 0,
    mods: { power: 1, grip: 1 },
    mesh,
    state: s,
    view,
    present,
    step,
    reset,
    placeOnRoad,
    setCar,
    index: 0,
    spec,
    headlights: false,
    beamPower: 300,
    envLevel: 1,
  };
  setCar(startIndex);
  placeOnRoad(track.N - 14); // just before the start line
  return api;
}
