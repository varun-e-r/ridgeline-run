import { test, expect, FREE_DRIVE } from './helpers.js';

const SOLO_LAP = 2;

// one built route and one real one from each part of the scenery code
for (const [index, name] of [
  [0, 'Ridgeline'],
  [5, 'Neon Quarter'],
  [6, 'Kovalam'],
  [16, 'Ooty'],
  [19, 'New Delhi'],
]) {
  test(`the ${name} route loads and can be driven`, async ({ game }) => {
    await game.open({
      route: String(index),
      profile: JSON.stringify({ cars: [true], routes: Array(21).fill(true), credits: 0, v: 2 }),
    });
    await game.start(FREE_DRIVE);
    await expect(game.page.locator('#routeRow button.on, #routeRow button[aria-pressed="true"]').first()).toContainText(
      name,
    );
    await game.page.keyboard.down('KeyW');
    await expect.poll(game.speed, { timeout: 20_000 }).toBeGreaterThan(8);
  });
}

test('a driven lap leaves a ghost, and the map is drawn', async ({ game }) => {
  await game.open();
  await game.start(SOLO_LAP);
  const ghost = await game.page.evaluate(() => {
    const { ghost, car } = window.__game;
    ghost.begin();
    for (let i = 0; i < 6 * 60; i++) ghost.record();
    ghost.save();
    const saved = JSON.parse(localStorage.getItem(`ridgeline-run.ghost.v2.r0.car${car.index}`));
    return saved.length;
  });
  expect(ghost).toBe(60 * 5);
  const drawn = await game.page.evaluate(() => {
    const c = document.getElementById('map');
    return c
      .getContext('2d')
      .getImageData(0, 0, c.width, c.height)
      .data.some((v) => v > 0);
  });
  expect(drawn).toBe(true);
});

test('a race can be watched again as a replay', async ({ game }) => {
  await game.open();
  await game.start(FREE_DRIVE);
  await game.page.evaluate(() => {
    for (let i = 0; i < 400; i++) window.__game.replay.record();
    window.__game.replay.play();
  });
  await expect(game.page.locator('body')).toHaveClass(/replay/);
  await game.page.keyboard.press('Escape');
  await expect(game.page.locator('body')).not.toHaveClass(/replay/);
});

test('the menu can be switched to Hindi and stays that way', async ({ game }) => {
  await game.open();
  await game.page.evaluate(() => [...document.querySelectorAll('#langRow button')].at(-1).click());
  await expect(game.page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(game.page.locator('#menu')).toContainText('भाषा');
  await game.page.reload();
  await game.page.waitForFunction(() => window.__game?.career);
  await expect(game.page.locator('html')).toHaveAttribute('lang', 'hi');
});
