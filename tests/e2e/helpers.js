import { test as base, expect } from '@playwright/test';

// Opens the game and fails the test if the page reports any error.
export const test = base.extend({
  game: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    await use({
      page,
      // saved: values to put in the browser's storage before the game starts
      async open(saved = {}) {
        await page.addInitScript(
          (s) => {
            for (const [k, v] of Object.entries(s)) v !== null && localStorage.setItem(`ridgeline-run.${k}`, v);
          },
          { taught: '1', ...saved },
        );
        await page.goto('');
        await page.waitForFunction(() => window.__game?.career, null, { timeout: 60_000 });
      },
      async start(mode) {
        await page.evaluate((m) => {
          window.__game.mode = m;
          window.__game.setMenu(true);
        }, mode);
        await page.click('#go');
        await expect.poll(() => page.evaluate(() => window.__game.menuOpen)).toBe(false);
      },
      speed: () => page.evaluate(() => window.__game.car.state.speed),
    });
    expect(errors, 'the page reported no errors').toEqual([]);
  },
});

export { expect };
export const FREE_DRIVE = 3;
