import { test, expect } from './helpers.js';

const film = (page) => page.evaluate(() => window.__game.cinema.on);

test('a race opens on the grid and ends on the podium', async ({ game }) => {
  test.setTimeout(90_000);
  const { page } = game;
  await game.open();
  await game.start(0);
  expect(await film(page)).toBe(true);
  await expect(page.locator('#filmText')).toHaveText('4 cars on the grid');
  const clock = () => page.evaluate(() => window.__game.race.clock);
  const before = await clock();
  await page.waitForTimeout(400);
  expect(await clock(), 'the race waits').toBe(before);
  await page.keyboard.press('Enter');
  expect(await film(page)).toBe(false);
  await expect.poll(clock).toBeGreaterThan(before);

  await page.evaluate(async () => {
    const g = window.__game;
    for (let i = 0; i < 1500 && g.race.state !== 'finished'; i++) {
      g.step(20, g.pilot(0.95));
      if (i % 40 === 0) await new Promise((r) => setTimeout(r));
    }
  });
  await expect.poll(() => film(page), { timeout: 15_000 }).toBe(true);
  expect(await page.evaluate(() => window.__game.cinema.stage.visible)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#results')).toBeVisible();
  const after = await page.evaluate(() => {
    const g = window.__game,
      c = g.car.state,
      p = g.car.mesh.position;
    return { stage: g.cinema.stage.visible, away: Math.hypot(p.x - c.x, p.z - c.z) };
  });
  expect(after.stage).toBe(false);
  expect(after.away, 'the car is back where it was').toBeLessThan(3);

  // the same race again goes straight to the lights
  await page.evaluate(() => window.__game.startSession());
  expect(await film(page)).toBe(false);
});

test('opening the menu ends the film', async ({ game }) => {
  const { page } = game;
  await game.open();
  await game.start(0);
  await page.evaluate(() => window.__game.setMenu(true));
  expect(await film(page)).toBe(false);
  expect(await page.evaluate(() => document.body.classList.contains('cinema'))).toBe(false);
});

test('the music follows what is going on, and can be turned off', async ({ game }) => {
  const { page } = game;
  await game.open();
  const tune = () => page.evaluate(() => window.__game.audio.mood.tune);
  await game.start(3);
  await expect.poll(tune).toBe('cruise');
  await page.evaluate(() => {
    window.__game.mode = 0;
    window.__game.startSession();
  });
  await expect.poll(tune).not.toBe('cruise');
  await page.evaluate(() => document.querySelector('#musicRow [data-v="0"]').click());
  expect(await page.evaluate(() => [window.__game.audio.music, localStorage.getItem('ridgeline-run.music')])).toEqual([
    0,
    '0',
  ]);
});
