import { test, expect } from './helpers.js';

// Starts a race for two on one screen, and drives both cars until it is over or the time is up.
async function duel(game, kind, seconds, hit = 0) {
  const { page } = game;
  await page.click('[data-tab="event"]');
  await page.click('[data-open="friends"]');
  await page.click('#modeRow [data-v="12"]');
  await page.click(`#kindRow [data-v="${kind}"]`);
  await page.click('#go');
  return page.evaluate(
    ([seconds, hit]) => {
      const g = window.__game;
      for (let t = 0; t < 60 * seconds && !g.duel.over; t++) {
        Object.assign(g.input2, g.pilot(0.7, 1e9, g.car2));
        g.step(1, g.pilot(0.4, 20));
        if (hit && t > 300 && t % 300 === 0) {
          g.battle.debug.me.b.safe = 0;
          g.battle.debug.strike(g.battle.debug.me, 'shock', g.split.two);
        }
      }
      return { over: g.duel.over, points: g.duel.p.map((q) => q.points), out: g.duel.p.map((q) => q.out) };
    },
    [seconds, hit],
  );
}

test('two players: a knockout is won with three points', async ({ game }) => {
  await game.open();
  expect(await duel(game, 'knockout', 120)).toMatchObject({ over: true, points: [0, 3] });
  await expect(game.page.locator('#resTitle')).toHaveText('Player 2 wins!', { timeout: 20_000 });
});

test('two players: four hits and a car is out', async ({ game }) => {
  await game.open();
  expect(await duel(game, 'last', 60, 1)).toMatchObject({ over: true, out: [true, false] });
  await expect(game.page.locator('#resTitle')).toHaveText('Player 2 wins!', { timeout: 20_000 });
});

test('two players: a runner who stays away gets free, and then they swap', async ({ game }) => {
  const { page } = game;
  await game.open();
  expect(await duel(game, 'chase', 140)).toMatchObject({ over: true });
  await expect(page.locator('#resTitle')).toHaveText('Player 2 wins!', { timeout: 20_000 });
  const police = await page.evaluate(() => window.__game.duel.pol);
  await page.click('#resAgain');
  expect(await page.evaluate(() => window.__game.duel.pol)).toBe(1 - police);
});

test('every kind of race is offered for two players and online', async ({ game }) => {
  const { page } = game;
  await game.open();
  await page.click('[data-open="friends"]');
  for (const event of [5, 12]) {
    await page.click(`#modeRow [data-v="${event}"]`);
    await expect(page.locator('#kindRow button:visible')).toHaveCount(8);
  }
  await page.click('#kindRow [data-v="cruise"]');
  await expect(page.locator('#lapsRow')).toBeHidden();
  await page.click('#kindRow [data-v="battle"]');
  await expect(page.locator('#lapsRow')).toBeVisible();
});
