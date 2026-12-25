import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAY,
  BLANK_COL,
  BLOCK_STYLES,
  HOUSE_STYLES,
  PALACE_STYLES,
  SIDE_STYLES,
  bayAt,
} from '../../src/world/facades.js';

const styles = [...new Set([...HOUSE_STYLES, ...BLOCK_STYLES, ...PALACE_STYLES, ...SIDE_STYLES])];

test('every bay of every wall is something that can be drawn', () => {
  const known = Object.values(BAY);
  for (const s of styles)
    for (let r = 0; r < 12; r++)
      for (let c = 0; c < 80; c++) assert.ok(known.includes(bayAt(s, c, r)), `${s} ${c} ${r}`);
});

test('there is a door, not a balcony, at street level', () => {
  for (const s of styles) for (let c = 0; c < 64; c++) assert.notEqual(bayAt(s, c, 0), BAY.balcony);
});

test('a wall too short for a window stays plain', () => {
  for (const s of styles) for (let r = 0; r < 8; r++) assert.equal(bayAt(s, BLANK_COL, r), BAY.blank);
});
