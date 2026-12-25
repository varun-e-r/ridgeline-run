import { test, expect } from './helpers.js';

test('a first visit offers the lesson, and it can be driven to the end', async ({ game }) => {
  test.setTimeout(90_000);
  const { page } = game;
  await game.open({ taught: null });
  await expect(page.locator('#hello')).toBeVisible();
  await page.click('#helloLearn');
  await expect(page.locator('#lessonText')).toContainText('drive off');
  const steps = await page.evaluate(async () => {
    const g = window.__game,
      seen = new Set();
    for (let i = 0; i < 500 && !g.menuOpen; i++) {
      const a = g.pilot(0.5, 16),
        fast = g.car.state.speed > 8;
      const does = [
        a,
        { ...a, steer: i % 8 < 4 ? 0.6 : -0.6 },
        { throttle: 0, brake: 1, steer: 0 },
        fast ? { ...a, steer: 0.6, handbrake: true } : a,
        { ...a, throttle: 1, boost: true },
        a,
      ];
      if (g.lesson.on) seen.add(g.lesson.step);
      g.step(10, does[g.lesson.step] ?? a);
      await new Promise((r) => setTimeout(r, 16));
    }
    return [...seen];
  });
  expect(steps).toEqual([0, 1, 2, 3, 4, 5]);
  await expect.poll(() => page.evaluate(() => window.__game.menuOpen)).toBe(true);
});

test('the lesson is not offered twice, and can be left', async ({ game }) => {
  const { page } = game;
  await game.open();
  await expect(page.locator('#hello')).toBeHidden();
  await page.evaluate(() => document.getElementById('lessonAgain').click());
  await expect(page.locator('#lesson')).toBeVisible();
  await page.click('#lessonSkip');
  await expect(page.locator('#lesson')).toBeHidden();
  await game.start(3);
  expect(await page.evaluate(() => window.__game.lesson.on)).toBe(false);
});

test('the brake line and the bend signs follow the setting', async ({ game }) => {
  const { page } = game;
  await game.open();
  await game.start(3);
  const drive = (help) =>
    page.evaluate(async (help) => {
      const g = window.__game;
      g.help = help;
      let sign = false,
        line = false;
      for (let i = 0; i < 60; i++) {
        g.step(20, g.pilot(0.9));
        await new Promise((r) => requestAnimationFrame(r));
        sign ||= document.getElementById('bendSign').classList.contains('show');
        line ||= g.driveLine.mesh.visible;
      }
      return { sign, line };
    }, help);
  expect(await drive(1)).toEqual({ sign: true, line: true });
  await drive(0);
  expect(await drive(0)).toEqual({ sign: false, line: false });
});
