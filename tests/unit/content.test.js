import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { EVENTS } from '../../src/gameplay/career.js';
import { CAR_PRICE, ROUTE_PRICE, ROUNDS } from '../../src/gameplay/progress.js';
import { ROUTES } from '../../src/track/track.js';

test('every route has a price, and every real route has its map file', () => {
  assert.equal(ROUTE_PRICE.length, ROUTES.length);
  for (const route of ROUTES.filter((r) => r.real)) {
    const map = JSON.parse(readFileSync(`public/assets/routes/${route.real}.json`, 'utf8'));
    assert.ok(map.pts.length > 100, `${route.name} has a road`);
    assert.ok(map.source, `${route.name} says where its map came from`);
  }
});

test('career events and championship rounds use routes and cars that exist', () => {
  for (const event of [...EVENTS, ...ROUNDS]) assert.ok(ROUTES[event.route], event.name);
  assert.equal(CAR_PRICE.length, 6);
});

test('every sound file is credited', () => {
  const credits = readFileSync('public/assets/CREDITS.md', 'utf8');
  for (const file of readdirSync('public/assets/sounds')) {
    const name = file.replace('.mp3', '');
    const family = name.replace(/_\d+$/, '_*');
    assert.ok(credits.includes(`\`${name}\``) || credits.includes(`\`${family}\``), `${file} is in CREDITS.md`);
  }
});

test('the app icons named in the manifest exist', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  for (const icon of manifest.icons) assert.ok(existsSync(`public/${icon.src}`));
});
