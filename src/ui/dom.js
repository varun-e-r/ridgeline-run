// Small helpers for the page.

export const el = (id) => document.getElementById(id);

// seconds as m:ss.hh
export const fmt = (t) => {
  if (!t) return '--:--.--';
  const m = Math.floor(t / 60),
    s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
};
