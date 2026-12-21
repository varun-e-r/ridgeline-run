// Police chase: patrol cars that hunt your car along the road, box it in and bust it if it is
// held nearly still beside them for long enough. Lose them all for a while and you have got away.
import * as THREE from 'three';
import { buildFromTemplate, disposeCar, glowTexture } from '../vehicles/carModel.js';
import { loadTraffic } from '../vehicles/carAssets.js';
import { ROAD_LIFT } from '../vehicles/car.js';
import { touchCars, setPose, presentPose } from './race.js';

// The longer they stay close to you, the harder they come. at: seconds of close pursuit when the level
// starts; speed: their top speed as a share of your car's; grip: how hard they take the bends; bust: seconds
// held before you are busted; lose: seconds out of sight before you are clear; block: seconds between road blocks.
const LEVELS = [
  { at: 0, speed: 0.9, grip: 8.6, bust: 3, lose: 7, block: 0 },
  { at: 25, speed: 0.92, grip: 9, bust: 3, lose: 7, block: 0, car: true }, // and the helicopter
  { at: 50, speed: 0.945, grip: 9.5, bust: 2.8, lose: 8, block: 40 },
  { at: 80, speed: 0.97, grip: 10, bust: 2.5, lose: 9, block: 34, car: true },
  { at: 115, speed: 0.99, grip: 10.6, bust: 2.2, lose: 10, block: 27, car: true },
  { at: 155, speed: 1.01, grip: 11.2, bust: 2, lose: 11, block: 20 },
];
const MAX_UNITS = 7;
const LOST_AT = 180; // metres: a patrol car this far away has lost you
const HALF_ROAD = 3.3;
const BRAKE = 10; // m/s^2 the patrol cars brake at

export function createPolice(scene, track, info, envMap) {
  const { N, px, py, pz } = track;
  const ds = track.spacing;
  const units = [];
  let gripK = 1;
  let on = false,
    state = 'off'; // off | chase | busted | escaped
  let lit = false,
    envLevel = 1,
    template = null,
    whiteBody = null,
    run = 0;
  let clock = 0,
    heat = 0,
    level = 1,
    blockT = 0,
    bust = 0,
    escape = 0,
    bounty = 0,
    flashT = 0,
    topSpeed = 60,
    hits = 0,
    nearest = 1e9;
  const wrap = (u) => ((u % N) + N) % N;
  // the shortest way along the road from a to b, in road samples (negative = backwards)
  const gapTo = (a, b) => {
    let d = wrap(b) - wrap(a);
    if (d > N / 2) d -= N;
    if (d < -N / 2) d += N;
    return d;
  };
  const slope = (i) => (py[(i + 1) % N] - py[(i - 1 + N) % N]) / (2 * ds);

  function pose(c, snap) {
    const u = wrap(c.u);
    const a = Math.floor(u) % N,
      b = (a + 1) % N,
      t = u - Math.floor(u);
    const fx = (info.fx[a] + (info.fx[b] - info.fx[a]) * t) * c.dir,
      fz = (info.fz[a] + (info.fz[b] - info.fz[a]) * t) * c.dir;
    c.fx = fx;
    c.fz = fz;
    c.x = px[a] + (px[b] - px[a]) * t - fz * c.lat;
    c.z = pz[a] + (pz[b] - pz[a]) * t + fx * c.lat;
    c.y = py[a] + (py[b] - py[a]) * t;
    const drift = Math.atan2(c.latRate || 0, Math.max(5, c.v));
    const hill = -Math.atan(slope(a) + (slope(b) - slope(a)) * t) * c.dir,
      spin = c.spin || 0;
    setPose(
      c,
      c.x,
      c.y + ROAD_LIFT,
      c.z,
      hill * Math.cos(spin),
      Math.atan2(fx, fz) - drift + spin,
      snap,
      hill * Math.sin(spin),
    );
    if (snap) presentPose(c, 1);
  }

  // A patrol car: white with a dark bonnet and boot, and a red-and-blue light bar on the roof.
  function buildUnit() {
    const built = buildFromTemplate(template);
    const d = template.dims;
    // the model's paint is part of its picture: a white copy of the picture is made once and shared
    built.car.traverse((o) => {
      if (!o.isMesh || !/^Body/i.test(o.material?.name || '')) return;
      if (!whiteBody) {
        whiteBody = o.material.clone();
        const img = o.material.map?.image;
        if (img) {
          const cv = document.createElement('canvas');
          cv.width = img.width;
          cv.height = img.height;
          const g = cv.getContext('2d', { willReadFrequently: true });
          g.drawImage(img, 0, 0);
          try {
            const px = g.getImageData(0, 0, cv.width, cv.height),
              p = px.data;
            for (let i = 0; i < p.length; i += 4) {
              const hi = Math.max(p[i], p[i + 1], p[i + 2]),
                lo = Math.min(p[i], p[i + 1], p[i + 2]);
              if (hi > 60 && (hi - lo) / hi > 0.25) {
                const v = Math.min(255, 150 + hi * 0.4);
                p[i] = v;
                p[i + 1] = v;
                p[i + 2] = v * 0.99;
              } // coloured paint → white
            }
            g.putImageData(px, 0, 0);
          } catch (e) {
            console.warn('Patrol cars keep their own colour on this device', e);
          }
          const tex = new THREE.CanvasTexture(cv);
          tex.flipY = o.material.map.flipY;
          tex.colorSpace = o.material.map.colorSpace;
          tex.wrapS = o.material.map.wrapS;
          tex.wrapT = o.material.map.wrapT;
          whiteBody.map = tex;
        } else whiteBody.color.set('#f1f1ec');
        whiteBody.envMapIntensity = envLevel;
      }
      o.material = whiteBody;
    });
    const dark = new THREE.MeshStandardMaterial({ color: '#10141c', roughness: 0.4, metalness: 0.3 });
    const bar = new THREE.Group();
    bar.position.set(0, d.top + 0.05, (d.noseZ + d.tailZ) / 2 - 0.25);
    const base = new THREE.Mesh(new THREE.BoxGeometry(d.halfW * 1.25, 0.05, 0.26), dark);
    const lamp = (colour, x) => {
      const mat = new THREE.MeshStandardMaterial({
        color: colour,
        emissive: colour,
        emissiveIntensity: 0.2,
        roughness: 0.3,
      });
      const box = new THREE.Mesh(new THREE.BoxGeometry(d.halfW * 0.56, 0.11, 0.22), mat);
      box.position.set(x, 0.08, 0);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture(),
          color: colour,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      glow.position.set(x, 0.2, 0);
      glow.scale.setScalar(2.6);
      bar.add(box, glow);
      return { mat, glow, box };
    };
    const lamps = [lamp('#ff2a2a', d.halfW * 0.32), lamp('#2a6bff', -d.halfW * 0.32)];
    bar.add(base);
    built.car.add(bar);
    const mesh = new THREE.Group();
    mesh.rotation.order = 'YXZ';
    mesh.add(built.car);
    scene.add(mesh);
    built.lights.set({ head: lit, power: 0, env: envLevel });
    return {
      mesh,
      built,
      lamps,
      own: [dark, base.geometry, ...lamps.flatMap((l) => [l.mat, l.glow.material, l.box.geometry])],
      hitT: 0,
      u: 0,
      dir: 1,
      lat: 0,
      latRate: 0,
      v: 0,
      wheelR: 0.33,
      police: true,
      turning: 0,
      spin: 0,
      lost: false,
      phase: Math.random() * 3,
    };
  }
  // behind: metres behind your car (negative = ahead of it, coming towards you).
  // sense: which way round the loop you are travelling (+1 the normal way).
  function spawn(playerU, behind, sense = 1) {
    const c = buildUnit();
    units.push(c);
    place(c, playerU, behind, sense);
    return c;
  }
  function place(c, playerU, behind, sense) {
    // not on top of a car that is already there
    for (
      let tries = 0;
      tries < 6 && units.some((o) => o !== c && Math.abs(gapTo(o.u, playerU - (sense * behind) / ds)) * ds < 22);
      tries++
    )
      behind += behind >= 0 ? 30 : -30;
    c.u = wrap(playerU - (sense * behind) / ds);
    c.dir = behind >= 0 ? sense : -sense;
    c.lat = units.indexOf(c) % 2 ? -1.6 : 1.6;
    c.latRate = 0;
    c.turning = 0;
    c.spin = 0;
    c.hitT = 0;
    c.v = behind >= 0 ? 22 : 0;
    // sent round from ahead: parked across one lane as a road block
    c.block = behind < 0;
    c.blockLat = Math.random() < 0.5 ? 1.7 : -1.7;
    if (c.block) setAcross(c, c.blockLat);
    c.born = clock;
    pose(c, true);
  }
  function setAcross(c, lat) {
    c.blockLat = c.lat = lat;
    c.spin = lat > 0 ? -0.85 : 0.85;
  }
  // A staggered road block ahead: one lane, then the other. New cars while there are any left to send,
  // otherwise the ones you have left far behind are sent round to the front.
  function roadBlock(pIdx, speed, sense) {
    const far = units.filter((c) => c.far > 170 && gapTo(c.u, pIdx) * sense > 0).sort((a, b) => b.far - a.far);
    const get = (ahead) => {
      if (units.length < MAX_UNITS - 2) return spawn(pIdx, -ahead, sense); // two are kept for the levels still to come
      const c = far.shift();
      if (c) place(c, pIdx, -ahead, sense);
      return c;
    };
    const a = get(200 + speed * 3);
    if (!a) return false;
    const b = get(225 + speed * 3);
    if (b) {
      setAcross(b, -a.blockLat);
      pose(b, true);
    }
    return true;
  }

  async function start(playerIdx, top) {
    stop();
    on = true;
    state = 'chase';
    clock = 0;
    heat = 0;
    level = 1;
    blockT = 0;
    bust = 0;
    escape = 0;
    bounty = 0;
    hits = 0;
    topSpeed = top;
    const mine = ++run; // a later start or stop cancels this one
    const templates = await loadTraffic(envMap);
    if (mine !== run) return false;
    if (!templates.length) {
      on = false;
      state = 'off';
      return false;
    } // no patrol cars could be loaded
    template = templates[1] || templates[0];
    spawn(playerIdx, 55);
    spawn(playerIdx, 100); // two cars from the start
    return true;
  }
  function stop() {
    on = false;
    state = 'off';
    run++;
    nearest = 1e9;
    for (const c of units) {
      scene.remove(c.mesh);
      disposeCar(c.mesh);
      for (const o of c.own) o.dispose();
    }
    units.length = 0;
  }
  function setLights(head, env) {
    lit = head;
    envLevel = env;
    if (whiteBody) whiteBody.envMapIntensity = env;
    for (const c of units) c.built.lights.set({ head, power: 0, env });
  }

  // One physics step. Returns { impact, event } where event is 'busted', 'escaped', 'joined' or null.
  // spotted: the helicopter has its light on you
  // others: ordinary cars on the road
  function update(dt, car, spotted = false, others = []) {
    const out = { impact: 0, event: null, block: false, level: 0 };
    if (!on || !units.length) return out;
    const s = car.state;
    const pIdx = s.idx;
    const tfx = info.fx[pIdx],
      tfz = info.fz[pIdx];
    // your car as the road sees it: how far right of the centre line, and how fast along the road
    const pLat = (s.x - px[pIdx]) * -tfz + (s.z - pz[pIdx]) * tfx;
    const pAlong = s.vx * tfx + s.vz * tfz;
    const speed = Math.hypot(s.vx, s.vz);
    const chasing = state === 'chase';
    topSpeed = car.spec.handling.vmax; // the car may have been changed from the menu
    const sense = pAlong < -3 ? -1 : 1; // which way round the loop you are going
    if (chasing) clock += dt;
    flashT += dt;
    const L = LEVELS[level - 1];
    let close = 0;
    nearest = 1e9;

    for (const c of units) {
      const gap = gapTo(c.u, pIdx) * ds * c.dir; // metres to your car, measured in this car's own direction (negative = it is behind me)
      const dist = Math.hypot(c.x - s.x, c.z - s.z);
      nearest = Math.min(nearest, dist);
      const i = Math.floor(wrap(c.u));
      // how fast this stretch of road can be taken, looking a little way ahead
      // They take more risks in the bends the further behind they are, but they do have to brake
      // for a bend: the limit is the fastest speed from which each bend ahead can still be made.
      const aLat = (L.grip + Math.min(1.2, Math.max(0, gap - 40) * 0.016)) * gripK;
      const look = Math.min(90, Math.ceil((c.v * c.v) / (2 * BRAKE) / ds) + 6);
      let corner = 1e9;
      for (let k = 0; k <= look; k += k < 12 ? 1 : 3) {
        const vc = Math.sqrt(aLat / Math.max(1e-4, Math.abs(info.curv[wrap(i + k * c.dir) | 0])));
        corner = Math.min(corner, Math.sqrt(vc * vc + 2 * BRAKE * Math.max(0, k - 4) * ds));
      }
      const mine = pAlong * c.dir; // your speed, in this car's direction
      let target,
        wantLat = c.lat;

      if (!chasing) {
        target = 0; // chase over: pull up
      } else if (gap < -14) {
        // you are behind it: stop, swing round and come back
        target = 0;
        if (c.v < 2.5 && !c.turning) c.turning = 1;
      } else if (c.block && gap > 16 && mine < -2 && gap < 600) {
        // parked across a lane until you are past
        target = 0;
      } else if (gap > 16) {
        // run you down, as fast as this level lets it: early on a well-driven car can get away
        const reach = Math.max(mine, 0) + 6 + gap * 0.11;
        target = Math.min(corner, reach, topSpeed * L.speed);
        wantLat = gap < 45 ? pLat * c.dir : units.indexOf(c) % 2 ? 1.5 : -1.5;
      } else {
        // alongside or just behind: get level, lean on you, then slow you down
        const ahead = gap < 2; // nose is level or in front
        target = Math.min(corner, ahead ? Math.max(0, mine - 2.5) : Math.max(mine, 0) + (gap - 1) * 1.3 + 1.5);
        const side = Math.sign(pLat * c.dir - c.lat) || 1;
        wantLat = Math.abs(gap) < 5 ? pLat * c.dir - side * 1.75 + side * 0.7 : pLat * c.dir; // squeeze from the side
      }
      if (c.block && !(gap > 16 && mine < -2 && gap < 600) && clock - c.born > 1.5) c.block = false;
      if (!c.block && !c.turning && c.spin) c.spin = Math.abs(c.spin) < 0.02 ? 0 : c.spin * (1 - Math.min(1, dt * 3)); // straightens up as it pulls away   // you turned away, or are past: an ordinary chaser now
      // do not drive through another patrol car
      for (const o of units) {
        if (o === c || o.dir !== c.dir) continue;
        const f = gapTo(c.u, o.u) * ds * c.dir;
        if (f > 0 && f < 6.5 && Math.abs(o.lat - c.lat) < 1.9) {
          target = Math.min(target, Math.max(0, o.v - 1));
          wantLat += c.lat <= o.lat ? -1.2 : 1.2;
        }
      }
      // round the ordinary cars, on the side with more room
      for (const o of others) {
        const f = gapTo(c.u, o.u) * ds * c.dir,
          oLat = o.lat * o.dir * c.dir,
          oV = o.v * o.dir * c.dir;
        if (
          f < -3 ||
          f > 12 + Math.max(0, c.v - oV) * 1.6 ||
          (Math.abs(oLat - wantLat) > 2.2 && Math.abs(oLat - c.lat) > 2.2)
        )
          continue;
        wantLat = oLat > 0 ? oLat - 2.5 : oLat + 2.5;
        if (Math.abs(oLat - c.lat) < 1.9 && f > 0)
          target = Math.min(target, Math.max(0, oV) + Math.max(0, f - 5.5) * 1.1);
      }
      if (c.turning) {
        // a handbrake turn on the spot
        c.turning += dt * 1.5;
        c.spin = Math.PI * Math.min(1, c.turning - 1);
        c.v = 0;
        if (c.turning >= 2) {
          c.turning = 0;
          c.spin = 0;
          c.dir = -c.dir;
          c.lat = -c.lat;
          c.latRate = 0;
        }
      } else {
        c.v += Math.max(-BRAKE * 1.15 * dt, Math.min((gap > 60 ? 9 : 7) * dt, target - c.v));
        wantLat = Math.max(-HALF_ROAD, Math.min(HALF_ROAD, wantLat));
        const rate = Math.max(-3.2, Math.min(3.2, (wantLat - c.lat) * 2.2)) * Math.min(1, c.v / 5); // a car that is not moving cannot go sideways
        c.latRate += Math.max(-9 * dt, Math.min(9 * dt, rate - c.latRate));
        c.lat = Math.max(-HALF_ROAD - 0.6, Math.min(HALF_ROAD + 0.6, c.lat + c.latRate * dt));
        c.u += (c.dir * c.v * dt) / ds;
      }
      pose(c);
      for (const w of c.built.wheels) w.rotation.x += (c.v / c.wheelR) * dt;
      if (dist < 9) {
        const hit = touchCars(car, c);
        if (hit > out.impact) out.impact = hit;
        c.hitT -= dt;
        if (hit > 3 && chasing && c.hitT <= 0) {
          hits++;
          c.hitT = 0.8;
        } // one knock, however long the shove
      }
      // beside you on the road, or level with you where you have stopped off it
      if (dist < 7.5 || (Math.abs(pLat) > HALF_ROAD + 0.9 && Math.abs(gap) < 9 && dist < 40)) close++;
      c.far = dist;
      c.lost = dist > LOST_AT;
      // the roof lights: red and blue in turn
      const k = Math.floor((flashT + c.phase) * 7) % 4;
      c.lamps[0].mat.emissiveIntensity = k === 0 || k === 1 ? 3 : 0.15;
      c.lamps[0].glow.material.opacity = k === 0 || k === 1 ? 0.85 : 0;
      c.lamps[1].mat.emissiveIntensity = k === 2 || k === 3 ? 3 : 0.15;
      c.lamps[1].glow.material.opacity = k === 2 || k === 3 ? 0.85 : 0;
    }

    if (chasing) {
      // busted: held nearly still with a patrol car right beside you
      if (close && speed < 5.5) bust = Math.min(1, bust + (dt / L.bust) * (close > 1 ? 1.5 : 1));
      else bust = Math.max(0, bust - dt / 1.6);
      // away: every car has lost you
      if (units.every((c) => c.lost))
        escape = Math.min(1, escape + (dt / L.lose) * (spotted ? 0.4 : 1)); // far slower with the helicopter on you
      else escape = Math.max(0, escape - dt / 2);
      if (speed > 3) bounty += dt * (12 + speed * 0.9) * units.length * (1 + 0.2 * (level - 1)); // nothing for sitting still
      if (bust >= 1) {
        state = 'busted';
        out.event = 'busted';
      } else if (escape >= 1) {
        state = 'escaped';
        out.event = 'escaped';
      } else {
        if (nearest < 150) {
          heat += dt;
          blockT += dt;
        } // it only builds up while they are close
        const next = LEVELS[level];
        if (next && heat >= next.at) {
          level++;
          out.event = 'level';
          out.level = level;
          if (next.car && units.length < MAX_UNITS) spawn(pIdx, 90, sense);
          if (next.block) blockT = next.block; // each of the later levels opens with a road block
        }
        const every = LEVELS[level - 1].block;
        if (every && blockT >= every) {
          blockT = roadBlock(pIdx, speed, sense) ? 0 : every - 4; // nobody free to send: try again shortly
          out.block = blockT === 0;
        }
      }
    }
    return out;
  }

  return {
    start,
    stop,
    update,
    setLights,
    setGrip(k) {
      gripK = k;
    },
    // a patrol car on your bumper can be where the camera is: it is not drawn while it would fill the screen
    clearView(cam) {
      for (const c of units)
        c.mesh.visible =
          Math.hypot(cam.x - c.mesh.position.x, cam.y - c.mesh.position.y - 0.8, cam.z - c.mesh.position.z) > 3.4;
    },
    present(a) {
      for (const c of units) presentPose(c, a);
    },
    get cars() {
      return units;
    },
    get active() {
      return on;
    },
    get state() {
      return state;
    },
    get bust() {
      return bust;
    },
    get escape() {
      return escape;
    },
    get level() {
      return level;
    },
    get levels() {
      return LEVELS.length;
    },
    get heat() {
      return heat;
    },
    get bounty() {
      return Math.round(bounty / 10) * 10;
    },
    get time() {
      return clock;
    },
    get hits() {
      return hits;
    },
    get nearest() {
      return nearest;
    },
  };
}
