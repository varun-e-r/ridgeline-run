import test from 'node:test';
import assert from 'node:assert/strict';
import { createBots, FIRST_BOT } from '../../src/online/bots.js';

// a round track, 1000 points two metres apart
const N = 1000,
  R = (N * 2) / (Math.PI * 2);
const a = (i) => (i / N) * Math.PI * 2;
const track = {
  N,
  spacing: 2,
  px: Float32Array.from({ length: N }, (_, i) => R * Math.cos(a(i))),
  pz: Float32Array.from({ length: N }, (_, i) => R * Math.sin(a(i))),
};
const info = {
  curv: new Float32Array(N).fill(1 / R),
  fx: Float32Array.from({ length: N }, (_, i) => -Math.sin(a(i))),
  fz: Float32Array.from({ length: N }, (_, i) => Math.cos(a(i))),
};
const make = (level, laps = 1) => {
  const bots = createBots({ track, info, slot: (k) => [10 + 7 * k, k % 2 ? 1.8 : -1.8] });
  const cars = [{ n: 1, car: 0 }, ...[0, 1, 2].map((k) => ({ n: FIRST_BOT + k, car: 0, bot: true }))];
  bots.begin({ cars, laps, level, handling: () => ({ grip: 11, vmax: 70 }), pull: () => ({ best: () => 6 }) });
  return bots;
};
const drive = (bots, seconds) => {
  for (let t = -1; t < seconds; t += 0.1)
    bots.run(
      t,
      bots.list.map((b) => ({ n: b.n, prog: b.prog, lat: b.lat, v: b.v })),
    );
};

test('only the computer drivers are driven; they wait for the lights, and then finish', () => {
  const bots = make(2);
  assert.equal(bots.list.length, 3);
  bots.run(-0.5);
  assert.ok(bots.list.every((b) => b.v === 0 && b.prog < 0));
  drive(bots, 120);
  for (const b of bots.list) {
    assert.ok(b.done > 30 && b.done < 110, `finished after ${b.done}`);
    assert.ok(b.best > 0 && Math.abs(b.lat) < 3.6);
  }
});

test('harder ones are quicker', () => {
  const [easy, hard] = [make(1), make(3)];
  drive(easy, 40);
  drive(hard, 40);
  assert.ok(hard.list[0].prog > easy.list[0].prog + 20);
});

test('what they send is a message a room accepts, and matches how they move', () => {
  const bots = make(2);
  drive(bots, 20);
  const b = bots.list[0],
    p = bots.packet(b, 7, 1000, 32);
  assert.equal(p.length, 12);
  assert.ok(p.every(Number.isFinite));
  assert.ok(Math.abs(Math.hypot(p[5], p[6]) - Math.hypot(b.v, b.rate)) < 0.1);
  assert.equal(p[11] >> 3, 4);
});

test('one that is still on the road is given a sensible time', () => {
  const bots = make(2, 2);
  drive(bots, 30);
  const r = bots.result(FIRST_BOT);
  assert.ok(r.time > 40 && r.time < 250 && r.best < r.time);
  bots.drop(FIRST_BOT);
  assert.equal(bots.result(FIRST_BOT), null);
});
