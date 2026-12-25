import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNES, RACE_TUNES, createMusic, noteOf } from '../../src/audio/music.js';

test('every tune fills its bars and stays in a range that can be heard', () => {
  for (const [name, T] of Object.entries(TUNES)) {
    for (const part of ['bass', 'lead', 'kick', 'snare', 'hat']) assert.equal(T[part].length, 16, `${name} ${part}`);
    for (const chord of T.chords)
      for (const n of [...T.bass, ...T.lead]) {
        if (n === null) continue;
        const note = noteOf(T, chord, n);
        assert.ok(note - 24 >= 16 && note + 24 <= 108, `${name}: note ${note}`);
      }
  }
  assert.ok(RACE_TUNES.every((n) => TUNES[n]));
});

test('the tune changes at the end of a bar, and never falls behind', () => {
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const starts = [];
  const node = () => ({
    frequency: param(),
    detune: param(),
    gain: param(),
    connect: (o) => o,
    start: (t) => starts.push(t),
    stop() {},
  });
  const ctx = {
    currentTime: 0,
    createOscillator: node,
    createGain: node,
    createBiquadFilter: node,
    createBufferSource: node,
  };
  const m = createMusic(ctx, node(), null);
  m.set('ridge', 1);
  for (; ctx.currentTime < 5; ctx.currentTime += 0.25) m.run(ctx.currentTime + 0.6);
  assert.equal(m.playing, 'ridge');
  m.set('chase', 0.5);
  m.run(ctx.currentTime + 0.7);
  for (let i = 0; i < 12; i++) m.run((ctx.currentTime += 0.25) + 0.6);
  assert.equal(m.playing, 'chase');
  assert.ok(starts.length > 200 && Math.max(...starts) <= ctx.currentTime + 0.7);
});
