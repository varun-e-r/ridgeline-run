// Human figures for the crowd, the marshals and the drivers. The models are animated characters;
// each is frozen into a still pose here so that hundreds can be drawn cheaply.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const FILES = ['man', 'woman', 'womancasual', 'dress', 'worker'];
const CLOTHES = /shirt|dress|jacket/i;            // the parts that get a different colour from person to person
const SHIRTS = ['#b3261e', '#1f4fa3', '#e2c53a', '#e8e8e4', '#2c7a44', '#7a3f8f', '#22252a', '#d9742a', '#3aa0b5', '#c2547a'];

// Puts a character into one moment of one of its animations and returns where every point of it is,
// in the model's own units. hands: also where its hand bones are.
function pose(gltf, clipName, at, shirt) {
  const root = gltf.scene;
  const mixer = new THREE.AnimationMixer(root);
  const clip = gltf.animations.find((a) => a.name.toLowerCase().endsWith(clipName.toLowerCase()));
  if (clip) { mixer.clipAction(clip).play(); mixer.setTime(Math.min(at * clip.duration, clip.duration * 0.98)); }
  root.updateMatrixWorld(true);
  const pos = [], col = [], idx = [], hands = [];
  const v = new THREE.Vector3(), c = new THREE.Color();
  let head = null;
  root.traverse((o) => {
    if (o.isBone && /head/i.test(o.name) && !head) head = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    if (o.isBone && /hand/i.test(o.name)) hands.push(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
    if (!o.isSkinnedMesh) return;
    o.skeleton.update();
    const g = o.geometry, p = g.attributes.position, base = pos.length / 3;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : p.count, materialIndex: 0 }];
    const vcol = new Array(p.count).fill(null);
    for (const gr of groups) {
      const m = mats[gr.materialIndex] || mats[0];
      const colour = shirt && CLOTHES.test(m.name) ? c.set(shirt).clone() : m.color.clone();
      for (let k = gr.start; k < gr.start + gr.count; k++) vcol[g.index ? g.index.getX(k) : k] = colour;
    }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      o.applyBoneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      pos.push(v.x, v.y, v.z);
      const k = vcol[i] || mats[0].color;
      col.push(k.r, k.g, k.b);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) idx.push(base + g.index.getX(k));
    else for (let k = 0; k < p.count; k++) idx.push(base + k);
  });
  mixer.stopAllAction(); mixer.uncacheRoot(root);
  return { pos, col, idx, head, hands, duration: clip ? clip.duration : 1 };
}
// How to turn a model's own units into metres with its feet on the ground: measured from it standing.
function measure(gltf, idleClip) {
  const p = pose(gltf, idleClip, 0, null).pos;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < p.length; i += 3) { minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]); minY = Math.min(minY, p[i + 1]); maxY = Math.max(maxY, p[i + 1]); minZ = Math.min(minZ, p[i + 2]); maxZ = Math.max(maxZ, p[i + 2]); }
  return { cx: (minX + maxX) / 2, y0: minY, cz: (minZ + maxZ) / 2, scale: 1.74 / (maxY - minY) };
}
const fit = (arr, M) => { const out = new Float32Array(arr.length); for (let i = 0; i < arr.length; i += 3) { out[i] = (arr[i] - M.cx) * M.scale; out[i + 1] = (arr[i + 1] - M.y0) * M.scale; out[i + 2] = (arr[i + 2] - M.cz) * M.scale; } return out; };
const fitPoint = (v, M) => new THREE.Vector3((v.x - M.cx) * M.scale, (v.y - M.y0) * M.scale, (v.z - M.cz) * M.scale);

// A moving figure: several moments of an animation stored in one shape, blended from one to the
// next as time passes. frames: how many moments; from..to: which part of the animation (0..1).
// extra(poseData): optional, returns extra points [x, y, z, ...] in model units to add (a phone in the hand).
function animated(gltf, M, clipName, frames, shirt, { from = 0, to = 1, loop = true, speed = 1, phone = false } = {}) {
  const geo = new THREE.BufferGeometry();
  const targets = [];
  let first = null, phoneAt = null;
  for (let f = 0; f < frames; f++) {
    const t = from + ((to - from) * f) / (loop ? frames : Math.max(1, frames - 1));
    const P = pose(gltf, clipName, t, shirt);
    let pts = P.pos;
    if (phone && P.hands.length) {
      // a small dark slab held up in the higher hand
      const h = P.hands.reduce((a, b) => (b.y > a.y ? b : a));
      const s = 1 / M.scale, w = 0.04 * s, hh = 0.075 * s, d = 0.006 * s, oy = 0.07 * s, oz = 0.05 * s;
      const c = [h.x, h.y + oy, h.z + oz];
      const corners = [];
      for (const dz of [-d, d]) for (const dy of [-hh, hh]) for (const dx of [-w, w]) corners.push(c[0] + dx, c[1] + dy, c[2] + dz);
      pts = pts.concat(corners);
      if (!f) {
        const base = P.pos.length / 3;
        for (const q of [[0, 1, 3, 0, 3, 2], [4, 7, 5, 4, 6, 7], [0, 4, 5, 0, 5, 1], [2, 3, 7, 2, 7, 6], [0, 2, 6, 0, 6, 4], [1, 5, 7, 1, 7, 3]]) for (const k of q) P.idx.push(base + k);
        for (let k = 0; k < 8; k++) P.col.push(0.03, 0.03, 0.035);
        phoneAt = fitPoint(new THREE.Vector3(c[0], c[1], c[2] + 0.02 * s), M);
      }
    }
    const fitted = fit(pts, M);
    if (!f) { first = P; geo.setAttribute('position', new THREE.BufferAttribute(fitted, 3)); }
    else targets.push(new THREE.BufferAttribute(fitted, 3));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(first.col, 3));
  geo.setIndex(first.idx);
  geo.computeVertexNormals();
  geo.morphAttributes.position = targets;
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 0.5;      // room for the movement
  geo.userData = { frames, loop, seconds: (first.duration * (to - from)) / speed, phoneAt };
  return geo;
}

let loading = null;
export function loadPeople() {
  if (!loading) {
    const loader = new GLTFLoader();
    loading = Promise.all(FILES.map((f) => loader.loadAsync(`assets/people/${f}.glb`))).then((g) => {
      const [man, woman, womanCasual, dress, worker] = g;
      const driverSrc = SkeletonUtils.clone(man.scene);      // taken before any posing, in its rest pose
      const crowd = [];
      let n = 0;
      const shirt = () => SHIRTS[(n++ * 3) % SHIRTS.length];
      for (const model of [man, woman, womanCasual, dress]) {
        const pre = model === man ? 'Man_' : 'Female_';
        const M = measure(model, pre + 'Idle');
        crowd.push(animated(model, M, pre + 'Clapping', 8, null));                                   // clapping
        crowd.push(animated(model, M, pre + 'Clapping', 8, shirt(), { speed: 1.3 }));
        crowd.push(animated(model, M, pre + 'Idle', 6, shirt()));                                    // standing, shifting about
        crowd.push(animated(model, M, pre + 'Jump', 8, shirt()));                                    // jumping and cheering
        crowd.push(animated(model, M, pre + 'Punch', 4, shirt(), { from: 0.3, to: 0.5, loop: false, speed: 0.12, phone: true })); // holding up a phone
        crowd.push(animated(model, M, pre + 'Idle', 6, shirt(), { speed: 0.7 }));                    // standing quietly
      }
      const marshal = animated(worker, measure(worker, 'Idle'), 'Idle', 6, null);
      return { crowd, marshal, driverSrc };
    });
    loading.catch(() => { loading = null; });   // a failed download is tried again next time
  }
  return loading;
}

const material = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

// spots: [x, y, z, yaw]. People are grouped by where they stand, so groups off screen cost nothing.
// Returns the group; call group.userData.update(dt, carPosition) every frame to keep them moving.
export function buildCrowd(people, clusters, marshals) {
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3();
  const mat = material();
  let seed = 777;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const meshes = [], phones = [];   // phones: where each held-up phone is in the world, for the camera flashes
  const place = (geo, list) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((sp, k) => {
      const sc = 0.92 + rnd() * 0.14;
      m.compose(p.set(sp[0], sp[1], sp[2]), q.setFromAxisAngle(up, sp[3]), s.set(sc, sc, sc));
      mesh.setMatrixAt(k, m);
      if (geo.userData.phoneAt) phones.push(geo.userData.phoneAt.clone().applyMatrix4(m));
    });
    const morphs = geo.morphAttributes.position;
    if (morphs?.length) mesh.morphTargetInfluences = new Array(morphs.length).fill(0);
    mesh.computeBoundingSphere();
    mesh.userData = { phase: rnd(), rate: 0.85 + rnd() * 0.3, centre: mesh.boundingSphere.center.clone() };
    group.add(mesh); meshes.push(mesh);
  };
  // most people clap or stand; a few jump, and some hold up a phone
  const WEIGHT = [3, 3, 3, 1, 2, 2];
  const pick = () => { let r = rnd() * 14; for (let k = 0; k < 6; k++) { r -= WEIGHT[k]; if (r < 0) return k; } return 0; };
  for (const cl of clusters) {
    const byKind = people.crowd.map(() => []);
    for (const sp of cl) byKind[Math.floor(rnd() * 4) * 6 + pick()].push(sp);
    byKind.forEach((list, k) => { if (list.length) place(people.crowd[k], list); });
  }
  if (marshals.length) place(people.marshal, marshals);

  // camera flashes: a handful of bright points that pop up at phones near the car
  const FLASHES = 10;
  const fPos = new Float32Array(FLASHES * 3), fLife = new Float32Array(FLASHES);
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  const fMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, map: flashTexture() });
  const flashes = new THREE.Points(fGeo, fMat);
  flashes.frustumCulled = false;
  group.add(flashes);
  let clock = 0;

  group.userData.update = (dt, car, excitement = 0) => {
    clock += dt;
    for (const mesh of meshes) {
      const d = Math.hypot(mesh.userData.centre.x - car.x, mesh.userData.centre.z - car.z);
      mesh.visible = d < 420;
      if (!mesh.visible) continue;
      const u = mesh.geometry.userData, inf = mesh.morphTargetInfluences;
      if (!inf) continue;
      // livelier as the cars go by
      mesh.userData.phase += (dt / u.seconds) * mesh.userData.rate * (d < 90 ? 1.5 : 1);
      let f;
      if (u.loop) f = (mesh.userData.phase % 1) * u.frames;
      else { const tri = Math.abs(((mesh.userData.phase * 0.5) % 1) * 2 - 1); f = tri * (u.frames - 1); }   // there and back
      const a = Math.floor(f) % u.frames, b = u.loop ? (a + 1) % u.frames : Math.min(u.frames - 1, a + 1), k = f - Math.floor(f);
      inf.fill(0);
      if (a > 0) inf[a - 1] += 1 - k;       // frame 0 is the base shape; the rest are morph targets
      if (b > 0) inf[b - 1] += k;
    }
    // flashes
    for (let i = 0; i < FLASHES; i++) {
      fLife[i] -= dt;
      if (fLife[i] <= 0) {
        fPos[i * 3 + 1] = -1000;                                   // hidden
        if (phones.length && Math.random() < dt * 1.6) {
          const ph = phones[Math.floor(Math.random() * phones.length)];
          if (Math.hypot(ph.x - car.x, ph.z - car.z) < 160) { fPos[i * 3] = ph.x; fPos[i * 3 + 1] = ph.y; fPos[i * 3 + 2] = ph.z; fLife[i] = 0.07; }
        }
      }
    }
    fGeo.attributes.position.needsUpdate = true;
  };
  return group;
}
let flashTex = null;
function flashTexture() {
  if (!flashTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    flashTex = new THREE.CanvasTexture(c);
  }
  return flashTex;
}

// ---- the driver: a jointed figure sitting in the seat with both hands on the steering wheel ----
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const wpos = (o, out) => out.setFromMatrixPosition(o.matrixWorld);
// Turns a joint so that the point `tip` (which moves with it) ends up in the direction of `target`.
function aim(bone, tip, target) {
  wpos(bone, _a);
  _b.copy(tip).sub(_a).normalize(); _c.copy(target).sub(_a).normalize();
  _q.setFromUnitVectors(_b, _c);
  bone.getWorldQuaternion(_q2); bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert()).multiply(_q).multiply(_q2);
  bone.updateMatrixWorld(true);
}
function lean(bone, axis, angle) {       // turn a joint about an axis given in the outside world
  _q.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(_q2); bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert()).multiply(_q).multiply(_q2);
  bone.updateMatrixWorld(true);
}

// seat: the driver's eye point in the car's own space [x, y, z] (x = left, z = forward).
// wheel: { c: centre, up: the direction across the wheel face that points up, r: radius } in the same space.
// Returns a group with update(turn, firstPerson): turn = how far the steering wheel is turned, in radians.
export function buildDriver(people, seat, wheel, suit = '#d8d8d2') {
  const g = new THREE.Group();
  g.name = 'driver';
  const fig = SkeletonUtils.clone(people.driverSrc);
  g.add(fig);
  const bone = {};
  fig.traverse((o) => {
    if (o.name && !o.isSkinnedMesh) bone[o.name.replace(/[^A-Za-z]/g, '')] = o;       // 'UpperArm.L' or 'UpperArmL' → UpperArmL
    if (o.isSkinnedMesh) {
      o.frustumCulled = false;                                        // its bounds do not follow the pose
      o.material = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
        const c = m.clone();
        if (/shirt/i.test(m.name)) c.color.set(suit);
        if (/pants/i.test(m.name)) c.color.set('#2a3140');
        if (/socks/i.test(m.name)) c.color.set('#1b1c1f');            // dark boots
        return c;
      });
      if (o.material.length === 1) o.material = o.material[0];
    }
  });
  // size: a 1.7 m person
  fig.updateMatrixWorld(true);
  const box = new THREE.Box3();
  wpos(bone.Headend, _a); wpos(bone.FootL, _b);
  // a little smaller in a low car, so the head clears the roof
  const tall = 1.6 * Math.min(1, Math.max(0.84, (seat[1] - 0.15) / 0.75));
  fig.scale.multiplyScalar(tall / Math.max(1e-6, _a.y - _b.y));
  fig.updateMatrixWorld(true);

  const X = new THREE.Vector3(1, 0, 0);
  // sit: lean the back into the seat, thighs forward, shins down to the pedals
  const ankle0 = {}, foot0 = {};
  for (const sd of ['L', 'R']) { ankle0[sd] = wpos(bone['LowerLeg' + sd + 'end'], new THREE.Vector3()); foot0[sd] = wpos(bone['Foot' + sd], new THREE.Vector3()); }
  lean(bone.Body, X, -0.32);
  lean(bone.Neck, X, 0.26);                                           // head back upright
  for (const sd of ['L', 'R']) {
    const side = sd === 'L' ? 1 : -1;
    const up = bone['UpperLeg' + sd], lo = bone['LowerLeg' + sd], end = bone['LowerLeg' + sd + 'end'], foot = bone['Foot' + sd];
    wpos(up, _d); aim(up, wpos(lo, _e), _d.add(_c.set(side * 0.1, 0.16, 1)));
    wpos(lo, _d); aim(lo, wpos(end, _e), _d.add(_c.set(-side * 0.04, -0.5, 0.86)));
    // the foot is steered by its own handle: carry it to the end of the shin, toes up on the pedal
    wpos(end, _d).add(_e.copy(foot0[sd]).sub(ankle0[sd]).applyAxisAngle(X, -0.9));
    foot.position.copy(foot.parent.worldToLocal(_d));
    foot.updateMatrixWorld(true);
    lean(foot, X, -0.9);
  }
  // put the head where the driver's eyes are
  wpos(bone.Head, _a);
  const hx = wheel ? wheel.c[0] : seat[0];
  // ...but never closer to the wheel than a bent arm's length
  const hz = wheel ? Math.min(seat[2] - 0.07, wheel.c[2] - 0.47) : seat[2] - 0.07;
  fig.position.add(_b.set(hx, seat[1] - 0.09, hz).sub(_a));
  fig.updateMatrixWorld(true);

  const arms = ['L', 'R'].map((sd) => ({
    side: sd === 'L' ? 1 : -1, upper: bone['UpperArm' + sd], lower: bone['LowerArm' + sd], palm: bone['Palm' + sd], mid: bone['MiddleHand' + sd],
  }));
  for (const arm of arms) { arm.q = [arm.upper.quaternion.clone(), arm.lower.quaternion.clone(), arm.palm.quaternion.clone()]; }
  const neckScale = bone.Neck.scale.clone();
  const C = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), E = new THREE.Vector3(), S = new THREE.Vector3(), P = new THREE.Vector3(), G = new THREE.Vector3();
  const gq = new THREE.Quaternion();

  g.userData.update = (turn = 0, firstPerson = false) => {
    bone.Neck.scale.copy(neckScale).multiplyScalar(firstPerson ? 0.0001 : 1);    // from the driver's own eyes there is no head in the way
    if (!wheel) return;
    g.updateWorldMatrix(true, true);
    g.getWorldQuaternion(gq);
    C.fromArray(wheel.c); g.localToWorld(C);
    U.fromArray(wheel.up).applyQuaternion(gq).normalize();
    _e.set(1, 0, 0).applyQuaternion(gq);                               // across the wheel, towards the driver's left
    N.crossVectors(U, _e).normalize();                                 // out of the wheel face, towards the driver
    // the hands go round with the wheel, but only so far: past that they let the rim slide through
    const follow = wheel.fixed ? 0.7 * Math.tanh(turn / 1.2) : 1.5 * Math.tanh(turn / 1.5);
    for (const arm of arms) {
      arm.upper.quaternion.copy(arm.q[0]); arm.lower.quaternion.copy(arm.q[1]); arm.palm.quaternion.copy(arm.q[2]);
      arm.upper.updateMatrixWorld(true);
      const ang = (arm.side > 0 ? 0.22 : Math.PI - 0.22) + follow;
      G.copy(C).addScaledVector(_e, Math.cos(ang) * wheel.r).addScaledVector(U, Math.sin(ang) * wheel.r);     // the spot on the rim it holds
      wpos(arm.upper, S);
      const l1 = wpos(arm.lower, _a).distanceTo(S), l2 = wpos(arm.palm, _b).distanceTo(_a), hand = wpos(arm.mid, _c).distanceTo(_b) * 1.6;
      // the wrist sits a hand's length short of the rim, on the driver's side
      T.copy(G).addScaledVector(N, hand * 0.75).addScaledVector(U, -hand * 0.35);
      let d = T.distanceTo(S);
      const reach = (l1 + l2) * 0.985;
      if (d > reach) { T.sub(S).multiplyScalar(reach / d).add(S); d = reach; }
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      _d.copy(T).sub(S).normalize();
      // elbows hang down and a little outwards
      P.set(arm.side * 0.55, -1, -0.15).applyQuaternion(gq);
      P.addScaledVector(_d, -P.dot(_d)).normalize();
      E.copy(S).addScaledVector(_d, along).addScaledVector(P, out);
      aim(arm.upper, wpos(arm.lower, _e), E);
      aim(arm.lower, wpos(arm.palm, _e), T);
      aim(arm.palm, wpos(arm.mid, _e), G);
      _e.set(1, 0, 0).applyQuaternion(gq);
    }
  };
  g.userData.update(0, false);
  return g;
}
