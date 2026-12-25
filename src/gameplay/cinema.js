// The film moments round a race: the camera runs along the grid before the start, and the first three
// stand on the podium after the finish. A key or a tap skips them.
import * as THREE from 'three';

const ease = (k) => k * k * (3 - 2 * k);
const COLOURS = ['#ffb347', '#e8443a', '#4cc3ff', '#6be08f', '#f4f4f0'];
const CONFETTI = 220;

export function createCinema({ scene, track, info, camera, car, race }) {
  let now = null; // { t, long, live, frame(k, dt), end() }
  const pos = new THREE.Vector3(),
    look = new THREE.Vector3(),
    m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    v = new THREE.Vector3(),
    one = new THREE.Vector3(1, 1, 1);

  // a point beside the road: i along it, lat metres to the right, up metres above the ground
  function at(i, lat, up, out) {
    const N = track.N,
      a = ((i % N) + N) % N,
      j = Math.floor(a),
      j2 = (j + 1) % N,
      f = a - j;
    const x = track.px[j] + (track.px[j2] - track.px[j]) * f - info.fz[j] * lat,
      z = track.pz[j] + (track.pz[j2] - track.pz[j]) * f + info.fx[j] * lat;
    return out.set(x, track.groundHeight(x, z, j) + up, z);
  }
  function aim(fov) {
    camera.position.copy(pos);
    camera.lookAt(look);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
  function begin(o) {
    stop();
    now = { t: 0, ...o };
    document.body.classList.add('cinema');
  }
  function stop() {
    if (!now) return;
    const was = now;
    now = null;
    document.body.classList.remove('cinema');
    was.tidy?.();
  }
  function done() {
    const end = now?.end;
    stop();
    end?.();
  }

  // ----- the grid -----
  function grid({ long = 4.2, live = false, end }) {
    const s = car.state,
      ds = track.spacing,
      first = race.rivals.reduce(
        (most, r) => Math.max(most, ((r.u - s.idx + track.N * 1.5) % track.N) - track.N / 2),
        0,
      ),
      side = race.rivals.length && race.rivals[0].lat > 0 ? -1 : 1;
    const a = new THREE.Vector3(),
      b = new THREE.Vector3();
    begin({
      long,
      live,
      end,
      frame(k) {
        // from ahead of the first car, back along the line, then round behind your own
        const run = ease(Math.min(1, k / 0.72)),
          i = s.idx + first + (12 / ds) * (1 - run) + (3 / ds - first) * run;
        at(i, side * (3.9 - 0.5 * run), 1.15 + 0.5 * run, pos);
        at(i - 9 / ds, 0, 0.7, look);
        const home = ease(Math.max(0, (k - 0.68) / 0.32));
        if (home > 0) {
          const fx = Math.sin(s.yaw),
            fz = Math.cos(s.yaw);
          // swing round the car instead of through it
          const turn = side * Math.PI * 0.8 * (1 - home),
            back = 6.3,
            cx = fx * Math.cos(turn) - fz * Math.sin(turn),
            cz = fz * Math.cos(turn) + fx * Math.sin(turn);
          a.set(s.x - cx * back, s.y + 1.5 + 0.85 * home, s.z - cz * back);
          b.set(s.x + fx * 4 * home, s.y + 1, s.z + fz * 4 * home);
          const mix = Math.min(1, home * 2.2);
          pos.lerp(a, mix);
          look.lerp(b, mix);
        }
        aim(46 + 14 * home);
      },
    });
  }

  // ----- the podium -----
  let stage = null;
  function buildStage(people) {
    const root = new THREE.Group(),
      white = new THREE.MeshStandardMaterial({ color: '#e9ebee', roughness: 0.6 }),
      dark = new THREE.MeshStandardMaterial({ color: '#1b222b', roughness: 0.7 });
    const box = (w, h, d, x, y, z, mat) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      root.add(b);
      return b;
    };
    box(5.6, 0.16, 2.6, 0, 0.08, 0, dark);
    const spots = [
      [0, 0.95],
      [-1.45, 0.62],
      [1.45, 0.42],
    ];
    spots.forEach(([x, h], i) => {
      box(1.4, h, 1.2, x, 0.16 + h / 2, 0, white);
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = ['#e0a92e', '#aeb7c0', '#b9763f'][i];
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#16171a';
      g.font = '800 104px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(i + 1), 64, 70);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: t }));
      plate.position.set(x, 0.16 + h / 2, 0.61);
      root.add(plate);
    });
    // a board behind them
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 500;
    const g = c.getContext('2d');
    g.fillStyle = '#121a23';
    g.fillRect(0, 0, 1024, 500);
    g.fillStyle = '#ffb347';
    g.fillRect(0, 0, 1024, 14);
    g.fillRect(0, 486, 1024, 14);
    g.fillStyle = '#ffffff';
    g.font = '800 88px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('RIDGELINE RUN', 512, 74);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(6.6, 3.22),
      new THREE.MeshBasicMaterial({ map: t, color: '#c4c8cc', side: THREE.DoubleSide }),
    );
    wall.position.set(0, 2.35, -1.35);
    root.add(wall);
    // the three drivers: figures from the crowd who cheer, wave and clap
    const folk = [],
      lit = [white];
    white.emissive.set('#e9ebee');
    white.emissiveIntensity = 0;
    if (people) {
      const used = new Set();
      [/^cheer/, /^wave|^cheer/, /^clap/].forEach((kind, i) => {
        const geo = people.crowd.find((o) => kind.test(o.userData.name) && !used.has(o.userData.mat));
        if (!geo) return;
        used.add(geo.userData.mat);
        const mat = geo.userData.mat.clone();
        mat.emissive.set('#ffffff');
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = 0;
        lit.push(mat);
        const p = new THREE.Mesh(geo, mat);
        p.position.set(spots[i][0], 0.16 + spots[i][1], 0);
        p.castShadow = true;
        p.frustumCulled = false;
        root.add(p);
        folk.push({ mesh: p, phase: i * 0.3 });
      });
    }
    const paper = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.075, 0.05),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      CONFETTI,
    );
    paper.frustumCulled = false;
    const bits = Array.from({ length: CONFETTI }, (_, i) => {
      paper.setColorAt(i, new THREE.Color(COLOURS[i % COLOURS.length]));
      return {
        x: (Math.random() - 0.5) * 8,
        z: Math.random() * 4 - 1,
        y: 3.5 + Math.random() * 5,
        s: Math.random() * 6,
      };
    });
    root.add(paper);
    root.visible = false;
    scene.add(root);
    return { root, folk, paper, bits, lit };
  }
  function animate(p, dt) {
    const u = p.mesh.geometry.userData,
      inf = p.mesh.morphTargetInfluences;
    if (!inf) return;
    p.phase += dt / u.seconds;
    const f = u.loop ? (p.phase % 1) * u.frames : Math.abs(((p.phase * 0.5) % 1) * 2 - 1) * (u.frames - 1);
    const a = Math.floor(f) % u.frames,
      b = u.loop ? (a + 1) % u.frames : Math.min(u.frames - 1, a + 1),
      k = f - Math.floor(f);
    inf.fill(0);
    if (a > 0) inf[a - 1] += 1 - k;
    if (b > 0) inf[b - 1] += k;
  }
  // i: where on the road. mine: your car stands beside it.
  // dark: it is night.
  function podium({ i, people, mine, dark, long = 7, end }) {
    if (!stage || (people && !stage.folk.length)) {
      if (stage) scene.remove(stage.root);
      stage = buildStage(people);
    }
    const N = track.N,
      j = ((Math.round(i) % N) + N) % N,
      fx = info.fx[j],
      fz = info.fz[j],
      root = stage.root;
    at(j, 0, 0, v);
    root.position.copy(v);
    root.rotation.set(0, Math.atan2(-fx, -fz), 0); // faces the cars as they come home
    root.visible = true;
    const others = race.rivals.map((r) => [r.mesh, r.mesh.visible]);
    for (const [mesh] of others) mesh.visible = false;
    const was = { p: car.mesh.position.clone(), r: car.mesh.rotation.clone() };
    const parked = at(j + 1 / track.spacing, 4.6, 0, new THREE.Vector3()),
      turned = Math.atan2(-fx, -fz) - 0.35;
    car.mesh.visible = mine;
    // at night the stage lights itself: a real lamp would make every material be prepared again
    for (const mat of stage.lit) mat.emissiveIntensity = dark ? 0.55 : 0;
    for (const b of stage.bits) b.y = 3.5 + Math.random() * 6;
    begin({
      long,
      end,
      frame(k, dt) {
        if (mine) {
          car.mesh.position.copy(parked);
          car.mesh.rotation.set(0, turned, 0);
        }
        const swing = -0.62 + 0.95 * ease(k),
          far = 7.4 - 1.4 * ease(k);
        // in front of the stage is back along the road
        const bx = -fx * Math.cos(swing) + fz * Math.sin(swing),
          bz = -fz * Math.cos(swing) - fx * Math.sin(swing);
        pos.set(root.position.x + bx * far, root.position.y + 1.7 + 0.4 * k, root.position.z + bz * far);
        pos.y = Math.max(pos.y, track.groundHeight(pos.x, pos.z) + 0.8);
        look.set(root.position.x, root.position.y + 1.75, root.position.z);
        aim(50);
        for (const p of stage.folk) animate(p, dt);
        stage.bits.forEach((b, n) => {
          b.y -= dt * (1.1 + (n % 5) * 0.14);
          if (b.y < 0.03) b.y = 6 + Math.random() * 3;
          e.set(b.y * 3 + b.s, b.s + b.y, b.y * 2);
          m.compose(v.set(b.x + Math.sin(b.y * 2 + b.s) * 0.25, b.y, b.z), q.setFromEuler(e), one);
          stage.paper.setMatrixAt(n, m);
        });
        stage.paper.instanceMatrix.needsUpdate = true;
      },
      tidy() {
        root.visible = false;
        for (const [mesh, on] of others) mesh.visible = on;
        car.mesh.visible = true;
        car.mesh.position.copy(was.p);
        car.mesh.rotation.copy(was.r);
      },
    });
  }

  return {
    grid,
    podium,
    stop,
    skip: done,
    get on() {
      return !!now;
    },
    // true while the race itself stands still
    get holds() {
      return !!now && !now.live;
    },
    get stage() {
      return stage?.root;
    },
    update(dt) {
      if (!now) return;
      now.t += dt;
      now.frame(Math.min(1, now.t / now.long), dt);
      if (now.t >= now.long) done();
    },
  };
}
