// Points for driving with flair: long slides, passing other cars closely, and time in the air.
// Points refill the nitro a little as they are earned, and are paid out as credits at the end.
export function createStyle({ onScore, onLive }) {
  let total = 0,
    near = 0,
    best = 0,
    drift = 0,
    calm = 0,
    air = 0,
    knocked = 0;
  const close = new Map(); // car -> { d, rel }: how close it came while passing
  const api = {
    reset() {
      total = near = best = drift = calm = air = knocked = 0;
      close.clear();
      onLive('');
    },
    // a knock ends a slide without points, and a pass that touched does not count
    knock() {
      if (drift > 0) onLive('');
      drift = 0;
      knocked = 0.6;
      close.clear();
    },
    add(points, name) {
      total += points;
      onScore(points, name);
    },
    update(dt, s, cars) {
      if (knocked > 0) knocked -= dt;
      // a slide: the car moves clearly sideways while it keeps its speed
      const side = Math.abs(s.vx * -Math.cos(s.yaw) + s.vz * Math.sin(s.yaw)),
        v = Math.hypot(s.vx, s.vz);
      if (side > 2.6 && side < v * 0.93 && v > 11 && !s.offRoad && s.speed > 0 && !(s.air > 0) && knocked <= 0) {
        drift += (30 + side * 22) * Math.min(1.6, v / 25) * dt;
        calm = 0;
        if (drift > 40) onLive(`Drift ${Math.round(drift)}`);
      } else if (drift > 0) {
        calm += dt;
        if (s.offRoad) calm += dt * 2;
        if (calm > 0.55) {
          const p = Math.round(drift);
          drift = 0;
          onLive('');
          if (p >= 60) {
            best = Math.max(best, p);
            api.add(p, 'Drift');
          }
        }
      }
      if (s.air > 0.05) air += dt;
      else if (air > 0) {
        const p = Math.round(air * 220);
        air = 0;
        if (p >= 60) api.add(p, 'Jump');
      }
      // other cars: fast past them, and close
      for (const c of cars) {
        const dx = c.x - s.x,
          dz = c.z - s.z,
          d = Math.abs(dx) < 9 && Math.abs(dz) < 9 ? Math.hypot(dx, dz) : 99,
          was = close.get(c);
        if (d < 3.1 && v > 14) {
          const rel = Math.hypot(s.vx - (c.fx ?? 0) * (c.v ?? 0), s.vz - (c.fz ?? 0) * (c.v ?? 0));
          if (!was) close.set(c, { rel });
          else was.rel = Math.max(was.rel, rel);
        } else if (was && d > 5) {
          close.delete(c);
          if (was.rel > 5 && knocked <= 0) {
            near++;
            api.add(Math.round(40 + Math.min(110, was.rel * 4)), 'Close pass');
          }
        }
      }
      for (const c of close.keys()) if (!cars.includes(c)) close.delete(c);
    },
    get total() {
      return total;
    },
    get near() {
      return near;
    },
    get best() {
      return best;
    },
    get pay() {
      return Math.min(500, Math.round(total / 10));
    },
  };
  return api;
}
