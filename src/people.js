// Human figures for the crowd, the marshals and the drivers. The models are animated characters;
// each is frozen into a still pose here so that hundreds can be drawn cheaply.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FILES = ['man', 'woman', 'womancasual', 'dress', 'worker'];
const CLOTHES = /shirt|dress|jacket/i;            // the parts that get a different colour from person to person
const SHIRTS = ['#b3261e', '#1f4fa3', '#e2c53a', '#e8e8e4', '#2c7a44', '#7a3f8f', '#22252a', '#d9742a', '#3aa0b5', '#c2547a'];

// Freezes a character at one moment of one of its animations. Returns one mesh-ready geometry with
// colours painted per vertex, standing on y = 0, facing +z, in metres. shirt: colour for the clothes.
function bake(gltf, clipName, at, shirt, scaleFrom = null) {
  const root = gltf.scene;
  const mixer = new THREE.AnimationMixer(root);
  const clip = gltf.animations.find((a) => a.name.toLowerCase().endsWith(clipName.toLowerCase()));
  if (clip) { mixer.clipAction(clip).play(); mixer.setTime(Math.min(at, clip.duration * 0.9)); }
  root.updateMatrixWorld(true);
  const pos = [], col = [], idx = [];
  const v = new THREE.Vector3(), c = new THREE.Color();
  let head = null;
  root.traverse((o) => {
    if (o.isBone && /head/i.test(o.name) && !head) head = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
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
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const scale = scaleFrom ?? 1.74 / (b.max.y - b.min.y);
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
  geo.translate(-cx, -b.min.y, -cz).scale(scale, scale, scale);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  if (head) head.set((head.x - cx) * scale, (head.y - b.min.y) * scale, (head.z - cz) * scale);
  return { geo, scale, head };
}

let loading = null;
export function loadPeople() {
  if (!loading) {
    const loader = new GLTFLoader();
    loading = Promise.all(FILES.map((f) => loader.loadAsync(`assets/people/${f}.glb`))).then((g) => {
      const [man, woman, womanCasual, dress, worker] = g;
      const crowd = [];
      let n = 0;
      for (const model of [man, woman, womanCasual, dress]) {
        const prefix = model === man ? 'Man_' : 'Female_';
        const stand = bake(model, prefix + 'Idle', 0.2, null);
        crowd.push(stand.geo);
        crowd.push(bake(model, prefix + 'Clapping', 0.25, SHIRTS[n++ % SHIRTS.length], stand.scale).geo);
        crowd.push(bake(model, prefix + 'Standing', 0.1, SHIRTS[(n++ * 3) % SHIRTS.length], stand.scale).geo);
        crowd.push(bake(model, prefix + 'Idle', 1.0, SHIRTS[(n++ * 7 + 1) % SHIRTS.length], stand.scale).geo);
      }
      const manScale = bake(man, 'Man_Idle', 0, null).scale;
      const seated = bake(man, 'Man_Sitting', 0.5, '#d8d8d2', manScale);     // a pale race suit
      const marshal = bake(worker, 'Idle', 0.2, null).geo;
      return { crowd, marshal, seated };
    });
  }
  return loading;
}

const material = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

// spots: [x, y, z, yaw]. People are grouped by where they stand, so groups off screen cost nothing.
export function buildCrowd(people, clusters, marshals) {
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3();
  const mat = material();
  let seed = 777;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const place = (geo, list) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((sp, k) => {
      const sc = 0.92 + rnd() * 0.14;
      m.compose(p.set(sp[0], sp[1], sp[2]), q.setFromAxisAngle(up, sp[3]), s.set(sc, sc, sc));
      mesh.setMatrixAt(k, m);
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  for (const cl of clusters) {
    const byKind = people.crowd.map(() => []);
    for (const sp of cl) byKind[Math.floor(rnd() * byKind.length)].push(sp);
    byKind.forEach((list, k) => { if (list.length) place(people.crowd[k], list); });
  }
  if (marshals.length) place(people.marshal, marshals);
  return group;
}

// A driver sitting in a car. seat: the driver's eye point in the car's own space [x, y, z].
export function buildDriver(people, seat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(people.seated.geo, material());
  const h = people.seated.head || new THREE.Vector3(0, 1.1, 0);
  body.position.set(seat[0] - h.x, seat[1] - 0.06 - h.y, seat[2] - 0.02 - h.z);
  // a crash helmet with a dark visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 14), new THREE.MeshStandardMaterial({ color: '#f2f2f0', roughness: 0.3, metalness: 0.1 }));
  helmet.position.set(seat[0], seat[1] + 0.02, seat[2] - 0.02);
  helmet.scale.set(0.95, 1.05, 1.12);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.157, 20, 10, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.22), new THREE.MeshStandardMaterial({ color: '#0c0e12', roughness: 0.15, metalness: 0.6 }));
  visor.position.copy(helmet.position); visor.scale.set(0.96, 1.05, 1.14);
  // only the front half of the band is visor
  visor.geometry = new THREE.SphereGeometry(0.157, 20, 10, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.32, Math.PI * 0.22).rotateY(-Math.PI / 2);
  g.add(body, helmet, visor);
  g.name = 'driver';
  return g;
}
