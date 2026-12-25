// Keeping the picture smooth. Every second of driving the frames that came late are counted; when there
// are too many, the picture is drawn a little less sharply, then with less detail, until it keeps up.
// It is sharpened again if there turns out to be time to spare, and what suited this device is remembered.
export const STEPS = [1, 0.88, 0.77, 0.67, 0.58]; // then one step with less detail, then one without shadows
export const LAST = STEPS.length + 1;

const SHARP = [1, 1.25, 1.5, 2]; // the sharpest each graphics setting goes on a computer
// A phone's screen is small and seen close up, with two or three dots where a computer has one. So on
// touch screens the limit is the number of dots drawn, which keeps big tablets from having to draw too many.
const TOUCH = [
  [1.25, 0.6e6],
  [2, 1.4e6],
  [2.6, 2.3e6],
  [3, 3.2e6],
];
// how many dots to draw for each point of a w by h screen that has `dots` of them
export function sharpness(quality, { dots, w, h, touch }) {
  let most = SHARP[quality];
  if (touch) {
    const [cap, budget] = TOUCH[quality];
    most = Math.max(most, Math.min(cap, Math.sqrt(budget / (w * h))));
  }
  return Math.min(dots, most);
}

// apply(level): draw at this level from now on. save(): remember level and slow
export function createPace({ apply, save }) {
  const pace = {
    level: 0,
    best: 0,
    frames: 0,
    late: 0,
    quick: 0,
    fast: 0,
    long: 0,
    calm: 0,
    easy: 0, // seconds in a row with nothing to complain about at full sharpness
    settle: 30,
    gaps: [],
    refresh: 1 / 60,
    halve: false,
    odd: false,
    uneven: 0,
    tried: false,
    slow: false, // this device shows 30 pictures a second however little there is to draw
    // a fresh start, from what was remembered
    begin(level = 0, slow = false) {
      Object.assign(pace, { level: Math.min(LAST, Math.max(0, level)), slow, best: 0, calm: 0, easy: 0, tried: false });
    },
    rest() {
      pace.settle = 30; // a change costs a moment, which must not be counted
      pace.frames = pace.late = pace.quick = pace.fast = pace.long = 0;
    },
    tick(dt) {
      if (dt > 0.09) {
        // one long gap is a pause; many in a row are a device that cannot keep up
        if (dt > 0.5 || ++pace.long < 12) {
          pace.settle = Math.max(pace.settle, 20);
          return;
        }
        pace.long = 0;
        if (pace.level < LAST) change(pace.level + 1);
        return;
      }
      pace.long = 0;
      if (pace.settle > 0) {
        pace.settle--;
        return;
      }
      pace.frames++;
      if (dt > (pace.slow ? 0.042 : 0.0225)) pace.late++;
      if (dt < 0.0225) pace.fast++;
      if (!pace.halve) {
        if (dt < pace.refresh * 1.4) pace.quick++;
        pace.gaps.push(dt);
        if (pace.gaps.length >= 90) {
          pace.gaps.sort((a, b) => a - b);
          pace.refresh = Math.max(1 / 240, Math.min(1 / 50, pace.gaps[12]));
          pace.gaps.length = 0;
        }
      }
      if (pace.frames < (pace.slow ? 30 : 60)) return;
      const { late, quick, fast, frames } = pace;
      pace.frames = pace.late = pace.quick = pace.fast = 0;
      if (pace.slow && fast > frames * 0.8) {
        // it can do more than 30 again (Low Power Mode was switched off, or the phone has cooled down)
        pace.slow = false;
        pace.calm = pace.best = 0;
        save();
        return;
      }
      // A fast screen (100 Hz and up) the game only sometimes keeps up with looks jerky: an even 60 looks better.
      if (!pace.halve && pace.refresh < 0.0105 && quick < frames * 0.9) {
        if (++pace.uneven >= 3) {
          pace.halve = true;
          pace.settle = 20;
          return;
        }
      } else pace.uneven = 0;
      if (late > frames * 0.1) {
        pace.calm = pace.easy = 0;
        if (pace.level >= STEPS.length - 1 && !pace.slow && fast < frames * 0.2) {
          // Drawing far less has not brought 60 any nearer, so give the picture back and aim for a steady 30.
          pace.slow = true;
          pace.best = 0;
          pace.tried = false;
          change(0);
        } else if (pace.level < LAST) {
          pace.best = Math.max(pace.best, pace.tried ? pace.level + 1 : 0);
          pace.tried = false;
          change(pace.level + 1);
        }
      } else if (late <= 1) {
        if (pace.level === 0 && !pace.slow) pace.easy++;
        if (++pace.calm >= 25 && pace.level > pace.best) {
          pace.calm = 0;
          pace.tried = true;
          change(pace.level - 1);
        }
      } else pace.calm = 0;
    },
  };
  function change(level) {
    pace.level = level;
    apply(level);
    save();
  }
  return pace;
}
