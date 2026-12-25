// Loads the downloaded car models (see public/assets/CREDITS.md) and turns each into a
// ready-to-clone template in the game's own frame: nose towards +Z, right side -X,
// wheels standing on y = 0, origin midway between the axles.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'; // the car files are packed small

// One entry per car in CARS (same order).
// wheels: node names, front pair first. skip: nodes to throw away.
// head / tail: lamp positions as [x, y, z] for one side (mirrored), in metres.
const DEFS = [
  {
    url: 'assets/cars/coupe.glb',
    wheelbase: 2.94,
    wheels: ['Coupe-Wheel.Ft.L_03', 'Coupe-Wheel.Ft.R_06', 'Coupe-Wheel.Bk.L_04', 'Coupe-Wheel.Bk.R_05'],
    skip: [],
    head: [0.74, 0.69, 1.86],
    tail: [0.6, 0.95, -2.3],
    bonnet: [0.55, 1.12],
    tailMats: ['Glass_-_Red', 'Glass_-_Red_-_Rough'],
    headMats: ['Glass_-_Clear_-_Bumps'],
    paintMats: ['car-body'],
    dash: { dials: [0, -0.238, 0.69, 0.27, 0.2], map: [-0.44, -0.225, 0.63, 0.32, 0.12] },
    seat: [0.44, 1.14, -0.42], // eyes behind the steering wheel, so its top and the hands show
  },
  {
    url: 'assets/cars/goblin.glb',
    wheelbase: 2.74,
    wheels: ['car_wheel_FL', 'car_wheel_FR', 'car_wheel_BL', 'car_wheel_BR'],
    brakes: ['car_brake_FL', 'car_brake_FR', 'car_brake_BL', 'car_brake_BR'],
    skip: ['car_shadow', 'clearcoat'],
    head: [0.56, 0.55, 2.3],
    tail: [0.78, 0.74, -2.22],
    bonnet: [0.75, 1.0],
    dash: { build: true, dials: [0, -0.262, 0.555, 0.24, 0.12], map: [-0.42, -0.31, 0.575, 0.28, 0.1] },
    seat: [0.36, 0.95, -0.15],
    lens: [
      [0.5, 0.53, 2.275, 0.06, 0.028, 0.03],
      [0.63, 0.575, 2.19, 0.042, 0.024, 0.03],
    ],
    repaint: '#1747c9',
    paintMats: ['car_body'],
    paintHue: 0.62,
  },
  {
    url: 'assets/cars/sport.glb',
    wheelbase: 2.6,
    wheels: ['Wheel_H', 'Wheel_H001', 'Wheel_H002', 'Wheel_H003'],
    sortWheels: true,
    flip: false,
    skip: [],
    head: [0.6, 0.6, 1.5],
    tail: [0.6, 0.62, -2.17],
    bonnet: [0.55, 1.0],
    paintMats: ['Body_6'],
    paintHue: 0,
    dash: { dials: [0, -0.077, 0.42, 0.195, 0.15] },
    trimTo: 1.05,
    seat: [0.33, 0.8, 0.02],
    wheel: { c: [0.36, 0.67, 0.5], up: [0, 0.94, 0.33], r: 0.165, fixed: true }, // the wheel moulded into this model's cabin
  },
  // three by the same maker, laid out alike. Their badges and number plates are left out.
  ...[
    ['rally', 'Sanremo70', 2.49, null, [0.36, 0.98, -0.25], [0, -0.128, 0.39, 0.165, 0.3]],
    ['muscle', 'Phoenix445', 2.74, '#c8701a', [0.4, 1.02, -0.35], [-0.03, -0.15, 0.43, 0.24, 0.2]],
    ['armour', 'MD84Armored', 4.0, null, [0.5, 2.2, 0.42], [0, -0.275, 0.6, 0.25, 0.3]],
  ].map(([file, p, wheelbase, base, seat, dials]) => ({
    dash: { dials },
    url: `assets/cars/${file}.glb`,
    wheelbase,
    sortWheels: true,
    flip: false,
    base,
    wheels: ['FL', 'FR', 'RL', 'RR'].map((w) => `${p}_WheelStock_${w}`),
    brakes: file === 'muscle' ? ['FL', 'FR', 'RL', 'RR'].map((w) => `Phoenix445_CaliperStock_${w}`) : null,
    skip: [
      'Badges_Rear',
      'Badges_Front',
      'Body_Badges',
      'Hood_Badges',
      'Numberplate_Front',
      'Numberplate_Rear',
      'Numberplate_rear',
      'np',
    ].map((k) => `${p === 'Phoenix445' && k === 'np' ? 'Phoenix455' : p}_${k}`),
    paintMats: [`${p}_Bodymat`],
    paintHue: base ? 0.07 : 0,
    seat,
    optional: true,
  })),
];

// Ordinary cars for the traffic in free drive (all from the same model pack as the third car).
const TRAFFIC = [
  {
    url: 'assets/cars/compact.glb',
    wheelbase: 2.34,
    wheels: ['Wheel_C', 'Wheel_C001', 'Wheel_C002', 'Wheel_C003'],
    sortWheels: true,
    flip: true,
    skip: [],
  },
  {
    url: 'assets/cars/hatch.glb',
    wheelbase: 2.6,
    wheels: ['Wheel_B', 'Wheel_B001', 'Wheel_B002', 'Wheel_B003'],
    sortWheels: true,
    flip: false,
    skip: [],
  },
  {
    url: 'assets/cars/minivan.glb',
    wheelbase: 2.95,
    wheels: ['Wheel_D', 'Wheel_D001', 'Wheel_D002', 'Wheel_D003'],
    sortWheels: true,
    flip: false,
    skip: [],
  },
];

const box = new THREE.Box3();
const v = new THREE.Vector3();
const centreOf = (o) => box.setFromObject(o).getCenter(new THREE.Vector3());

// Old "specular / glossiness" materials are not understood by the loader any more.
// Rebuild them as ordinary metal / roughness materials from the raw textures.
async function convertSpecGloss(gltf, def) {
  const json = gltf.parser.json;
  const out = new Map();
  const image = async (ref) => (ref ? await gltf.parser.getDependency('texture', ref.index) : null);
  for (let i = 0; i < json.materials.length; i++) {
    const m = json.materials[i];
    const sg = m.extensions?.KHR_materials_pbrSpecularGlossiness;
    if (!sg) continue;
    const diffuse = await image(sg.diffuseTexture),
      spec = await image(sg.specularGlossinessTexture);
    const mat = new THREE.MeshPhysicalMaterial({ name: m.name });
    const df = sg.diffuseFactor || [1, 1, 1, 1];
    if (diffuse && spec) {
      // paint lives in the specular map: bright specular = bare metal / metallic paint
      const w = spec.image.width,
        h = spec.image.height;
      const read = (tex) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(tex.image, 0, 0, w, h);
        return g.getImageData(0, 0, w, h).data;
      };
      const d = read(diffuse),
        s = read(spec);
      const base = new Uint8ClampedArray(w * h * 4),
        mr = new Uint8ClampedArray(w * h * 4);
      const paint = def.repaint ? new THREE.Color(def.repaint).convertLinearToSRGB() : null;
      for (let p = 0; p < w * h * 4; p += 4) {
        const sr = s[p],
          sg2 = s[p + 1],
          sb = s[p + 2];
        const smax = Math.max(sr, sg2, sb),
          smin = Math.min(sr, sg2, sb);
        const isPaint = paint && smax - smin > 40 && sg2 === smax; // the green bodywork
        const metal = Math.min(1, Math.max(0, (smax - 40) / 90));
        let r = d[p] * (1 - metal) + sr * metal,
          g = d[p + 1] * (1 - metal) + sg2 * metal,
          b = d[p + 2] * (1 - metal) + sb * metal;
        if (isPaint) {
          r = paint.r * 255;
          g = paint.g * 255;
          b = paint.b * 255;
        }
        base[p] = r;
        base[p + 1] = g;
        base[p + 2] = b;
        base[p + 3] = 255;
        const lit = d[p] + d[p + 1] + d[p + 2] > 330 && metal < 0.5; // lamps keep their own colour
        mr[p] = lit ? 255 : 0; // red: "this is a lamp" (used as emissive mask)
        mr[p + 1] = isPaint ? 90 : metal > 0.5 ? 70 : 150; // green: roughness
        mr[p + 2] = isPaint ? 190 : metal * 235; // blue: metalness
        mr[p + 3] = 255;
      }
      const make = (data, srgb) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
        const t = new THREE.CanvasTexture(c);
        t.flipY = false;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 8;
        return t;
      };
      mat.map = make(base, true);
      mat.roughnessMap = mat.metalnessMap = make(mr, false);
      mat.roughness = 1;
      mat.metalness = 1;
      mat.clearcoat = 1;
      mat.clearcoatRoughness = 0.05;
      // red and amber lamps glow by themselves; the game brightens them under braking
      const glow = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h * 4; p += 4) {
        const on = d[p] - d[p + 2] > 70 && d[p] > 120;
        glow[p] = on ? d[p] : 0;
        glow[p + 1] = on ? d[p + 1] * 0.5 : 0;
        glow[p + 2] = 0;
        glow[p + 3] = 255;
      }
      mat.emissiveMap = make(glow, true);
      mat.emissive = new THREE.Color('#ffffff');
      mat.userData.tail = true;
    } else if (m.name.includes('glass')) {
      mat.color.set('#070b0e');
      mat.roughness = 0.04;
      mat.metalness = 0.95;
      mat.clearcoat = 1;
    } else {
      // tyres
      mat.color.set('#0d0e10');
      mat.roughness = 0.86;
      mat.metalness = 0;
      if (m.normalTexture) mat.normalMap = await image(m.normalTexture);
    }
    if (df[3] < 1 && !m.name.includes('glass')) {
      mat.transparent = true;
      mat.opacity = df[3];
    }
    out.set(i, mat);
  }
  if (!out.size) return;
  // hand the rebuilt materials to the meshes that asked for them
  const assoc = gltf.parser.associations;
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const a = assoc.get(o.material);
    if (a && out.has(a.materials)) o.material = out.get(a.materials);
  });
}

// Snap a nearly axis-aligned rotation to exact right angles (removes camber so wheels spin true).
function snapRotation(node) {
  node.updateMatrix();
  const e = node.matrix.elements,
    s = new THREE.Vector3().setFromMatrixScale(node.matrix);
  for (let c = 0; c < 3; c++) {
    let best = 0;
    for (let r = 1; r < 3; r++) if (Math.abs(e[c * 4 + r]) > Math.abs(e[c * 4 + best])) best = r;
    const sign = Math.sign(e[c * 4 + best]) || 1;
    for (let r = 0; r < 3; r++) e[c * 4 + r] = r === best ? sign * s.getComponent(c) : 0;
  }
  node.matrix.decompose(node.position, node.quaternion, node.scale);
}

async function loadOne(def, loader, envMap) {
  const gltf = await loader.loadAsync(def.url);
  await convertSpecGloss(gltf, def);
  const root = gltf.scene;
  for (const name of def.skip) {
    const o = root.getObjectByName(name);
    if (o) o.removeFromParent();
  }
  if (def.base)
    root.traverse((o) => {
      if (o.isMesh && def.paintMats?.includes(o.material.name)) o.material.color.set(def.base);
    }); // a black car is given a colour the paint can turn into any other
  root.updateMatrixWorld(true);
  const find = (name) => {
    const o = root.getObjectByName(name) || root.getObjectByName(name.replace(/[ .]/g, (c) => (c === ' ' ? '_' : '')));
    if (!o) throw new Error(`${def.url}: part "${name}" not found`);
    return o;
  };
  let wheelNodes = def.wheels.map(find);
  let centres = wheelNodes.map(centreOf);

  // which way is forward?
  if (def.sortWheels) {
    const span = box.setFromPoints(centres).getSize(v);
    const axis = span.x > span.z ? 'x' : 'z';
    const order = centres.map((c, i) => i).sort((a, b) => (centres[b][axis] - centres[a][axis]) * (def.flip ? -1 : 1));
    wheelNodes = order.map((i) => wheelNodes[i]);
    centres = order.map((i) => centres[i]);
  }
  const front = centres[0].clone().add(centres[1]).multiplyScalar(0.5);
  const back = centres[2].clone().add(centres[3]).multiplyScalar(0.5);
  const fwd = front.clone().sub(back);
  fwd.y = 0;
  const scale = def.wheelbase / fwd.length();
  const yaw = -Math.atan2(fwd.x, fwd.z);
  const ground = Math.min(...wheelNodes.map((w) => box.setFromObject(w).min.y));
  const mid = front.clone().add(back).multiplyScalar(0.5);

  // world -> car frame
  const fix = new THREE.Group();
  fix.add(root);
  const m = new THREE.Matrix4()
    .makeRotationY(yaw)
    .multiply(new THREE.Matrix4().makeTranslation(-mid.x, -ground, -mid.z));
  m.premultiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  m.decompose(fix.position, fix.quaternion, fix.scale);
  fix.updateMatrixWorld(true);

  // wheels: left has x > 0 in this frame
  const wheels = [];
  const frame = new THREE.Group(); // identity; everything is re-homed under it
  frame.updateMatrixWorld(true);
  wheelNodes.forEach((node, i) => {
    const c = centreOf(node);
    const spin = new THREE.Group();
    spin.position.copy(c);
    frame.add(spin);
    spin.updateMatrixWorld(true);
    spin.attach(node);
    snapRotation(node);
    node.position.sub(box.setFromObject(spin).getCenter(v).sub(c)); // recentre exactly on the axle
    const size = box.setFromObject(spin).getSize(new THREE.Vector3());
    let brake = null;
    if (def.brakes) {
      brake = new THREE.Group();
      brake.position.copy(c);
      frame.add(brake);
      brake.updateMatrixWorld(true);
      brake.attach(find(def.brakes[i]));
    }
    wheels.push({ spin, brake, pos: c.clone(), radius: size.y / 2, front: i < 2 });
  });
  for (const w of wheels) {
    w.spin.removeFromParent();
    w.brake?.removeFromParent();
  }

  const body = new THREE.Group();
  body.attach(root);
  const size = box.setFromObject(body);
  const dims = { noseZ: size.max.z, tailZ: size.min.z, halfW: (size.max.x - size.min.x) / 2, top: size.max.y };

  // materials: mirror the sky, cast shadows, and note which ones are lamps
  const envMats = new Set(),
    tailMats = [],
    headMats = [];
  const prep = (o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    let mat = o.material;
    if (def.paintMats?.includes(mat.name) && !mat.isMeshPhysicalMaterial) {
      const p = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(p, mat);
      p.clearcoat = 1;
      p.clearcoatRoughness = 0.05;
      p.name = mat.name;
      prep.swap = prep.swap || new Map();
      prep.swap.set(mat, p);
    }
    mat = o.material = prep.swap?.get(mat) || mat;
    if (mat.transparent) {
      o.castShadow = false;
      mat.depthWrite = false;
    }
    mat.envMap = envMap;
    envMats.add(mat);
    if (def.tailMats?.includes(mat.name) && !tailMats.includes(mat)) {
      mat.emissive = new THREE.Color('#ff1408');
      tailMats.push(mat);
    }
    if (mat.userData.tail && !tailMats.includes(mat)) tailMats.push(mat);
    if (def.headMats?.includes(mat.name) && !headMats.includes(mat)) {
      mat.emissive = new THREE.Color('#eaf2ff');
      headMats.push(mat);
    }
  };
  body.traverse(prep);
  for (const w of wheels) {
    w.spin.traverse(prep);
    w.brake?.traverse(prep);
  }
  // these shapes are shared by every car built from this model, so no single car may free them
  const keep = (o) => {
    if (o.geometry) o.geometry.userData.shared = true;
  };
  body.traverse(keep);
  for (const w of wheels) {
    w.spin.traverse(keep);
    w.brake?.traverse(keep);
  }

  const paint = [...envMats].filter((m) => def.paintMats?.includes(m.name));
  return { def, body, wheels, dims, envMats: [...envMats], tailMats, headMats, paint };
}

export const carTemplates = [];

let trafficPromise = null;
// Loaded the first time free drive is started, not at start-up.
export function loadTraffic(envMap) {
  if (!trafficPromise) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    trafficPromise = Promise.allSettled(TRAFFIC.map((d) => loadOne(d, loader, envMap))).then((done) => {
      const ok = done.filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (!ok.length) trafficPromise = null; // nothing arrived: try again next time
      return ok;
    });
  }
  return trafficPromise;
}

// Loads every car. A car that fails to load is left empty and the game falls back to its built-in shape.
export async function loadCarAssets(envMap, specs) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const done = await Promise.allSettled(
    DEFS.map((d, i) => (specs[i] ? loadOne(d, loader, envMap) : Promise.reject(new Error('no such car')))),
  );
  done.forEach((r, i) => {
    if (r.status !== 'fulfilled') {
      console.warn('Car model not loaded:', DEFS[i].url, r.reason);
      return;
    }
    const t = (carTemplates[i] = r.value),
      spec = specs[i],
      w = t.wheels;
    // the physics and effects read these from the spec, so take them from the real model
    spec.wheelR = (w[0].radius + w[2].radius) / 2;
    spec.axleZ = (w[0].pos.z - w[2].pos.z) / 2;
    spec.wheelX = (Math.abs(w[0].pos.x) + Math.abs(w[2].pos.x)) / 2;
    // bonnet camera: ahead of the windscreen, just below roof height
    const bz = t.def.bonnetZ ?? t.dims.noseZ * 0.45,
      by = t.dims.top * (t.def.bonnetY ?? 0.86);
    spec.cabin = [[bz - 0.3, 0, 0, by - 0.24]];
    spec.wheelDef = t.def.wheel ?? null;
    spec.dash = t.def.dash ?? null;
    spec.seat = t.def.seat ?? [t.dims.halfW * 0.33, t.dims.top * 0.84, -0.2]; // driver's eyes: left, up, forward
  });
}
