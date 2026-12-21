// The people: the crowd, the marshals, the drivers, and anybody who walks about (officers, mechanics).
// They are lifelike figures with photographed skin and clothes. The crowd is stored as a few
// moments of each movement, so that hundreds can be drawn cheaply; the others have proper joints.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { THEME, REAL } from '../track/track.js';

const DIR = './assets/people/';
const CROWD = [
  'Female_Adult_01',
  'Female_Adult_05',
  'Female_Adult_07',
  'Female_Adult_13',
  'Female_Adult_17',
  'Male_Adult_04',
  'Male_Adult_06',
  'Male_Adult_10',
  'Male_Adult_11',
  'Male_Adult_14',
  'Male_Adult_16',
];
const DRIVERS = ['Male_Adult_17', 'Male_Adult_10', 'Female_Adult_13', 'Male_Adult_04']; // the first is you

const textures = new THREE.TextureLoader();
const skins = {};
function skin(name, flip) {
  const key = name + flip;
  return (skins[key] ??= textures
    .loadAsync(`${DIR}${name}.webp`)
    .then((t) => {
      if (THEME === 'kerala' && REAL) t = localLook(t, name, flip);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = flip;
      t.anisotropy = 4;
      return new THREE.MeshStandardMaterial({
        map: t,
        roughness: 0.82,
        metalness: 0,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
      });
    })
    .catch((e) => {
      delete skins[key];
      throw e;
    }));
}

// On the Indian routes: South Asian skin, and the clothes in the colours you see there, bright sari
// colours on the women, white and cream (a mundu, a shirt) or a light kurta on most of the men.
// The figure's own picture is repainted pixel by pixel: skin is told apart from cloth by its colour.
const SARI = [
  [0.98, 0.0],
  [0.08, 0.05],
  [0.92, 0.1],
  [0.33, 0.0],
  [0.55, 0.05],
  [0.13, 0.0],
  [0.78, 0.05],
  [0.02, 0.15],
]; // [hue, how much darker]
function localLook(t, name, flip) {
  const img = t.image,
    w = img.width,
    h = img.height;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h),
    p = d.data;
  let seed = 0;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const female = name.startsWith('Female'),
    cream = !female && seed % 4 !== 0,
    sari = SARI[seed % SARI.length];
  const tone = 0.5 + ((seed >> 3) % 5) * 0.045; // how deep the skin is, figure by figure
  const hsl = { h: 0, s: 0, l: 0 },
    c = new THREE.Color();
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 40) continue;
    const r = p[i],
      gg = p[i + 1],
      b = p[i + 2],
      mx = Math.max(r, gg, b),
      mn = Math.min(r, gg, b);
    const skinny =
      r > 95 && gg > 40 && b > 20 && mx - mn > 15 && r > gg && r > b && r - gg > 15 && r - b < 150 && gg - b > -5;
    if (skinny) {
      // warmer and deeper
      p[i] = r * tone + 18;
      p[i + 1] = gg * tone * 0.9 + 6;
      p[i + 2] = b * tone * 0.8;
      continue;
    }
    const l = (mx + mn) / 510;
    if (l < 0.13 || l > 0.97) continue; // hair, shoes, and the brightest highlights stay
    c.setRGB(r / 255, gg / 255, b / 255);
    c.getHSL(hsl);
    if (female) c.setHSL(sari[0], 0.72, Math.min(0.62, Math.max(0.22, hsl.l * (1 - sari[1]) * 1.05)));
    else if (cream) c.setHSL(0.12, 0.18, Math.min(0.93, 0.62 + hsl.l * 0.34));
    else c.setHSL((0.55 + (seed % 7) * 0.13) % 1, 0.35, Math.min(0.8, 0.35 + hsl.l * 0.5));
    p[i] = c.r * 255;
    p[i + 1] = c.g * 255;
    p[i + 2] = c.b * 255;
  }
  g.putImageData(d, 0, 0);
  const out = new THREE.CanvasTexture(cv);
  out.flipY = flip;
  t.dispose();
  return out;
}

// A file of moving crowd shapes: a short description, then the numbers.
async function loadMoving(name) {
  const [res, mat] = await Promise.all([fetch(`${DIR}${name}.bin`), skin(name, true)]);
  if (!res.ok) throw new Error(`people: ${name} ${res.status}`);
  const buf = await res.arrayBuffer();
  const n = new DataView(buf).getUint32(0, true),
    base = 4 + n;
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const index = new Uint16Array(buf, base + h.index, h.tris * 3),
    uv = new Uint16Array(buf, base + h.uv, h.verts * 2);
  return h.clips.map((c) => {
    const raw = new Int16Array(buf, base + c.pos, h.verts * 3 * c.frames),
      k = c.scale / 32767;
    const nor = new Int8Array(buf, base + c.nor, h.verts * 4);
    // a phone held up in front of the face: a small dark slab
    const extra = c.phone ? 8 : 0,
      V = h.verts + extra;
    const slab = [];
    if (extra)
      for (const z of [-0.005, 0.005])
        for (const y of [-0.038, 0.038])
          for (const x of [-0.078, 0.078]) slab.push(c.phone[0] + x, c.phone[1] + y, c.phone[2] + z);
    const frames = [];
    for (let f = 0; f < c.frames; f++) {
      const a = new Float32Array(V * 3);
      for (let i = 0, o = f * h.verts * 3; i < h.verts * 3; i++) a[i] = raw[o + i] * k;
      a.set(slab, h.verts * 3);
      frames.push(new THREE.BufferAttribute(a, 3));
    }
    const g = new THREE.BufferGeometry(),
      uvs = new Float32Array(V * 2),
      ns = new Float32Array(V * 3);
    for (let i = 0; i < h.verts; i++) {
      uvs[i * 2] = uv[i * 2] / 65535;
      uvs[i * 2 + 1] = uv[i * 2 + 1] / 65535;
      for (let q = 0; q < 3; q++) ns[i * 3 + q] = nor[i * 4 + q] / 127;
    }
    for (let i = h.verts; i < V; i++) {
      uvs[i * 2] = 0.75;
      uvs[i * 2 + 1] = 0.25;
      ns[i * 3 + 2] = i - h.verts < 4 ? -1 : 1;
    } // the dark corner of the picture
    const idx = Array.from(index);
    if (extra)
      for (const q of [
        0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5,
      ])
        idx.push(h.verts + q);
    g.setIndex(idx);
    g.setAttribute('position', frames[0]);
    g.setAttribute('normal', new THREE.BufferAttribute(ns, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.morphAttributes.position = frames.slice(1);
    g.morphTargetsRelative = false;
    g.computeBoundingSphere();
    g.boundingSphere.radius += 0.4;
    g.userData = {
      name: c.name,
      frames: c.frames,
      loop: true,
      seconds: c.seconds,
      phoneAt: c.phone ? new THREE.Vector3(c.phone[0], c.phone[1], c.phone[2] + 0.02) : null,
      mat,
    };
    return g;
  });
}

// A figure with joints and, where it has them, its own movements.
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const figures = {};
export function loadFigure(name) {
  return (figures[name] ??= Promise.all([gltf.loadAsync(`${DIR}${name}.glb`), skin(name, false)])
    .then(([g, mat]) => {
      g.scene.traverse((o) => {
        if (o.isMesh) {
          o.material = mat;
          o.frustumCulled = false;
        }
      });
      return { scene: g.scene, clips: g.animations };
    })
    .catch((e) => {
      delete figures[name];
      throw e;
    }));
}
// One walking, working or talking person. play(name) fades into a movement; update(dt) keeps it going.
export function makePerson(figure, shadow = true) {
  const root = SkeletonUtils.clone(figure.scene),
    mixer = new THREE.AnimationMixer(root),
    acts = {};
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = shadow;
      o.frustumCulled = false;
    }
  });
  for (const c of figure.clips) acts[c.name] = mixer.clipAction(c);
  let now = null;
  return {
    root,
    mixer,
    acts,
    get playing() {
      return now;
    },
    play(name, fade = 0.25, speed = 1) {
      const a = acts[name];
      if (!a) return;
      a.timeScale = speed;
      if (now === name) return;
      a.reset().setEffectiveWeight(1).play();
      if (now && acts[now]) acts[now].crossFadeTo(a, fade, false);
      now = name;
    },
    update(dt) {
      mixer.update(dt);
    },
  };
}

let loading = null;
export function loadPeople() {
  if (!loading) {
    loading = Promise.all([
      Promise.all(CROWD.map(loadMoving)),
      loadMoving('Construction_Male_07'),
      Promise.all(DRIVERS.map(loadFigure)),
    ]).then(([crowd, marshal, drivers]) => ({ crowd: crowd.flat(), marshal, drivers }));
    loading.catch(() => {
      loading = null;
    }); // a failed download is tried again next time
  }
  return loading;
}

// spots: [x, y, z, yaw]. People are grouped by where they stand, so groups off screen cost nothing.
// Returns the group; call group.userData.update(dt, carPosition) every frame to keep them moving.
export function buildCrowd(people, clusters, marshals) {
  const group = new THREE.Group();
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    s = new THREE.Vector3(),
    p = new THREE.Vector3();
  let seed = 777;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const meshes = [],
    phones = []; // phones: where each held-up phone is in the world, for the camera flashes
  const place = (geo, list) => {
    const mesh = new THREE.InstancedMesh(geo, geo.userData.mat, list.length);
    list.forEach((sp, k) => {
      const sc = 0.95 + rnd() * 0.08;
      m.compose(p.set(sp[0], sp[1], sp[2]), q.setFromAxisAngle(up, sp[3]), s.set(sc, sc, sc));
      mesh.setMatrixAt(k, m);
      if (geo.userData.phoneAt) phones.push(geo.userData.phoneAt.clone().applyMatrix4(m));
    });
    const morphs = geo.morphAttributes.position;
    if (morphs?.length) mesh.morphTargetInfluences = new Array(morphs.length).fill(0);
    mesh.computeBoundingSphere();
    mesh.userData = { phase: rnd(), rate: 0.85 + rnd() * 0.3, centre: mesh.boundingSphere.center.clone() };
    group.add(mesh);
    meshes.push(mesh);
  };
  // most people clap or stand; some cheer, and some hold up a phone. Each group is made up from a
  // couple of dozen of the figures, a different choice every time.
  const WEIGHT = { clap1: 3, clap2: 3, cheer1: 1.6, cheer3: 1.4, cheer4: 1.4, idle: 2, look: 2, wave: 1.4, phone: 2.2 };
  for (const cl of clusters) {
    const pool = people.crowd
      .map((g) => ({ g, k: rnd() }))
      .sort((a, b) => a.k - b.k)
      .slice(0, Math.max(1, Math.min(22, Math.ceil(cl.length * 0.55))))
      .map((o) => ({ g: o.g, w: WEIGHT[o.g.userData.name] || 1, list: [] }));
    const all = pool.reduce((a, o) => a + o.w, 0);
    for (const sp of cl) {
      let r = rnd() * all;
      (pool.find((o) => (r -= o.w) < 0) || pool[0]).list.push(sp);
    }
    for (const o of pool) if (o.list.length) place(o.g, o.list);
  }
  people.marshal.forEach((g, k) => {
    const l = marshals.filter((_, i) => i % people.marshal.length === k);
    if (l.length) place(g, l);
  });

  // camera flashes: a handful of bright points that pop up at phones near the car
  const FLASHES = 10;
  const fPos = new Float32Array(FLASHES * 3),
    fLife = new Float32Array(FLASHES);
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  const fMat = new THREE.PointsMaterial({
    color: '#ffffff',
    size: 0.9,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    map: flashTexture(),
  });
  const flashes = new THREE.Points(fGeo, fMat);
  flashes.frustumCulled = false;
  group.add(flashes);

  group.userData.update = (dt, car, excitement = 0) => {
    for (const mesh of meshes) {
      const d = Math.hypot(mesh.userData.centre.x - car.x, mesh.userData.centre.z - car.z);
      mesh.visible = d < 420;
      if (!mesh.visible) continue;
      const u = mesh.geometry.userData,
        inf = mesh.morphTargetInfluences;
      if (!inf) continue;
      // livelier as the cars go by
      mesh.userData.phase += (dt / u.seconds) * mesh.userData.rate * (d < 90 ? 1.5 : 1);
      let f;
      if (u.loop) f = (mesh.userData.phase % 1) * u.frames;
      else {
        const tri = Math.abs(((mesh.userData.phase * 0.5) % 1) * 2 - 1);
        f = tri * (u.frames - 1);
      } // there and back
      const a = Math.floor(f) % u.frames,
        b = u.loop ? (a + 1) % u.frames : Math.min(u.frames - 1, a + 1),
        k = f - Math.floor(f);
      inf.fill(0);
      if (a > 0) inf[a - 1] += 1 - k; // frame 0 is the base shape; the rest are morph targets
      if (b > 0) inf[b - 1] += k;
    }
    // flashes
    for (let i = 0; i < FLASHES; i++) {
      fLife[i] -= dt;
      if (fLife[i] <= 0) {
        fPos[i * 3 + 1] = -1000; // hidden
        if (phones.length && Math.random() < dt * 1.6) {
          const ph = phones[Math.floor(Math.random() * phones.length)];
          if (Math.hypot(ph.x - car.x, ph.z - car.z) < 160) {
            fPos[i * 3] = ph.x;
            fPos[i * 3 + 1] = ph.y;
            fPos[i * 3 + 2] = ph.z;
            fLife[i] = 0.07;
          }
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
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'),
      grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    flashTex = new THREE.CanvasTexture(c);
  }
  return flashTex;
}

// ---- the driver: a jointed figure sitting in the seat with both hands on the steering wheel ----
const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3(),
  _d = new THREE.Vector3(),
  _e = new THREE.Vector3();
const _q = new THREE.Quaternion(),
  _q2 = new THREE.Quaternion(),
  _q3 = new THREE.Quaternion(),
  _q4 = new THREE.Quaternion(),
  _f = new THREE.Vector3();
const wpos = (o, out) => out.setFromMatrixPosition(o.matrixWorld);
// Turns a joint so that the point `tip` (which moves with it) ends up in the direction of `target`.
function aim(bone, tip, target) {
  wpos(bone, _a);
  _b.copy(tip).sub(_a).normalize();
  _c.copy(target).sub(_a).normalize();
  _q.setFromUnitVectors(_b, _c);
  bone.getWorldQuaternion(_q2);
  bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert()).multiply(_q).multiply(_q2);
  bone.updateMatrixWorld(true);
}
function lean(bone, axis, angle) {
  // turn a joint about an axis given in the outside world
  _q.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(_q2);
  bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert()).multiply(_q).multiply(_q2);
  bone.updateMatrixWorld(true);
}

// seat: the driver's eye point in the car's own space [x, y, z] (x = left, z = forward).
// wheel: { c: centre, up: the direction across the wheel face that points up, r: radius } in the same space.
// Returns a group with update(turn, firstPerson): turn = how far the steering wheel is turned, in radians.
// who: which of the drivers it is.
export function buildDriver(people, seat, wheel, who = 0) {
  const g = new THREE.Group();
  g.name = 'driver';
  const fig = SkeletonUtils.clone(people.drivers[who % people.drivers.length].scene);
  g.add(fig);
  const bone = {};
  fig.traverse((o) => {
    if (o.isBone) bone[o.name.replace(/^Bip01/, '').replace(/[^A-Za-z0-9]/g, '')] = o; // 'Bip01_L_UpperArm' → LUpperArm
    if (o.isMesh) o.frustumCulled = false; // its bounds do not follow the pose
  });
  fig.updateMatrixWorld(true);
  wpos(bone.Head, _a);
  wpos(bone.LFoot, _b);
  // a little smaller in a low car, so the head clears the roof
  const tall = 1.45 * Math.min(1, Math.max(0.84, (seat[1] - 0.15) / 0.75));
  fig.scale.multiplyScalar(tall / Math.max(1e-6, _a.y - _b.y));
  fig.updateMatrixWorld(true);

  const X = new THREE.Vector3(1, 0, 0),
    DOWN = new THREE.Vector3(0, -1, 0);
  // sit: lean the back into the seat, thighs forward, shins down to the pedals
  lean(bone.Spine, X, -0.32);
  lean(bone.Neck, X, 0.26); // head back upright
  for (const sd of ['L', 'R']) {
    const side = sd === 'L' ? 1 : -1;
    const up = bone[sd + 'Thigh'],
      lo = bone[sd + 'Calf'],
      foot = bone[sd + 'Foot'];
    wpos(up, _d);
    aim(up, wpos(lo, _e), _d.add(_f.set(side * 0.1, 0.16, 1)));
    wpos(lo, _d);
    aim(lo, wpos(foot, _e), _d.add(_f.set(-side * 0.04, -0.5, 0.86)));
    wpos(foot, _d);
    aim(foot, wpos(bone[sd + 'Toe0'], _e), _d.add(_f.set(side * 0.1, 0.55, 0.8))); // toes up on the pedal
    // fingers curled as if round a rim
    const hand = bone[sd + 'Hand'];
    const out = wpos(bone[sd + 'Finger2'], new THREE.Vector3())
      .sub(wpos(hand, _d))
      .normalize();
    const curl = new THREE.Vector3().crossVectors(out, DOWN).normalize();
    const palm = new THREE.Vector3().crossVectors(curl, out).normalize(); // out of the palm
    hand.userData.palm = palm.applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()).invert());
    for (const f of ['1', '2', '3', '4']) {
      lean(bone[sd + 'Finger' + f], curl, 0.55);
      lean(bone[sd + 'Finger' + f + '1'], curl, 0.95);
      lean(bone[sd + 'Finger' + f + '2'], curl, 0.7);
    }
  }
  // put the head where the driver's eyes are
  wpos(bone.Head, _a);
  const hx = wheel ? wheel.c[0] : seat[0];
  // ...but never closer to the wheel than a bent arm's length
  const hz = wheel ? Math.min(seat[2] - 0.07, wheel.c[2] - 0.47) : seat[2] - 0.07;
  fig.position.add(_b.set(hx, seat[1] - 0.09, hz).sub(_a));
  fig.updateMatrixWorld(true);

  const arms = ['L', 'R'].map((sd) => ({
    side: sd === 'L' ? 1 : -1,
    upper: bone[sd + 'UpperArm'],
    lower: bone[sd + 'Forearm'],
    palm: bone[sd + 'Hand'],
    mid: bone[sd + 'Finger2'],
  }));
  for (const arm of arms) {
    arm.q = [arm.upper.quaternion.clone(), arm.lower.quaternion.clone(), arm.palm.quaternion.clone()];
  }
  const headScale = bone.Head.scale.clone();
  const C = new THREE.Vector3(),
    U = new THREE.Vector3(),
    N = new THREE.Vector3(),
    T = new THREE.Vector3(),
    E = new THREE.Vector3(),
    S = new THREE.Vector3(),
    P = new THREE.Vector3(),
    G = new THREE.Vector3();
  const gq = new THREE.Quaternion();

  g.userData.update = (turn = 0, firstPerson = false) => {
    bone.Head.scale.copy(headScale).multiplyScalar(firstPerson ? 0.0001 : 1); // from the driver's own eyes there is no head in the way
    if (!wheel) return;
    g.updateWorldMatrix(true, true);
    g.getWorldQuaternion(gq);
    C.fromArray(wheel.c);
    g.localToWorld(C);
    U.fromArray(wheel.up).applyQuaternion(gq).normalize();
    _e.set(1, 0, 0).applyQuaternion(gq); // across the wheel, towards the driver's left
    N.crossVectors(U, _e).normalize(); // out of the wheel face, towards the driver
    // the hands go round with the wheel, but only so far: past that they let the rim slide through
    const follow = wheel.fixed ? 0.7 * Math.tanh(turn / 1.2) : 1.5 * Math.tanh(turn / 1.5);
    for (const arm of arms) {
      arm.upper.quaternion.copy(arm.q[0]);
      arm.lower.quaternion.copy(arm.q[1]);
      arm.palm.quaternion.copy(arm.q[2]);
      arm.upper.updateMatrixWorld(true);
      const ang = (arm.side > 0 ? 0.5 : Math.PI - 0.5) + follow;
      G.copy(C)
        .addScaledVector(_e, Math.cos(ang) * wheel.r)
        .addScaledVector(U, Math.sin(ang) * wheel.r); // the spot on the rim it holds
      wpos(arm.upper, S);
      const l1 = wpos(arm.lower, _a).distanceTo(S),
        l2 = wpos(arm.palm, _b).distanceTo(_a),
        hand = wpos(arm.mid, _c).distanceTo(_b) * 1.6;
      // the wrist sits a hand's length short of the rim, on the driver's side
      T.copy(G)
        .addScaledVector(N, hand * 0.75)
        .addScaledVector(U, -hand * 0.35);
      let d = T.distanceTo(S);
      const reach = (l1 + l2) * 0.985;
      if (d > reach) {
        T.sub(S)
          .multiplyScalar(reach / d)
          .add(S);
        d = reach;
      }
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
        out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      _d.copy(T).sub(S).normalize();
      // elbows hang down and a little outwards
      P.set(arm.side * 0.55, -1, -0.15).applyQuaternion(gq);
      P.addScaledVector(_d, -P.dot(_d)).normalize();
      E.copy(S).addScaledVector(_d, along).addScaledVector(P, out);
      aim(arm.upper, wpos(arm.lower, _e), E);
      aim(arm.lower, wpos(arm.palm, _e), T);
      aim(arm.palm, wpos(arm.mid, _e), G);
      // roll the hand so that the palm lies on the rim
      wpos(arm.palm, _d);
      _d.subVectors(wpos(arm.mid, _e), _d).normalize();
      arm.palm.getWorldQuaternion(_q4);
      _e.copy(arm.palm.userData.palm).applyQuaternion(_q4);
      _e.addScaledVector(_d, -_e.dot(_d)).normalize();
      T.copy(N).negate();
      T.addScaledVector(_d, -T.dot(_d)).normalize();
      _q.setFromUnitVectors(_e, T);
      arm.palm.parent.getWorldQuaternion(_q3);
      arm.palm.quaternion.copy(_q3.invert()).multiply(_q).multiply(_q4);
      arm.palm.updateMatrixWorld(true);
      _e.set(1, 0, 0).applyQuaternion(gq);
    }
  };
  g.userData.update(0, false);
  return g;
}
