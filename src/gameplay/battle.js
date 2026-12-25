// Battle races: crates on the road hold powers that the racers use on one another, and a hard ram with
// the nitro on turns the other car round. Your rivals play by the same rules as you. Online, every
// player's own computer decides what happens to their car, and tells the others.
import * as THREE from 'three';
import { LIVES } from '../online/kinds.js';

export const POWERS = {
  shock: {
    name: 'Shockwave',
    tip: 'Spins every car close to you',
    icon: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5" opacity=".7"/><circle cx="12" cy="12" r="10" opacity=".4"/>',
  },
  oil: {
    name: 'Oil slick',
    tip: 'Drops behind you',
    icon: '<path d="M12 2.5c4 5.2 6.5 8.400 6.500 11.600a6.500 6.500 0 0 1-13 0C5.500 10.900 8 7.700 12 2.500z"/>',
  },
  shield: {
    name: 'Shield',
    tip: 'Blocks the next attack',
    icon: '<path d="M12 2.500l8 3v6c0 5-3.400 8.300-8 10-4.600-1.700-8-5-8-10v-6z"/>',
  },
  leech: {
    name: 'Leech',
    tip: 'Steals the nitro of the car ahead',
    icon: '<path d="M13.500 2L5 13.500h6L9.500 22 19 10h-6.500z"/>',
  },
  drone: {
    name: 'Seeker drone',
    tip: 'Hunts the car ahead',
    icon: '<circle cx="5.500" cy="6" r="3"/><circle cx="18.500" cy="6" r="3"/><path d="M5.500 9v2.500l4 2.500h5l4-2.500V9M12 14v6"/>',
  },
  smoke: {
    name: 'Smoke screen',
    tip: 'Blinds whoever follows',
    icon: '<path d="M7 18a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 8.500a4.800 4.800 0 0 1 .5 9.500z"/>',
  },
  hop: { name: 'Hop', tip: 'Jumps over anything', icon: '<path d="M12 19V5M6 11l6-6 6 6M5 21h14"/>' },
};
const KINDS = Object.keys(POWERS);
const LATS = [-2.5, 0, 2.5],
  ROW_EVERY = 380,
  FIRST_ROW = 230; // metres
const BACK_AFTER = 2.5; // seconds until a crate that was taken is there again
const SHOCK_REACH = 26,
  LEECH_REACH = 220,
  OIL_LASTS = 30,
  SHIELD_LASTS = 10;
const WHIRL = 1.25,
  SAFE = 4; // seconds a hit car goes round for, and cannot be hit again after
const RAM = 4.5; // m/s of shove that turns a car round
const MAX_OIL = 24,
  MAX_RINGS = 6,
  MAX_SHIELDS = 6;
const WAIT = [
  [3, 7],
  [1.6, 4.5],
  [0.8, 2.6],
]; // how long a rival holds on to a power: easy, normal, hard
// what is sent to the other players: [race, kind, ...numbers]
const ACT = { crate: 1, shock: 2, oil: 3, leech: 4, hit: 5, drone: 6, smoke: 7, hop: 8 };
const WAYS = ['shock', 'oil', 'ram', 'leech', 'drone'];
const DRONE_REACH = 170,
  MAX_DRONES = 5,
  SMOKE_LASTS = 8,
  SMOKE_R = 6.5,
  MAX_SMOKE = 5,
  PUFFS = 9,
  HOP = 5.2,
  HIGH = 0.3;
// game: { car, race, note, say(text), fx(kind, loud), emit, shake(k), send(a), myN(), inside(), changed() }
export function createBattle(scene, track, info, game) {
  const { N, px, pz } = track,
    ds = track.spacing,
    { car, race } = game;
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    v3 = new THREE.Vector3(),
    s3 = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);

  // ----- the crates: one drawing call for all of them, and one for the rings under them -----
  const crates = [],
    rows = [];
  for (let d = FIRST_ROW; d < N * ds - 120; d += ROW_EVERY) {
    const i = Math.round(d / ds) % N,
      row = { i, crates: [] };
    for (const lat of LATS) {
      const x = px[i] - info.fz[i] * lat,
        z = pz[i] + info.fx[i] * lat;
      const c = { k: crates.length, i, lat, x, z, y: track.groundHeight(x, z, i), away: 0 };
      crates.push(c);
      row.crates.push(c);
    }
    rows.push(row);
  }
  const gem = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.52),
    new THREE.MeshStandardMaterial({
      color: '#ffb347',
      emissive: '#ff8a1e',
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.2,
      flatShading: true,
    }),
    crates.length,
  );
  const halo = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.75, 0.95, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#ffb347',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    crates.length,
  );
  const slick = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1.5, 26).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: '#07070b',
      roughness: 0.06,
      metalness: 0.75,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -7,
    }),
    MAX_OIL,
  );
  // black oil on a dark road cannot be seen in time, so it has a coloured sheen round its edge
  const rim = new THREE.InstancedMesh(
    new THREE.RingGeometry(1.22, 1.56, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#b56bff',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    }),
    MAX_OIL,
  );
  slick.renderOrder = 1;
  rim.renderOrder = 2;
  for (const o of [gem, halo, slick, rim]) {
    o.frustumCulled = false;
    group.add(o);
  }
  // shields and shockwaves are made beforehand, so nothing has to be prepared in the middle of a race
  // a thin bubble: clear in the middle, glowing where you look along its edge
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader:
      'varying vec3 vN; varying vec3 vE; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader:
      'varying vec3 vN; varying vec3 vE; void main() { float e = pow(1.0 - abs(dot(normalize(vN), normalize(vE))), 2.6); gl_FragColor = vec4(vec3(0.25, 0.6, 1.0) * (0.05 + e * 0.95), 1.0); }',
  });
  const ball = new THREE.SphereGeometry(1, 40, 26);
  const shields = Array.from({ length: MAX_SHIELDS }, () => {
    const o = new THREE.Mesh(ball, shieldMat);
    o.frustumCulled = false;
    group.add(o);
    return o;
  });
  const ringGeo = new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
  const rings = Array.from({ length: MAX_RINGS }, () => {
    const o = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#ffd9a0',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    o.frustumCulled = false;
    group.add(o);
    return { o, t: 9 };
  });

  // seeker drones: a little body with two turning rotors and a red lamp
  const droneMat = new THREE.MeshStandardMaterial({ color: '#23272e', roughness: 0.5, metalness: 0.5 }),
    lampMat = new THREE.MeshBasicMaterial({ color: '#ff4a3a' }),
    rotorMat = new THREE.MeshBasicMaterial({
      color: '#cfd8e0',
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const bodyGeo = new THREE.BoxGeometry(0.5, 0.16, 0.62),
    lampGeo = new THREE.SphereGeometry(0.11, 12, 8),
    rotorGeo = new THREE.CircleGeometry(0.36, 18).rotateX(-Math.PI / 2);
  const flyers = Array.from({ length: MAX_DRONES }, () => {
    const g = new THREE.Group(),
      lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.z = 0.34;
    g.add(new THREE.Mesh(bodyGeo, droneMat), lamp);
    for (const x of [-0.5, 0.5]) {
      const r = new THREE.Mesh(rotorGeo, rotorMat);
      r.position.set(x, 0.12, 0);
      g.add(r);
    }
    for (const o of g.children) o.frustumCulled = false;
    g.scale.setScalar(0.001);
    group.add(g);
    return g;
  });
  // smoke: soft round puffs that always face you
  const puffTex = (() => {
    const c = document.createElement('canvas'),
      g = c.getContext('2d');
    c.width = c.height = 64;
    const d = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    d.addColorStop(0, 'rgba(255,255,255,0.95)');
    d.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const puffs = Array.from({ length: MAX_SMOKE }, () => {
    const mat = new THREE.SpriteMaterial({
      map: puffTex,
      color: '#8d939a',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    return {
      mat,
      list: Array.from({ length: PUFFS }, () => {
        const o = new THREE.Sprite(mat);
        o.scale.setScalar(0.001);
        o.renderOrder = 4;
        group.add(o);
        return o;
      }),
    };
  });

  let drones = [],
    clouds = [],
    lives = 0;
  let on = false,
    level = 1,
    clock = 0,
    oils = [],
    oilN = 0,
    ringAt = 0;
  const fresh = () => ({
    item: null,
    wait: 0,
    shield: 0,
    whirl: 0,
    side: 1,
    safe: 0,
    drain: 0,
    surge: 0,
    hp: LIVES,
    rise: 0,
    mad: 0,
    madIn: 6 + Math.random() * 8,
  });
  const me = { you: true, name: 'You', b: fresh(), hits: 0, taken: 0 };

  // two players on one screen: player 2 is among the rivals, but drives a car like yours (c.wheels)
  const wheels = (c) => (c.you ? car : c.two ? c.wheels : null);
  const pair = () => !!race.rivals[0]?.two;
  const nameOf = (c) => (c.you && pair() ? 'Player 1' : c.name);

  // Everyone in the race looks the same from here: where they are, how they move, and their state b.
  function mine() {
    const s = car.state;
    me.x = s.x;
    me.z = s.z;
    me.y = s.y;
    me.vx = s.vx;
    me.vz = s.vz;
    me.lat = s.lat;
    me.prog = race.mine.prog;
    me.done = race.mine.done;
    return me;
  }
  function other(r) {
    r.b ??= fresh();
    if (r.two) {
      const s = r.wheels.state;
      for (const k of ['x', 'y', 'z', 'vx', 'vz', 'lat']) r[k] = s[k];
      r.fx = Math.sin(s.yaw);
      r.fz = Math.cos(s.yaw);
      return r;
    }
    r.vx = r.net && !r.stale ? r.net.vx : r.fx * r.v;
    r.vz = r.net && !r.stale ? r.net.vz : r.fz * r.v;
    return r;
  }
  const all = () => [mine(), ...race.rivals.map(other)];
  const free = (c) => !c.done && !c.out && !(c.ko > 0);
  const high = (c) => wheels(c)?.state.air ?? (c.hop || 0); // how far off the road: above most things that can hit it
  const local = (c) => c.you || !c.remote || !!c.bot; // this computer decides what happens to it
  const tell = (c, a) => {
    // the others hear what you do, and what the computer drivers do if this is the host
    if (c.you) game.send(a);
    else if (c.bot) game.sendAs(c.n, a);
  };
  const numberOf = (c) => (c?.you ? game.myN() : (c?.n ?? 0));
  const teamOf = (c) => (c.you ? race.mine.team : c.team);
  const mates = (a, b) => !!a && !!b && a !== b && teamOf(a) !== undefined && teamOf(a) === teamOf(b); // red v blue: your own side cannot hurt you

  function start(lv = 1) {
    stop();
    on = true;
    level = lv;
    group.visible = true;
    clock = 0;
    lives = race.rule === 'last' ? LIVES : 0;
    for (const c of crates) c.away = 0;
    for (const r of race.rivals) {
      r.b = fresh();
      r.b.safe = 3;
      r.hits = r.taken = 0;
    }
    me.b = fresh();
    me.hits = me.taken = 0;
    me.b.safe = 3;
    race.guide = guide;
    race.onTouch = touched;
    draw(0);
    game.changed();
  }
  function stop() {
    on = false;
    group.visible = false;
    oils = [];
    drones = [];
    clouds = [];
    game.blind(0, 0);
    car.whirl = 0;
    for (const r of race.rivals) if (r.two) r.wheels.whirl = 0;
    me.b = fresh();
    race.guide = race.onTouch = null;
    for (const r of rings) {
      r.t = 9;
      r.o.material.opacity = 0;
    }
    game.changed();
  }

  // ----- picking up and using -----
  // the further back you are, the more you get to attack with; in front there is more to defend with
  function draws(c) {
    const order = all()
        .filter((o) => !o.out)
        .sort((a, b) => b.prog - a.prog),
      back = order.length > 1 ? order.indexOf(c) / (order.length - 1) : 0;
    const w = {
      shock: 3,
      oil: 3 - 2 * back,
      shield: 3 - 1.5 * back,
      leech: back > 0 ? 1 + 3 * back : 0,
      drone: back > 0 ? 1 + 2.5 * back : 0,
      smoke: 2.4 - 1.6 * back,
      hop: 1.4,
    };
    let x = Math.random() * KINDS.reduce((a, k) => a + w[k], 0);
    for (const k of KINDS) {
      x -= w[k];
      if (x < 0) return k;
    }
    return 'shock';
  }
  function take(c, crate) {
    crate.away = BACK_AFTER;
    game.mark(() => {
      crate.away = BACK_AFTER;
    });
    tell(c, [ACT.crate, crate.k]);
    if (wheels(c)) game.fx('pick', 1);
    if (c.b.item) return;
    c.b.item = draws(c);
    const [a, b] = WAIT[level] ?? WAIT[1];
    c.b.wait = a + Math.random() * (b - a);
    if (c.you) game.changed();
  }
  const loud = (c) => (c.two ? 1 : Math.max(0, 1 - Math.hypot(c.x - car.state.x, c.z - car.state.z) / 110));
  function ahead(c, reach = LEECH_REACH) {
    let best = null,
      gap = reach;
    for (const o of all()) {
      if (o === c || !free(o) || mates(o, c)) continue;
      const d = (o.prog - c.prog) * ds;
      if (d > 0 && d < gap) {
        gap = d;
        best = o;
      }
    }
    return best;
  }
  function use(c = mine()) {
    const kind = c.b.item;
    if (!on || !kind || race.state !== 'racing' || !free(c) || c.b.whirl > 0) return false;
    if (kind === 'shock') {
      shock(c);
      tell(c, [ACT.shock]);
    } else if (kind === 'oil') {
      const f = c.you ? [Math.sin(car.state.yaw), Math.cos(car.state.yaw)] : [c.fx, c.fz],
        x = c.x - f[0] * 3.6,
        z = c.z - f[1] * 3.6,
        id = numberOf(c) * 10000 + (++oilN % 10000);
      pour(x, z, c, id);
      tell(c, [ACT.oil, Math.round(x * 100), Math.round(z * 100), id]);
    } else if (kind === 'shield') {
      c.b.shield = SHIELD_LASTS;
      game.mark(() => {
        c.b.shield = SHIELD_LASTS;
      });
      game.fx('shield', loud(c));
    } else if (kind === 'leech') {
      const t = ahead(c);
      if (!t) {
        if (wheels(c)) game.note('Nobody close enough in front to steal from');
        return false;
      }
      leech(c, t);
      if (t.remote || c.bot) tell(c, [ACT.leech, numberOf(t)]);
    } else if (kind === 'drone') {
      const t = ahead(c, DRONE_REACH);
      if (!t) {
        if (wheels(c)) game.note('Nobody close enough in front for the drone');
        return false;
      }
      launch(c, t);
      tell(c, [ACT.drone, numberOf(t)]);
    } else if (kind === 'smoke') {
      const f = c.you ? [Math.sin(car.state.yaw), Math.cos(car.state.yaw)] : [c.fx, c.fz],
        x = c.x - f[0] * 6,
        z = c.z - f[1] * 6;
      puff(x, z, c);
      tell(c, [ACT.smoke, Math.round(x * 100), Math.round(z * 100)]);
    } else if (kind === 'hop') {
      if (high(c) > 0) return false;
      const w = wheels(c);
      if (w) {
        w.state.rise = HOP;
        w.state.air = 0.01;
        if (c.you) game.send([ACT.hop]);
      } else {
        c.b.rise = HOP;
        tell(c, [ACT.hop]);
      }
      game.fx('hop', loud(c));
    }
    c.b.item = null;
    if (c.you) game.changed();
    return true;
  }
  function shock(c) {
    const { x, y, z } = c,
      ring = () => {
        const r = rings[ringAt++ % MAX_RINGS];
        r.t = 0;
        r.o.position.set(x, y + 0.35, z);
      };
    ring();
    game.mark(ring);
    game.fx('shock', loud(c));
    if (loud(c) > 0.6) game.shake(0.6);
    for (const o of all())
      if (o !== c && local(o) && free(o) && Math.hypot(o.x - c.x, o.z - c.z) < SHOCK_REACH) strike(o, 'shock', c);
  }
  // a drone follows the road to its target. Every computer flies it, the target's own decides the hit
  function launch(c, t) {
    if (drones.length >= MAX_DRONES) drones.shift();
    const d = { by: c, to: t, prog: c.prog + 2 / ds, lat: c.lat || 0, t: 0, path: [] };
    drones.push(d);
    game.mark(() => {
      shown.push({ path: d.path, t: 0 });
    });
    game.fx('drone', loud(c));
    if (wheels(t)) {
      game.note(pair() ? `Drone behind ${nameOf(t)}` : `Drone behind you, from ${c.name}`);
      game.fx('warn', 1);
    }
  }
  function fly(d, dt) {
    const t = d.to,
      gap = (t.prog - d.prog) * ds;
    d.t += dt;
    d.prog += (Math.min(95, Math.max(24, Math.hypot(t.vx || 0, t.vz || 0) + 20)) * dt) / ds;
    d.lat += Math.max(-7 * dt, Math.min(7 * dt, (gap < 60 ? t.lat || 0 : 0) - d.lat));
    const u = ((d.prog % N) + N) % N,
      i = Math.floor(u),
      k = (i + 1) % N,
      f = u - i;
    d.x = px[i] + (px[k] - px[i]) * f - info.fz[i] * d.lat;
    d.z = pz[i] + (pz[k] - pz[i]) * f + info.fx[i] * d.lat;
    d.y = track.py[i] + (track.py[k] - track.py[i]) * f + 1.15 + 0.5 * Math.min(1, Math.max(0, gap) / 25);
    d.yaw = Math.atan2(info.fx[i], info.fz[i]);
    d.path.push(d.x, d.y, d.z, d.yaw);
    if (!free(t) || d.t > 9) return false;
    if (gap < 1.5) {
      if (local(t)) strike(t, 'drone', d.by);
      game.fx('spark', loud(t));
      return false;
    }
    return true;
  }
  const shown = []; // drones in the replay
  function puff(x, z, by) {
    const c = { x, z, y: track.groundHeight(x, z), by, t: SMOKE_LASTS, age: 0 },
      make = () => {
        if (clouds.length >= MAX_SMOKE) clouds.shift();
        clouds.push({ ...c });
      };
    make();
    game.mark(make);
    game.fx('smoke', loud(by));
  }
  function pour(x, z, by, id) {
    if (oils.length >= MAX_OIL) oils.shift();
    oils.push({ x, z, y: track.groundHeight(x, z), by, id, t: OIL_LASTS, age: 0, u: 0, lat: 0, dodge: Math.random() });
    const y = track.groundHeight(x, z);
    game.mark(() => {
      if (oils.length >= MAX_OIL) oils.shift();
      oils.push({ x, z, y, id, t: OIL_LASTS, age: 0 });
    });
    const o = oils[oils.length - 1],
      at = {};
    track.nearestExact(x, z, at);
    o.u = at.i;
    o.lat = at.lat;
    game.fx('oil', loud(by));
  }
  // the thief's bottle is filled from the victim's, unless a shield is in the way
  function leech(c, t) {
    game.fx('leech', Math.max(loud(c), loud(t)));
    for (let k = 0; k < 16; k++) {
      const a = k / 15;
      game.emit(
        t.x + (c.x - t.x) * a,
        (t.y ?? 0) + 0.7 + ((c.y ?? 0) - (t.y ?? 0)) * a,
        t.z + (c.z - t.z) * a,
        0,
        0.6,
        0,
        0.4,
        0.6,
        3,
        0.8,
      );
    }
    const blocked = t.b.shield > 0;
    if (!blocked) {
      if (wheels(c)) wheels(c).nitro = 1;
      else c.b.surge = 2.6;
    }
    if (local(t)) strike(t, 'leech', c);
    else if (blocked) game.note(`${t.name}'s shield stopped you`);
  }

  // ----- being hit -----
  const SAY = {
    shock: ['’s shockwave spun you', 'Your shockwave spun '],
    oil: ['’s oil spun you', 'Your oil spun '],
    ram: [' rammed you', 'You rammed '],
    leech: [' stole your nitro', 'You stole the nitro of '],
    drone: ['’s drone hit you', 'Your drone hit '],
  };
  // returns true if it got through. by: who did it
  function strike(c, way, by, oil = null) {
    if (!local(c) || !free(c) || race.state !== 'racing' || c.b.safe > 0 || mates(c, by)) return false;
    if (way !== 'leech' && high(c) > HIGH) return false; // jumped over it
    const b = c.b;
    if (b.shield > 0) {
      b.shield = 0;
      game.mark(() => {
        b.shield = 0;
      });
      b.safe = 0.8;
      game.fx('block', loud(c));
      if (pair()) game.note(`${nameOf(c)}'s shield held`);
      else if (c.you) game.note(`Your shield stopped ${by && !by.you ? `${by.name}` : 'it'}`);
      else if (by?.you) game.note(`${c.name}'s shield stopped you`);
      return false;
    }
    if (way === 'leech') {
      b.drain = 2;
      b.safe = 1.5;
      if (wheels(c)) wheels(c).nitro = 0;
      if (c.you) game.shake(0.3);
    } else {
      b.whirl = WHIRL * (wheels(c)?.spec.heavy ? 0.55 : 1);
      b.side = Math.random() < 0.5 ? 1 : -1;
      b.safe = SAFE;
      b.drain = 0;
      const w = wheels(c);
      if (w) {
        w.hurtBy(w.spec.heavy ? 0.015 : 0.04);
        if (c.you) game.shake(1);
      } else if (c.bot) game.botHit(c.n, b.whirl);
      else {
        race.upset(c, 'whirl');
        c.power = Math.max(0.7, c.power * 0.985);
      }
      game.fx('spin', loud(c));
    }
    if (pair()) {
      c.taken++;
      if (by && by !== c) by.hits++;
      const n = nameOf(c);
      game.note(
        by && by !== c ? nameOf(by) + SAY[way][0].replace(/your\b/, `${n}’s`).replace(/\byou$/, n) : `${n} hit the oil`,
      );
    } else if (c.you) {
      me.taken++;
      game.note(by && !by.you ? by.name + SAY[way][0] : 'You hit the oil');
      tell(c, [ACT.hit, numberOf(by), WAYS.indexOf(way), oil?.id ?? 0]);
      game.changed();
    } else {
      if (c.bot) tell(c, [ACT.hit, numberOf(by), WAYS.indexOf(way), oil?.id ?? 0]);
      if (by?.you) scored(c, way);
    }
    if (lives && way !== 'leech' && --b.hp <= 0) {
      if (c.bot) return true; // the room's referee puts it out
      if (!c.you && !c.two) game.note(`${c.name} is out`);
      race.eliminate(c);
    }
    return true;
  }
  function scored(c, way) {
    me.hits++;
    if (c.d?.temper === 'grudge') c.sore = 14;
    game.note(SAY[way][1] + c.name);
    game.fx('score', 1);
    game.changed();
  }

  // Two cars have touched at `hit` m/s. Whoever was driving into the other is the one ramming.
  function touched(r, hit) {
    if (!on || hit < 1.2 || (r.ko ?? null) !== null) return;
    const a = mine(),
      b = other(r),
      d = Math.hypot(b.x - a.x, b.z - a.z) || 1,
      nx = (b.x - a.x) / d,
      nz = (b.z - a.z) / d;
    const into = game.before ? game.before.x * nx + game.before.z * nz : a.vx * nx + a.vz * nz,
      was = b.two ? (game.before2 ?? { x: b.vx, z: b.vz }) : null,
      back = was ? -(was.x * nx + was.z * nz) : -(b.vx * nx + b.vz * nz);
    const pushing = wheels(b);
    const boosting = b.remote ? !!(b.net?.flags & 2) : pushing ? pushing.state.boost : b.b.surge > 0 || b.b.mad > 0;
    if (into > back) {
      if (hit * (car.state.boost ? 1.8 : 1) * (car.spec.heavy ? 1.7 : 1) >= RAM) strike(b, 'ram', a);
    } else if (hit * (boosting ? (b.remote || pushing ? 1.8 : 3) : 1) * (pushing?.spec.heavy ? 1.7 : 1) >= RAM)
      strike(a, 'ram', b);
  }

  // ----- how the rivals fight -----
  // where a rival would like to be on the road, or undefined to leave it to its racing
  function guide(r) {
    if (!on || r.done) return undefined;
    const b = other(r).b,
      skill = [0.45, 0.7, 0.92][level] ?? 0.7;
    for (const o of oils) {
      const d = ((o.u - r.u + N) % N) * ds;
      if (d > 1 && d < 38 && o.dodge < skill && Math.abs(o.lat - r.lat) < 1.9)
        return o.lat > 0 ? o.lat - 2.4 : o.lat + 2.4;
    }
    if (b.mad > 0) {
      const gap = (me.prog - r.prog) * ds;
      if (Math.abs(gap) < 5 && Math.abs(me.lat - r.lat) < 3.6 && !me.done) return me.lat;
    }
    if (!b.item)
      for (const row of rows) {
        const d = ((row.i - r.u + N) % N) * ds;
        if (d < 3 || d > 75) continue;
        let best = null;
        for (const c of row.crates)
          if (c.away <= 0 && (!best || Math.abs(c.lat - r.lat) < Math.abs(best.lat - r.lat))) best = c;
        if (best) return best.lat;
      }
    return undefined;
  }
  function think(r, dt) {
    const b = r.b;
    // rough drivers swerve at you more often, clean ones never do, and one you have hit comes for you
    if (r.d.temper !== 'clean') b.madIn -= dt * (r.sore > 0 ? 3 : r.d.temper === 'hard' ? 1.4 : 0.8);
    if (b.madIn < 0) {
      b.mad = 1.6;
      b.madIn = [16, 11, 7][level] + Math.random() * 10;
    }
    if (!b.item) return;
    b.wait -= dt;
    if (b.wait > 0) return;
    const near = (from, to) =>
      all().some((o) => o !== r && free(o) && (o.prog - r.prog) * ds > from && (o.prog - r.prog) * ds < to);
    const go =
      b.item === 'shock'
        ? near(-SHOCK_REACH + 6, SHOCK_REACH - 6)
        : b.item === 'oil'
          ? near(-70, -4)
          : b.item === 'shield'
            ? near(-60, 60)
            : b.item === 'smoke'
              ? near(-45, -5)
              : b.item === 'drone'
                ? near(12, DRONE_REACH - 30)
                : b.item === 'hop'
                  ? oils.some((o) => {
                      const d = ((o.u - r.u + N) % N) * ds;
                      return d > 4 && d < 14 && Math.abs(o.lat - r.lat) < 1.8;
                    }) || drones.some((d) => d.to === r && (r.prog - d.prog) * ds < 9)
                  : near(2, LEECH_REACH - 40);
    if (go) use(r);
    else if (b.wait < -25) {
      b.item = null;
    } // held on to for nothing: swaps it for another
  }

  // ----- every physics step of a battle race -----
  function update(dt) {
    if (!on) return;
    clock += dt;
    for (const c of crates) if (c.away > 0) c.away -= dt;
    for (const o of oils) {
      o.t -= dt;
      o.age += dt;
    }
    if (oils.length && oils.some((o) => o.t <= 0)) oils = oils.filter((o) => o.t > 0);
    const racers = all();
    drones = drones.filter((d) => fly(d, dt));
    for (const c of clouds) {
      c.t -= dt;
      c.age += dt;
    }
    if (clouds.some((c) => c.t <= 0)) clouds = clouds.filter((c) => c.t > 0);
    const thick = (c) =>
      clouds.reduce(
        (a, k) =>
          Math.max(
            a,
            Math.min(1, k.t / 2, k.age * 2) *
              Math.min(1, Math.max(0, 1.5 - Math.hypot(k.x - c.x, k.z - c.z) / SMOKE_R)),
          ),
        0,
      );
    const two = racers.find((c) => c.two),
      seen = (c) => (c && race.state === 'racing' && free(c) ? thick(c) : 0);
    game.blind(seen(me), seen(two));
    for (const c of racers) {
      if (!wheels(c)) {
        if (c.b.rise || c.hop) {
          c.hop = (c.hop || 0) + c.b.rise * dt;
          c.b.rise -= 9.81 * dt;
          if (c.hop <= 0) c.hop = c.b.rise = 0;
        }
        if (clouds.length && !c.remote && thick(c) > 0.4) c.b.drain = Math.max(c.b.drain, 0.4); // it cannot see: it lifts off
      }
      const b = c.b,
        had = b.shield > 0;
      for (const k of ['safe', 'drain', 'surge', 'mad']) if (b[k] > 0) b[k] = Math.max(0, b[k] - dt);
      if (b.whirl > 0) b.whirl = Math.max(0, b.whirl - dt);
      if (c.remote) c.turn = angle(b);
      if (c.remote && !c.bot) b.shield = c.net?.flags & 4 ? 1 : 0;
      else if (b.shield > 0) b.shield = Math.max(0, b.shield - dt);
      if (c.you && had !== b.shield > 0) game.changed();
      if (race.state !== 'racing' || !free(c) || !local(c)) continue;
      for (const k of crates)
        if (
          k.away <= 0 &&
          Math.abs(k.x - c.x) < 2 &&
          Math.abs(k.z - c.z) < 2 &&
          Math.hypot(k.x - c.x, k.z - c.z) < 1.95
        )
          take(c, k);
      for (const o of oils)
        if ((o.by !== c || o.age > 2.5) && Math.abs(o.x - c.x) < 2 && Math.hypot(o.x - c.x, o.z - c.z) < 1.75)
          if (high(c) < HIGH) {
            if (strike(c, 'oil', o.by, o)) {
              const id = o.id,
                gone = () => {
                  for (const k of oils) if (k.id === id) k.t = Math.min(k.t, 0.6);
                };
              gone();
              game.mark(gone);
            }
          }
      if (!wheels(c)) think(c, dt);
      if (c.bot)
        for (const o of racers)
          if (o.remote && !o.bot && o.net?.flags & 2 && free(o) && Math.hypot(o.x - c.x, o.z - c.z) < 3.1) {
            // another player drives into it with the nitro on
            const d = Math.hypot(o.x - c.x, o.z - c.z) || 1,
              shove = ((o.vx - c.vx) * (c.x - o.x) + (o.vz - c.vz) * (c.z - o.z)) / d;
            if (shove * 1.8 > RAM) strike(c, 'ram', o);
          }
    }
    for (const c of racers) {
      if (!wheels(c) || !(c.b.whirl > 0)) continue;
      const s = wheels(c).state,
        k = 1 - 0.75 * dt;
      s.vx *= k;
      s.vz *= k;
      if (Math.random() < 0.6)
        game.emit(s.x, s.y + 0.2, s.z, (Math.random() - 0.5) * 3, 0.9, (Math.random() - 0.5) * 3, 0.8, 1.2, 0, 0.4);
    }
    game.before = { x: car.state.vx, z: car.state.vz };
    if (two) game.before2 = { x: two.wheels.state.vx, z: two.wheels.state.vz };
  }
  // what you may do with the controls: a car that is going round only rolls on
  function input(inp, c = me) {
    if (!on || !c.b) return inp;
    if (c.b.whirl > 0)
      return {
        ...inp,
        throttle: 0,
        brake: Math.min(inp.brake, 0.4),
        steer: inp.steer * 0.4,
        handbrake: false,
        boost: false,
      };
    if (c.b.drain > 0) return { ...inp, throttle: inp.throttle * 0.5, boost: false };
    return inp;
  }
  const angle = (b) => {
    if (b.whirl <= 0) return 0;
    const k = 1 - b.whirl / WHIRL;
    return b.side * Math.PI * 2 * (1 - (1 - k) ** 2);
  };

  // ----- drawing -----
  function put(mesh, i, x, y, z, s, turn = 0) {
    q.setFromAxisAngle(up, turn);
    mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q, s3.set(s, s, s)));
  }
  function draw(dt) {
    if (!on) return;
    const a = angle(me.b);
    car.whirl = game.inside() ? Math.sin(a * 2) * 0.12 : a; // from the seat the world must not swing round
    for (const r of race.rivals) if (r.two) r.wheels.whirl = angle(r.b);
    for (const c of crates) {
      const s = c.away > 0 ? Math.max(0, 1 - c.away / 0.5) : 1,
        t = clock * 1.8 + c.k;
      put(gem, c.k, c.x, c.y + 0.95 + Math.sin(t) * 0.1, c.z, s, t);
      put(halo, c.k, c.x, c.y + 0.09, c.z, s);
    }
    for (let i = 0; i < MAX_OIL; i++) {
      const o = oils[i];
      for (const k of [slick, rim])
        if (o) put(k, i, o.x, o.y + 0.07, o.z, Math.max(0, Math.min(1, 0.35 + o.age * 3, o.t * 1.6)), o.id);
        else put(k, i, 0, -50, 0, 0);
    }
    for (const o of [gem, halo, slick, rim]) o.instanceMatrix.needsUpdate = true;
    for (const r of rings) {
      r.t += dt;
      const k = r.t / 0.55;
      r.o.scale.setScalar(k < 1 ? 1 + k * SHOCK_REACH : 0.001);
      r.o.material.opacity = k < 1 ? 0.9 * (1 - k) : 0;
    }
    for (let i = 0; i < MAX_DRONES; i++) {
      const g = flyers[i];
      let d = drones[i];
      if (kept) {
        const s = shown[i];
        d = null;
        if (s) {
          const k = Math.min(s.path.length / 4 - 1, Math.floor(s.t * 60)) * 4;
          d = { x: s.path[k], y: s.path[k + 1], z: s.path[k + 2], yaw: s.path[k + 3] };
        }
      }
      if (d && d.x !== undefined) {
        g.scale.setScalar(1);
        g.position.set(d.x, d.y + Math.sin(clock * 9) * 0.04, d.z);
        g.rotation.set(0.14, d.yaw, 0);
      } else g.scale.setScalar(0.001);
    }
    for (let i = 0; i < MAX_SMOKE; i++) {
      const c = clouds[i],
        P = puffs[i];
      P.mat.opacity = c ? 0.62 * Math.min(1, c.t / 2, c.age * 3) : 0;
      P.list.forEach((o, k) => {
        if (!c) {
          o.scale.setScalar(0.001);
          return;
        }
        const a = k * 2.4 + c.x,
          r = SMOKE_R * 0.62 * Math.sqrt(k / PUFFS),
          grow = Math.min(1, 0.3 + c.age * 1.4);
        o.position.set(
          c.x + Math.cos(a) * r * grow,
          c.y + 1 + (k % 3) * 0.75 + c.age * 0.12,
          c.z + Math.sin(a) * r * grow,
        );
        o.scale.setScalar((4.2 + (k % 3)) * grow);
      });
    }
    let n = 0;
    for (const c of [me, ...race.rivals]) {
      if (!(c.b?.shield > 0) || n >= MAX_SHIELDS) continue;
      const p = c.you ? car.mesh.position : c.mesh.position,
        g = shields[n++],
        s = 1 + 0.02 * Math.sin(clock * 7) - (local(c) && c.b.shield < 1.5 ? 0.1 * (Math.sin(clock * 22) > 0) : 0);
      g.position.set(p.x, p.y + 0.6, p.z);
      g.rotation.y = c.you ? car.mesh.rotation.y : c.mesh.rotation.y;
      g.scale.set(1.5 * s, 1.15 * s, 2.75 * s);
      g.visible = !(c.you && game.inside());
    }
    for (; n < MAX_SHIELDS; n++) shields[n].scale.setScalar(0.001);
  }

  // ----- the replay: the crates, oil, rings and shields as they were, from the start of the race -----
  let kept = null;
  const quiet = () => {
    for (const r of rings) {
      r.t = 9;
      r.o.material.opacity = 0;
    }
  };
  function replayStart() {
    if (!on) return;
    const list = [me, ...race.rivals].filter((c) => c.b);
    shown.length = 0;
    kept = { clouds, oils, away: crates.map((c) => c.away), shields: list.map((c) => [c.b, c.b.shield]) };
    oils = [];
    clouds = [];
    for (const c of crates) c.away = 0;
    for (const [b] of kept.shields) b.shield = 0;
    quiet();
  }
  function replayStep(dt) {
    if (!kept) return;
    clock += dt;
    for (const c of crates) if (c.away > 0) c.away -= dt;
    for (const o of oils) {
      o.t -= dt;
      o.age += dt;
    }
    oils = oils.filter((o) => o.t > 0);
    for (const c of clouds) {
      c.t -= dt;
      c.age += dt;
    }
    clouds = clouds.filter((c) => c.t > 0);
    for (const s of shown) s.t += dt;
    for (let i = shown.length - 1; i >= 0; i--) if (shown[i].t * 60 > shown[i].path.length / 4) shown.splice(i, 1);
    for (const [b] of kept.shields) b.shield = Math.max(0, b.shield - dt);
    draw(dt);
  }
  function replayEnd() {
    if (!kept) return;
    oils = kept.oils;
    clouds = kept.clouds;
    crates.forEach((c, i) => {
      c.away = kept.away[i];
    });
    for (const [b, v] of kept.shields) b.shield = v;
    kept = null;
    quiet();
    draw(0);
  }

  // ----- online: something another player did. Their numbers are checked before they are used -----
  function act(n, a) {
    if (!on) return;
    const r = race.rivals.find((o) => o.n === n);
    if (!r || !Array.isArray(a)) return;
    other(r);
    const [kind, x, y, id] = a;
    if (kind === ACT.crate) {
      const c = crates[x];
      if (c && Math.hypot(c.x - r.x, c.z - r.z) < 70) {
        c.away = BACK_AFTER;
      }
    } else if (kind === ACT.shock) {
      if (clock - (r.shockAt ?? -9) > 1.5) {
        r.shockAt = clock;
        shock(r);
      }
    } else if (kind === ACT.oil) {
      if (
        Math.hypot(x / 100 - r.x, y / 100 - r.z) < 70 &&
        Math.floor(id / 10000) === n &&
        clock - (r.oilAt ?? -9) > 1
      ) {
        r.oilAt = clock;
        pour(x / 100, y / 100, r, id);
      }
    } else if (kind === ACT.leech) {
      const t = x === game.myN() ? mine() : race.rivals.find((o) => o.n === x);
      if (t && clock - (r.leechAt ?? -9) > 1.5 && (t.prog - r.prog) * ds < LEECH_REACH + 80) {
        r.leechAt = clock;
        leech(r, other2(t));
      }
    } else if (kind === ACT.drone) {
      const t = x === game.myN() ? mine() : race.rivals.find((o) => o.n === x);
      if (t && t !== r && clock - (r.droneAt ?? -9) > 1 && (t.prog - r.prog) * ds < DRONE_REACH + 80) {
        r.droneAt = clock;
        launch(r, other2(t));
      }
    } else if (kind === ACT.smoke) {
      if (Math.hypot(x / 100 - r.x, y / 100 - r.z) < 70 && clock - (r.smokeAt ?? -9) > 1) {
        r.smokeAt = clock;
        puff(x / 100, y / 100, r);
      }
    } else if (kind === ACT.hop) {
      if (!(r.hop > 0)) {
        r.b.rise = HOP;
        game.fx('hop', loud(r));
      }
    } else if (kind === ACT.hit) {
      const way = WAYS[y] ?? 'shock',
        o = oils.find((k) => k.id === id);
      if (o) o.t = Math.min(o.t, 0.6);
      if (way !== 'leech') {
        r.b.whirl = WHIRL;
        r.b.side = 1;
        game.fx('spin', loud(r));
      }
      if (x === game.myN() && clock - (r.hitAt ?? -9) > 1) {
        r.hitAt = clock;
        scored(r, way);
      }
    }
  }
  const other2 = (t) => (t.you ? t : other(t));

  return {
    start,
    stop,
    update,
    draw,
    input,
    act,
    // host: where a computer driver would like to be, and the state it tells the others
    guide: (r) => guide(r),
    flagsOf: (r) => (on && r.b ? (r.b.shield > 0 ? 4 : 0) | (lives ? Math.max(0, r.b.hp) << 3 : 0) : 0),
    replayStart,
    replayStep,
    replayEnd,
    // who: player 2 of two on one screen, or nobody for yourself
    use: (who) => use(who ? other(who) : undefined),
    get on() {
      return on;
    },
    get item() {
      return me.b.item;
    },
    get shield() {
      return me.b.shield;
    },
    get hits() {
      return me.hits;
    },
    get taken() {
      return me.taken;
    },
    get lives() {
      return lives ? me.b.hp : 0;
    },
    get flags() {
      return on ? (me.b.shield > 0 ? 4 : 0) | (lives ? Math.max(0, me.b.hp) << 3 : 0) : 0;
    },
    set lives(v) {
      if (lives && Number.isInteger(v) && v > 0 && v <= LIVES) me.b.hp = v;
    }, // back after the page was loaded again
    get full() {
      return lives;
    },
    give(kind) {
      me.b.item = kind;
      game.changed();
    }, // for tests only
    debug: {
      get me() {
        return me;
      },
      crates,
      rows,
      get oils() {
        return oils;
      },
      get drones() {
        return drones;
      },
      get clouds() {
        return clouds;
      },
      get shown() {
        return shown;
      },
      strike,
      all,
    },
  };
}
