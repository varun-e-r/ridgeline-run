// Two players on one screen. Player 1 drives the usual car in the top half, player 2 a second car in the
// bottom half, and there are no other cars. Every kind of race in online/kinds.js can be driven this way.
import * as THREE from 'three';
import { createCar } from '../vehicles/car.js';
import { PAINTS } from '../vehicles/carModel.js';
import { kindOf, CUP, KNOCK_FIRST, KNOCK_EVERY, LAST_TIME } from '../online/kinds.js';
import { POWERS } from './battle.js';

const WAIT = 25, // seconds the second car gets to finish after the first
  POINTS = [10, 7], // for each round of a championship
  KNOCK_WIN = 3, // points that win a knockout for two
  HOLD = 3, // seconds held close that make an arrest
  CATCH = 9, // metres
  ESCAPE = 120, // seconds a runner has to stay free
  HEAD_START = 4;

// game: { scene, track, envMap, colliders, car, camera, renderer, hill, arena, power(k), battle(), pads, fmt,
//   note, flag(kind, text, s), beep, thump, lightBar, flash, after, results(data), resize }
export function createDuel(game) {
  const { track, car, camera, fmt, note, beep, hill } = game,
    N = track.N;
  let car2 = null,
    cam2 = null,
    kind = kindOf('race'),
    bars = [],
    cup = null; // { round, pts } of a championship in progress
  const two = { two: true, name: 'Player 2', d: { temper: 'clean', skill: 1 }, sore: 0, prog: 0, done: false };
  const mine = { prog: 0, done: false, team: undefined };
  const D = { on: false, hold: false, over: false, count: 0, t: 0, laps: 3, wait: 0, p: [], pol: 1, next: 0, held: 0 };

  function start({ id, laps, carIndex }) {
    stop();
    if (!car2) {
      car2 = createCar(track, game.envMap, carIndex, game.colliders);
      game.scene.add(car2.mesh);
      cam2 = camera.clone();
      two.wheels = car2;
      two.mesh = car2.mesh;
    }
    if (kindOf(id, hill) !== kind || id !== 'cup') cup = null;
    kind = kindOf(id, hill);
    if (kind.id === 'cup' && (!cup || cup.round >= CUP.length)) cup = { round: 0, pts: [0, 0] };
    car2.paint = (car.paint + 4) % PAINTS.length || 2;
    car2.setCar(carIndex);
    car2.mesh.visible = true;
    car2.damage = 0;
    car2.repairBody();
    car2.fuel = 1;
    car2.freshTyres(78);
    car2.tyres.rate = 0;
    car2.nitro = 1;
    car2.whirl = 0;
    car.placeOnRoad(game.home, -1.9);
    car2.placeOnRoad(game.home, 1.9);
    car2.present(1);
    D.on = D.hold = true;
    D.over = false;
    D.count = 3.4;
    D.t = D.wait = D.held = 0;
    D.next = kind.rule === 'knockout' ? KNOCK_FIRST : 0;
    D.laps = hill ? 1 : kind.laps && kind.id !== 'chase' ? laps : Infinity; // a hill climb: first to the top
    D.p = [car, car2].map((c) => ({
      c,
      lap: 0,
      last: c.state.idx,
      done: 0,
      out: false,
      best: 0,
      lapT: 0,
      points: 0,
      armed: !!hill,
    }));
    mine.done = two.done = false;
    two.ko = null;
    follow();
    game.pads.split = true;
    document.body.classList.add('duel');
    if (kind.battle) game.battle().start(1);
    if (kind.id === 'chase') {
      D.pol = 1 - D.pol; // take turns at being the police
      const c = D.p[D.pol].c;
      bars = [game.lightBar(c.mesh, 1.38)];
      note(`Player ${D.pol + 1} is the police. Player ${2 - D.pol}: stay free for two minutes`);
    } else note(cup ? `Round ${cup.round + 1} of ${CUP.length}` : kind.name);
  }
  function stop() {
    if (!D.on) return;
    D.on = D.hold = D.over = false;
    game.battle().stop();
    for (const b of bars) b.parent?.remove(b);
    bars = [];
    game.pads.split = false;
    document.body.classList.remove('duel');
    car2.mesh.visible = false;
    game.resize();
  }
  // whereabouts on the course, in road samples, for who is ahead
  const progOf = (q) => q.lap * N + (q.armed ? q.c.state.idx : q.c.state.idx - N);
  function follow() {
    mine.prog = progOf(D.p[0]);
    two.prog = progOf(D.p[1]);
    mine.done = !!D.p[0].done || D.p[0].out;
    two.done = !!D.p[1].done || D.p[1].out;
  }
  // may this player not drive just now?
  const held = (k) => D.on && (D.hold || D.over || (kind.id === 'chase' && k === D.pol && D.t < HEAD_START));

  function step(dt, inp2) {
    if (D.count > 0) {
      const was = D.count;
      D.count -= dt;
      for (const k of [3, 2, 1])
        if (was > k && D.count <= k) {
          beep(520, 0.18);
          note(String(k));
        }
      if (D.count <= 0) {
        D.hold = false;
        beep(1040, 0.5);
        game.flag('green', 'Go!', 1.5);
      }
    }
    inp2.hold = held(1);
    inp2.shiftUp = inp2.shiftDown = false;
    car2.step(dt, game.battle().input(inp2, two));
    if (D.count <= 0) D.t += dt;
    if (kind.id !== 'trial') push();
    count(dt);
    follow();
    if (D.count <= 0 && !D.over) judge(dt);
  }
  // the two cars push each other apart
  function push() {
    const a = car.state,
      b = car2.state,
      dx = a.x - b.x,
      dz = a.z - b.z,
      d = Math.hypot(dx, dz);
    if (d >= 3.4 || d < 1e-3 || Math.abs(a.y - b.y) >= 2) return;
    const nx = dx / d,
      nz = dz / d,
      over = 3.4 - d;
    a.x += (nx * over) / 2;
    a.z += (nz * over) / 2;
    b.x -= (nx * over) / 2;
    b.z -= (nz * over) / 2;
    const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (closing < 0) {
      const j = closing * 0.55;
      a.vx -= j * nx;
      a.vz -= j * nz;
      b.vx += j * nx;
      b.vz += j * nz;
      if (-closing > 2) game.thump(-closing * 0.5);
      arena.onTouch?.(two, -closing);
    }
    car.keepInRail?.();
    car2.keepInRail?.();
  }
  // laps, and who is home
  function count(dt) {
    D.p.forEach((q, k) => {
      const i = q.c.state.idx;
      if (q.last > N * 0.9 && i < N * 0.1 && q.c.state.speed > 0) {
        if (!q.armed) {
          q.armed = true;
          q.lapT = 0;
        } else if (!q.done) {
          q.best = q.best ? Math.min(q.best, q.lapT) : q.lapT;
          q.lap++;
          q.lapT = 0;
          if (q.lap >= D.laps) {
            q.done = D.t;
            note(`Player ${k + 1} is home in ${fmt(q.done)}`);
            beep(990, 0.4);
            if (!D.wait) D.wait = WAIT;
          } else if (q.lap === D.laps - 1) game.flag('white', `Player ${k + 1}: final lap`, 2);
        }
      } else if (q.last < N * 0.1 && i > N * 0.9 && q.armed && !q.done) q.lap--; // went back over the line
      q.last = i;
      if (D.count <= 0 && !q.done) q.lapT += dt;
    });
  }
  const lead = () => (progOf(D.p[0]) >= progOf(D.p[1]) ? 0 : 1);
  const gap = () => Math.hypot(car.state.x - car2.state.x, car.state.z - car2.state.z);
  // is it over, and who has won?
  function judge(dt) {
    const [p, q] = D.p;
    if (kind.id === 'cruise') return;
    if (kind.rule === 'knockout') {
      if (D.t < D.next) return;
      D.next += KNOCK_EVERY;
      const k = lead();
      D.p[k].points++;
      beep(880, 0.4);
      note(`Player ${k + 1} is in front: ${p.points} – ${q.points}`);
      if (D.p[k].points >= KNOCK_WIN) end(k);
    } else if (kind.rule === 'last') {
      if (p.out || q.out) end(p.out ? 1 : 0);
      else if (D.t >= LAST_TIME) {
        const [a, b] = lives();
        end(a === b ? lead() : a > b ? 0 : 1);
      }
    } else if (kind.id === 'chase') {
      if (D.t < HEAD_START) return;
      const d = gap(),
        v = Math.abs(D.p[1 - D.pol].c.state.speed);
      if (d < CATCH) D.held += dt * (d < 4.5 ? 1.5 : 1) * (v < 12 ? 1.6 : 1);
      else D.held = Math.max(0, D.held - dt * 0.6);
      if (D.held >= HOLD) {
        note('Busted!');
        end(D.pol);
      } else if (D.t >= ESCAPE + HEAD_START) {
        note('Got away!');
        end(1 - D.pol);
      }
    } else if (D.wait) {
      D.wait -= dt;
      if (!(p.done && q.done) && D.wait > 0) return;
      const time = (c) => (kind.id === 'trial' && !hill ? (c.done && c.best) || Infinity : c.done || Infinity);
      end(time(p) === time(q) ? lead() : time(p) < time(q) ? 0 : 1);
    }
  }
  const lives = () => {
    const b = game.battle();
    return [b.lives, Math.max(0, two.b?.hp ?? 0)];
  };
  function end(winner) {
    D.over = true;
    beep(990, 0.6);
    const order = [winner, 1 - winner],
      left = lives();
    let title = `Player ${winner + 1} wins!`,
      again = 'Race again';
    if (cup) {
      order.forEach((k, i) => (cup.pts[k] += D.p[k].done || !i ? POINTS[i] : 0));
      cup.round++;
      const [a, b] = cup.pts;
      if (cup.round < CUP.length) {
        title = `Player ${winner + 1} wins round ${cup.round}`;
        again = 'Next round';
      } else {
        title = a === b ? 'The championship is a draw' : `Player ${a > b ? 1 : 2} is the champion!`;
        again = 'New championship';
      }
    }
    const rows = order.map((k, i) => {
      const q = D.p[k],
        hits = k ? two.hits : game.battle().hits;
      const fought = kind.battle ? `${hits} hit${hits === 1 ? '' : 's'} landed` : '';
      const [a, b] =
        kind.rule === 'knockout'
          ? [`${q.points} points`, fought]
          : kind.rule === 'last'
            ? [q.out ? 'Out' : `${'♥'.repeat(left[k])} left`, fought]
            : kind.id === 'chase'
              ? [k === D.pol ? 'Police' : 'Runner', i ? '' : k === D.pol ? `busted at ${fmt(D.t)}` : 'got away']
              : [
                  q.done ? fmt(q.done) : 'Did not finish',
                  cup ? `${cup.pts[k]} points` : fought || (hill ? '' : `best lap ${q.best ? fmt(q.best) : '–'}`),
                ];
      return { place: i + 1, name: `Player ${k + 1}`, car: q.c.spec.name, a, b };
    });
    const about = `${kind.name}${Number.isFinite(D.laps) && !hill ? ` · ${D.laps} lap${D.laps > 1 ? 's' : ''}` : ''}`;
    game.after(1.4, () => {
      if (D.on) game.results({ title, about, rows, again });
    });
  }

  // ----- the lines at the top of each half -----
  const power = (k, item) => (item ? ` · <u>${POWERS[item].name}</u> <kbd>${k ? ',' : 'Z'}</kbd>` : ' · no power');
  function hud(show) {
    if (!D.on) return;
    const L = lead(),
      left = lives();
    D.p.forEach((q, k) => {
      const other = D.p[1 - k];
      const first = q.done ? !other.done || other.done >= q.done : !other.done && L === k;
      const place = first ? '1st' : '2nd';
      const lap =
        hill || !Number.isFinite(D.laps)
          ? fmt(D.t)
          : `Lap ${Math.max(1, Math.min(D.laps, q.lap + 1))}/${D.laps}${q.done ? ' · home' : ` · ${fmt(q.lapT)}`}`;
      let text;
      if (kind.id === 'cruise') text = '';
      else if (kind.id === 'chase') {
        const t = Math.max(0, Math.ceil(ESCAPE + HEAD_START - D.t)),
          near = `${Math.round(gap())} m`;
        text =
          k === D.pol
            ? D.t < HEAD_START
              ? ` · Police · go in ${Math.ceil(HEAD_START - D.t)}`
              : ` · Police · ${near} · ${t} s left`
            : D.held > 0.2
              ? ` · PULL AWAY! ${'▮'.repeat(Math.ceil((D.held / HOLD) * 6))}`
              : ` · Police ${near} away · ${t} s to go`;
      } else if (kind.rule === 'knockout')
        text = ` · ${place} · ${q.points} point${q.points === 1 ? '' : 's'} · next in ${Math.max(0, Math.ceil(D.next - D.t))} s`;
      else if (kind.rule === 'last') text = ` · ${'♥'.repeat(left[k])}`;
      else if (kind.id === 'trial') text = ` · best ${q.best ? fmt(q.best) : '–'} · ${lap}`;
      else text = ` · ${place} · ${lap}`;
      if (kind.battle) text += power(k, k ? two.b?.item : game.battle().item);
      show(k, `<b>${Math.round(Math.abs(q.c.state.speed) * 3.6)}</b>km/h · P${k + 1}${text}`);
    });
    if (bars.length) game.flash(bars, !D.over);
  }

  // ----- the picture: one half each -----
  const at = new THREE.Vector3(),
    look = new THREE.Vector3();
  // the second view follows player 2 from behind, a little smoothed
  function placeCamera(dt) {
    if (!D.on) return;
    const s = car2.view,
      fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw),
      v = Math.abs(car2.state.speed);
    const back = 6.2 + Math.min(1.4, v / 40);
    at.set(s.x - fx * back, s.y + 2.1, s.z - fz * back);
    if (cam2.position.distanceTo(at) > 30) cam2.position.copy(at);
    else cam2.position.lerp(at, 1 - Math.exp(-dt * 9));
    look.set(s.x + fx * 3, s.y + 0.9, s.z + fz * 3);
    cam2.lookAt(look);
    cam2.fov = 60 + Math.min(10, v / 6);
    cam2.near = camera.near;
    cam2.far = camera.far;
  }
  function draw() {
    const r = game.renderer,
      w = window.innerWidth,
      h = window.innerHeight,
      half = Math.floor(h / 2);
    r.setScissorTest(true);
    for (const [cam, y] of [
      [camera, h - half],
      [cam2, 0],
    ]) {
      cam.aspect = w / half;
      cam.updateProjectionMatrix();
      r.setViewport(0, y, w, half);
      r.setScissor(0, y, w, half);
      r.render(game.scene, cam);
    }
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // What a battle sees of the race: against the computer and online it is the race itself, here it is these two.
  const race = game.race,
    pair = [two];
  const arena = {
    onTouch: null,
    set guide(v) {
      race.guide = v;
    },
    get rivals() {
      return D.on ? pair : race.rivals;
    },
    get mine() {
      return D.on ? mine : race.mine;
    },
    get rule() {
      return D.on ? kind.rule : race.rule;
    },
    get state() {
      return D.on ? (D.hold ? 'countdown' : D.over ? 'finished' : 'racing') : race.state;
    },
    upset: (...a) => race.upset(...a),
    eliminate(c) {
      if (!D.on) race.eliminate(c);
      else D.p[c.you ? 0 : 1].out = true;
    },
  };
  // a battle listens for knocks in both kinds of race
  let touch = null;
  Object.defineProperty(arena, 'onTouch', {
    get: () => touch,
    set(v) {
      touch = race.onTouch = v;
    },
  });

  return {
    arena,
    start,
    stop,
    step,
    held,
    hud,
    draw,
    placeCamera,
    // the sky of the next round, if a championship is chosen
    sky(id) {
      if (kindOf(id, hill).id !== 'cup') return null;
      return CUP[kind.id === 'cup' && cup && cup.round < CUP.length ? cup.round : 0];
    },
    usePower() {
      if (D.on && kind.battle) game.battle().use(two);
    },
    reset() {
      if (D.on && !D.hold && !D.over) car2.reset();
    },
    get on() {
      return D.on;
    },
    get kind() {
      return kind.id;
    },
    get car2() {
      return car2;
    },
    get cup() {
      return cup;
    },
    state: D,
    two,
  };
}
