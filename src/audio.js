// All sound is made live in the browser: no audio files.
export function createAudio() {
  let ctx = null, master, on = true, paused = false;
  let osc1, osc2, osc3, engFilter, engGain, squealGain, squealFilter, windGain, rumbleGain, noiseBuf;
  let sub, subGain, intakeGain, intakeFilter, rainGain, wobble, wobbleGain;
  let whine, whineGain, kerbOsc, kerbGain, scrubGain, scrubFilter, otherOsc, otherFilter, otherGain, limitT = 0;
  let sirenOsc = null, sirenGain = null;
  let chopGain = null;
  let recSrc = null, recFilter, recGain;   // the recorded engine loop, once it has loaded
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
        master.connect(ctx.destination);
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
        [rainGain] = noiseLoop('highpass', 3200, 0.3);

        // A recorded racing engine, played faster or slower to follow the revs. The generated
        // tones above carry on quietly underneath; if the file cannot be loaded they do all the work.
        fetch('assets/sounds/engine.wav').then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => {
          recFilter = ctx.createBiquadFilter(); recFilter.type = 'lowpass'; recFilter.frequency.value = 1200;
          recGain = ctx.createGain(); recGain.gain.value = 0;
          const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
          src.connect(recFilter).connect(recGain).connect(master);
          src.start(); recSrc = src;
        }).catch(() => {});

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
    update({ rpm, throttle, speed, slip, offRoad, rain = false, kerb = 0, limiter = false, spin = 0, lateral = 0, voice = 1, near = null, boost = false }) {
      if (!ctx) return;
      const t = ctx.currentTime, f = (rpm / 28) * voice, v = Math.abs(speed);
      whine.frequency.setTargetAtTime(300 + v * 26, t, 0.05);
      whineGain.gain.setTargetAtTime(Math.min(0.012, v * 0.0003) * (0.4 + throttle * 0.6), t, 0.1);
      kerbOsc.frequency.setTargetAtTime(Math.max(12, v * 1.1), t, 0.03);    // one thump per ridge
      kerbGain.gain.setTargetAtTime(kerb * 0.16, t, 0.03);
      // tyres hum and scrub as they load up in a corner, well before they slide
      scrubFilter.frequency.setTargetAtTime(300 + v * 6, t, 0.1);
      scrubGain.gain.setTargetAtTime(offRoad ? 0 : Math.min(0.07, Math.max(0, lateral - 3) * 0.008 + spin * 0.05), t, 0.08);
      if (near && near.dist < 60) {
        // pitch rises as a car closes on you and falls as it pulls away
        otherOsc.frequency.setTargetAtTime((50 + near.v * 2.6) * (1 + Math.max(-0.12, Math.min(0.12, near.closing / 340))), t, 0.05);
        otherGain.gain.setTargetAtTime(0.11 / (1 + (near.dist * near.dist) / 60), t, 0.08);
      } else otherGain.gain.setTargetAtTime(0, t, 0.2);
      sub.frequency.setTargetAtTime(f / 4, t, 0.03);
      subGain.gain.setTargetAtTime(0.05 + throttle * 0.05, t, 0.08);
      wobble.frequency.setTargetAtTime(f / 6, t, 0.05);              // lumpy at idle, smooth when revved
      wobbleGain.gain.setTargetAtTime(Math.max(0, 0.02 - rpm * 0.000004), t, 0.1);
      intakeFilter.frequency.setTargetAtTime(500 + rpm * 0.22 + (boost ? 1800 : 0), t, 0.05);
      intakeGain.gain.setTargetAtTime(throttle * Math.min(0.07, rpm * 0.00001) + (boost ? 0.16 : 0), t, 0.06);   // nitro hisses
      rainGain.gain.setTargetAtTime(rain ? 0.035 : 0, t, 0.5);
      osc1.frequency.setTargetAtTime(f, t, 0.03);
      osc2.frequency.setTargetAtTime(f / 2, t, 0.03);
      osc3.frequency.setTargetAtTime(f * 1.503, t, 0.03);
      engFilter.frequency.setTargetAtTime(520 + rpm * 0.34 + throttle * 1900, t, 0.05);
      // on the rev limiter the engine cuts in and out
      limitT = limiter ? limitT + 1 : 0;
      const cut = limiter && limitT % 6 < 3 ? 0.35 : 1;
      engGain.gain.setTargetAtTime((0.03 + throttle * 0.04 + rpm * 0.000003) * cut * (recSrc ? 0.3 : 1), t, limiter ? 0.01 : 0.05);
      if (recSrc) {
        recSrc.playbackRate.setTargetAtTime((0.22 + rpm / 3700) * voice, t, 0.04);
        recFilter.frequency.setTargetAtTime(700 + rpm * 0.5 + throttle * 5000, t, 0.06);   // muffled off the throttle, open on it
        recGain.gain.setTargetAtTime((0.1 + throttle * 0.16 + rpm * 0.000012) * cut, t, limiter ? 0.01 : 0.05);
      }
      squealGain.gain.setTargetAtTime(offRoad ? 0 : Math.min(0.11, slip * 0.14), t, 0.06);
      squealFilter.frequency.setTargetAtTime(1500 + v * 14, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.16, v * v * 0.00004), t, 0.2);
      rumbleGain.gain.setTargetAtTime(offRoad ? Math.min(0.3, v * 0.02) : Math.min(0.05, v * 0.0012), t, 0.1);
    },
    // background music on or off; it is louder in the menu than while driving
    toggleMusic() { musicOn = !musicOn; return musicOn; },
    get music() { return musicOn; },
    // a police siren, rising and falling. volume 0 = silent, 1 = right behind you
    siren(volume) {
      if (!ctx) return;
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
    // a short tone: the start countdown and the finish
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
    // a crackle from the exhaust on a gear change or when lifting off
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
