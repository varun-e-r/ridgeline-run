// The police helicopter: flies in from ahead during a chase, leads your car along the road where
// you can see it, and keeps a searchlight on you. While it has you in its light, you are much harder to lose.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { glowTexture } from './carModel.js';

const HEIGHT = 12.5; // metres above the road
const MAX_SPEED = 60; // m/s: a fast car on a straight can outrun it
const SEES = 130; // metres: closer than this and it has you spotted

export function createHeli(scene) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.visible = false;
  // a plain stand-in, seen only if the real model cannot be loaded
  const plain = new THREE.Group();
  g.add(plain);
  const white = new THREE.MeshStandardMaterial({ color: '#e8ebef', roughness: 0.45, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: '#131a2a', roughness: 0.5, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: '#0a0f16', roughness: 0.08, metalness: 0.9 });
  const part = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    plain.add(m);
    return m;
  };
  // the model points along +z
  part(new THREE.SphereGeometry(1, 22, 16), white, 0, 0, 0.4).scale.set(1.05, 1.12, 1.95);
  part(new THREE.SphereGeometry(1, 22, 16), glass, 0, 0.14, 1.5).scale.set(0.96, 0.86, 1.05);
  part(new THREE.BoxGeometry(2.16, 0.34, 2.7), dark, 0, -0.3, 0.2);
  part(new THREE.CylinderGeometry(0.34, 0.15, 4.6, 12).rotateX(Math.PI / 2), white, 0, 0.36, -3.3);
  part(new THREE.BoxGeometry(0.09, 1.35, 0.75), dark, 0, 0.98, -5.3);
  part(new THREE.BoxGeometry(1.5, 0.06, 0.45), dark, 0, 0.42, -5.1);
  part(new THREE.CylinderGeometry(0.1, 0.13, 0.5, 10), dark, 0, 1.32, 0.2);
  for (const side of [-1, 1]) {
    part(new THREE.CylinderGeometry(0.06, 0.06, 3.3, 8).rotateX(Math.PI / 2), dark, side * 0.9, -1.38, 0.4);
    for (const z of [-0.5, 1.3])
      part(new THREE.BoxGeometry(0.06, 0.62, 0.06), dark, side * 0.82, -1.08, z).rotation.z = side * 0.25;
  }
  let rotor = new THREE.Group();
  rotor.position.set(0, 1.6, 0.2);
  rotor.add(
    new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.04, 0.3), dark),
    new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 9.8), dark),
  );
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(4.9, 36).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#20242c',
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  rotor.add(disc);
  plain.add(rotor);
  let tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.5, 0.14), dark);
  tailRotor.position.set(0.16, 1.0, -5.35);
  plain.add(tailRotor);
  const sprite = (colour, x, y, z, size) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: colour,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    g.add(s);
    return s;
  };
  sprite('#ff2a2a', 1.35, 0.85, -6.1, 0.7);
  sprite('#2aff6a', -1.35, 0.85, -6.1, 0.7);
  const strobe = sprite('#ffffff', 0, -1.45, -1.2, 2.2);
  const lamp = sprite('#dbe8ff', 0, -1.45, 2.2, 2.6);
  scene.add(g);
  // the real one: body, main rotor and tail rotor are separate, so both rotors turn
  const loaded = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync('./assets/cars/heli.glb')
    .then(({ scene: m }) => {
      m.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.material.envMapIntensity = 1;
        }
      });
      g.remove(plain);
      plain.traverse((o) => o.geometry?.dispose());
      rotor = m.getObjectByName('Rotor');
      tailRotor = m.getObjectByName('Tail');
      const blur = new THREE.Mesh(new THREE.RingGeometry(0.5, 5.74, 48).rotateX(-Math.PI / 2), disc.material); // the sweep of the blades
      blur.position.y = -0.05;
      disc.material.opacity = 0.11;
      rotor.add(blur);
      g.add(m);
    })
    .catch((e) => console.warn('Helicopter model not loaded:', e));

  // the searchlight: a faint cone of light down to a bright pool on the ground
  // it fades out on the way down: it ends at your car, right where the camera is
  const cone = new THREE.ConeGeometry(1, 1, 28, 8, true).translate(0, -0.5, 0);
  const fade = new Float32Array(cone.attributes.position.count * 3);
  for (let i = 0; i < cone.attributes.position.count; i++)
    fade.fill(Math.max(0, 1 + cone.attributes.position.getY(i) * 1.35) ** 1.5, i * 3, i * 3 + 3);
  cone.setAttribute('color', new THREE.BufferAttribute(fade, 3));
  const beam = new THREE.Mesh(
    cone,
    new THREE.MeshBasicMaterial({
      color: '#cfe0ff',
      transparent: true,
      opacity: 0.08,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      fog: false,
      toneMapped: false,
    }),
  );
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color: '#dfeaff',
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    }),
  );
  beam.visible = pool.visible = false;
  beam.frustumCulled = false;
  scene.add(beam, pool);

  const pos = new THREE.Vector3(),
    vel = new THREE.Vector3(),
    want = new THREE.Vector3(),
    aim = new THREE.Vector3(),
    from = new THREE.Vector3(),
    dir = new THREE.Vector3();
  const DOWN = new THREE.Vector3(0, -1, 0);
  let on = false,
    dist = 1e9,
    clock = 0,
    circle = 0,
    yaw = 0;

  const api = {
    // comes in from ahead, high and to one side
    start(x, y, z, fx, fz) {
      on = true;
      clock = 0;
      circle = Math.atan2(-fx, -fz);
      pos.set(x + fx * 260 - fz * 80, y + 62, z + fz * 260 + fx * 80);
      vel.set(-fx * 25, 0, -fz * 25);
      aim.set(x, y, z);
      yaw = Math.atan2(-fx, -fz);
      g.visible = beam.visible = pool.visible = true;
      api.update(0, { x, y, z }, 0, 0, 'chase', true);
    },
    stop() {
      on = false;
      dist = 1e9;
      g.visible = beam.visible = pool.visible = false;
    },
    // how: 'chase' follows the car, 'hold' circles over it, 'leave' climbs away
    // lead: the spot on the road ahead of you that it flies over
    update(dt, c, vx, vz, how, night, lead = null) {
      if (!on) return;
      clock += dt;
      const sp = Math.hypot(vx, vz);
      let fx = sp > 3 ? vx / sp : Math.sin(yaw),
        fz = sp > 3 ? vz / sp : Math.cos(yaw);
      if (how === 'hold') {
        circle += dt * 0.42;
        want.set(c.x + Math.sin(circle) * 19, c.y + HEIGHT - 5, c.z + Math.cos(circle) * 19);
      } else if (how === 'leave') {
        want.set(pos.x + Math.sin(yaw) * 80, pos.y + 30, pos.z + Math.cos(yaw) * 80);
      } else {
        if (lead) want.set(lead.x, Math.max(c.y, lead.y) + HEIGHT, lead.z);
        else want.set(c.x + fx * 34, c.y + HEIGHT, c.z + fz * 34);
      }
      // flies towards where it wants to be, no faster than it can go
      want.sub(pos).multiplyScalar(1.1);
      if (how === 'chase') {
        want.x += vx;
        want.z += vz;
      } // keeps pace with you, or it would trail behind
      const max = how === 'leave' ? 45 : MAX_SPEED;
      if (want.length() > max) want.setLength(max);
      vel.lerp(want, Math.min(1, dt * 1.6));
      pos.addScaledVector(vel, dt);
      dist = Math.hypot(pos.x - c.x, pos.z - c.z);
      if (how === 'leave' && dist > 500) {
        api.stop();
        return;
      }

      const hv = Math.hypot(vel.x, vel.z);
      const face = how === 'hold' || hv < 5 ? Math.atan2(c.x - pos.x, c.z - pos.z) : Math.atan2(vel.x, vel.z);
      let d = face - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += d * Math.min(1, dt * 2.5);
      g.position.copy(pos);
      g.position.y += Math.sin(clock * 1.3) * 0.35; // never perfectly still
      g.rotation.set(Math.min(0.3, hv * 0.0045), yaw, -d * 0.5); // nose down at speed, banks into a turn
      rotor.rotation.y += dt * 31;
      tailRotor.rotation.x += dt * 47;
      strobe.material.opacity = clock % 1.1 < 0.09 ? 1 : 0;

      // the light follows the car a moment late, and wanders a little
      const lit = how !== 'leave' && dist < SEES * 1.6;
      beam.visible = pool.visible = lit;
      lamp.material.opacity = lit ? 1 : 0.25;
      if (!lit) return;
      aim.x += (c.x + vx * 0.25 + Math.sin(clock * 0.9) * 1.2 - aim.x) * Math.min(1, dt * 4.5);
      aim.z += (c.z + vz * 0.25 + Math.cos(clock * 0.7) * 1.2 - aim.z) * Math.min(1, dt * 4.5);
      aim.y += (c.y - aim.y) * Math.min(1, dt * 6);
      from.set(0, -1.45, 2.2).applyEuler(g.rotation).add(g.position);
      dir.copy(aim).sub(from);
      const len = dir.length();
      beam.position.copy(from);
      beam.quaternion.setFromUnitVectors(DOWN, dir.divideScalar(len));
      const r = 4.5;
      beam.scale.set(r, len, r);
      beam.material.opacity = night ? 0.2 : 0.05;
      pool.position.set(aim.x, aim.y + 0.12, aim.z);
      pool.scale.setScalar(r * 3.2);
      pool.material.opacity = night ? 0.6 : 0.14;
    },
    mesh: g,
    loaded,
    get active() {
      return on;
    },
    get dist() {
      return dist;
    },
    get spotting() {
      return on && dist < SEES;
    },
  };
  return api;
}
