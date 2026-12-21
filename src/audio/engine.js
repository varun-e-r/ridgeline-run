// The sound of an engine. Real engines were recorded being pulled from low revs to high ones; each recording was
// cut into loops at exact revs. The loops of one engine all play together, each sped up or slowed down to the revs
// the car is doing, and only the one or two recorded nearest to those revs are heard. No loop is ever stretched far,
// so a high-revving engine sounds like one, instead of like a slow engine played fast.

// name_revs: seconds in the loop. The files carry a little extra at both ends, so the loop is seamless in every browser.
export const ENGINE_LOOPS = {
  chev_885: 1.49152,
  chev_1250: 0.768,
  chev_1500: 1.52,
  stang_2650: 1.35848,
  stang_3000: 1.6,
  stang_3350: 1.46866,
  dyno_4750: 0.85896,
  dyno_5250: 1.12,
  dyno_5850: 1.57948,
  dyno_6500: 1.42154,
  dyno_7250: 1.24138,
  boxer_933: 2.18649,
  frs_2200: 1.69091,
  frs_2500: 1.53601,
  frs_2850: 1.55789,
  frs_3250: 1.58769,
  frs_3700: 1.75136,
  frs_4200: 1.82857,
  frs_4800: 1.72499,
  frs_5450: 1.6734,
  frs_6150: 1.65853,
  frs_6950: 1.64029,
  truck_930: 1.41937,
  truck_1180: 1.52542,
  truck_1450: 1.65517,
  truck_1700: 1.97646,
  truck_1920: 1.56249,
};
const V8 = [
  'chev_885',
  'chev_1250',
  'chev_1500',
  'stang_2650',
  'stang_3000',
  'stang_3350',
  'dyno_4750',
  'dyno_5250',
  'dyno_5850',
  'dyno_6500',
  'dyno_7250',
];
const FOUR = [
  'boxer_933',
  'frs_2200',
  'frs_2500',
  'frs_2850',
  'frs_3250',
  'frs_3700',
  'frs_4200',
  'frs_4800',
  'frs_5450',
  'frs_6150',
  'frs_6950',
];
const DIESEL = ['truck_930', 'truck_1180', 'truck_1450', 'truck_1700', 'truck_1920'];
// In the order of the cars. k and base turn the car's revs into this engine's; open: how bright it gets on the
// throttle; bite: how much its middle is pushed forward; bass: weight at the bottom, in dB; turbo: how loud the whistle is.
export const VOICES = [
  { set: V8, k: 1, base: 0, open: 7500, bite: 3, bass: 0 }, // Vireo GT: a smooth V8
  { set: V8, k: 1.17, base: 0, open: 12000, bite: 6, bass: -4 }, // Tarn 8: a V8 that revs higher and screams
  { set: FOUR, k: 1.06, base: 0, open: 9000, bite: 3, bass: 0 }, // Wren Cup: a light, keen four
  { set: FOUR, k: 0.88, base: 60, open: 6500, bite: 4, bass: 3, turbo: 0.02 }, // Kestrel R: a deeper rally four with a turbo
  { set: V8, k: 0.84, base: 130, open: 5500, bite: 3, bass: 6 }, // Torrent V8: slow, heavy and loud
  { set: DIESEL, k: 0.2, base: 640, open: 4200, bite: 0, bass: 4 }, // Bastion: a big diesel that never revs past 2,100
];
const revsOf = (name) => Number(name.slice(name.indexOf('_') + 1));

// How loud each loop of a set is at these revs (0..1): neighbours swap places evenly, so the sound never dips between them.
export function shares(set, revs) {
  const at = set.map(revsOf),
    x = Math.log(revs);
  return at.map((a, k) => {
    const here = Math.log(a);
    if (x < here) {
      if (!k) return 1;
      const lo = Math.log(at[k - 1]);
      return x <= lo ? 0 : Math.sin((((x - lo) / (here - lo)) * Math.PI) / 2) ** 0.85;
    }
    if (k === at.length - 1) return 1;
    const hi = Math.log(at[k + 1]);
    return x >= hi ? 0 : Math.cos((((x - here) / (hi - here)) * Math.PI) / 2) ** 0.85;
  });
}

// The revs of a car heard from outside, worked out from its speed: it goes up through six gears like yours does.
const TOPS = [0.26, 0.41, 0.57, 0.73, 0.89, 1.06];
export function revsAt(v, vmax) {
  const top = (TOPS.find((g) => v < g * vmax * 0.95) ?? TOPS[5]) * vmax;
  return Math.max(1300, Math.min(7200, (7200 * v) / top));
}

// One engine, playing into `out`. bank: the loaded recordings by name.
export function engineVoice(ctx, bank, out) {
  const mixer = ctx.createGain();
  const bass = ctx.createBiquadFilter();
  bass.type = 'lowshelf';
  bass.frequency.value = 170;
  const bite = ctx.createBiquadFilter();
  bite.type = 'peaking';
  bite.frequency.value = 1300;
  bite.Q.value = 0.6;
  const drive = ctx.createWaveShaper(),
    curve = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) {
    const x = i / 512 - 1;
    curve[i] = Math.tanh(x * 1.6) / 1.6;
  } // pushes a loud engine into a rasp, as an exhaust does
  drive.curve = curve;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.5;
  tone.frequency.value = 1200;
  const bus = ctx.createGain();
  bus.gain.value = 0;
  mixer.connect(bass).connect(bite).connect(drive).connect(tone).connect(bus).connect(out);
  let layers = null,
    playing = null,
    limitAt = 0,
    whistle = null,
    whistleGain = null,
    spool = 0,
    was = 0;
  function begin(set, revs, t) {
    for (const l of layers ?? []) {
      l.g.gain.setTargetAtTime(0, t, 0.03);
      l.src.stop(t + 0.25);
    }
    playing = set;
    // all start on the same beat and keep step with one another, so blending two never makes them fight
    layers = set.map((n) => {
      const src = ctx.createBufferSource(),
        g = ctx.createGain(),
        at = revsOf(n);
      src.buffer = bank[n];
      src.loop = true;
      src.loopStart = 0.2;
      src.loopEnd = 0.2 + ENGINE_LOOPS[n];
      src.playbackRate.value = revs / at;
      g.gain.value = 0;
      src.connect(g).connect(mixer);
      src.start(t, 0.2);
      return { src, g, at, n };
    });
  }
  return {
    ready: (car) => (VOICES[car] ?? VOICES[0]).set.every((n) => bank[n]),
    get level() {
      return bus.gain.value;
    },
    get layers() {
      return (layers ?? []).map((l) => ({ name: l.n, gain: l.g.gain.value, rate: l.src.playbackRate.value }));
    },
    // rpm and throttle of the car; pitch: from its movement past you; muffle: 1 in the open, less from inside
    set(
      { rpm, throttle = 0, car = 0, vol = 1, pitch = 1, muffle = 1, limiter = false, shifting = false },
      t = ctx.currentTime,
    ) {
      const V = VOICES[car] ?? VOICES[0];
      if (!V.set.every((n) => bank[n])) {
        bus.gain.setTargetAtTime(0, t, 0.05);
        return false;
      }
      const idle = Math.max(0, 1 - (rpm - 900) / 900);
      const revs = (V.base + V.k * rpm) * pitch * (1 + idle * 0.012 * (Math.sin(t * 5.1) + Math.sin(t * 8.7))); // an idle is never quite steady
      if (playing !== V.set) begin(V.set, revs, t);
      const share = shares(V.set, revs);
      layers.forEach((l, k) => {
        l.g.gain.setTargetAtTime(share[k], t, 0.03);
        l.src.playbackRate.setTargetAtTime(revs / l.at, t, 0.025);
      });
      const load = Math.max(0, Math.min(1, throttle)),
        high = Math.min(1, rpm / 7200);
      // foot down the exhaust is loud and bright; foot up it falls back to a dull burble
      tone.frequency.setTargetAtTime(
        (700 + high * 1500 + load * V.open * (0.45 + 0.55 * high)) * muffle,
        t,
        load > was ? 0.04 : 0.09,
      );
      bass.gain.setTargetAtTime(V.bass, t, 0.1);
      bite.gain.setTargetAtTime(V.bite * (0.3 + 0.7 * load), t, 0.06);
      // on the limiter the spark is cut about 14 times a second; between gears the power is off for a moment
      if (limiter) {
        if (!limitAt) limitAt = t;
      } else limitAt = 0;
      const cut = limiter && ((t - limitAt) * 14) % 1 < 0.45 ? 0.3 : shifting ? 0.4 : 1;
      bus.gain.setTargetAtTime(vol * (0.34 + load * 0.5 + high * 0.24) * cut, t, cut < 1 ? 0.012 : 0.04);
      // the turbo spins up behind the throttle, whistling
      if (V.turbo || whistle) {
        if (!whistle) {
          whistle = ctx.createOscillator();
          whistle.type = 'sine';
          whistle.frequency.value = 3000;
          whistleGain = ctx.createGain();
          whistleGain.gain.value = 0;
          whistle.connect(whistleGain).connect(out);
          whistle.start(t);
        }
        spool += ((V.turbo ? load * high : 0) - spool) * 0.05;
        whistle.frequency.setTargetAtTime(2600 + spool * 5200, t, 0.05);
        whistleGain.gain.setTargetAtTime((V.turbo ?? 0) * spool * vol * muffle, t, 0.06);
      }
      was = load;
      return true;
    },
    hush(t = ctx.currentTime) {
      bus.gain.setTargetAtTime(0, t, 0.08);
      whistleGain?.gain.setTargetAtTime(0, t, 0.08);
    },
  };
}
