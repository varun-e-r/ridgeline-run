import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { packChallenge, toDigits, unpackChallenge } from '../../src/gameplay/challenge.js';

// a ghost: x, y, z, heading and road index, ten times a second
function lap(samples) {
  const data = [];
  for (let i = 0; i < samples; i++) {
    const a = i * 0.01;
    data.push(300 * Math.cos(a), 2 * Math.sin(a * 3), 300 * Math.sin(a), -a, i);
  }
  return data;
}

test('a lap survives being packed into a link and opened again', async () => {
  const sent = { route: 6, car: 1, name: 'Kaveri', time: 61.25, data: lap(600) };
  const got = await unpackChallenge(await packChallenge(sent));
  assert.equal(got.route, 6);
  assert.equal(got.car, 1);
  assert.equal(got.name, 'Kaveri');
  assert.ok(Math.abs(got.time - 61.25) < 0.01);
  assert.ok(Math.abs(got.data[0] - sent.data[0]) < 0.3);
  assert.ok(got.data.every(Number.isFinite));
});

test('the QR form of a link opens the same challenge', async () => {
  const code = await packChallenge({ route: 0, car: 0, name: 'A', time: 50, data: lap(400) });
  const digits = toDigits(code);
  assert.match(digits, /^n\d+$/i);
  assert.equal((await unpackChallenge(digits))?.time, (await unpackChallenge(code)).time);
});

test('a damaged link is refused, not opened', async () => {
  for (const bad of ['', 'rubbish', 'n123', '%%%']) assert.equal((await unpackChallenge(bad)) ?? null, null);
});

test('a small link that unpacks into a huge one is refused quickly', async () => {
  const bomb = 'z' + deflateRawSync(Buffer.alloc(100e6)).toString('base64url');
  const before = Date.now();
  assert.equal(await unpackChallenge(bomb), null);
  assert.ok(Date.now() - before < 2000);
});
