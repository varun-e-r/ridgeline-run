// The first lesson: one thing to try at a time, on an empty road. Each step waits until you have done it.
// done(c, inp, m): c is the car's state, m is a note pad that starts empty for every step.
export const STEPS = [
  {
    keys: 'Hold W to drive off',
    touch: 'Hold the GAS pedal to drive off',
    mark: '.gas',
    done: (c) => c.speed > 12,
  },
  {
    keys: 'Steer with A and D: try both',
    touch: 'Slide your thumb left and right to steer',
    mark: '.steer',
    done(c, inp, m) {
      if (inp.steer < -0.2) m.left = true;
      if (inp.steer > 0.2) m.right = true;
      return m.left && m.right;
    },
  },
  {
    keys: 'Brake with S until you stop',
    touch: 'Hold the BRAKE until you stop',
    mark: '.brake',
    done(c, inp, m) {
      if (inp.brake > 0.3) m.braked = true;
      return m.braked && Math.abs(c.speed) < 2;
    },
  },
  {
    keys: 'Slide: speed up, steer, and tap Space',
    touch: 'Slide: speed up, steer, and tap the red (P)',
    mark: '.handbrake',
    done: (c, inp) => inp.handbrake && Math.abs(c.speed) > 6 && Math.abs(inp.steer) > 0.2,
  },
  {
    keys: 'Hold X for nitro',
    touch: 'Hold the blue flame for nitro',
    mark: '.nitro',
    ready: (car) => (car.nitro = 1),
    done(c, inp, m, dt) {
      if (c.boost) m.t = (m.t || 0) + dt;
      return m.t > 0.7;
    },
  },
  {
    keys: 'Follow the line: green go, amber lift off, red brake',
    touch: 'Follow the line: green go, amber lift off, red brake',
    line: true,
    done(c, inp, m, dt) {
      m.way = (m.way || 0) + Math.max(0, c.speed) * dt;
      return m.way > 260;
    },
  },
];

export function createLesson({ car, isTouch, show, finish }) {
  let step = -1,
    pad = {},
    rest = 0; // a moment to see that it worked
  const enter = (k) => {
    step = k;
    pad = {};
    STEPS[k].ready?.(car);
    show({
      n: k,
      of: STEPS.length,
      text: isTouch() ? STEPS[k].touch : STEPS[k].keys,
      mark: STEPS[k].mark,
      good: false,
    });
  };
  return {
    get on() {
      return step >= 0;
    },
    get step() {
      return step;
    },
    get line() {
      return step >= 0 && !!STEPS[step].line;
    },
    start() {
      rest = 0;
      enter(0);
    },
    stop() {
      if (step < 0) return;
      step = -1;
      show(null);
    },
    update(dt, inp) {
      if (step < 0) return;
      if (rest > 0) {
        rest -= dt;
        if (rest > 0) return;
        if (step + 1 < STEPS.length) enter(step + 1);
        else {
          step = -1;
          show(null);
          finish();
        }
      } else if (STEPS[step].done(car.state, inp, pad, dt)) {
        rest = 1.1;
        show({ n: step, of: STEPS.length, text: 'Good!', mark: null, good: true });
      }
    },
  };
}
