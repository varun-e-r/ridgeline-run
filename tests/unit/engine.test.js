import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ENGINE_LOOPS, VOICES, revsAt, shares } from '../../src/audio/engine.js';

test('every car has an engine, and every engine recording exists', () => {
  assert.equal(VOICES.length, 6);
  for (const { set } of VOICES) {
    for (const name of set) {
      assert.ok(ENGINE_LOOPS[name] > 0.5, `${name} has a length`);
      assert.ok(existsSync(`public/assets/sounds/${name}.mp3`), `${name}.mp3 is there`);
    }
  }
});

test('at any revs only one or two neighbouring recordings are heard, with no dip in level', () => {
  for (const { set, k, base } of VOICES) {
    for (let rpm = 900; rpm <= 7200; rpm += 50) {
      const heard = shares(set, base + k * rpm).filter((g) => g > 0.001);
      const power = heard.reduce((sum, g) => sum + g * g, 0);
      assert.ok(heard.length === 1 || heard.length === 2);
      assert.ok(power > 0.99 && power < 1.2, `level ${power} at ${rpm}`);
    }
  }
});

test('a passing car changes gear instead of revving without end', () => {
  for (let v = 0; v <= 80; v++) {
    const revs = revsAt(v, 74);
    assert.ok(revs >= 1300 && revs <= 7200);
  }
  assert.ok(revsAt(19, 74) < revsAt(18, 74), 'the revs drop at the first gear change');
});
