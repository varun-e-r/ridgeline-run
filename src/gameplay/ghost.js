// A see-through copy of the car, driving your best lap (or a friend's, in a challenge).
import * as THREE from 'three';
import { savedJson } from '../core/storage.js';
import { CARS, buildCarModel, disposeCar } from '../vehicles/carModel.js';

// friend(): the challenge being raced, or null
export function createGhost({ scene, car, race, police, lap, route, friend }) {
  const key = () => `ridgeline-run.ghost.v2.r${route}.car${car.index}`;
  const RATE = 6; // one sample every 6 physics steps = 10 a second
  let rec = [],
    tickCount = 0,
    data = null,
    mesh = null,
    cursor = 0;
  const mat = new THREE.MeshBasicMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.22, depthWrite: false });
  function load() {
    const ch = friend();
    data = ch ? ch.data : savedJson(key());
    if (!Array.isArray(data) || data.length < 50 || data.some((v) => !Number.isFinite(v))) data = null;
    if (mesh) {
      scene.remove(mesh);
      disposeCar(mesh);
    }
    mat.color.set(ch ? '#ffae5c' : '#bfe6ff');
    mat.opacity = ch ? 0.32 : 0.22;
    const model = buildCarModel(null, ch ? CARS[ch.car] || car.spec : car.spec).car;
    const drop = [];
    model.traverse((o) => {
      if (o.isMesh) {
        o.material = mat;
        o.castShadow = false;
      } else if (o.isSprite || o.isLight) drop.push(o);
    });
    for (const o of drop) o.parent.remove(o);
    mesh = new THREE.Group();
    mesh.add(model);
    mesh.rotation.order = 'YXZ';
    mesh.visible = false;
    scene.add(mesh);
  }
  return {
    load,
    begin() {
      rec = [];
      tickCount = 0;
      cursor = 0;
    },
    record() {
      if (tickCount++ % RATE) return;
      const s = car.state;
      rec.push(+s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2), +s.yaw.toFixed(3), s.idx);
    },
    save() {
      const mine = rec.slice();
      if (!friend()) data = mine; // a friend's ghost stays on the road until the challenge is stopped
      try {
        localStorage.setItem(key(), JSON.stringify(mine));
      } catch {
        /* storage full: the ghost just is not kept */
      }
    },
    mine() {
      const d = savedJson(key());
      return Array.isArray(d) && d.length >= 250 && d.every(Number.isFinite) ? d : null;
    },
    // moves the ghost to where the best lap was at this moment; returns seconds ahead (-) or behind (+)
    update() {
      if (!data || !lap.running || race.active || police.active) {
        mesh.visible = false;
        return null;
      }
      const f = lap.time * (60 / RATE),
        i = Math.floor(f),
        n = data.length / 5;
      if (i >= n - 1) {
        mesh.visible = false;
        return null;
      }
      const a = i * 5,
        b = a + 5,
        k = f - i;
      let dy = data[b + 3] - data[a + 3];
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      mesh.position.set(
        data[a] + (data[b] - data[a]) * k,
        data[a + 1] + (data[b + 1] - data[a + 1]) * k,
        data[a + 2] + (data[b + 2] - data[a + 2]) * k,
      );
      mesh.rotation.y = data[a + 3] + dy * k;
      mesh.visible = mesh.position.distanceTo(car.mesh.position) > 3; // hide it when it would sit on top of you
      // when did the best lap reach the point of the road we are at now?
      while (cursor < n - 1 && data[cursor * 5 + 4] < car.state.idx) cursor++;
      return lap.time - cursor * (RATE / 60);
    },
  };
}
