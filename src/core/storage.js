// Reads values saved in the browser. Storage can be switched off or hold old data, so every read has a safe answer.

export function savedInt(key, min, max, fallback) {
  let raw = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    /* storage switched off */
  }
  const n = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export function savedJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
