import { test, expect } from './helpers.js';

const sizes = [
  [667, 375],
  [844, 390],
  [568, 320],
  [1024, 768],
];
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true });

test('the phone controls do not cover each other on any size of screen', async ({ game }) => {
  const { page } = game;
  await game.open({ manual: '1' });
  await page.evaluate(() => {
    document.body.classList.add('touch', 'manual', 'battle');
    window.__game.startSession();
    window.__game.setMenu(false);
    document.body.classList.add('battle', 'manual');
  });
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const wrong = await page.evaluate(() => {
      const all = [...document.querySelectorAll('#touch button, #bendSign, #map, #dial, #racePos')].filter((e) =>
        e.checkVisibility(),
      );
      const box = all.map((e) => [e.id || e.ariaLabel, e.getBoundingClientRect()]);
      return box.flatMap(([a, r], i) => [
        ...(r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight ? [`${a} is outside`] : []),
        ...box
          .slice(i + 1)
          .filter(([, q]) => r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom)
          .map(([b]) => `${a} covers ${b}`),
      ]);
    });
    expect(wrong, `${width} x ${height}`).toEqual([]);
  }
});

test('two thumbs drive the car, and one can slide across the steering pad', async ({ game }) => {
  const { page } = game;
  await game.open();
  await page.evaluate(() => document.body.classList.add('touch'));
  await game.start(3);
  // finger: which one. at: the button it is over, and how far below it
  const finger = (type, finger, at, below = 0) =>
    page.evaluate(
      ([type, pointerId, at, below]) => {
        const e = document.querySelector(at),
          r = e.getBoundingClientRect();
        const init = {
          pointerId,
          bubbles: true,
          cancelable: true,
          clientX: r.x + r.width / 2,
          clientY: r.y + r.height / 2 + below,
        };
        e.dispatchEvent(new PointerEvent(type, init));
        return [...document.querySelectorAll('#touch .down')].map((b) => b.ariaLabel).sort();
      },
      [type, finger, at, below],
    );
  expect(await finger('pointerdown', 1, '#touch .gas')).toEqual(['Accelerate']);
  await expect.poll(game.speed, { timeout: 20_000 }).toBeGreaterThan(3);
  expect(await finger('pointerdown', 2, '#touch .left')).toEqual(['Accelerate', 'Steer left']);
  const steer = () => page.evaluate(() => window.__game.touch.steer);
  expect(await steer()).toBeLessThan(-0.3);
  expect(await steer()).toBeGreaterThan(-1); // half way out is not full lock
  expect(await finger('pointermove', 2, '#touch .right')).toEqual(['Accelerate', 'Steer right']);
  expect(await finger('pointermove', 2, '#touch .right', 90)).toEqual(['Accelerate', 'Steer right']); // drifted off
  expect(await finger('pointerup', 2, '#touch .right')).toEqual(['Accelerate']);
  expect(await steer()).toBe(0);
  expect(await finger('pointermove', 1, '#touch .brake')).toEqual(['Brake']);
  await expect.poll(game.speed, { timeout: 20_000 }).toBeLessThan(1);
  // opening the menu lets go of everything
  expect(await finger('pointerdown', 3, '#touch .pause')).not.toContain('Brake');
  expect(await page.evaluate(() => window.__game.menuOpen)).toBe(true);
});
