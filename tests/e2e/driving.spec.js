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

for (const [name, route] of [
  ['Frostpass, which starts on a hill', 4],
  ['Lakeside, which has a railway crossing', 1],
]) {
  test(`every wheel stands on the road on ${name}`, async ({ game }) => {
    await game.open({ route: String(route) });
    const off = await game.page.evaluate(() => {
      const { car, track } = window.__game,
        at = car.mesh.position.clone(),
        found = [];
      const check = (where) => {
        car.present(1);
        car.mesh.updateMatrixWorld(true);
        for (const w of car.wheels) {
          w.getWorldPosition(at);
          const gap = at.y - car.spec.wheelR - track.groundHeight(at.x, at.z) - 0.045;
          if (Math.abs(gap) > 0.03) found.push(`${where}: ${gap.toFixed(3)} m`);
        }
      };
      check('on the grid');
      for (let i = 0; i < track.N; i += 5) {
        if (Math.abs(track.py[i] - track.groundHeight(track.px[i], track.pz[i])) > 0.02)
          found.push(`road sunk at ${i}`);
        car.placeOnRoad(i);
        check(`at ${i}`);
      }
      return found.slice(0, 5);
    });
    expect(off).toEqual([]);
  });
}
