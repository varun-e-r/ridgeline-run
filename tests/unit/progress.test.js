import test from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map();
globalThis.localStorage = {
  getItem: (k) => kept.get(k) ?? null,
  setItem: (k, v) => kept.set(k, String(v)),
  removeItem: (k) => kept.delete(k),
};
const { FREE_PLAY, MOST_CREDITS, loadProfile, storeProfile } = await import('../../src/gameplay/progress.js');

test('free play opens everything and leaves the real progress alone', { skip: !FREE_PLAY }, () => {
  const real = JSON.stringify({ credits: 120, cars: [true, false, true], routes: [true], v: 2, step: 4 });
  kept.set('ridgeline-run.profile', real);
  const p = loadProfile();
  assert.equal(p.credits, MOST_CREDITS);
  assert.ok(p.cars.every(Boolean) && p.routes.every(Boolean));
  assert.equal(p.step, 4, 'the career goes on from where it was');

  p.credits -= 5000;
  p.step = 5;
  storeProfile(p);
  assert.equal(p.credits, MOST_CREDITS, 'credits do not run out');
  assert.equal(loadProfile().step, 5);
  assert.equal(kept.get('ridgeline-run.profile'), real);
});
