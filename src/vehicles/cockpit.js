// What the driver sees inside the car: instruments that work, a screen with the route on it, and a dashboard
// for the car whose model has none. Everything is placed from the driver's eyes [x, y, z].
import * as THREE from 'three';

const dialAngle = (k) => Math.PI * (0.78 + 1.44 * Math.min(1.02, Math.max(0, k)));

function dial(g, x, y, r, k, marks, red, unit) {
  g.lineWidth = r * 0.05;
  g.strokeStyle = 'rgba(255,255,255,0.2)';
  g.beginPath();
  g.arc(x, y, r * 0.92, dialAngle(0), dialAngle(1));
  g.stroke();
  if (red < 1) {
    g.strokeStyle = '#ff3a26';
    g.beginPath();
    g.arc(x, y, r * 0.92, dialAngle(red), dialAngle(1));
    g.stroke();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 ${Math.round(r * 0.2)}px system-ui, Arial, sans-serif`;
  for (let i = 0; i < marks.length * 2 - 1; i++) {
    const at = i / (marks.length * 2 - 2),
      a = dialAngle(at),
      c = Math.cos(a),
      s = Math.sin(a),
      big = i % 2 === 0;
    g.strokeStyle = at >= red ? '#ff6a55' : '#f1ede2';
    g.lineWidth = r * (big ? 0.035 : 0.02);
    g.beginPath();
    g.moveTo(x + c * r * 0.9, y + s * r * 0.9);
    g.lineTo(x + c * r * (big ? 0.76 : 0.82), y + s * r * (big ? 0.76 : 0.82));
    g.stroke();
    if (big) {
      g.fillStyle = at >= red ? '#ff8a78' : '#f1ede2';
      g.fillText(marks[i / 2], x + c * r * 0.6, y + s * r * 0.6);
    }
  }
  g.font = `500 ${Math.round(r * 0.15)}px system-ui, Arial, sans-serif`;
  g.fillStyle = 'rgba(241,237,226,0.6)';
  g.fillText(unit, x, y + r * 0.42);
  const a = dialAngle(k);
  g.strokeStyle = '#ff7a2c';
  g.lineWidth = r * 0.05;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - Math.cos(a) * r * 0.14, y - Math.sin(a) * r * 0.14);
  g.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
  g.stroke();
  g.lineCap = 'butt';
  g.fillStyle = '#1b1d21';
  g.beginPath();
  g.arc(x, y, r * 0.11, 0, 7);
  g.fill();
}

function screen(w, h, wide, high) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), mat);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.y = Math.PI; // the picture looks back at the driver
  return { g: c.getContext('2d'), tex, mesh, mat, w, h };
}

// place: { dials: [x, y, z, width, tilt], map: the same or nothing } from the eye. route: { px, pz }
export function createCockpit(place, top, route) {
  const group = new THREE.Group();
  const dials = screen(512, 224, place.dials[3], (place.dials[3] * 224) / 512);
  const map = place.map && route ? screen(384, 200, place.map[3], (place.map[3] * 200) / 384) : null;
  for (const [s, p] of [
    [dials, place.dials],
    [map, place.map],
  ])
    if (s) {
      s.mesh.position.set(p[0], p[1], p[2]);
      s.mesh.rotation.x = p[4];
      group.add(s.mesh);
    }
  const most = Math.ceil((top * 3.6 + 15) / 40) * 40;
  const speeds = Array.from({ length: most / 40 + 1 }, (_, i) => String(i * 40));
  let shape = null;
  if (map) {
    // the route, fitted to the screen once
    const { px, pz } = route;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i < px.length; i += 4) {
      x0 = Math.min(x0, px[i]);
      x1 = Math.max(x1, px[i]);
      z0 = Math.min(z0, pz[i]);
      z1 = Math.max(z1, pz[i]);
    }
    const k = Math.min((map.w - 60) / (x1 - x0), (map.h - 50) / (z1 - z0));
    shape = (x, z) => [map.w / 2 + (x - (x0 + x1) / 2) * k, map.h / 2 + (z - (z0 + z1) / 2) * k];
  }
  let tick = 0;
  return {
    group,
    // s: the car's state. night: 0..1, so the instruments do not dazzle in the dark
    update(s, gear, redline, light = 1) {
      if (tick++ % 3) return; // twenty times a second is enough for a needle
      const { g, w, h } = dials;
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#0a0b0d';
      g.beginPath();
      g.roundRect(0, 0, w, h, 60);
      g.fill();
      const v = Math.abs(s.speed) * 3.6;
      const rev = s.rpm / 8000;
      dial(g, 112, 112, 100, rev, ['0', '1', '2', '3', '4', '5', '6', '7', '8'], redline / 8000, 'x1000');
      dial(g, 400, 112, 100, v / most, speeds, 2, 'km/h');
      g.fillStyle = s.rpm > redline * 0.94 ? '#ff4a35' : '#f1ede2';
      g.textAlign = 'center';
      g.font = '800 74px system-ui, Arial, sans-serif';
      g.fillText(s.speed < -0.3 ? 'R' : v < 0.5 ? 'N' : String(gear), 256, 92);
      g.fillStyle = 'rgba(241,237,226,0.8)';
      g.font = '600 30px system-ui, Arial, sans-serif';
      g.fillText(String(Math.round(v)), 256, 158);
      dials.tex.needsUpdate = true;
      dials.mat.color.setScalar(light);
      if (!map || tick % 6 !== 1) return;
      const m = map.g;
      m.fillStyle = '#101820';
      m.fillRect(0, 0, map.w, map.h);
      m.lineJoin = 'round';
      for (const [col, wide] of [
        ['#2b3a48', 11],
        ['#8fd0ff', 4],
      ]) {
        m.strokeStyle = col;
        m.lineWidth = wide;
        m.beginPath();
        for (let i = 0; i < route.px.length; i += 8) m.lineTo(...shape(route.px[i], route.pz[i]));
        m.closePath();
        m.stroke();
      }
      const [cx, cy] = shape(s.x, s.z);
      m.fillStyle = '#ff7a2c';
      m.strokeStyle = '#fff';
      m.lineWidth = 3;
      m.beginPath();
      m.arc(cx, cy, 8, 0, 7);
      m.fill();
      m.stroke();
      map.tex.needsUpdate = true;
      map.mat.color.setScalar(light);
    },
    dispose() {
      for (const s of [dials, map]) s?.tex.dispose();
    },
  };
}

let grain = null;
function leather() {
  if (grain) return grain;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    im = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const v = 105 + Math.random() * 90;
    im.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(im, 0, 0);
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(5, 5);
  return grain;
}

// A dashboard and steering wheel for the car whose model has an empty cabin.
export function buildDash([sx, sy, sz]) {
  const group = new THREE.Group();
  const soft = new THREE.MeshStandardMaterial({
      color: '#26282c',
      roughness: 0.92,
      bumpMap: leather(),
      bumpScale: 0.6,
    }),
    hard = new THREE.MeshStandardMaterial({ color: '#0f1012', roughness: 0.55 }),
    metal = new THREE.MeshStandardMaterial({ color: '#8d939b', roughness: 0.35, metalness: 0.9 }),
    thread = new THREE.MeshStandardMaterial({ color: '#c4521c', roughness: 0.8 });
  const put = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    group.add(m);
    return m;
  };
  // seen from the side: a padded top that curves over towards the driver, and a face below it
  const edge = new THREE.Shape();
  edge.moveTo(0.62, -0.02);
  edge.lineTo(0.16, 0.015);
  edge.quadraticCurveTo(0.03, 0.02, 0.02, -0.05);
  edge.lineTo(0.07, -0.085);
  edge.lineTo(0.02, -0.34);
  edge.lineTo(0.62, -0.42);
  const body = new THREE.ExtrudeGeometry(edge, { depth: 1.66, bevelEnabled: false, curveSegments: 8 });
  body.rotateY(-Math.PI / 2); // its length lies across the car
  put(body, soft, 0.83, sy - 0.235, sz + 0.56);
  put(new THREE.BoxGeometry(1.64, 0.004, 0.004), thread, 0, sy - 0.224, sz + 0.625); // the stitching
  // a hood over the instruments, the middle screen's frame, and air vents
  const hood = put(
    new THREE.CylinderGeometry(0.17, 0.17, 0.2, 28, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2),
    soft,
    sx,
    sy - 0.29,
    sz + 0.62,
  );
  hood.scale.set(1, 0.62, 1);
  soft.side = THREE.DoubleSide;
  put(new THREE.BoxGeometry(0.31, 0.17, 0.02), hard, sx - 0.42, sy - 0.31, sz + 0.6, 0.1);
  for (const x of [sx + 0.27, sx - 0.68, sx - 0.88]) {
    const ring = put(new THREE.TorusGeometry(0.042, 0.007, 8, 24), metal, x, sy - 0.33, sz + 0.585);
    ring.rotation.x = 0.1;
    put(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 20).rotateX(Math.PI / 2), hard, x, sy - 0.33, sz + 0.595);
    for (const y of [-0.018, 0, 0.018])
      put(new THREE.BoxGeometry(0.066, 0.004, 0.006), metal, x, sy - 0.33 + y, sz + 0.582);
  }
  // the tunnel between the seats, with a row of switches
  put(new THREE.BoxGeometry(0.24, 0.3, 0.7), soft, sx - 0.42, sy - 0.62, sz + 0.4, -0.12);
  for (let i = 0; i < 4; i++)
    put(
      new THREE.CylinderGeometry(0.011, 0.013, 0.02, 14).rotateX(Math.PI / 2),
      metal,
      sx - 0.54 + i * 0.08,
      sy - 0.435,
      sz + 0.585,
    );

  const wheel = new THREE.Group();
  wheel.add(
    new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.017, 14, 48), soft),
    new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.035, 24).rotateX(Math.PI / 2), hard),
  );
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.01), metal);
    arm.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
    arm.rotation.z = a;
    wheel.add(arm);
  }
  const mark = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.0185, 10, 6, 0.16), thread); // the top of the wheel
  mark.rotation.z = Math.PI / 2 - 0.08;
  wheel.add(mark);
  const column = new THREE.Group();
  column.position.set(sx, sy - 0.31, sz + 0.54);
  column.rotation.x = 0.35;
  column.add(wheel);
  group.add(column);
  return { group, wheel };
}
