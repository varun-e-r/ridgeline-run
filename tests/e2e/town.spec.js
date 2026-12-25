import { test, expect } from './helpers.js';

test('an Indian city has shops, balconies and grass, and nothing hangs over the road', async ({ game }) => {
  const { page } = game;
  await page.addInitScript(() => localStorage.setItem('ridgeline-run.route', '9'));
  await game.open();
  const seen = await page.evaluate(() => {
    const { scene, track, world } = window.__game,
      n = {};
    let closest = Infinity,
      corners = 0;
    scene.getObjectByName('building-parts').traverse((m) => {
      if (!m.isMesh) return;
      const at = m.geometry.attributes.position;
      for (let i = 0; i < at.count; i += 5) {
        track.nearest(at.getX(i), at.getZ(i), -1, n);
        corners++;
        if (n.i >= 0) closest = Math.min(closest, n.d);
      }
    });
    return { closest, corners, grass: world.grass.userData.count };
  });
  expect(seen.corners).toBeGreaterThan(1000);
  expect(seen.closest).toBeGreaterThan(6);
  expect(seen.grass).toBeGreaterThan(1000);
});
