import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, kindOf, placings, backmost, CUP } from '../../src/online/kinds.js';

test('an unknown kind of race is a plain race', () => {
  for (const id of [undefined, null, '', 'nonsense', '__proto__', {}]) assert.equal(kindOf(id).id, 'race');
  for (const k of KINDS) assert.equal(kindOf(k.id), k);
});

test('races without a finish at the top are not offered on a hill climb', () => {
  for (const id of ['knockout', 'last', 'chase', 'cruise']) assert.equal(kindOf(id, true).id, 'race');
  for (const id of ['race', 'battle', 'cup', 'trial']) assert.equal(kindOf(id, true).id, id);
  assert.equal(CUP.length, 4);
});

test('places: finishers by time, then the cars put out, the latest first', () => {
  const none = { done: {}, ko: {}, best: {} };
  assert.deepEqual(placings('race', [1, 2, 3], { ...none, done: { 1: 90, 3: 80 } }), [3, 1]);
  assert.deepEqual(placings('knockout', [1, 2, 3, 4], { ...none, done: { 2: 100 }, ko: { 1: 72, 3: 42 } }), [2, 1, 3]);
  assert.deepEqual(placings('race', [1, 2], none), []);
});

test('a time trial goes by the best lap, and driving together has no places', () => {
  const R = { done: { 1: 200, 2: 190 }, ko: {}, best: { 1: 61, 2: 65 } };
  assert.deepEqual(placings('trial', [1, 2, 3], R), [1, 2]);
  assert.deepEqual(placings('cruise', [1, 2], R), []);
});

test('the car furthest back goes out first, or the one with the fewest lives', () => {
  const far = new Map([
    [1, { prog: 500, lives: 1 }],
    [2, { prog: 100, lives: 3 }],
    [3, { prog: 300, lives: 3 }],
  ]);
  assert.deepEqual(backmost([1, 2, 3], far), [2, 3, 1]);
  assert.deepEqual(backmost([1, 2, 3], far, true), [1, 2, 3]);
  assert.equal(backmost([1, 2, 9], far)[0], 9); // never heard of: last
});
