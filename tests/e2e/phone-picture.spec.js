import { test, expect } from './helpers.js';

test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true });

test('a phone that finds Medium easy moves up to High, and a choice made by hand is kept', async ({ game }) => {
  const { page } = game;
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(pointer: coarse)' ? { ...real(q), matches: true } : real(q));
  });
  await game.open();
  const quality = () => page.evaluate(() => localStorage.getItem('ridgeline-run.quality'));
  const start = (set) =>
    page.evaluate((set) => {
      Object.assign(window.__game.pace, set);
      window.__game.startSession();
    }, set);
  expect(await quality()).toBe('1');
  expect(await page.evaluate(() => window.__game.renderer.getPixelRatio())).toBe(2);
  await start({ easy: 25 });
  expect(await quality()).toBe('2');
  await start({ level: 4 });
  expect(await quality()).toBe('1');
  await start({ easy: 25 });
  expect(await quality()).toBe('1');
});
