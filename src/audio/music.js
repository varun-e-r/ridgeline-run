// The music. Every note is played by the computer as the game runs, from the tunes written down here, so
// it can follow the race: more instruments join in as the race heats up, and the last lap plays faster.
//
// A tune: bpm; root (a note number, 57 = A); chords, one per bar, each a list of steps above the root;
// bass and lead: 16 places in a bar, each a chord note (0, 1, 2 …, 3 is the first one an octave up) or null;
// kick, snare, hat: 16 letters, x = play.
const _ = null;
export const TUNES = {
  menu: {
    bpm: 86,
    root: 57,
    chords: [
      [0, 3, 7],
      [-4, 0, 3],
      [3, 7, 10],
      [-2, 2, 5],
    ],
    bass: [0, _, _, _, _, _, _, _, 0, _, _, _, _, _, 2, _],
    lead: [0, _, 1, _, 2, _, 3, _, 4, _, 3, _, 2, _, 1, _],
    kick: '................',
    snare: '................',
    hat: '................',
  },
  cruise: {
    bpm: 102,
    root: 52,
    chords: [
      [0, 4, 7],
      [-3, 0, 4],
      [5, 9, 12],
      [-5, -1, 2],
    ],
    bass: [0, _, _, 0, _, _, 0, _, _, _, 2, _, 0, _, _, _],
    lead: [_, _, 2, _, 3, _, _, 4, _, _, 3, _, 2, _, _, _],
    kick: 'x.......x.......',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
  },
  ridge: {
    bpm: 128,
    root: 57,
    chords: [
      [0, 3, 7],
      [0, 3, 7],
      [-4, 0, 3],
      [-2, 2, 5],
    ],
    bass: [0, _, 0, 0, _, 0, 0, _, 0, _, 0, 0, _, 0, 2, _],
    lead: [3, _, _, 2, _, _, 4, _, _, 3, _, _, 2, _, 1, _],
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
  },
  switchback: {
    bpm: 136,
    root: 50,
    chords: [
      [0, 3, 7],
      [5, 8, 12],
      [-2, 2, 5],
      [3, 7, 10],
    ],
    bass: [0, _, _, 0, _, _, 0, _, 0, _, _, 0, _, 2, _, 1],
    lead: [2, _, 3, _, _, 4, _, 3, _, _, 2, _, 3, _, _, _],
    kick: 'x.....x...x.....',
    snare: '....x.......x..x',
    hat: 'x.x.x.x.x.x.x.x.',
  },
  harbour: {
    bpm: 120,
    root: 55,
    chords: [
      [0, 3, 7, 10],
      [-7, -3, 0, 3],
      [-4, 0, 3, 7],
      [-2, 2, 5, 9],
    ],
    bass: [0, _, _, 0, _, 3, _, _, 0, _, _, 2, _, _, 3, _],
    lead: [_, _, 3, _, _, _, 2, 3, _, _, 1, _, _, 2, _, _],
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..xx..x...xx..x.',
  },
  chase: {
    bpm: 148,
    root: 48,
    chords: [
      [0, 3, 7],
      [0, 3, 7],
      [1, 5, 8],
      [-1, 2, 5],
    ],
    bass: [0, 0, _, 0, 0, _, 0, 0, _, 0, 0, _, 0, 0, 1, 0],
    lead: [3, _, _, _, 3, _, _, _, 4, _, _, _, 3, _, 2, _],
    kick: 'x...x...x...x...',
    snare: '....x..x....x.x.',
    hat: 'x.x.x.x.x.x.x.x.',
  },
};
export const RACE_TUNES = ['ridge', 'switchback', 'harbour'];

// The note number of chord step n (3 = the first note again, an octave higher).
export const noteOf = (tune, chord, n) => tune.root + chord[n % chord.length] + 12 * Math.floor(n / chord.length);
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export function createMusic(ctx, out, noise) {
  let next = 0, // when the next sixteenth is played
    step = 0,
    bar = 0,
    now = TUNES.menu,
    want = 'menu',
    playing = 'menu',
    heat = 0;

  function tone(type, freq, at, len, vol, cutoff, attack = 0.005, detune = 0) {
    const o = ctx.createOscillator(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.45), at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(f).connect(g).connect(out);
    o.start(at);
    o.stop(at + len + 0.02);
  }
  function kick(at, vol) {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(46, at + 0.11);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.26);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + 0.28);
  }
  function hiss(at, len, vol, freq, kind = 'highpass') {
    const s = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    s.buffer = noise;
    f.type = kind;
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 1.5, len + 0.02);
  }
  function play(at, beat) {
    const T = now,
      chord = T.chords[bar % T.chords.length],
      long = beat * 16;
    if (step === 0) {
      for (const n of chord) {
        tone('sawtooth', hz(T.root + n), at, long * 1.04, 0.036, 900, 0.25, -6);
        tone('sawtooth', hz(T.root + n), at, long * 1.04, 0.036, 900, 0.25, 7);
      }
      if (bar % 8 === 0 && T.kick.includes('x')) hiss(at, 1.4, 0.1, 5000);
    }
    const b = T.bass[step];
    if (b !== null) tone('sawtooth', hz(noteOf(T, chord, b) - 24), at, beat * 1.9, 0.17, 520);
    // the tune itself waits until things get going, and rests every other phrase until they are hot
    const l = T.lead[step];
    if (l !== null && (heat > 0.75 || (heat > 0.2 && bar % 8 > 3) || T === TUNES.menu)) {
      tone('square', hz(noteOf(T, chord, l) + 12), at, beat * 2.6, 0.045, 2600);
      if (heat > 0.75) tone('sawtooth', hz(noteOf(T, chord, l) + 24), at, beat * 1.6, 0.022, 4200);
    }
    if (T.kick[step] === 'x') kick(at, 0.42);
    if (T.snare[step] === 'x' && heat > 0.1) {
      hiss(at, 0.16, 0.2, 1500);
      tone('triangle', 190, at, 0.1, 0.12, 900);
    }
    if (T.hat[step] === 'x' || (heat > 0.75 && step % 2 === 1)) hiss(at, 0.045, step % 4 === 2 ? 0.075 : 0.045, 8000);
    if (heat > 0.6 && bar % 4 === 3 && step >= 12) hiss(at, 0.09, 0.08 + 0.03 * (step - 12), 1800); // a roll into the next phrase
  }
  return {
    get playing() {
      return playing;
    },
    // name: which tune. h: 0 calm .. 1 flat out.
    set(name, h) {
      want = TUNES[name] ? name : 'menu';
      heat = h;
    },
    // queues everything up to `until` seconds on the sound clock
    run(until) {
      if (next < ctx.currentTime) next = ctx.currentTime + 0.08;
      while (next < until) {
        if (step === 0 && want !== playing) {
          playing = want;
          now = TUNES[want];
          bar = 0;
        }
        const beat = 60 / (now.bpm * (heat >= 1 ? 1.06 : 1)) / 4;
        play(next, beat);
        next += beat;
        step = (step + 1) % 16;
        if (!step) bar++;
      }
    },
  };
}
