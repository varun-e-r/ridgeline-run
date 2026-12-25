import { test, expect } from './helpers.js';

// The room code runs for real here, with a stand-in for the service that introduces the browsers to each other.
test('one player and five computer drivers race online, and the player can watch the rest', async ({ game }) => {
  test.setTimeout(120_000);
  const { page } = game;
  await page.route('**/bundler-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export class Peer { constructor(id) { this.on = (e, f) => { if (e === 'open') setTimeout(() => f(id), 20); return this; }; } destroy() {} reconnect() {} }
        export default Peer;`,
    }),
  );
  await game.open();
  await page.click('[data-tab="event"]');
  await page.click('[data-open="friends"]');
  await page.click('#modeRow [data-v="5"]');
  await page.click('#onCreate');
  await page.waitForFunction(() => window.__game.online.room, null, { timeout: 10_000 });
  await page.click('#onBots [data-v="3"]');
  await expect(page.locator('#onList .bots b')).toHaveText('5 computer drivers');
  await page.evaluate(() => window.__game.online.press());
  await page.waitForFunction(() => window.__game.race.state === 'racing', null, { timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => Math.min(...window.__game.race.rivals.map((r) => r.v))))
    .toBeGreaterThan(5);
  const seen = await page.evaluate(() => window.__game.race.rivals.map((r) => [r.bot, r.stale, Math.abs(r.lat) < 4]));
  expect(seen).toEqual(Array(5).fill([true, false, true]));
});
