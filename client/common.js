// Small helpers for reading a theme, which can hold anything, and for text on the page. Loaded before the other files here.
(() => {
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (v === undefined || v === null ? [] : [v].flat()); // one thing or several, always as a list
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const num = (v, or, lo = -Infinity, hi = Infinity) => (Number.isFinite(v) ? clamp(v, lo, hi) : or);
  const toNumber = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN); // also from text; an object may refuse to become a number
  const int = (v, or, lo, hi) => { const n = toNumber(v); return Number.isFinite(n) ? clamp(Math.round(n), lo, hi) : or; };
  const str = (v, or) => (typeof v === 'string' && v ? v : or);
  const chance = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }; // 0 to 1, always the same for the same numbers
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  globalThis.FolkCommon = { isObject, list, clamp, num, toNumber, int, str, chance, esc };
})();
