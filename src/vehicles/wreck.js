// What a crash leaves behind: sparks, flying glass, car parts that come off and tumble down the road,
// roadside things that get knocked over, and guardrails that stay bent until the next start.
import { looseFinish } from './finish.js';
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// ---------- cutting a car's bodywork into pieces that can come loose ----------
// Takes the triangles of a mesh that pass `test` out into a shape of their own. The result is kept, so
// the same car is only ever cut once. Returns one geometry per group name given by test(centre, normal).
const cuts = new WeakMap();
export function cutGeometry(geo, key, matrix, test) {
  let store = cuts.get(geo);
  if (!store) cuts.set(geo, (store = {}));
  if (store[key]) return store[key];
  const p = geo.attributes.position,
    n = geo.index ? geo.index.count : p.count,
    at = (k) => (geo.index ? geo.index.getX(k) : k);
  const groups = {},
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    mid = new THREE.Vector3(),
    nor = new THREE.Vector3();
  for (let k = 0; k < n; k += 3) {
    const i = at(k),
      j = at(k + 1),
      l = at(k + 2);
    a.fromBufferAttribute(p, i).applyMatrix4(matrix);
    b.fromBufferAttribute(p, j).applyMatrix4(matrix);
    c.fromBufferAttribute(p, l).applyMatrix4(matrix);
    mid
      .copy(a)
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    nor.subVectors(b, a).cross(c.sub(a)).normalize();
    (groups[test(mid, nor)] ??= []).push(i, j, l);
  }
  const out = {};
  for (const name in groups) {
    const list = groups[name],
      map = new Map(),
      order = [],
      idx = new Uint32Array(list.length);
    for (let k = 0; k < list.length; k++) {
      let v = map.get(list[k]);
      if (v === undefined) {
        v = order.length;
        map.set(list[k], v);
        order.push(list[k]);
      }
      idx[k] = v;
    }
    const g = new THREE.BufferGeometry();
    for (const nm in geo.attributes) {
      const at0 = geo.attributes[nm],
        inter = at0.isInterleavedBufferAttribute,
        src = inter ? at0.data.array : at0.array;
      const stride = inter ? at0.data.stride : at0.itemSize,
        off = inter ? at0.offset : 0,
        S = at0.itemSize;
      const arr = new src.constructor(order.length * S);
      for (let k = 0; k < order.length; k++)
        for (let q = 0; q < S; q++) arr[k * S + q] = src[order[k] * stride + off + q];
      g.setAttribute(nm, new THREE.BufferAttribute(arr, S, at0.normalized));
    }
    g.setIndex(new THREE.BufferAttribute(order.length < 65536 ? new Uint16Array(idx) : idx, 1));
    g.userData.shared = true; // kept for the next time this car is built
    out[name] = g;
  }
  return (store[key] = out);
}

export function createWreck(scene, track, world, sound) {
  // ---------- sparks: short bright streaks ----------
  const SP = 260,
    sPos = new Float32Array(SP * 6),
    sCol = new Float32Array(SP * 6),
    sp = [];
  for (let i = 0; i < SP; i++) sp.push({ life: 0, span: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, floor: 0 });
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
  sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3).setUsage(THREE.DynamicDrawUsage));
  const sparks = new THREE.LineSegments(
    sGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  sparks.frustumCulled = false;
  sparks.visible = false;
  scene.add(sparks);
  let sCur = 0,
    sparksLive = 0;
  function spark(x, y, z, vx, vy, vz, n = 10, spread = 4) {
    for (let k = 0; k < n; k++) {
      const s = sp[sCur];
      sCur = (sCur + 1) % SP;
      s.x = x;
      s.y = y;
      s.z = z;
      s.floor = y - 0.5;
      s.vx = vx * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * spread;
      s.vy = vy + Math.random() * spread * 0.8;
      s.vz = vz * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * spread;
      s.life = s.span = 0.25 + Math.random() * 0.55;
    }
    sparksLive = 1;
  }

  // ---------- broken glass: little glittering pieces ----------
  const GN = 160;
  const shardGeo = new THREE.BufferGeometry();
  shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.4, 0, 0.55, -0.3, 0, 0.05, 0.6, 0], 3));
  shardGeo.computeVertexNormals();
  const shards = new THREE.InstancedMesh(
    shardGeo,
    new THREE.MeshStandardMaterial({
      color: '#cfe6ea',
      roughness: 0.08,
      metalness: 0.7,
      side: THREE.DoubleSide,
      envMap: world.envMap,
    }),
    GN,
  );
  shards.frustumCulled = false;
  shards.visible = false;
  shards.count = GN;
  const gl = [];
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < GN; i++) {
    gl.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: 0, s: 0.03, floor: 0 });
    shards.setMatrixAt(i, HIDE);
  }
  scene.add(shards);
  let gCur = 0;
  function glass(p, v, n = 45, hint = -1) {
    const floor = track.groundHeight(p.x, p.z, hint) + 0.055;
    for (let k = 0; k < n; k++) {
      const s = gl[gCur];
      gCur = (gCur + 1) % GN;
      s.p.set(p.x + (Math.random() - 0.5) * 0.7, p.y + (Math.random() - 0.5) * 0.35, p.z + (Math.random() - 0.5) * 0.7);
      s.v.set(
        v.x * 0.75 + (Math.random() - 0.5) * 5,
        0.5 + Math.random() * 2.6,
        v.z * 0.75 + (Math.random() - 0.5) * 5,
      );
      s.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      s.w = 6 + Math.random() * 14;
      s.s = 0.018 + Math.random() * 0.045;
      s.life = 7 + Math.random() * 5;
      s.floor = floor;
    }
    shards.visible = true;
  }

  // ---------- things that tumble: one simple rule for all of them ----------
  // A body is a box (half sizes hx, hy, hz) that falls, bounces, slides, and comes to rest on its flattest side.
  const bodies = [];
  const _a = new THREE.Vector3(),
    _q = new THREE.Quaternion(),
    _m = new THREE.Matrix4(),
    ONE = new THREE.Vector3(1, 1, 1);
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  function simulate(b, dt) {
    if (b.still > 0.35) return;
    b.v.y -= 9.8 * dt;
    b.p.addScaledVector(b.v, dt);
    const wl = b.w.length();
    if (wl > 1e-4) b.q.premultiply(_q.setFromAxisAngle(_a.copy(b.w).multiplyScalar(1 / wl), wl * dt)).normalize();
    let h = 0,
      flat = 0;
    for (let k = 0; k < 3; k++) {
      h += b.half[k] * Math.abs(_a.copy(axes[k]).applyQuaternion(b.q).y);
      if (b.half[k] < b.half[flat]) flat = k;
    }
    const floor = track.groundHeight(b.p.x, b.p.z, b.hint) + 0.045 + h;
    if (b.p.y < floor) {
      b.p.y = floor;
      const knock = -b.v.y;
      b.v.y = knock > 1.4 ? knock * 0.32 : 0;
      if (knock > 2 && b.metal && Math.hypot(b.v.x, b.v.z) > 5)
        spark(b.p.x, floor - h + 0.04, b.p.z, b.v.x * 0.6, 0.8, b.v.z * 0.6, 5, 3);
      const f = Math.exp(-(b.metal ? 2.2 : 3.4) * dt);
      b.v.x *= f;
      b.v.z *= f;
      b.w.multiplyScalar(Math.exp(-4.5 * dt));
      // lean over on to the flattest side
      _a.copy(axes[flat]).applyQuaternion(b.q);
      const up = _a.y >= 0 ? 1 : -1,
        flatness = Math.abs(_a.y);
      b.w.addScaledVector(_a.cross(UP).multiplyScalar(up), 22 * dt);
      b.still = flatness > 0.97 && b.v.lengthSq() < 0.05 && b.w.lengthSq() < 0.25 ? b.still + dt : 0;
    }
    b.set(_m.compose(b.p, b.q, ONE));
  }
  const body = (p, q, half, set, o = {}) => ({
    p,
    q,
    half,
    set,
    v: new THREE.Vector3(),
    w: new THREE.Vector3(),
    still: 0,
    hint: -1,
    metal: false,
    ...o,
  });

  // ---------- roadside things that give way ----------
  // Each: { x, y, z, r, half, mass, metal, parts: [[instancedMesh, number], ...] } (see world.js)
  const items = world.knock;
  const down = [];
  let anything = false;
  function knockOver(it, s, spd) {
    if (it.down) return;
    api.onKnock?.(it, { vx: s.vx, vz: s.vz, idx: s.idx }, spd);
    const base = new THREE.Matrix4(),
      list = [];
    for (const [mesh, k] of it.parts) {
      const m = new THREE.Matrix4();
      mesh.getMatrixAt(k, m);
      list.push({ mesh, k, was: m });
    }
    const q = new THREE.Quaternion(),
      p = new THREE.Vector3(it.x, it.y + it.half[1], it.z);
    list[0].was.decompose(new THREE.Vector3(), q, new THREE.Vector3());
    const inv = base.compose(p, q, ONE).clone().invert();
    for (const l of list) l.rel = inv.clone().multiply(l.was);
    const M = new THREE.Matrix4();
    const b = body(
      p,
      q,
      it.half,
      (m) => {
        for (const l of list) {
          l.mesh.setMatrixAt(l.k, M.multiplyMatrices(m, l.rel));
          l.mesh.instanceMatrix.needsUpdate = true;
        }
      },
      { hint: s.idx, metal: it.metal },
    );
    const k = 0.45 + Math.random() * 0.4;
    b.v.set(
      s.vx * k + (Math.random() - 0.5) * 2,
      1 + Math.min(4.5, spd * 0.13) * Math.random(),
      s.vz * k + (Math.random() - 0.5) * 2,
    );
    b.w
      .set(s.vz, 0, -s.vx)
      .multiplyScalar(0.35 / Math.max(0.4, it.half[1]))
      .add(_a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5));
    if (b.w.length() > 16) b.w.setLength(16);
    it.down = { b, list };
    down.push(it);
    bodies.push(b);
    anything = true;
  }
  // Called every physics step: does the car run into anything that can fall over?
  function touch(car) {
    const s = car.state,
      spd = Math.hypot(s.vx, s.vz);
    if (spd < 1.2) return;
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw);
    let hit = 0;
    for (const it of items) {
      const X = it.down ? it.down.b.p.x : it.x,
        Z = it.down ? it.down.b.p.z : it.z;
      const dx = X - s.x,
        dz = Z - s.z;
      if (dx > 6 || dx < -6 || dz > 6 || dz < -6) continue;
      const lz = dx * fx + dz * fz,
        lx = dx * fz - dz * fx;
      if (Math.abs(lx) > 0.95 + it.r || lz > car.noseZ + it.r || lz < car.tailZ - it.r) continue;
      if (it.down) {
        const b = it.down.b;
        if (b.p.y - s.y > 1.1 || b.v.x * s.vx + b.v.z * s.vz > spd * spd * 0.5) continue;
        b.still = 0;
        b.v.set(s.vx * 0.7, 1.2, s.vz * 0.7);
        b.w.set(s.vz, 0, -s.vx).multiplyScalar(0.3);
        continue;
      }
      knockOver(it, s, spd);
      s.vx *= 1 - it.mass;
      s.vz *= 1 - it.mass;
      hit = Math.max(hit, spd * it.mass * 9);
      if (it.metal && spd > 6) spark(X, s.y + 0.4, Z, s.vx * 0.5, 1.5, s.vz * 0.5, 8, 4);
    }
    if (hit > 0) sound('crash_small', Math.min(0.8, 0.12 + hit * 0.06), 0.9 + Math.random() * 0.3);
    return hit;
  }

  // ---------- parts that have come off the car ----------
  const loose = [];
  const carOf = (o) => {
    let top = o;
    while (top.parent && top.parent !== scene) top = top.parent;
    return top;
  };
  // part: the group of meshes as it hangs on the car; it is copied, so the car can be repaired later
  function dropPart(part, half, s, away) {
    part.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(part),
      c = box.getCenter(new THREE.Vector3());
    const q = part.getWorldQuaternion(new THREE.Quaternion());
    const g = new THREE.Group(),
      inv = new THREE.Matrix4().compose(c, q, ONE).invert();
    part.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const geo = o.geometry.clone(),
        m = new THREE.Mesh(geo, o.material); // its own copy, dents and all
      m.matrixAutoUpdate = false;
      m.matrix.multiplyMatrices(inv, o.matrixWorld);
      m.castShadow = true;
      looseFinish(m, o, carOf(o));
      g.add(m);
    });
    g.matrixAutoUpdate = false;
    const b = body(
      c,
      q,
      half,
      (m) => {
        g.matrix.copy(m);
        g.matrixWorldNeedsUpdate = true;
      },
      { hint: s.idx, metal: true },
    );
    b.v.set(s.vx * 0.8 + away.x * 2.5, 2 + Math.random() * 2, s.vz * 0.8 + away.z * 2.5);
    b.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    b.set(_m.compose(b.p, b.q, ONE));
    scene.add(g);
    bodies.push(b);
    loose.push({ g, b });
    anything = true;
    if (loose.length > 6) clearPart(loose.shift());
  }
  function clearPart(l) {
    scene.remove(l.g);
    l.g.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
      if (o.userData.ownPaint) o.material.dispose();
    });
    const k = bodies.indexOf(l.b);
    if (k >= 0) bodies.splice(k, 1);
  }

  const api = {
    onKnock: null,
    knockOver, // for the replay: what fell, and when
    spark,
    glass,
    dropPart,
    touch,
    // a hard knock on the guardrail brings down the sign standing just behind it
    jolt(x, z, ox, oz, s, impact) {
      for (const it of items) {
        if (it.down || Math.hypot(it.x - x - ox, it.z - z - oz) > 1.5) continue;
        knockOver(
          it,
          { vx: ox * impact * 0.35 + s.vx * 0.1, vz: oz * impact * 0.35 + s.vz * 0.1, idx: s.idx },
          impact * 0.4,
        );
      }
    },
    get downCount() {
      return down.length;
    },
    get looseCount() {
      return loose.length;
    },
    bodies,
    update(dt) {
      if (dt <= 0) return;
      if (anything) for (const b of bodies) simulate(b, Math.min(dt, 0.033));
      if (sparksLive > 0) {
        sparksLive = 0;
        for (let i = 0; i < SP; i++) {
          const s = sp[i],
            o = i * 6;
          if (s.life > 0) {
            s.life -= dt;
            s.vy -= 9.8 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.z += s.vz * dt;
            if (s.y < s.floor && s.vy < 0) s.vy *= -0.4;
          }
          const k = Math.max(0, s.life / s.span),
            t = 0.028;
          if (k > 0) sparksLive = 1;
          sPos[o] = s.x;
          sPos[o + 1] = s.y;
          sPos[o + 2] = s.z;
          sPos[o + 3] = s.x - s.vx * t;
          sPos[o + 4] = s.y - s.vy * t;
          sPos[o + 5] = s.z - s.vz * t;
          sCol[o] = 3 * k;
          sCol[o + 1] = 1.9 * k * k;
          sCol[o + 2] = 0.7 * k * k * k;
          sCol[o + 3] = 1.2 * k * k;
          sCol[o + 4] = 0.35 * k * k;
          sCol[o + 5] = 0;
        }
        sGeo.attributes.position.needsUpdate = sGeo.attributes.color.needsUpdate = true;
        sparks.visible = sparksLive > 0;
      }
      if (shards.visible) {
        let live = false;
        for (let i = 0; i < GN; i++) {
          const s = gl[i];
          if (s.life <= 0) continue;
          live = true;
          s.life -= dt;
          if (s.w) {
            s.v.y -= 9.8 * dt;
            s.p.addScaledVector(s.v, dt);
            s.r.x += s.w * dt;
            s.r.y += s.w * 0.7 * dt;
            if (s.p.y < s.floor) {
              s.p.y = s.floor;
              if (s.v.y < -1.2) {
                s.v.y *= -0.3;
                s.v.x *= 0.6;
                s.v.z *= 0.6;
              } else {
                s.w = 0;
                s.r.set(Math.PI / 2 + (Math.random() - 0.5) * 0.3, 0, s.r.z);
              }
            }
          }
          const k = s.s * Math.min(1, Math.max(0, s.life));
          shards.setMatrixAt(i, _m.compose(s.p, _q.setFromEuler(s.r), _a.set(k, k, k)));
        }
        shards.instanceMatrix.needsUpdate = true;
        shards.visible = live;
      }
    },
    // everything stands up again for a fresh start
    reset() {
      for (const it of down) {
        for (const l of it.down.list) {
          l.mesh.setMatrixAt(l.k, l.was);
          l.mesh.instanceMatrix.needsUpdate = true;
        }
        it.down = null;
      }
      down.length = 0;
      for (const l of loose.splice(0)) clearPart(l);
      bodies.length = 0;
      anything = false;
      for (let i = 0; i < GN; i++) {
        gl[i].life = 0;
        shards.setMatrixAt(i, HIDE);
      }
      for (const s of sp) s.life = 0;
      shards.visible = sparks.visible = false;
      world.rails?.userData.straighten?.();
    },
  };
  return api;
}
