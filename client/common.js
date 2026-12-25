// Small helpers for reading a theme, which can hold anything, and for text on the page. Loaded before the other files here.
(() => {
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (v === undefined || v === null ? [] : [v].flat()); // one thing or several, always as a list
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const num = (v, or, lo = -Infinity, hi = Infinity) => (Number.isFinite(v) ? clamp(v, lo, hi) : or);
  const int = (v, or, lo, hi) => (Number.isFinite(+v) ? clamp(Math.round(+v), lo, hi) : or); // also from text
  const str = (v, or) => (typeof v === 'string' && v ? v : or);
  const chance = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }; // 0 to 1, always the same for the same numbers
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  globalThis.FolkCommon = { isObject, list, clamp, num, int, str, chance, esc };
})();
