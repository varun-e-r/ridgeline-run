// Sound. Real recordings (public/assets/sounds) do most of the work; a few quiet generated tones fill in
// underneath, and take over if a recording cannot be loaded.

// Seconds in each loop. The files carry a little extra at both ends, so the loop is seamless in every browser.
const LOOPS = { v8_low: 1.13664, v8_high: 1.21664, lotus_low: 1.28522, lotus_high: 1.05993, race_low: 0.86408, race_mid: 0.68256, race_high: 0.62957,
  squeal: 0.99406, skid: 0.98596, gravel: 4.93694, siren: 5.04696, crowd: 8.9971, rain: 8.93946, birds: 15.89315, heli: 2.25941 };
const SHOTS = ['crash_big', 'crash_glass', 'crash_small', 'glass', 'cheer', 'wheelgun', 'shift', 'thunder1', 'thunder2'];
// Each car's engine: recordings made at different revs, blended into one another as the revs climb.
const ENGINES = [
  [['race_low', 1800], ['race_mid', 2720], ['race_high', 3250]],
  [['v8_low', 1000], ['v8_high', 2900]],
  [['lotus_low', 1000], ['lotus_high', 3700]],
];
export function createAudio() {
  let ctx = null, master, on = true, paused = false;
  let trainGain = null;
  let osc1, osc2, osc3, engFilter, engGain, squealGain, squealFilter, windGain, rumbleGain, noiseBuf;
  let sub, subGain, intakeGain, intakeFilter, rainGain, wobble, wobbleGain;
  let whine, whineGain, kerbOsc, kerbGain, scrubGain, scrubFilter, otherOsc, otherFilter, otherGain, limitT = 0;
  let sirenOsc = null, sirenGain = null;
  let chopGain = null;
  let surfGain = null, surfFilter = null, hissGain = null;
  const bank = {}, loops = {};                // the recordings, and the ones now playing round and round
  let engBus = null, engTone = null;          // the recorded engine passes through these
  const layers = {};
  let two = null;                             // player 2's engine, in split screen: its own recordings, filter and level
  function loopOf(name, to = master) {
    if (loops[name]) return loops[name];
    const buf = bank[name];
    if (!buf) return null;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0.2; src.loopEnd = 0.2 + LOOPS[name];
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(g).connect(to);
    src.start(0, 0.2 + Math.random() * LOOPS[name] * 0.9);
    return (loops[name] = { src, g });
  }
  // sets how loud, and how fast, a loop plays; it is only started once it is first needed
  function play(name, vol, rate = 1, ease = 0.1) {
    if (vol <= 0.0005 && !loops[name]) return !!bank[name];
    const l = loopOf(name);
    if (!l) return false;
    l.g.gain.setTargetAtTime(vol, ctx.currentTime, ease);
    l.src.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.06);
    return true;
  }
  function shot(name, vol, rate = 1, at = 0) {
    if (!ctx || !level() || !bank[name]) return false;
    const src = ctx.createBufferSource(); src.buffer = bank[name]; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(g).connect(master);
    src.start(ctx.currentTime + at);
    return true;
  }
  let lastHit = 0;
  let musicOn = true, musicGain = null, musicTimer = 0, nextBar = 0, bar = 0;
  const noiseLoop = (filterType, freq, q) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(master);
    src.start();
    return [g, f];
  };
  const level = () => (on && !paused ? 1 : 0);
  // ----- music: a slow four-chord loop played by three simple instruments -----
  const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // A minor, F, C, G
  const BAR = 2.5;                                                          // seconds per chord
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  function voice(type, freq, at, len, vol, cutoff, attack = 0.02) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(f).connect(g).connect(musicGain);
    o.start(at); o.stop(at + len + 0.05);
  }
  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    musicGain.gain.setTargetAtTime(!on || !musicOn ? 0 : paused ? 0.5 : 0.16, now, 0.4);
    if (nextBar < now) nextBar = now + 0.1;
    while (nextBar < now + 0.6) {
      const c = CHORDS[bar % 4], t0 = nextBar;
      for (const n of c) { voice('sawtooth', hz(n), t0, BAR * 1.05, 0.045, 700, 0.5); voice('sawtooth', hz(n) * 1.006, t0, BAR * 1.05, 0.035, 700, 0.5); }
      voice('triangle', hz(c[0] - 24), t0, BAR * 0.9, 0.16, 300);
      voice('triangle', hz(c[0] - 24), t0 + BAR * 0.625, BAR * 0.3, 0.12, 300);
      const arp = [c[0], c[1], c[2], c[1] + 12, c[2], c[1], c[2] + 12, c[1]];
      arp.forEach((n, i) => { if (bar % 8 > 1 || i % 2 === 0) voice('square', hz(n + 12), t0 + (i * BAR) / 8, 0.28, 0.03, 1800, 0.005); });
      nextBar += BAR; bar++;
    }
  }
  return {
    // browsers only allow sound after a key press or click, so this is called from one
    start() {
      if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }   // phones put sound to sleep; any tap wakes it
      try {
        ctx = new AudioContext();
        master = ctx.createGain(); master.gain.value = level();
        const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 6;   // a crash never crackles
        master.connect(limit).connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

        // engine: three stacked tones through a filter and a little grit
        osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
        osc2 = ctx.createOscillator(); osc2.type = 'square';
        osc3 = ctx.createOscillator(); osc3.type = 'sawtooth';
        engFilter = ctx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.Q.value = 1.2;
        const shaper = ctx.createWaveShaper();
        const curve = new Float32Array(256);
        for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; curve[i] = Math.tanh(x * 2.2); }
        shaper.curve = curve;
        engGain = ctx.createGain(); engGain.gain.value = 0;
        const g2 = ctx.createGain(); g2.gain.value = 0.45;
        const g3 = ctx.createGain(); g3.gain.value = 0.25;
        osc1.connect(engFilter); osc2.connect(g2).connect(engFilter); osc3.connect(g3).connect(engFilter);
        engFilter.connect(shaper).connect(engGain).connect(master);
        osc1.start(); osc2.start(); osc3.start();

        // a deep note under the engine, an uneven idle, and the hiss of air going in
        sub = ctx.createOscillator(); sub.type = 'triangle';
        subGain = ctx.createGain(); subGain.gain.value = 0;
        sub.connect(subGain).connect(master); sub.start();
        wobble = ctx.createOscillator(); wobble.type = 'sine';
        wobbleGain = ctx.createGain(); wobbleGain.gain.value = 0;
        wobble.connect(wobbleGain).connect(engGain.gain); wobble.start();
        [intakeGain, intakeFilter] = noiseLoop('bandpass', 900, 1.4);
        // surf: a low wash, and the hiss as it runs back down the beach
        [surfGain, surfFilter] = noiseLoop('lowpass', 420, 0.4);
        [hissGain] = noiseLoop('highpass', 2400, 0.3);
        [rainGain] = noiseLoop('highpass', 3200, 0.3);

        engTone = ctx.createBiquadFilter(); engTone.type = 'lowpass'; engTone.frequency.value = 1500;
        engBus = ctx.createGain(); engBus.gain.value = 0;
        engTone.connect(engBus).connect(master);
        for (const n of [...Object.keys(LOOPS), ...SHOTS]) {
          const get = () => fetch(`./assets/sounds/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
          get().catch(() => new Promise((r) => setTimeout(r, 1500)).then(get))            // one dropped connection: ask once more
            .then((b) => ctx.decodeAudioData(b)).then((buf) => { bank[n] = buf; }).catch((e) => console.warn('Sound not loaded:', n, e));
        }

        musicGain = ctx.createGain(); musicGain.gain.value = 0;
        musicGain.connect(ctx.destination);
        musicTimer = setInterval(schedule, 250);

        // gearbox whine, the buzz of a kerb, tyres scrubbing before they squeal, and the nearest other car
        whine = ctx.createOscillator(); whine.type = 'sine';
        whineGain = ctx.createGain(); whineGain.gain.value = 0;
        whine.connect(whineGain).connect(master); whine.start();
        kerbOsc = ctx.createOscillator(); kerbOsc.type = 'square';
        const kf = ctx.createBiquadFilter(); kf.type = 'lowpass'; kf.frequency.value = 260;
        kerbGain = ctx.createGain(); kerbGain.gain.value = 0;
        kerbOsc.connect(kf).connect(kerbGain).connect(master); kerbOsc.start();
        [scrubGain, scrubFilter] = noiseLoop('bandpass', 420, 1.2);
        otherOsc = ctx.createOscillator(); otherOsc.type = 'sawtooth';
        otherFilter = ctx.createBiquadFilter(); otherFilter.type = 'lowpass'; otherFilter.frequency.value = 900;
        otherGain = ctx.createGain(); otherGain.gain.value = 0;
        otherOsc.connect(otherFilter).connect(otherGain).connect(master); otherOsc.start();

        [squealGain, squealFilter] = noiseLoop('bandpass', 1900, 7);
        [windGain] = noiseLoop('lowpass', 520, 0.4);
        [rumbleGain] = noiseLoop('lowpass', 110, 0.8);
      } catch { ctx = null; }
    },
    toggle() { on = !on; if (ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.03); return on; },
    // the page is in the background: no sound at all until it is back
    hidden(h) { if (ctx) (h ? ctx.suspend() : ctx.resume()).catch(() => {}); },
    setPaused(p) { paused = p; if (ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.03); },
    // voice: how high this car's engine sings (1 = normal). near: the closest other car { dist, v, closing }.
    update({ rpm, throttle, speed, slip, offRoad, rain = false, kerb = 0, limiter = false, spin = 0, lateral = 0, voice = 1, car = 0, near = null, boost = false, inside = false, crowd = 0, sea = 0, calm = 0 }) {
      if (!ctx) return;
      const t = ctx.currentTime, f = (rpm / 28) * voice, v = Math.abs(speed);
      whine.frequency.setTargetAtTime(300 + v * 26, t, 0.05);
      whineGain.gain.setTargetAtTime(Math.min(0.012, v * 0.0003) * (0.4 + throttle * 0.6), t, 0.1);
      kerbOsc.frequency.setTargetAtTime(Math.max(12, v * 1.1), t, 0.03);    // one thump per ridge
      kerbGain.gain.setTargetAtTime(kerb * 0.16, t, 0.03);
      // tyres hum and scrub as they load up in a corner, well before they slide
      scrubFilter.frequency.setTargetAtTime(300 + v * 6, t, 0.1);
      scrubGain.gain.setTargetAtTime(offRoad ? 0 : Math.min(0.07, Math.max(0, lateral - 3) * 0.008 + spin * 0.05), t, 0.08);
      if (near && near.dist < 90) {
        // pitch rises as a car closes on you and falls as it pulls away
        const shift = 1 + Math.max(-0.12, Math.min(0.12, near.closing / 340)), vol = 1 / (1 + (near.dist * near.dist) / 110);
        if (!play('race_mid', 0.5 * vol, (0.75 + (near.v % 17) / 17 * 0.75 + near.v * 0.008) * shift)) {
          otherOsc.frequency.setTargetAtTime((50 + near.v * 2.6) * shift, t, 0.05);
          otherGain.gain.setTargetAtTime(0.11 * vol, t, 0.08);
        } else otherGain.gain.setTargetAtTime(0, t, 0.2);
      } else { otherGain.gain.setTargetAtTime(0, t, 0.2); play('race_mid', 0, 1, 0.2); }
      sub.frequency.setTargetAtTime(f / 4, t, 0.03);
      subGain.gain.setTargetAtTime(0.05 + throttle * 0.05, t, 0.08);
      wobble.frequency.setTargetAtTime(f / 6, t, 0.05);              // lumpy at idle, smooth when revved
      wobbleGain.gain.setTargetAtTime(Math.max(0, 0.02 - rpm * 0.000004), t, 0.1);
      intakeFilter.frequency.setTargetAtTime(500 + rpm * 0.22 + (boost ? 1800 : 0), t, 0.05);
      intakeGain.gain.setTargetAtTime(throttle * Math.min(0.07, rpm * 0.00001) + (boost ? 0.16 : 0), t, 0.06);   // nitro hisses
      rainGain.gain.setTargetAtTime(rain && !bank.rain ? 0.035 : 0, t, 0.5);
      play('rain', rain ? (inside ? 0.5 : 0.32) : 0, 1, 0.5);
      play('crowd', crowd * 0.55, 1, 0.4);
      {
        // each wave swells, breaks and draws back; two of them out of step never sound the same twice
        const w = (p, o) => { const x = ((t + o) / p) % 1; return x < 0.35 ? (x / 0.35) ** 2 : ((1 - x) / 0.65) ** 1.6; };
        const a = w(7.3, 0), b = w(10.9, 4), near = sea * (0.35 + 0.65 * calm);
        surfGain.gain.setTargetAtTime(near * (0.05 + 0.2 * a + 0.12 * b), t, 0.15); surfFilter.frequency.setTargetAtTime(260 + 520 * a, t, 0.15);
        hissGain.gain.setTargetAtTime(near * (0.004 + 0.022 * w(7.3, -1.2) + 0.012 * b), t, 0.2);
      }
      play('birds', rain ? 0 : calm * 0.3, 1, 0.8);
      osc1.frequency.setTargetAtTime(f, t, 0.03);
      osc2.frequency.setTargetAtTime(f / 2, t, 0.03);
      osc3.frequency.setTargetAtTime(f * 1.503, t, 0.03);
      engFilter.frequency.setTargetAtTime(520 + rpm * 0.34 + throttle * 1900, t, 0.05);
      // on the rev limiter the engine cuts in and out
      limitT = limiter ? limitT + 1 : 0;
      const cut = limiter && limitT % 6 < 3 ? 0.35 : 1;
      // the recorded engine of this car: each recording is loudest near the revs it was made at
      const set = ENGINES[car] ?? ENGINES[0], have = set.every(([n]) => bank[n]);
      engGain.gain.setTargetAtTime((0.03 + throttle * 0.04 + rpm * 0.000003) * cut * (have ? 0.12 : 1), t, limiter ? 0.01 : 0.05);
      subGain.gain.setTargetAtTime((0.05 + throttle * 0.05) * (have ? 0.5 : 1), t, 0.08);
      if (have) {
        for (const e of ENGINES) for (const [n] of e) if (layers[n] && e !== set) layers[n].g.gain.setTargetAtTime(0, t, 0.05);
        set.forEach(([n, at], k) => {
          if (!layers[n]) {
            const src = ctx.createBufferSource(); src.buffer = bank[n]; src.loop = true; src.loopStart = 0.2; src.loopEnd = 0.2 + LOOPS[n];
            const g = ctx.createGain(); g.gain.value = 0;
            src.connect(g).connect(engTone); src.start(0, 0.2);
            layers[n] = { src, g };
          }
          const x = Math.log(rpm), below = k ? Math.log(set[k - 1][1]) : -1e9, here = Math.log(at), above = k < set.length - 1 ? Math.log(set[k + 1][1]) : 1e9;
          const share = x < here ? (k ? Math.max(0, (x - below) / (here - below)) : 1) : k < set.length - 1 ? Math.max(0, 1 - (x - here) / (above - here)) : 1;
          layers[n].g.gain.setTargetAtTime(Math.sin(Math.min(1, share) * Math.PI / 2), t, 0.04);
          layers[n].src.playbackRate.setTargetAtTime(rpm / at, t, 0.035);
        });
        engTone.frequency.setTargetAtTime((900 + rpm * 0.55 + throttle * 6500) * (inside ? 0.45 : 1), t, 0.06);   // muffled off the throttle or from the seat, open on it
        engBus.gain.setTargetAtTime((0.2 + throttle * 0.3 + rpm * 0.00002) * cut, t, limiter ? 0.01 : 0.05);
      } else engBus?.gain.setTargetAtTime(0, t, 0.05);
      const sl = offRoad ? 0 : Math.min(1, slip);
      const wet = rain ? 0.35 : 1;                                                       // wet tyres hiss more than they squeal
      const real = play('squeal', Math.max(0, sl - 0.25) * 0.5 * wet, 0.85 + v * 0.004, 0.05) && play('skid', Math.min(0.35, sl * 0.4) * wet, 0.9 + v * 0.003, 0.05);
      squealGain.gain.setTargetAtTime(offRoad || real ? 0 : Math.min(0.11, slip * 0.14), t, 0.06);
      squealFilter.frequency.setTargetAtTime(1500 + v * 14, t, 0.1);
      play('gravel', offRoad ? Math.min(0.7, v * 0.05) : 0, 0.8 + Math.min(0.6, v * 0.015), 0.08);
      windGain.gain.setTargetAtTime(Math.min(0.16, v * v * 0.00004), t, 0.2);
      rumbleGain.gain.setTargetAtTime(offRoad ? Math.min(0.3, v * 0.02) : Math.min(0.05, v * 0.0012), t, 0.1);
    },
    // background music on or off; it is louder in the menu than while driving
    toggleMusic() { musicOn = !musicOn; return musicOn; },
    get music() { return musicOn; },
    // a police siren, rising and falling. volume 0 = silent, 1 = right behind you
    // Player 2's engine in split screen. o: { rpm, throttle, car, voice } or null for silence.
    engine2(o) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (!o) { if (two) two.bus.gain.setTargetAtTime(0, t, 0.08); return; }
      if (!two) {
        const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = 0.7;
        const bus = ctx.createGain(); bus.gain.value = 0; tone.connect(bus).connect(master);
        const osc = ctx.createOscillator(); osc.type = 'sawtooth'; const og = ctx.createGain(); og.gain.value = 0; osc.connect(og).connect(tone); osc.start();
        two = { tone, bus, osc, og, layers: {} };
      }
      const { rpm, throttle } = o, set = ENGINES[o.car] ?? ENGINES[0], have = set.every(([n]) => bank[n]);
      two.tone.frequency.setTargetAtTime(800 + rpm * 0.5 + throttle * 5200, t, 0.06);
      two.bus.gain.setTargetAtTime(0.16 + throttle * 0.24 + rpm * 0.000015, t, 0.05);     // a little under player 1's
      two.osc.frequency.setTargetAtTime((rpm / 28) * (o.voice ?? 1), t, 0.03);
      two.og.gain.setTargetAtTime(have ? 0 : 0.05 + throttle * 0.05, t, 0.05);
      if (!have) return;
      for (const e of ENGINES) for (const [n] of e) if (two.layers[n] && e !== set) two.layers[n].g.gain.setTargetAtTime(0, t, 0.05);
      set.forEach(([n, at], k) => {
        if (!two.layers[n]) {
          const src = ctx.createBufferSource(); src.buffer = bank[n]; src.loop = true; src.loopStart = 0.2; src.loopEnd = 0.2 + LOOPS[n];
          const g = ctx.createGain(); g.gain.value = 0; src.connect(g).connect(two.tone); src.start(0, 0.2 + LOOPS[n] * 0.5);   // out of step with player 1's
          two.layers[n] = { src, g };
        }
        const x = Math.log(rpm), below = k ? Math.log(set[k - 1][1]) : -1e9, here = Math.log(at), above = k < set.length - 1 ? Math.log(set[k + 1][1]) : 1e9;
        const share = x < here ? (k ? Math.max(0, (x - below) / (here - below)) : 1) : k < set.length - 1 ? Math.max(0, 1 - (x - here) / (above - here)) : 1;
        two.layers[n].g.gain.setTargetAtTime(Math.sin(Math.min(1, share) * Math.PI / 2), t, 0.04);
        two.layers[n].src.playbackRate.setTargetAtTime(rpm / at * (o.voice ?? 1), t, 0.035);
      });
    },
    get two() { return two ? { level: two.bus.gain.value, layers: Object.keys(two.layers).length } : null; },
    siren(volume, shift = 1) {
      if (!ctx) return;
      if (bank.siren) {
        play('siren', Math.max(0, Math.min(1, volume)) ** 1.5 * 0.5, shift, 0.2);
        sirenGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
        return;
      }
      if (!sirenOsc) {
        if (volume <= 0) return;
        sirenOsc = ctx.createOscillator(); sirenOsc.type = 'sawtooth'; sirenOsc.frequency.value = 950;
        const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 0.85;
        const depth = ctx.createGain(); depth.gain.value = 330;
        lfo.connect(depth).connect(sirenOsc.frequency);
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.7;
        sirenGain = ctx.createGain(); sirenGain.gain.value = 0;
        sirenOsc.connect(f).connect(sirenGain).connect(master);
        sirenOsc.start(); lfo.start();
      }
      sirenGain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.13, ctx.currentTime, 0.2);
    },
    // helicopter blades overhead: a low thudding. volume 0 = silent, 1 = right above
    chopper(volume) {
      if (!ctx) return;
      if (play('heli', Math.max(0, Math.min(1, volume)) * 0.75, 1, 0.3)) { chopGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.1); return; }
      if (!chopGain) {
        if (volume <= 0) return;
        const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 0.6;
        const pulse = ctx.createGain(); pulse.gain.value = 0.5;
        const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 12.5;
        const depth = ctx.createGain(); depth.gain.value = 0.5;
        lfo.connect(depth).connect(pulse.gain);
        const thump = ctx.createOscillator(); thump.type = 'sine'; thump.frequency.value = 62;
        const tg = ctx.createGain(); tg.gain.value = 0.35;
        chopGain = ctx.createGain(); chopGain.gain.value = 0;
        src.connect(f).connect(pulse).connect(chopGain).connect(master);
        thump.connect(tg).connect(pulse);
        src.start(); lfo.start(); thump.start();
      }
      chopGain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.55, ctx.currentTime, 0.3);
    },
    // one-off recordings by name: 'cheer', 'glass', 'wheelgun', 'shift', 'thunder1' ...
    shot,
    get debug() { return { ctx, bank, loops, layers, master }; },
    // a short tone: the start countdown and the finish
    // water thrown up by the wheels
    splash(vol = 0.5) {
      if (!ctx || !on || vol < 0.03) return;
      const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.12); f.frequency.exponentialRampToValueAtTime(1200, t + 0.5);
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      src.connect(f).connect(g).connect(ctx.destination); src.start(t, Math.random()); src.stop(t + 0.55);
    },
    // a tyre bursting: a bang, then the air rushing out
    burst() {
      if (!ctx || !on) return;
      const t = ctx.currentTime;
      for (const [type, hz, vol, from, len] of [['lowpass', 420, 0.9, 0, 0.16], ['highpass', 2600, 0.14, 0.05, 1.1]]) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noiseBuf; f.type = type; f.frequency.value = hz;
        g.gain.setValueAtTime(vol, t + from); g.gain.exponentialRampToValueAtTime(0.001, t + from + len);
        src.connect(f).connect(g).connect(ctx.destination); src.start(t + from, Math.random()); src.stop(t + from + len);
      }
    },
    // a car horn: two notes a third apart
    horn(vol = 0.6, seconds = 0.6) {
      if (!ctx || !on || vol < 0.03) return;
      const t = ctx.currentTime, g = ctx.createGain(), f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 1900;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.02); g.gain.setValueAtTime(0.16 * vol, t + seconds - 0.05); g.gain.linearRampToValueAtTime(0, t + seconds);
      for (const hz of [392, 494]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(t); o.stop(t + seconds + 0.02); }
      f.connect(g).connect(ctx.destination);
    },
    // a train's horn: a long low chord, rising and falling with distance (vol 0..1)
    trainHorn(vol = 0.6, seconds = 2.2) {
      if (!ctx || !on || vol < 0.03) return;
      const t = ctx.currentTime, g = ctx.createGain(), f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 1400;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * vol, t + 0.12); g.gain.setValueAtTime(0.13 * vol, t + seconds - 0.3); g.gain.linearRampToValueAtTime(0, t + seconds);
      for (const hz of [277, 330, 415]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = (Math.random() - 0.5) * 12; o.connect(f); o.start(t); o.stop(t + seconds + 0.05); }
      f.connect(g).connect(master || ctx.destination);
    },
    // the bell at a level crossing: one strike (the game strikes it twice a second)
    bell(vol = 0.5) {
      if (!ctx || !on || vol < 0.03) return;
      const t = ctx.currentTime, g = ctx.createGain();
      g.gain.setValueAtTime(0.11 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      for (const [hz, k] of [[1180, 1], [2950, 0.4], [4320, 0.2]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = hz; og.gain.value = k; o.connect(og).connect(g); o.start(t); o.stop(t + 0.5); }
      g.connect(master || ctx.destination);
    },
    // a passing train: the low roar of the wheels on the rails (0 silent .. 1 right beside it)
    rumble(volume) {
      if (!ctx) return;
      if (!trainGain) {
        if (volume <= 0) return;
        const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
        const clack = ctx.createGain(); clack.gain.value = 0.7;
        const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 3.1;
        const depth = ctx.createGain(); depth.gain.value = 0.3; lfo.connect(depth).connect(clack.gain);
        trainGain = ctx.createGain(); trainGain.gain.value = 0;
        src.connect(f).connect(clack).connect(trainGain).connect(master || ctx.destination);
        src.start(); lfo.start();
      }
      trainGain.gain.setTargetAtTime(on ? Math.max(0, Math.min(1, volume)) ** 1.5 * 0.7 : 0, ctx.currentTime, 0.25);
    },
    beep(freq = 660, seconds = 0.18) {
      if (!ctx || !on) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + seconds + 0.02);
    },
    // battle races: picking up, using and being hit by the powers. loud: 0..1
    fx(kind, loud = 1) {
      if (!ctx || !level() || loud < 0.03) return;
      const t = ctx.currentTime;
      const tone = (type, from, to, len, vol, at = 0) => {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
        o.frequency.setValueAtTime(from, t + at); o.frequency.exponentialRampToValueAtTime(to, t + at + len);
        g.gain.setValueAtTime(0.0001, t + at); g.gain.linearRampToValueAtTime(vol * loud, t + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
        o.connect(g).connect(master); o.start(t + at); o.stop(t + at + len + 0.03);
      };
      const hiss = (type, hz, len, vol) => {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; f.type = type; f.frequency.value = hz;
        g.gain.setValueAtTime(vol * loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + len);
      };
      if (kind === 'pick') { tone('triangle', 620, 930, 0.1, 0.22); tone('triangle', 930, 1240, 0.14, 0.2, 0.08); }
      else if (kind === 'shock') { tone('sine', 190, 32, 0.6, 0.7); hiss('lowpass', 900, 0.5, 0.45); }
      else if (kind === 'oil') hiss('bandpass', 480, 0.4, 0.5);
      else if (kind === 'shield') { tone('sine', 320, 760, 0.35, 0.22); tone('sine', 480, 1140, 0.35, 0.12); }
      else if (kind === 'block') { tone('triangle', 1500, 700, 0.3, 0.3); hiss('highpass', 3000, 0.2, 0.2); }
      else if (kind === 'leech') tone('sawtooth', 1100, 180, 0.45, 0.16);
      else if (kind === 'spin') { shot('squeal', 0.5 * loud, 1.05) || hiss('bandpass', 1900, 0.8, 0.3); tone('square', 300, 110, 0.35, 0.12); }
      else if (kind === 'drone') { tone('sawtooth', 240, 620, 0.5, 0.1); tone('square', 480, 1240, 0.5, 0.05); }
      else if (kind === 'warn') for (const at of [0, 0.16, 0.32]) tone('square', 1300, 1300, 0.08, 0.12, at);
      else if (kind === 'spark') { hiss('highpass', 2200, 0.3, 0.35); tone('sine', 420, 60, 0.3, 0.4); }
      else if (kind === 'smoke') hiss('lowpass', 1400, 0.9, 0.35);
      else if (kind === 'hop') { tone('sine', 160, 520, 0.22, 0.35); hiss('bandpass', 900, 0.2, 0.2); }
      else if (kind === 'score') { tone('triangle', 780, 780, 0.09, 0.2); tone('triangle', 1170, 1170, 0.16, 0.2, 0.1); }
    },
    // a crackle from the exhaust on a gear change or when lifting off
    // a firework far off: a dull thump, then crackling (vol 0..1)
    boom(vol = 0.5) {
      if (!ctx || !on || vol < 0.03) return;
      const t = ctx.currentTime + 0.05;
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = 160;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      src.connect(f).connect(g).connect(master); src.start(t, Math.random()); src.stop(t + 1);
      for (let k = 0; k < 14; k++) {
        const at = t + 0.25 + Math.random() * 1.1, s2 = ctx.createBufferSource(), f2 = ctx.createBiquadFilter(), g2 = ctx.createGain();
        s2.buffer = noiseBuf; f2.type = 'highpass'; f2.frequency.value = 2500;
        g2.gain.setValueAtTime(0.09 * vol, at); g2.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
        s2.connect(f2).connect(g2).connect(master); s2.start(at, Math.random()); s2.stop(at + 0.06);
      }
    },
    pop() {
      if (!ctx || !level()) return;
      const t = ctx.currentTime;
      for (let k = 0; k < 2 + Math.floor(Math.random() * 2); k++) {
        const at = t + k * (0.05 + Math.random() * 0.05);
        const src = ctx.createBufferSource(); src.buffer = noiseBuf;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 180 + Math.random() * 220; f.Q.value = 0.9;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.32 - k * 0.07, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.07);
        src.connect(f).connect(g).connect(master);
        src.start(at, Math.random()); src.stop(at + 0.1);
      }
    },
    // a thump when the car hits something; strength is the impact speed in m/s
    impact(strength) {
      if (!ctx || !level()) return;
      const t = ctx.currentTime;
      // a scrape along a barrier is many small knocks: only the first, or a harder one, is heard as a crash
      if (t - lastHit > 0.35) {
        lastHit = t;
        const r = 0.9 + Math.random() * 0.2;
        if (strength > 11) { shot('crash_glass', 0.8, r); shot('crash_big', 0.5, r); } else if (strength > 5.5) shot('crash_big', Math.min(0.9, strength * 0.08), r * 1.1); else shot('crash_small', Math.min(0.7, 0.1 + strength * 0.1), r);
      }
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260 + strength * 40;
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.min(0.7, 0.12 + strength * 0.05), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      src.connect(f).connect(g).connect(master);
      src.start(t, Math.random()); src.stop(t + 0.4);
    },
  };
}
