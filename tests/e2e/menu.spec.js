import { test, expect } from './helpers.js';

const all = JSON.stringify({ cars: Array(6).fill(true), routes: Array(21).fill(true), credits: 0, v: 2 });

for (const [name, width, height, touch] of [
  ['computer', 1280, 720, false],
  ['small laptop', 1366, 640, false],
  ['upright phone', 390, 844, true],
  ['small phone', 360, 640, true],
  ['phone on its side', 667, 375, true],
  ['tablet', 768, 1024, true],
]) {
  test(`every tab of the menu fits without scrolling on a ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      baseURL,
    });
    const page = await context.newPage();
    await page.addInitScript((profile) => localStorage.setItem('ridgeline-run.profile', profile), all);
    await page.goto('');
    await page.waitForFunction(() => window.__game?.career, null, { timeout: 60_000 });
    const tooBig = await page.evaluate(() => {
      const body = document.getElementById('menuBody'),
        found = [];
      for (const tab of document.querySelectorAll('#menuTabs button')) {
        tab.click();
        const groups = [...body.querySelectorAll(`[data-pane="${tab.dataset.tab}"] .segs button`)];
        for (const group of groups.length ? groups : [null]) {
          group?.click();
          const where = `${tab.dataset.tab} ${group?.dataset.open ?? ''}`;
          const start = document.getElementById('go').getBoundingClientRect();
          if (body.scrollWidth > body.clientWidth) found.push(`${where} runs off the side`);
          if (start.height === 0 || start.bottom > innerHeight) found.push(`${where} hides the start button`);
          // the list of goals is long, and may scroll
          if (group?.dataset.open !== 'goals' && body.scrollHeight > body.clientHeight + 1)
            found.push(`${where} scrolls`);
        }
      }
      // the choices that only show for races with friends
      document.querySelector('#menuTabs [data-tab="event"]').click();
      document.querySelector('[data-open="friends"]').click();
      for (const event of [12, 5]) {
        document.querySelector(`#modeRow [data-v="${event}"]`).click();
        if (body.scrollWidth > body.clientWidth) found.push(`event ${event} runs off the side`);
        if (body.scrollHeight > body.clientHeight + 1)
          found.push(`event ${event} scrolls by ${body.scrollHeight - body.clientHeight}`);
      }
      return found;
    });
    expect(tooBig).toEqual([]);
    await context.close();
  });
}

test('choosing an event, a car and a route from the tabs works', async ({ game }) => {
  const { page } = game;
  await game.open({ profile: all });
  await page.click('[data-tab="event"]');
  await page.click('[data-open="solo"]');
  await page.click('#modeRow [data-v="3"]');
  await expect(page.locator('#go')).toHaveText('Start free drive');
  await expect(page.locator('#raceOpts')).toBeHidden();
  await page.click('[data-tab="car"]');
  await page.click('#carRow [data-v="3"]');
  await expect(page.locator('[data-tab="car"] small')).toHaveText('Kestrel R');

  // a new route loads the page again, and comes back to the same tab and group
  await page.click('[data-tab="route"]');
  await page.click('[data-open="kerala"]');
  await page.click('#routeRow [data-v="6"]');
  await expect(page.locator('[data-tab="route"] small')).toHaveText('Kovalam Coast', { timeout: 60_000 });
  await expect(page.locator('#routeRow [data-v="6"]')).toBeVisible();
  await expect(page.locator('#mapCredit')).toBeVisible();

  await page.click('#go');
  await page.keyboard.press('Escape');
  await expect(page.locator('#go')).toHaveText('Resume');
  await expect(page.locator('#go2')).toBeVisible();
});

test('an invite link opens the online room choices', async ({ game }) => {
  const { page } = game;
  await game.open();
  await page.goto('?room=ABCDE');
  await page.waitForFunction(() => window.__game?.career);
  await expect(page.locator('#onCode')).toBeVisible();
  await expect(page.locator('#onCode')).toHaveValue('ABCDE');
  await expect(page.locator('#onJoin')).toBeVisible();
});

test('while the game is being made, a new player can take any car and upgrade', async ({ game }) => {
  const { page } = game;
  await game.open();
  await page.click('[data-tab="car"]');
  await expect(page.locator('#carRow')).not.toContainText('Locked');
  await page.click('#carRow [data-v="5"]');
  await expect(page.locator('[data-tab="car"] small')).toHaveText('Bastion');
  await page.click('[data-open="upgrades"]');
  await page.click('#upRow button >> nth=0');
  await expect(page.locator('#upRow button >> nth=0').locator('i.in')).toHaveCount(1);
  await expect(page.locator('#credits')).toHaveText('999999 credits');
});
