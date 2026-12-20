// Battle races: crates on the road hold powers that the racers use on one another, and a hard ram with
// the nitro on turns the other car round. Your rivals play by the same rules as you. Online, every
// player's own computer decides what happens to their car, and tells the others.
import * as THREE from 'three';

export const POWERS = {
  shock: { name: 'Shockwave', tip: 'Spins every car close to you', icon: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5" opacity=".7"/><circle cx="12" cy="12" r="10" opacity=".4"/>' },
  oil: { name: 'Oil slick', tip: 'Drops behind you', icon: '<path d="M12 2.5c4 5.2 6.5 8.400 6.500 11.600a6.500 6.500 0 0 1-13 0C5.500 10.900 8 7.700 12 2.500z"/>' },
  shield: { name: 'Shield', tip: 'Blocks the next attack', icon: '<path d="M12 2.500l8 3v6c0 5-3.400 8.300-8 10-4.600-1.700-8-5-8-10v-6z"/>' },
  leech: { name: 'Leech', tip: 'Steals the nitro of the car ahead', icon: '<path d="M13.500 2L5 13.500h6L9.500 22 19 10h-6.500z"/>' },
};
const KINDS = Object.keys(POWERS);
const LATS = [-2.5, 0, 2.5], ROW_EVERY = 380, FIRST_ROW = 230;     // metres
const BACK_AFTER = 2.5;                   // seconds until a crate that was taken is there again
const SHOCK_REACH = 26, LEECH_REACH = 220, OIL_LASTS = 30, SHIELD_LASTS = 10;
const WHIRL = 1.25, SAFE = 4;             // seconds a hit car goes round for, and cannot be hit again after
const RAM = 4.5;                          // m/s of shove that turns a car round
const MAX_OIL = 24, MAX_RINGS = 6, MAX_SHIELDS = 6;
const WAIT = [[3, 7], [1.6, 4.5], [0.8, 2.6]];      // how long a rival holds on to a power: easy, normal, hard
// what is sent to the other players: [race, kind, ...numbers]
const ACT = { crate: 1, shock: 2, oil: 3, leech: 4, hit: 5 };
const WAYS = ['shock', 'oil', 'ram', 'leech'];

// game: { car, race, note, say(text), fx(kind, loud), emit, shake(k), send(a), myN(), inside(), changed() }
export function createBattle(scene, track, info, game) {
  const { N, px, pz } = track, ds = track.spacing, { car, race } = game;
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  // ----- the crates: one drawing call for all of them, and one for the rings under them -----
  const crates = [], rows = [];
  for (let d = FIRST_ROW; d < N * ds - 120; d += ROW_EVERY) {
    const i = Math.round(d / ds) % N, row = { i, crates: [] };
    for (const lat of LATS) {
      const x = px[i] - info.fz[i] * lat, z = pz[i] + info.fx[i] * lat;
      const c = { k: crates.length, i, lat, x, z, y: track.groundHeight(x, z, i), away: 0 };
      crates.push(c); row.crates.push(c);
    }
    rows.push(row);
  }
  const gem = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.52), new THREE.MeshStandardMaterial({ color: '#ffb347', emissive: '#ff8a1e', emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.2, flatShading: true }), crates.length);
  const halo = new THREE.InstancedMesh(new THREE.RingGeometry(0.75, 0.95, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), crates.length);
  const slick = new THREE.InstancedMesh(new THREE.CircleGeometry(1.5, 26).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#07070b', roughness: 0.06, metalness: 0.75, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 }), MAX_OIL);
  // black oil on a dark road cannot be seen in time, so it has a coloured sheen round its edge
  const rim = new THREE.InstancedMesh(new THREE.RingGeometry(1.22, 1.56, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#b56bff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }), MAX_OIL);
  slick.renderOrder = 1; rim.renderOrder = 2;
  for (const o of [gem, halo, slick, rim]) { o.frustumCulled = false; group.add(o); }
  // shields and shockwaves are made beforehand, so nothing has to be prepared in the middle of a race
  // a thin bubble: clear in the middle, glowing where you look along its edge
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN; varying vec3 vE; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 vN; varying vec3 vE; void main() { float e = pow(1.0 - abs(dot(normalize(vN), normalize(vE))), 2.6); gl_FragColor = vec4(vec3(0.25, 0.6, 1.0) * (0.05 + e * 0.95), 1.0); }',
  });
  const ball = new THREE.SphereGeometry(1, 40, 26);
  const shields = Array.from({ length: MAX_SHIELDS }, () => { const o = new THREE.Mesh(ball, shieldMat); o.frustumCulled = false; group.add(o); return o; });
  const ringGeo = new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
  const rings = Array.from({ length: MAX_RINGS }, () => { const o = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); o.frustumCulled = false; group.add(o); return { o, t: 9 }; });

  let on = false, level = 1, clock = 0, oils = [], oilN = 0, ringAt = 0;
  const fresh = () => ({ item: null, wait: 0, shield: 0, whirl: 0, side: 1, safe: 0, drain: 0, surge: 0, mad: 0, madIn: 6 + Math.random() * 8 });
  const me = { you: true, name: 'You', b: fresh(), hits: 0, taken: 0 };

  // Everyone in the race looks the same from here: where they are, how they move, and their state b.
  function mine() { const s = car.state; me.x = s.x; me.z = s.z; me.y = s.y; me.vx = s.vx; me.vz = s.vz; me.lat = s.lat; me.prog = race.mine.prog; me.done = race.mine.done; return me; }
  function other(r) { r.b ??= fresh(); r.vx = (r.net && !r.stale) ? r.net.vx : r.fx * r.v; r.vz = (r.net && !r.stale) ? r.net.vz : r.fz * r.v; return r; }
  const all = () => [mine(), ...race.rivals.map(other)];
  const free = (c) => !c.done && !c.out;
  const local = (c) => c.you || !c.remote;          // this computer decides what happens to it

  function start(lv = 1) {
    stop(); on = true; level = lv; group.visible = true; clock = 0;
    for (const c of crates) c.away = 0;
    for (const r of race.rivals) r.b = fresh();
    me.b = fresh(); me.hits = me.taken = 0; me.b.safe = 3;
    race.guide = guide; race.onTouch = touched;
    draw(0); game.changed();
  }
  function stop() {
    on = false; group.visible = false; oils = []; car.whirl = 0; me.b = fresh(); race.guide = race.onTouch = null;
    for (const r of rings) { r.t = 9; r.o.material.opacity = 0; }
    game.changed();
  }

  // ----- picking up and using -----
  // the further back you are, the more you get to attack with; in front there is more to defend with
  function draws(c) {
    const order = all().filter((o) => !o.out).sort((a, b) => b.prog - a.prog), back = order.length > 1 ? order.indexOf(c) / (order.length - 1) : 0;
    const w = { shock: 3, oil: 3 - 2 * back, shield: 3 - 1.5 * back, leech: back > 0 ? 1 + 3 * back : 0 };
    let x = Math.random() * KINDS.reduce((a, k) => a + w[k], 0);
    for (const k of KINDS) { x -= w[k]; if (x < 0) return k; }
    return 'shock';
  }
  function take(c, crate) {
    crate.away = BACK_AFTER; game.mark(() => { crate.away = BACK_AFTER; });
    if (c.you) { game.send([ACT.crate, crate.k]); game.fx('pick', 1); }
    if (c.b.item) return;
    c.b.item = draws(c);
    const [a, b] = WAIT[level] ?? WAIT[1]; c.b.wait = a + Math.random() * (b - a);
    if (c.you) game.changed();
  }
  const loud = (c) => Math.max(0, 1 - Math.hypot(c.x - car.state.x, c.z - car.state.z) / 110);
  function ahead(c) {
    let best = null, gap = LEECH_REACH;
    for (const o of all()) { if (o === c || !free(o)) continue; const d = (o.prog - c.prog) * ds; if (d > 0 && d < gap) { gap = d; best = o; } }
    return best;
  }
  function use(c = mine()) {
    const kind = c.b.item;
    if (!on || !kind || race.state !== 'racing' || !free(c) || c.b.whirl > 0) return false;
    if (kind === 'shock') { shock(c); if (c.you) game.send([ACT.shock]); }
    else if (kind === 'oil') {
      const f = c.you ? [Math.sin(car.state.yaw), Math.cos(car.state.yaw)] : [c.fx, c.fz], x = c.x - f[0] * 3.6, z = c.z - f[1] * 3.6, id = (c.you ? game.myN() * 10000 : 0) + (++oilN % 10000);
      pour(x, z, c, id); if (c.you) game.send([ACT.oil, Math.round(x * 100), Math.round(z * 100), id]);
    } else if (kind === 'shield') { c.b.shield = SHIELD_LASTS; game.mark(() => { c.b.shield = SHIELD_LASTS; }); game.fx('shield', loud(c)); }
    else if (kind === 'leech') {
      const t = ahead(c);
      if (!t) { if (c.you) game.note('Nobody close enough in front to steal from'); return false; }
      leech(c, t); if (c.you && t.remote) game.send([ACT.leech, t.n]);
    }
    c.b.item = null;
    if (c.you) game.changed();
    return true;
  }
  function shock(c) {
    const { x, y, z } = c, ring = () => { const r = rings[ringAt++ % MAX_RINGS]; r.t = 0; r.o.position.set(x, y + 0.35, z); };
    ring(); game.mark(ring);
    game.fx('shock', loud(c));
    if (loud(c) > 0.6) game.shake(0.6);
    for (const o of all()) if (o !== c && local(o) && free(o) && Math.hypot(o.x - c.x, o.z - c.z) < SHOCK_REACH) strike(o, 'shock', c);
  }
  function pour(x, z, by, id) {
    if (oils.length >= MAX_OIL) oils.shift();
    oils.push({ x, z, y: track.groundHeight(x, z), by, id, t: OIL_LASTS, age: 0, u: 0, lat: 0, dodge: Math.random() });
    const y = track.groundHeight(x, z); game.mark(() => { if (oils.length >= MAX_OIL) oils.shift(); oils.push({ x, z, y, id, t: OIL_LASTS, age: 0 }); });
    const o = oils[oils.length - 1], at = {}; track.nearestExact(x, z, at); o.u = at.i; o.lat = at.lat;
    game.fx('oil', loud(by));
  }
  // the thief's bottle is filled from the victim's, unless a shield is in the way
  function leech(c, t) {
    game.fx('leech', Math.max(loud(c), loud(t)));
    for (let k = 0; k < 16; k++) { const a = k / 15; game.emit(t.x + (c.x - t.x) * a, (t.y ?? 0) + 0.7 + ((c.y ?? 0) - (t.y ?? 0)) * a, t.z + (c.z - t.z) * a, 0, 0.6, 0, 0.4, 0.6, 3, 0.8); }
    const blocked = t.b.shield > 0;
    if (!blocked) { if (c.you) car.nitro = 1; else c.b.surge = 2.6; }
    if (local(t)) strike(t, 'leech', c);
    else if (blocked) game.note(`${t.name}'s shield stopped you`);
  }

  // ----- being hit -----
  const SAY = { shock: ['’s shockwave spun you', 'Your shockwave spun '], oil: ['’s oil spun you', 'Your oil spun '], ram: [' rammed you', 'You rammed '], leech: [' stole your nitro', 'You stole the nitro of '] };
  // returns true if it got through. by: who did it
  function strike(c, way, by, oil = null) {
    if (!local(c) || !free(c) || race.state !== 'racing' || c.b.safe > 0) return false;
    const b = c.b;
    if (b.shield > 0) {
      b.shield = 0; game.mark(() => { b.shield = 0; }); b.safe = 0.8; game.fx('block', loud(c));
      if (c.you) game.note(`Your shield stopped ${by && !by.you ? `${by.name}` : 'it'}`); else if (by?.you) game.note(`${c.name}'s shield stopped you`);
      return false;
    }
    if (way === 'leech') {
      b.drain = 2; b.safe = 1.5;
      if (c.you) { car.nitro = 0; game.shake(0.3); }
    } else {
      b.whirl = WHIRL; b.side = Math.random() < 0.5 ? 1 : -1; b.safe = SAFE; b.drain = 0;
      if (c.you) { car.damage = Math.min(1, car.damage + 0.04); game.shake(1); } else { race.upset(c, 'whirl'); c.power = Math.max(0.7, c.power * 0.985); }
      game.fx('spin', loud(c));
    }
    if (c.you) { me.taken++; game.note(by && !by.you ? by.name + SAY[way][0] : 'You hit the oil'); game.send([ACT.hit, by?.n ?? (by?.you ? game.myN() : 0), WAYS.indexOf(way), oil?.id ?? 0]); game.changed(); }
    else if (by?.you) scored(c, way);
    return true;
  }
  function scored(c, way) { me.hits++; game.note(SAY[way][1] + c.name); game.fx('score', 1); game.changed(); }

  // Two cars have touched at `hit` m/s. Whoever was driving into the other is the one ramming.
  function touched(r, hit) {
    if (!on || hit < 1.2) return;
    const a = mine(), b = other(r), d = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = (b.x - a.x) / d, nz = (b.z - a.z) / d;
    const into = game.before ? game.before.x * nx + game.before.z * nz : a.vx * nx + a.vz * nz, back = -(b.vx * nx + b.vz * nz);
    const boosting = b.remote ? !!(b.net?.flags & 2) : b.b.surge > 0 || b.b.mad > 0;
    if (into > back) { if (hit * (car.state.boost ? 1.8 : 1) >= RAM) strike(b, 'ram', a); }
    else if (hit * (boosting ? (b.remote ? 1.8 : 3) : 1) >= RAM) strike(a, 'ram', b);
  }

  // ----- how the rivals fight -----
  // where a rival would like to be on the road, or undefined to leave it to its racing
  function guide(r) {
    if (!on || r.done) return undefined;
    const b = other(r).b, skill = [0.45, 0.7, 0.92][level] ?? 0.7;
    for (const o of oils) {
      const d = ((o.u - r.u + N) % N) * ds;
      if (d > 1 && d < 38 && o.dodge < skill && Math.abs(o.lat - r.lat) < 1.9) return o.lat > 0 ? o.lat - 2.4 : o.lat + 2.4;
    }
    if (b.mad > 0) { const gap = (me.prog - r.prog) * ds; if (Math.abs(gap) < 5 && Math.abs(me.lat - r.lat) < 3.6 && !me.done) return me.lat; }
    if (!b.item) for (const row of rows) {
      const d = ((row.i - r.u + N) % N) * ds;
      if (d < 3 || d > 75) continue;
      let best = null; for (const c of row.crates) if (c.away <= 0 && (!best || Math.abs(c.lat - r.lat) < Math.abs(best.lat - r.lat))) best = c;
      if (best) return best.lat;
    }
    return undefined;
  }
  function think(r, dt) {
    const b = r.b;
    b.madIn -= dt; if (b.madIn < 0) { b.mad = 1.6; b.madIn = [16, 11, 7][level] + Math.random() * 10; }
    if (!b.item) return;
    b.wait -= dt; if (b.wait > 0) return;
    const near = (from, to) => all().some((o) => o !== r && free(o) && (o.prog - r.prog) * ds > from && (o.prog - r.prog) * ds < to);
    const go = b.item === 'shock' ? near(-SHOCK_REACH + 6, SHOCK_REACH - 6) : b.item === 'oil' ? near(-70, -4) : b.item === 'shield' ? near(-60, 60) : near(2, LEECH_REACH - 40);
    if (go) use(r); else if (b.wait < -25) { b.item = null; }        // held on to for nothing: swaps it for another
  }

  // ----- every physics step of a battle race -----
  function update(dt) {
    if (!on) return;
    clock += dt;
    for (const c of crates) if (c.away > 0) c.away -= dt;
    for (const o of oils) { o.t -= dt; o.age += dt; }
    if (oils.length && oils.some((o) => o.t <= 0)) oils = oils.filter((o) => o.t > 0);
    const racers = all();
    for (const c of racers) {
      const b = c.b, had = b.shield > 0;
      for (const k of ['safe', 'drain', 'surge', 'mad']) if (b[k] > 0) b[k] = Math.max(0, b[k] - dt);
      if (b.whirl > 0) b.whirl = Math.max(0, b.whirl - dt);
      if (c.remote) { b.shield = c.net?.flags & 4 ? 1 : 0; c.turn = angle(b); }
      else if (b.shield > 0) b.shield = Math.max(0, b.shield - dt);
      if (c.you && had !== b.shield > 0) game.changed();
      if (race.state !== 'racing' || !free(c) || !local(c)) continue;
      for (const k of crates) if (k.away <= 0 && Math.abs(k.x - c.x) < 2 && Math.abs(k.z - c.z) < 2 && Math.hypot(k.x - c.x, k.z - c.z) < 1.95) take(c, k);
      for (const o of oils) if ((o.by !== c || o.age > 2.5) && Math.abs(o.x - c.x) < 2 && Math.hypot(o.x - c.x, o.z - c.z) < 1.75) { if (strike(c, 'oil', o.by, o)) { const id = o.id, gone = () => { for (const k of oils) if (k.id === id) k.t = Math.min(k.t, 0.6); }; gone(); game.mark(gone); } }
      if (!c.you) think(c, dt);
    }
    if (me.b.whirl > 0) {
      const s = car.state, k = 1 - 0.75 * dt; s.vx *= k; s.vz *= k;
      if (Math.random() < 0.6) game.emit(s.x, s.y + 0.2, s.z, (Math.random() - 0.5) * 3, 0.9, (Math.random() - 0.5) * 3, 0.8, 1.2, 0, 0.4);
    }
    game.before = { x: car.state.vx, z: car.state.vz };
  }
  // what you may do with the controls: a car that is going round only rolls on
  function input(inp) {
    if (!on) return inp;
    if (me.b.whirl > 0) return { ...inp, throttle: 0, brake: Math.min(inp.brake, 0.4), steer: inp.steer * 0.4, handbrake: false, boost: false };
    if (me.b.drain > 0) return { ...inp, throttle: inp.throttle * 0.5, boost: false };
    return inp;
  }
  const angle = (b) => { if (b.whirl <= 0) return 0; const k = 1 - b.whirl / WHIRL; return b.side * Math.PI * 2 * (1 - (1 - k) ** 2); };

  // ----- drawing -----
  function put(mesh, i, x, y, z, s, turn = 0) { q.setFromAxisAngle(up, turn); mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q, s3.set(s, s, s))); }
  function draw(dt) {
    if (!on) return;
    const a = angle(me.b); car.whirl = game.inside() ? Math.sin(a * 2) * 0.12 : a;          // from the seat the world must not swing round
    for (const c of crates) {
      const s = c.away > 0 ? Math.max(0, 1 - c.away / 0.5) : 1, t = clock * 1.8 + c.k;
      put(gem, c.k, c.x, c.y + 0.95 + Math.sin(t) * 0.1, c.z, s, t); put(halo, c.k, c.x, c.y + 0.09, c.z, s);
    }
    for (let i = 0; i < MAX_OIL; i++) { const o = oils[i]; for (const k of [slick, rim]) if (o) put(k, i, o.x, o.y + 0.07, o.z, Math.max(0, Math.min(1, 0.35 + o.age * 3, o.t * 1.6)), o.id); else put(k, i, 0, -50, 0, 0); }
    for (const o of [gem, halo, slick, rim]) o.instanceMatrix.needsUpdate = true;
    for (const r of rings) { r.t += dt; const k = r.t / 0.55; r.o.scale.setScalar(k < 1 ? 1 + k * SHOCK_REACH : 0.001); r.o.material.opacity = k < 1 ? 0.9 * (1 - k) : 0; }
    let n = 0;
    for (const c of [me, ...race.rivals]) {
      if (!(c.b?.shield > 0) || n >= MAX_SHIELDS) continue;
      const p = c.you ? car.mesh.position : c.mesh.position, g = shields[n++], s = 1 + 0.02 * Math.sin(clock * 7) - (local(c) && c.b.shield < 1.5 ? 0.1 * (Math.sin(clock * 22) > 0) : 0);
      g.position.set(p.x, p.y + 0.6, p.z); g.rotation.y = c.you ? car.mesh.rotation.y : c.mesh.rotation.y; g.scale.set(1.5 * s, 1.15 * s, 2.75 * s); g.visible = !(c.you && game.inside());
    }
    for (; n < MAX_SHIELDS; n++) shields[n].scale.setScalar(0.001);
  }

  // ----- the replay: the crates, oil, rings and shields as they were, from the start of the race -----
  let kept = null;
  const quiet = () => { for (const r of rings) { r.t = 9; r.o.material.opacity = 0; } };
  function replayStart() {
    if (!on) return;
    const list = [me, ...race.rivals].filter((c) => c.b);
    kept = { oils, away: crates.map((c) => c.away), shields: list.map((c) => [c.b, c.b.shield]) };
    oils = []; for (const c of crates) c.away = 0; for (const [b] of kept.shields) b.shield = 0; quiet();
  }
  function replayStep(dt) {
    if (!kept) return;
    clock += dt;
    for (const c of crates) if (c.away > 0) c.away -= dt;
    for (const o of oils) { o.t -= dt; o.age += dt; }
    oils = oils.filter((o) => o.t > 0);
    for (const [b] of kept.shields) b.shield = Math.max(0, b.shield - dt);
    draw(dt);
  }
  function replayEnd() {
    if (!kept) return;
    oils = kept.oils; crates.forEach((c, i) => { c.away = kept.away[i]; }); for (const [b, v] of kept.shields) b.shield = v;
    kept = null; quiet(); draw(0);
  }

  // ----- online: something another player did. Their numbers are checked before they are used -----
  function act(n, a) {
    if (!on) return;
    const r = race.rivals.find((o) => o.n === n); if (!r || !Array.isArray(a)) return;
    other(r);
    const [kind, x, y, id] = a;
    if (kind === ACT.crate) { const c = crates[x]; if (c && Math.hypot(c.x - r.x, c.z - r.z) < 70) { c.away = BACK_AFTER; } }
    else if (kind === ACT.shock) { if (clock - (r.shockAt ?? -9) > 1.5) { r.shockAt = clock; shock(r); } }
    else if (kind === ACT.oil) { if (Math.hypot(x / 100 - r.x, y / 100 - r.z) < 70 && Math.floor(id / 10000) === n && clock - (r.oilAt ?? -9) > 1) { r.oilAt = clock; pour(x / 100, y / 100, r, id); } }
    else if (kind === ACT.leech) { const t = x === game.myN() ? mine() : race.rivals.find((o) => o.n === x); if (t && clock - (r.leechAt ?? -9) > 1.5 && (t.prog - r.prog) * ds < LEECH_REACH + 80) { r.leechAt = clock; leech(r, other2(t)); } }
    else if (kind === ACT.hit) {
      const way = WAYS[y] ?? 'shock', o = oils.find((k) => k.id === id); if (o) o.t = Math.min(o.t, 0.6);
      if (way !== 'leech') { r.b.whirl = WHIRL; r.b.side = 1; game.fx('spin', loud(r)); }
      if (x === game.myN() && clock - (r.hitAt ?? -9) > 1) { r.hitAt = clock; scored(r, way); }
    }
  }
  const other2 = (t) => (t.you ? t : other(t));

  return {
    start, stop, update, draw, input, act, replayStart, replayStep, replayEnd, use: () => use(),
    get on() { return on; }, get item() { return me.b.item; }, get shield() { return me.b.shield; }, get hits() { return me.hits; }, get taken() { return me.taken; },
    get flags() { return on && me.b.shield > 0 ? 4 : 0; },
    give(kind) { me.b.item = kind; game.changed(); },           // for tests only
    debug: { get me() { return me; }, crates, rows, get oils() { return oils; }, strike, all },
  };
}
