import { test, expect, FREE_DRIVE } from './helpers.js';

test('code from outside the game is refused', async ({ game }) => {
  await game.open();
  const result = await game.page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.__injected = true';
    document.head.append(script);
    const reached = await fetch('https://example.com/').then(
      () => true,
      () => false,
    );
    return { ran: Boolean(window.__injected), reached };
  });
  expect(result).toEqual({ ran: false, reached: false });
});

test('a clear message appears if the device takes the graphics away', async ({ game }) => {
  await game.open();
  await game.start(FREE_DRIVE);
  await game.page.evaluate(() =>
    document.getElementById('world').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
  );
  await expect(game.page.locator('#noStart')).toBeVisible();
  await expect(game.page.locator('#noStartTitle')).toHaveText('The graphics stopped');
  await game.page.click('#noStartAgain');
  await expect(game.page.locator('#noStart')).toBeHidden();
});

for (const [name, width, height] of [
  ['small phone on its side', 667, 375],
  ['upright phone', 390, 844],
  ['tablet', 1024, 768],
]) {
  test(`everything fits and can be tapped on a ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, baseURL });
    const page = await context.newPage();
    await page.goto('');
    await page.waitForFunction(() => window.__game?.career, null, { timeout: 60_000 });
    const headings = await page.evaluate(() =>
      [...document.querySelectorAll('#menu summary')]
        .filter((e) => e.checkVisibility())
        .map((e) => e.getBoundingClientRect().height),
    );
    expect(Math.min(...headings)).toBeGreaterThanOrEqual(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.evaluate(() => {
      window.__game.mode = 3;
      window.__game.setMenu(true);
      window.__game.startSession();
    });
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((e) => e.checkVisibility())
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight;
        })
        .map((e) => e.id),
    );
    expect(outside).toEqual([]);
    await context.close();
  });
}
