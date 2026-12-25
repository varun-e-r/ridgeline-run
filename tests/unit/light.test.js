import test from 'node:test';
import assert from 'node:assert/strict';
import { lightAt } from '../../src/world/light.js';

test('it only gets darker from day to night', () => {
  let was = lightAt(0);
  for (let t = 0.02; t <= 2.001; t += 0.02) {
    const now = lightAt(t);
    assert.ok(now.sky <= was.sky && now.env <= was.env && now.dark >= was.dark, `at ${t}`);
    was = now;
  }
});

test('the light never jumps, not even when the moon takes over from the sun', () => {
  for (let t = 0; t < 2; t += 0.01) {
    const a = lightAt(t),
      b = lightAt(t + 0.01);
    assert.ok(Math.abs(a.sun - b.sun) < 0.12, `sun at ${t}`);
    if (a.moon !== b.moon) assert.ok(a.sun < 0.1 && b.sun < 0.05);
  }
});

test('evening is a sunset: low, warm sun, and neither day nor night', () => {
  const e = lightAt(1);
  assert.ok(e.height > 0.05 && e.height < 0.3);
  assert.ok(e.colour[0] > e.colour[2] * 2);
  assert.ok(e.sky < 0.5 && e.sky > lightAt(2).sky * 4 && e.dusk === 1);
});

test('odd values are kept in range', () => {
  assert.deepEqual(lightAt(-1), lightAt(0));
  assert.deepEqual(lightAt(5), lightAt(2));
});
