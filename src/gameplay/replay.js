// The replay: the race again, from outside cameras, with every knock and breakage at the moment it happened.
import * as THREE from 'three';

export function createReplay({ track, camera, car, race, wreck, audio, battle, online, raining, onPlay, onStop }) {
  let frames = [],
    skip = 0,
    t = 0,
    shot = -1,
    rate = 1;
  let marks = [],
    next = 0,
    shown = [], // which cars were still on the road when the replay was opened
    end = null; // what broke, fell or was used, and at which snapshot
  const TAIL = 7; // values after the cars: sound, wheels, damage, dirt
  const camAt = new THREE.Vector3();
  const api = {
    playing: false,
    quiet: false,
    state: { x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, idx: 0 },
    // run: shows it again. Called at the moment it happens in the race
    mark(run) {
      if (!api.playing && !online.live && (race.state === 'racing' || race.state === 'finished'))
        marks.push({ at: frames.length, run });
    },
    clear() {
      frames = [];
      marks = [];
      next = 0;
      skip = 0;
      if (api.playing) {
        api.playing = false;
        document.body.classList.remove('replay');
      }
    },
    // called every physics step of a race; keeps 30 snapshots a second
    record() {
      if (skip++ % 2) return;
      const s = car.state,
        f = [s.x, s.y, s.z, s.yaw + car.whirl, s.pitch, s.roll];
      // a car that has left the race keeps its place in the list, without a position
      for (const r of race.cast) f.push(r.mesh.visible ? r.x : NaN, r.y + (r.hop || 0), r.z, r.yaw);
      f.push(s.rpm, s.thr, s.steer, s.slip, s.boost ? 1 : 0, car.damage, car.dirt); // for the sound and the wheels
      frames.push(f);
    },
    get seconds() {
      return frames.length / 30;
    },
    play() {
      if (frames.length < 60) return;
      api.playing = true;
      t = 0;
      shot = -1;
      rate = 1;
      // everything is whole again, as it was on the grid
      next = 0;
      end = [car.damage, car.dirt];
      shown = race.cast.map((r) => r.mesh.visible);
      car.repairBody();
      wreck.reset();
      battle.replayStart();
      document.body.classList.add('replay');
      onPlay();
    },
    stop() {
      if (end) {
        // back to how things stood after the race
        api.quiet = true;
        while (next < marks.length) marks[next++].run();
        api.quiet = false;
        car.showHurt(...end);
        race.cast.forEach((r, n) => (r.mesh.visible = shown[n] ?? r.mesh.visible));
        end = null;
        battle.replayEnd();
      }
      api.playing = false;
      document.body.classList.remove('replay');
      car.present(1);
      race.repose();
      onStop();
    },
    slow() {
      rate = rate === 1 ? 0.25 : 1;
      return rate < 1;
    },
    update(dt) {
      t += dt * 30 * rate;
      const i = Math.floor(t),
        k = t - i;
      if (i >= frames.length - 1) {
        api.stop();
        return;
      }
      const a = frames[i],
        b = frames[i + 1],
        mix = (j) => a[j] + (b[j] - a[j]) * k;
      const turn = (j) => {
        const d = b[j] - a[j];
        return a[j] + Math.atan2(Math.sin(d), Math.cos(d)) * k;
      };
      const x = mix(0),
        y = mix(1),
        z = mix(2),
        yaw = turn(3);
      car.mesh.position.set(x, y + 0.045, z);
      car.mesh.rotation.set(-mix(4), yaw, -mix(5));
      car.settleWheels();
      // the wheels roll by the distance covered, and the engine is heard as it was
      const e = a.length - TAIL,
        back = (b[0] - a[0]) * Math.sin(yaw) + (b[2] - a[2]) * Math.cos(yaw) < 0 ? -1 : 1;
      const far = Math.hypot(b[0] - a[0], b[2] - a[2]) * 30,
        v = far > 130 ? 0 : far * back; // further than any car can go: it was put back on the road
      car.spinWheels(v * dt * rate, mix(e + 2));
      const now = api.state;
      now.x = x;
      now.y = y;
      now.z = z;
      now.yaw = yaw;
      now.vx = (b[0] - a[0]) * 30;
      now.vz = (b[2] - a[2]) * 30;
      now.idx = -1;
      while (next < marks.length && marks[next].at <= i) marks[next++].run();
      car.showHurt(a[e + 5], a[e + 6]);
      car.shakeParts(v);
      wreck.update(dt * rate);
      battle.replayStep(dt * rate);
      audio.update({
        rpm: mix(e) * (rate < 1 ? 0.6 : 1),
        throttle: mix(e + 1),
        speed: v,
        slip: mix(e + 3),
        offRoad: false,
        rain: raining(),
        voice: [1, 1.22, 1.1, 1.3, 0.78, 0.62][car.index] ?? 1,
        car: car.index,
        boost: a[e + 4] > 0,
      });
      race.cast.forEach((r, n) => {
        const o = 6 + n * 4;
        if (o >= a.length - TAIL) return;
        r.mesh.visible = !Number.isNaN(a[o] + b[o]);
        if (!r.mesh.visible) return;
        r.mesh.position.set(mix(o), mix(o + 1) + 0.045, mix(o + 2));
        r.mesh.rotation.y = turn(o + 3);
        const rv = Math.hypot(b[o] - a[o], b[o + 2] - a[o + 2]) * 30;
        for (const w of r.built.wheels) w.rotation.x += (rv * dt * rate) / r.wheelR;
      });
      // three kinds of shot, changing every 7 seconds
      const fx = Math.sin(yaw),
        fz = Math.cos(yaw),
        n = Math.floor(t / 210);
      const kind = n % 3;
      if (n !== shot || (kind === 0 && camAt.distanceTo(car.mesh.position) > 110)) {
        shot = n;
        camAt.set(x + fx * 55 - fz * 8, 0, z + fz * 55 + fx * 8); // a roadside spot ahead of the car
        camAt.y = track.groundHeight(camAt.x, camAt.z) + 2.2;
      }
      if (kind === 0) {
        camera.position.copy(camAt);
        camera.fov = 30;
      } else if (kind === 1) {
        const ang = yaw + 2.2 + t * 0.006;
        camera.position.set(x + Math.sin(ang) * 7.5, y + 1.3, z + Math.cos(ang) * 7.5);
        camera.fov = 45;
      } else {
        camera.position.set(x - fx * 17, y + 9, z - fz * 17);
        camera.fov = 50;
      }
      camera.lookAt(x, y + 0.7, z);
      camera.updateProjectionMatrix();
    },
  };
  return api;
}
