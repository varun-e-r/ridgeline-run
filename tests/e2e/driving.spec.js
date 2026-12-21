import { test, expect, FREE_DRIVE } from './helpers.js';

test('the car drives, brakes and stops in the menu', async ({ game }) => {
  await game.open();
  await game.start(FREE_DRIVE);
  await game.page.keyboard.down('KeyW');
  await expect.poll(game.speed, { timeout: 20_000 }).toBeGreaterThan(12);
  await game.page.keyboard.up('KeyW');
  await game.page.keyboard.down('KeyS');
  await expect.poll(game.speed, { timeout: 20_000 }).toBeLessThan(4);
  await game.page.keyboard.up('KeyS');
  await game.page.keyboard.press('Escape');
  await expect.poll(() => game.page.evaluate(() => window.__game.menuOpen)).toBe(true);
});

test('the pit box repairs a damaged car', async ({ game }) => {
  await game.open();
  await game.start(FREE_DRIVE);
  await game.page.evaluate(() => {
    const { car, track, world, PIT } = window.__game;
    const { fx, fz } = world.info;
    const i = PIT.idx;
    car.damage = 0.6;
    car.fuel = 0.4;
    const s = car.state;
    s.x = track.px[i] - fz[i] * PIT.lat;
    s.z = track.pz[i] + fx[i] * PIT.lat;
    s.vx = s.vz = 0;
  });
  await expect.poll(() => game.page.evaluate(() => window.__game.car.damage), { timeout: 30_000 }).toBe(0);
  expect(await game.page.evaluate(() => window.__game.car.fuel)).toBeGreaterThan(0.98);
});

test('every car plays its own real engine, and none is heard in the menu', async ({ game }) => {
  await game.open();
  await game.start(FREE_DRIVE);
  const families = [/chev|stang|dyno/, /chev|stang|dyno/, /boxer|frs/, /boxer|frs/, /chev|stang|dyno/, /truck/];
  for (const [index, family] of families.entries()) {
    await game.page.evaluate((i) => window.__game.car.setCar(i), index);
    await expect
      .poll(
        () =>
          game.page.evaluate(() => {
            const layers = window.__game.audio.debug.engine?.layers ?? [];
            return layers
              .filter((l) => l.gain > 0.05)
              .map((l) => l.name)
              .join(' ');
          }),
        { timeout: 30_000 },
      )
      .toMatch(family);
  }
  await game.page.keyboard.press('Escape');
  await expect.poll(() => game.page.evaluate(() => window.__game.audio.debug.master.gain.value)).toBeLessThan(0.01);
});
