// The pit crew: six mechanics who wait by the garages, run out when you stop in the box, lift the car,
// change the four wheels, refuel it and wave you away.
import * as THREE from 'three';
import { loadFigure, makePerson } from './people.js';
import { ROAD_HALF } from '../track/track.js';

const RUN = 2.9; // metres a second that the running movement covers at its normal speed

export function createCrew(scene, track, info, PIT, sound) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const i = PIT.idx,
    fx = info.fx[i],
    fz = info.fz[i];
  // positions below are in the box's own axes: a = metres to the left, b = metres forward
  const O = { x: track.px[i] - fz * PIT.lat, z: track.pz[i] + fx * PIT.lat };
  const world = (a, b, out = new THREE.Vector3()) => {
    out.set(O.x + fz * a + fx * b, 0, O.z - fx * a + fz * b);
    out.y = track.groundHeight(out.x, out.z, i) + (Math.abs(a - PIT.lat) < ROAD_HALF + 0.6 ? 0.045 : 0.02);
    return out;
  };
  const boxYaw = Math.atan2(fx, fz);
  // the same, but measured from where the car really stopped, which may be a little crooked
  const byCar = (a, b, out = new THREE.Vector3()) => {
    const sx = Math.sin(at.yaw),
      cx = Math.cos(at.yaw);
    out.set(at.x + cx * a + sx * b, 0, at.z - sx * a + cx * b);
    out.y = track.groundHeight(out.x, out.z, i) + 0.045;
    return out;
  };
  const wall = -(ROAD_HALF + 5.4 - PIT.lat); // in front of the garage doors
  const men = [];
  let ready = false,
    phase = 'home',
    t = 0,
    lift = 0,
    spares = [],
    at = null;

  // props: wheel guns, the board in front of the car, the fuel hose
  const dark = new THREE.MeshStandardMaterial({ color: '#22252a', roughness: 0.6, metalness: 0.4 });
  const face = (text, bg) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#fff';
    g.font = '800 46px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 68);
    const x = new THREE.CanvasTexture(c);
    x.colorSpace = THREE.SRGBColorSpace;
    return x;
  };
  const STOP = face('STOP', '#b3261b'),
    GO = face('GO', '#1f8a3b');
  const boardMat = new THREE.MeshStandardMaterial({
    map: STOP,
    roughness: 0.5,
    emissive: '#ffffff',
    emissiveMap: STOP,
    emissiveIntensity: 0.25,
  });
  const jack = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.12, 1.3),
    new THREE.MeshStandardMaterial({ color: '#b3261b', roughness: 0.5 }),
  );
  jack.visible = false;
  jack.castShadow = true;
  group.add(jack);
  const rig = new THREE.Group();
  {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 1.25, 20),
      new THREE.MeshStandardMaterial({ color: '#d8a520', roughness: 0.5 }),
    );
    tank.position.y = 0.95;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), dark);
    foot.position.y = 0.15;
    rig.add(tank, foot);
    rig.traverse((o) => {
      o.castShadow = true;
    });
  }
  world(wall + 1.1, -5.2, rig.position);
  group.add(rig);
  let hose = null;
  const dropHose = () => {
    if (hose) {
      group.remove(hose);
      hose.geometry.dispose();
      hose = null;
    }
  };

  // job: which corner (0..3), 'fuel' or 'board'. home: where the man waits.
  const JOBS = [
    ['wheel', 0],
    ['wheel', 1],
    ['wheel', 2],
    ['wheel', 3],
    ['fuel', -1],
    ['board', -1],
  ];
  loadFigure('Construction_Male_05')
    .then((fig) => {
      JOBS.forEach(([job, k], n) => {
        const p = makePerson(fig);
        const m = {
          job,
          k,
          p,
          root: p.root,
          home: world(wall, 5.5 - n * 2.1),
          path: [],
          yaw: boxYaw + Math.PI / 2,
          wantYaw: boxYaw + Math.PI / 2,
          then: 'idle',
          done: false,
          offset: n * 0.7,
        };
        m.root.position.copy(m.home);
        m.root.rotation.y = m.yaw;
        m.root.scale.setScalar(0.96 + (n % 3) * 0.025);
        p.play('idle', 0);
        p.update(m.offset);
        if (job === 'wheel') {
          const gun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.26), dark);
          gun.position.set(0.12, 0.55, 0.48);
          gun.visible = false;
          m.gun = gun;
          m.root.add(gun);
        }
        if (job === 'board') {
          const g = new THREE.Group(),
            pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.9, 8), dark);
          pole.position.y = 0.95;
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.26, 0.26, 0.03, 28).rotateX(Math.PI / 2).rotateZ(Math.PI / 2),
            [dark, boardMat, boardMat],
          );
          disc.position.y = 1.95;
          g.add(pole, disc);
          g.position.set(0.28, 0, 0.26);
          m.root.add(g);
        }
        group.add(m.root);
        men.push(m);
      });
      ready = true;
    })
    .catch((e) => console.warn('Pit crew could not be loaded', e));

  // sends a man along some points; afterwards he faces `yaw` and does `then`
  function send(m, points, yaw, then, speed = 1.6) {
    m.path = points.map((q) => (q.isVector3 ? q : world(q[0], q[1])));
    m.wantYaw = yaw;
    m.then = then;
    m.speed = speed;
    m.there = false;
  }
  function walk(m, dt) {
    const p = m.root.position;
    if (m.path.length) {
      const q = m.path[0],
        dx = q.x - p.x,
        dz = q.z - p.z,
        d = Math.hypot(dx, dz),
        step = RUN * m.speed * dt;
      m.p.play('run', 0.12, m.speed);
      if (d <= step) {
        p.copy(q);
        m.path.shift();
      } else {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        p.y += (q.y - p.y) * Math.min(1, step / d);
      }
      if (d > 0.05) m.yaw = turn(m.yaw, Math.atan2(dx, dz), dt * 14);
    } else {
      if (!m.there) {
        m.there = true;
        m.p.play(m.then, 0.2);
      }
      m.yaw = turn(m.yaw, m.wantYaw, dt * 10);
    }
    m.root.rotation.y = m.yaw;
    m.p.update(dt);
  }
  const turn = (a, b, k) => {
    let d = b - a;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    return a + d * Math.min(1, k);
  };
  function goHome(fast = 1.35) {
    for (const m of men) {
      send(m, around(m, m.home), boxYaw + Math.PI / 2, 'idle', fast);
      if (m.gun) m.gun.visible = false;
    }
  }
  // the two on the far side come back round the front or the back of the car, not through it
  function around(m, to) {
    if (m.job !== 'wheel' || !m.left || !at) return [to];
    const b = m.k < 2 ? at.nose + 1 : at.tail - 1;
    return [byCar(1.75, b), byCar(-1.5, b), to];
  }
  function finish(car) {
    for (const w of car.wheels) w.visible = true;
    for (const s of spares) group.remove(s);
    spares = [];
    car.lift = 0;
    lift = 0;
    jack.visible = false;
    dropHose();
  }

  return {
    get phase() {
      return phase;
    },
    get ready() {
      return ready;
    },
    men,
    group,
    reset(car) {
      if (ready) {
        finish(car);
        for (const m of men) {
          m.path = [];
          m.root.position.copy(m.home);
          m.yaw = m.wantYaw = boxYaw + Math.PI / 2;
          m.then = 'idle';
          m.there = false;
          if (m.gun) m.gun.visible = false;
        }
      }
      phase = 'home';
      boardMat.map = boardMat.emissiveMap = STOP;
    },
    update(dt, car) {
      const s = car.state;
      if (!ready) return;
      const far = Math.hypot(s.x - O.x, s.z - O.z);
      group.visible = far < 190;
      if (!group.visible) {
        if (phase !== 'home') this.reset(car);
        return;
      }
      if (dt <= 0) return;
      // where the car is in the box's axes
      const dx = s.x - O.x,
        dz = s.z - O.z,
        a = dx * fz - dz * fx,
        b = dx * fx + dz * fz;
      const v = Math.abs(s.speed);
      const coming = b < 2 && b > -55 && a < 2.2 && a > -2 && v < 17;
      t += dt;

      if (((phase === 'home' && coming) || (phase !== 'out' && phase !== 'work' && PIT.t > 0)) && !PIT.done) {
        // out to the edge of the box, clear of the car
        phase = 'out';
        t = 0;
        boardMat.map = boardMat.emissiveMap = STOP;
        for (const m of men) {
          if (m.job === 'board') send(m, [[-2.0, 4.6]], boxYaw + Math.PI, 'idle');
          else if (m.job === 'fuel') send(m, [[-2.6, -2.6]], boxYaw + Math.PI / 2, 'idle');
          else send(m, [[-2.4, [3.4, 1.4, -3.6, -1.4][m.k]]], boxYaw + Math.PI / 2, 'idle');
        }
      } else if (phase === 'out' && PIT.t > 0 && v < 0.35) {
        // stopped: to work
        phase = 'work';
        t = 0;
        at = { x: s.x, z: s.z, yaw: s.yaw, nose: car.noseZ, tail: car.tailZ };
        car.wheels.forEach((w, k) => {
          const m = men[k],
            pv = w.parent.position,
            left = pv.x > 0,
            sx = left ? 1 : -1,
            B = pv.z;
          m.left = left;
          m.done = false;
          m.t = 0;
          m.wheel = w;
          const spot = byCar(pv.x + sx * 0.78, B),
            end = k < 2 ? car.noseZ + 0.9 : car.tailZ - 0.9;
          send(
            m,
            left ? [byCar(-1.5, end), byCar(1.75, end), spot] : [spot],
            at.yaw - (sx * Math.PI) / 2,
            'crouch',
            left ? 2.1 : 1.5,
          );
          const spare = w.clone(true);
          spare.rotation.set(0, at.yaw, 0.12 * sx);
          spare.visible = false;
          byCar(pv.x + sx * 0.95, B + (k < 2 ? -0.75 : 0.75), spare.position);
          spare.position.y += pv.y;
          m.spare = spare;
          group.add(spare);
          spares.push(spare);
        });
        const fuel = men[4];
        send(fuel, [byCar(-1.35, -0.2)], at.yaw + Math.PI / 2, 'work');
        fuel.t = 0;
        jack.visible = true;
        byCar(0, car.tailZ - 0.2, jack.position);
        jack.position.y += 0.06;
        jack.rotation.y = at.yaw;
      } else if (phase === 'work') {
        lift += (0.075 - lift) * (1 - Math.exp(-dt * 7));
        for (let k = 0; k < 4; k++) {
          const m = men[k];
          if (m.path.length || m.done) continue;
          const was = m.t;
          m.t += dt;
          m.gun.visible = true;
          m.gun.position.x = 0.12 + Math.sin(m.t * 90) * 0.004;
          if (was === 0) {
            sound('wheelgun', 0.5, 0.94 + k * 0.05);
            m.spare.visible = true;
          }
          if (was < 0.55 && m.t >= 0.55) {
            m.wheel.visible = false;
            m.spare.visible = true;
          } // the old one off...
          if (was < 0.95 && m.t >= 0.95) {
            m.wheel.visible = true;
            sound('wheelgun', 0.45, 1.05 + k * 0.04);
          } // ...and the new one on
          if (m.t > 1.5) {
            m.done = true;
            m.gun.visible = false;
          }
        }
        const fuel = men[4];
        if (!fuel.path.length && !hose && !PIT.done) {
          const p0 = rig.position.clone().add(new THREE.Vector3(0, 1.1, 0)),
            p3 = byCar(-0.86, -0.2);
          p3.y += 0.78;
          const mid = p0.clone().lerp(p3, 0.5);
          mid.y = p3.y - 0.72;
          const near = fuel.root.position.clone();
          near.y += 1.0;
          near.lerp(p3, 0.45);
          hose = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, mid, near, p3]), 28, 0.035, 8),
            dark,
          );
          hose.castShadow = true;
          group.add(hose);
        }
        car.lift = lift;
        const left = PIT.need - PIT.t;
        if (PIT.done || PIT.t === 0 || Math.hypot(s.x - at.x, s.z - at.z) > 0.6) {
          // finished, or the driver left early
          phase = 'away';
          t = 0;
          finish(car);
          if (PIT.done) boardMat.map = boardMat.emissiveMap = GO;
          for (const m of men)
            if (m.job === 'wheel' && m.left) send(m, [byCar(2.4, m.k < 2 ? 2.4 : -2.4)], at.yaw - Math.PI / 2, 'idle');
            else if (m.job === 'wheel') send(m, [[-2.5, m.k < 2 ? 1.6 : -1.6]], boxYaw + Math.PI / 2, 'idle');
            else if (m.job === 'fuel') send(m, [[-2.8, -2.6]], boxYaw + Math.PI / 2, 'idle');
        } else if (left < 0.5) {
          dropHose();
          for (const k of [0, 1, 2, 3]) men[k].gun.visible = false;
        }
      } else if (phase === 'away' && (far > 9 || t > 6)) {
        phase = 'back';
        t = 0;
        goHome();
      } else if (phase === 'back' && men.every((m) => !m.path.length)) phase = 'home';
      else if (phase === 'out' && !coming && PIT.t === 0 && t > 1) {
        phase = 'back';
        goHome();
      }
      for (const m of men) walk(m, dt);
    },
  };
}
