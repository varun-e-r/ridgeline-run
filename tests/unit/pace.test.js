import test from 'node:test';
import assert from 'node:assert/strict';
import { LAST, createPace, sharpness } from '../../src/graphics/pace.js';

const make = () => {
  const pace = createPace({ apply: () => pace.rest(), save() {} });
  return pace;
};
// runs for some seconds on a device that needs cost(level) seconds a picture and shows them every `beat`
const drive = (pace, seconds, beat, cost) => {
  for (let t = 0; t < seconds;) {
    const dt = Math.max(1, Math.ceil(cost(pace.level) / beat - 1e-6)) * beat;
    pace.tick(dt);
    t += dt;
  }
};

test('a phone held to 30 pictures a second keeps its full sharpness', () => {
  const pace = make();
  drive(pace, 60, 1 / 30, () => 0.01);
  assert.equal(pace.slow, true);
  assert.equal(pace.level, 0);
});

test('it goes back to 60 when the phone allows it again', () => {
  const pace = make();
  drive(pace, 60, 1 / 30, () => 0.01);
  drive(pace, 10, 1 / 60, () => 0.01);
  assert.equal(pace.slow, false);
  assert.equal(pace.level, 0);
});

test('a device that only needs a little help gets a little help', () => {
  const pace = make();
  drive(pace, 30, 1 / 60, (l) => 0.019 - l * 0.0015);
  assert.equal(pace.level, 2);
  assert.equal(pace.slow, false);
});

test('a really slow device goes all the way down', () => {
  const pace = make();
  drive(pace, 90, 1 / 60, () => 0.07);
  assert.equal(pace.level, LAST);
});

test('even one that takes a tenth of a second is helped', () => {
  const pace = make();
  drive(pace, 20, 1 / 60, () => 0.12);
  assert.ok(pace.level > 2);
});

test('phones are drawn sharper than before, computers as before, and tablets within reason', () => {
  const phone = { dots: 3, w: 844, h: 390, touch: true };
  assert.equal(sharpness(1, phone), 2);
  assert.ok(sharpness(2, phone) > 2.5);
  assert.equal(sharpness(2, { dots: 2, w: 1440, h: 900, touch: false }), 1.5);
  const tablet = { dots: 2, w: 1180, h: 820, touch: true };
  assert.ok(sharpness(1, tablet) <= 1.26 && sharpness(2, tablet) <= 1.6);
  assert.equal(sharpness(3, { ...phone, dots: 1 }), 1);
});
