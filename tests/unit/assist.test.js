import test from 'node:test';
import assert from 'node:assert/strict';
import { bendsOf, helped, nextCall, safeSpeeds } from '../../src/gameplay/assist.js';
import { tiltSteer } from '../../src/ui/tilt.js';

// a loop of 1000 points, 2 m apart: a tight right-hander across the start of the list, and an easy left
const curv = new Float32Array(1000);
for (let i = -10; i < 10; i++) curv[(i + 1000) % 1000] = 1 / 25;
for (let i = 500; i < 560; i++) curv[i] = -1 / 120;
const bends = bendsOf(curv, 2);

test('bends are found once each, with the right side and name', () => {
  assert.deepEqual(
    bends.map((b) => [b.from, b.right, b.call]).sort((a, b) => a[0] - b[0]),
    [
      [500, false, 'easy'],
      [990, true, 'sharp'],
    ],
  );
});

test('a bend is called in time, and only if you are too fast for it', () => {
  assert.equal(nextCall(bends, 1000, 2, 950, 30, 10).bend.call, 'sharp');
  assert.equal(nextCall(bends, 1000, 2, 950, 30, 10).dist, 80);
  assert.equal(nextCall(bends, 1000, 2, 950, 10, 10), null);
  assert.equal(nextCall(bends, 1000, 2, 700, 30, 10), null, 'too far off');
});

test('the safe speed falls on the way to a bend and leaves room to brake', () => {
  const v = safeSpeeds(curv, 2, 900, 95, 10, 8);
  assert.ok(Math.abs(v[92] - Math.sqrt(250)) < 0.1);
  for (let k = 1; k <= 90; k++) assert.ok(v[k] <= v[k - 1] + 1e-3 && v[k - 1] ** 2 - v[k] ** 2 <= 32.1);
});

test('the help brakes only when too fast and never fights a slide', () => {
  const inp = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true };
  const fast = helped(inp, { speed: 30, safe: 20, aim: 0.5 });
  assert.ok(fast.brake > 0.5 && fast.throttle === 0 && !fast.boost && fast.steer > 0);
  assert.equal(helped(inp, { speed: 18, safe: 20, aim: 0 }).throttle, 1);
  assert.equal(helped({ ...inp, handbrake: true }, { speed: 30, safe: 20, aim: 1 }).steer, 0);
});

test('tilting steers the right way however the phone is held', () => {
  assert.ok(Math.abs(tiltSteer(60, 0, 0)) < 0.01);
  assert.equal(tiltSteer(0, 40, 0), 1, 'right edge down steers right');
  // on its side, the top of the phone to the left (90) or to the right (270), leaning back 45 degrees
  assert.ok(Math.abs(tiltSteer(0, -45, 90)) < 0.01);
  assert.ok(tiltSteer(15, -45, 90) * tiltSteer(-15, -45, 90) < 0);
  assert.ok(tiltSteer(15, -45, 90) * tiltSteer(15, 45, 270) < 0);
  // top of the phone to the left: raising the top (beta up) lifts the left side, so the right side drops
  assert.ok(tiltSteer(15, -45, 90) > 0);
});
