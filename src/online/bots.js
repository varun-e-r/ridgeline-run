// Computer drivers for online rooms. The host's browser drives them and sends out where they are, exactly as
// if they were players, so the others' browsers need not know the difference. Two friends can race a full grid.
import { racingLine, speedProfile, BRAKE } from '../track/line.js';

export const BOT_LEVELS = [0, 0.5, 0.62, 0.78]; // none, easy, normal, hard: the share of the car's grip they use
export const FIRST_BOT = 5001; // their player numbers start here
export const BOT_NAMES = ['Marlow', 'Okafor', 'Lindqvist', 'Sorrel', 'Takeda'];
const STEP = 1 / 30;

// track: { N, spacing, px, pz, climb }. curv, fx, fz: the bends and direction of the road.
// slot(k): [samples behind the line, metres to the right] of a place on the grid.
export function createBots({ track, info, slot }) {
  const N = track.N,
    ds = track.spacing,
    line = racingLine(info, N, ds);
  let list = [],
    clock = 0,
    laps = 1,
    solid = true;

  return {
    get list() {
      return list;
    },
    // cars: everyone on the grid, in order. handling(car): { grip, vmax }. pull(car): { best(v, grip) }
    begin({ cars, laps: n, level, time = 0, ghosts = false, endless = false, handling, pull }) {
      clock = Math.min(0, time);
      laps = endless ? Infinity : track.climb ? 0 : n;
      solid = !ghosts;
      list = cars.flatMap((c, k) => {
        if (!c.bot) return [];
        const [back, lat] = slot(k),
          H = handling(c.car),
          skill = 1 - ((c.n - FIRST_BOT) % 5) * 0.025;
        return [
          {
            n: c.n,
            prog: -back,
            lat,
            rate: 0,
            v: 0,
            home: ((k % 3) - 1) * 0.6,
            profile: speedProfile(
              info,
              N,
              ds,
              H.grip * (BOT_LEVELS[level] || 0.62) * skill,
              H.vmax * (0.9 + 0.08 * skill),
            ),
            grip: H.grip,
            pull: pull(c.car),
            power: 0.84 + 0.1 * skill,
            top: 0,
            lapAt: 0,
            best: 0,
            done: 0,
            slow: 0, // seconds it is still going round after a hit
            side: 1,
          },
        ];
      });
    },
    stop() {
      list = [];
    },
    drop(n) {
      list = list.filter((b) => b.n !== n);
    },
    hit(n, seconds) {
      const b = list.find((o) => o.n === n);
      if (b) b.slow = seconds;
    },
    // Drives them on to `time` (seconds since the green light). others: [{ n, prog, lat, v }] everyone on the road.
    // guide(n): where a battle race would like it on the road, or undefined.
    run(time, others = [], guide = () => undefined) {
      if (time - clock > 20) clock = time - 20; // the page was asleep: do not work through the whole night
      while (clock + STEP <= time) {
        clock += STEP;
        if (clock > 0) for (const b of list) drive(b, STEP, others, guide);
      }
    },
    // the message about one of them, as a player's browser would send it. t: the time now on the shared clock
    packet(b, race, t, flags = 0) {
      const u = ((b.prog % N) + N) % N,
        i = Math.floor(u),
        j = (i + 1) % N,
        f = u - i;
      const fx = info.fx[i],
        fz = info.fz[i],
        yaw = Math.atan2(fx, fz) - Math.atan2(b.rate, Math.max(4, b.v)),
        x = track.px[i] + (track.px[j] - track.px[i]) * f - fz * b.lat,
        z = track.pz[i] + (track.pz[j] - track.pz[i]) * f + fx * b.lat;
      const r = (v, k) => Math.round(v * k) / k;
      return [
        race,
        Math.round(t),
        r(x, 100),
        r(z, 100),
        r(yaw, 1000),
        r(fx * b.v - fz * b.rate, 100),
        r(fz * b.v + fx * b.rate, 100),
        r(-info.curv[i] * b.v, 1000),
        r(b.v, 100),
        Math.round(b.prog),
        r(Math.max(-1, Math.min(1, info.curv[i] * 3)), 100),
        (b.braking ? 1 : 0) | flags,
      ];
    },
    // when it finished or, if it is still on the road, when it would have
    result(n) {
      const b = list.find((o) => o.n === n);
      if (!b) return null;
      const time = b.done || Math.max(1, clock) + (Math.max(0, laps * N - b.prog) * ds) / Math.max(18, b.v);
      return { time, best: b.best || time / Math.max(1, laps) };
    },
  };

  function drive(b, dt, others, guide) {
    const i = ((Math.floor(b.prog) % N) + N) % N;
    let target = b.profile[i],
      want = line[i] + b.home * 0.35;
    if (b.done) target = track.climb ? 0 : Math.min(target, 20);
    if (b.slow > 0) {
      b.slow -= dt;
      target = Math.min(target, 5);
    }
    want = guide(b.n) ?? want;
    if (solid)
      for (const o of others) {
        if (o.n === b.n) continue;
        const gap = (o.prog - b.prog - Math.round((o.prog - b.prog) / N) * N) * ds;
        if (gap <= 0 || gap > 16 + Math.max(0, b.v - o.v - 4) * 1.7 || Math.abs(o.lat - b.lat) > 2.2) continue;
        want = o.lat + (o.lat > 0 ? -2.5 : 2.5); // past it on the emptier side
        if (gap < 7) target = Math.min(target, o.v * 0.98);
      }
    want = Math.max(-3.1, Math.min(3.1, want));
    b.braking = target < b.v - 0.6;
    b.v += Math.max(
      -BRAKE * dt,
      Math.min(Math.max(0.3, b.pull.best(b.v, b.grip) * b.power - 0.0011 * b.v * b.v) * dt, target - b.v),
    );
    b.v = Math.max(0, b.v);
    const rate = Math.max(-1.7, Math.min(1.7, (want - b.lat) * 1.5)) * Math.min(1, b.v / 5);
    b.rate += Math.max(-3 * dt, Math.min(3 * dt, rate - b.rate));
    b.lat += b.rate * dt;
    b.prog += (b.v * dt) / ds;
    const lap = Math.floor(b.prog / N);
    if (lap > b.top) {
      // a lap is complete
      const took = clock - b.lapAt;
      b.best = b.best ? Math.min(b.best, took) : took;
      b.lapAt = clock;
      b.top = lap;
    }
    if (!b.done && b.prog >= laps * N) b.done = clock;
  }
}
