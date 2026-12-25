// Steering by turning the phone like a steering wheel.
const FULL = 28, // degrees for full lock
  FREE = 2; // degrees near the middle that do nothing

// beta and gamma as the browser gives them, angle: how the picture is turned on the phone (0, 90, 180, 270).
// Works out which way is up on the screen, so it does not matter how far back the phone leans.
export function tiltSteer(beta, gamma, angle) {
  const r = Math.PI / 180,
    b = beta * r,
    g = gamma * r,
    a = angle * r;
  const x = -Math.cos(b) * Math.sin(g),
    y = Math.sin(b);
  const right = x * Math.cos(a) - y * Math.sin(a);
  const deg = -Math.asin(Math.max(-1, Math.min(1, right))) / r;
  const k = Math.max(0, Math.abs(deg) - FREE) / (FULL - FREE);
  return Math.sign(deg) * Math.min(1, k);
}

export function createTilt() {
  let steer = 0,
    on = false,
    heard = false;
  const read = (e) => {
    if (e.beta === null || e.gamma === null) return;
    heard = true;
    const want = tiltSteer(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    steer += (want - steer) * 0.45; // hands shake a little
  };
  return {
    get steer() {
      return on ? steer : 0;
    },
    // iPhones ask the player first, and only straight after a tap. Resolves to false if it cannot be used.
    async start() {
      const E = window.DeviceOrientationEvent;
      if (!E) return false;
      try {
        if (E.requestPermission && (await E.requestPermission()) !== 'granted') return false;
      } catch {
        return false;
      }
      if (!on) window.addEventListener('deviceorientation', read);
      on = true;
      await new Promise((r) => setTimeout(r, 700));
      if (!heard) this.stop();
      return heard;
    },
    stop() {
      window.removeEventListener('deviceorientation', read);
      on = false;
      steer = 0;
    },
  };
}
