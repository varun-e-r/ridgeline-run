// The pit box beside the start line: stop in it to repair, clean and refill the car.
import * as THREE from 'three';

export function createPitBox({ scene, track, info, car, note, onRepaired }) {
  const PIT = { idx: 26, lat: 3.1, need: 3, t: 0, done: false, braked: false, left: 0 };
  {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const g = c.getContext('2d');
    g.strokeStyle = '#f3d23a';
    g.lineWidth = 14;
    g.strokeRect(10, 10, 236, 492);
    g.fillStyle = '#f3d23a';
    g.font = '800 96px ui-sans-serif, system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('PIT', 128, 290);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 8;
    const box = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 6.5).rotateX(-Math.PI / 2).rotateY(Math.PI),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      }),
    );
    const i = PIT.idx,
      fx = info.fx[i],
      fz = info.fz[i];
    box.position.set(track.px[i] - fz * PIT.lat, track.py[i] + 0.06, track.pz[i] + fx * PIT.lat);
    box.rotation.y = Math.atan2(fx, fz);
    scene.add(box);
  }
  // The brake key is also reverse. If you braked to a stop in the box and are still holding it, the car
  // stays put instead of backing out of its own repair; let go and press again to reverse.
  function hold(inp) {
    const s = car.state;
    const inBox = Math.abs(s.idx - PIT.idx) <= 3 && Math.abs(s.lat - PIT.lat) < 1.4;
    if (!inBox || !inp.brake || inp.throttle) PIT.braked = false;
    else if (s.speed > 0.3) PIT.braked = true; // rolling forwards with the brake on
    return PIT.braked && s.speed < 0.6;
  }
  function update(dt) {
    const s = car.state;
    const inBox = Math.abs(s.idx - PIT.idx) <= 3 && Math.abs(s.lat - PIT.lat) < 1.4 && Math.abs(s.speed) < 1.5;
    if (!inBox) {
      if (PIT.t > 0.5 && !PIT.done) note('Left the pit box too soon — not repaired');
      PIT.t = 0;
      PIT.done = PIT.braked = false;
      return;
    }
    if (PIT.done) return;
    // whole seconds left, counted down on screen
    // how long it takes depends on what there is to do
    if (PIT.t === 0) PIT.need = 4.1 + (1 - car.fuel) * 1.7 + car.damage * 1.5;
    const left = Math.ceil(PIT.need - PIT.t);
    if (PIT.t === 0 || left !== PIT.left) {
      PIT.left = left;
      note(`Pit stop — hold still… ${left}`);
    }
    PIT.t += dt;
    if (PIT.t > PIT.need) {
      PIT.done = true;
      car.damage = 0;
      car.dirt = 0;
      car.nitro = 1;
      car.fuel = 1;
      car.freshTyres(70);
      car.repairBody();
      onRepaired();
      note('New tyres, full tank, repaired — go!');
    }
  }

  return { state: PIT, hold, update };
}
