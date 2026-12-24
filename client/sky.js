// The time of day and the weather. Both come from the theme and are the same in 2D and 3D: this file decides what
// happens when, and where every drop is. world.js and world3d.js only draw it.
(() => {
  const DAY = { minutes: 10, night: '#46569c', dusk: '#ffbe94' };
  const FADE_S = 12; // how long a kind of weather takes to come and go
  const LONGEST = 24 * 60; // minutes
  const PARTICLES = { shape: 'streak', color: '#ffffff', opacity: 0.6, size: 0.04, length: 0.5, amount: 0.5, fall: 10, drift: [0, 0], sway: 0, height: 9, life: 4 };
  const MAX_PARTICLES = 3000;

  const num = (v, or, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const smooth = (v, lo, hi) => { const k = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return k * k * (3 - 2 * k); };
  const mod = (a, n) => ((a % n) + n) % n;
  const chance = (a, b = 0) => mod(Math.sin(a * 127.1 + b * 311.7) * 43758.5453, 1); // 0..1, always the same for the same numbers

  // ---------- day and night ----------

  // The hour at a part of the whole day, 0 to 1, when `dark` of it is night: the night's hours last longer and the day's shorter.
  const cycled = (at, dark) => (at < dark / 2 ? (at / dark) * 12 : at > 1 - dark / 2 ? 24 - ((1 - at) / dark) * 12 : 6 + ((at - dark / 2) / (1 - dark)) * 12);

  // The hour in the world. "cycle" runs a whole day in the theme's `day.minutes`; a theme with `day: false` has no nights.
  function hour(theme, now) {
    const choice = theme.day === false ? 'day' : globalThis.FolkShow?.daylight?.(theme) || 'day';
    const length = num(theme.day?.minutes, DAY.minutes, 0.2, 1440) * 60e3;
    if (choice === 'cycle') return { hour: cycled((now % length) / length, num(theme.day?.dark, 0.5, 0.05, 0.95)), moving: true };
    if (choice === 'clock') { const d = new Date(now); return { hour: d.getHours() + d.getMinutes() / 60, moving: true }; }
    return { hour: choice === 'night' ? 0 : 12, moving: false };
  }

  // day: 0 at night to 1 by day. low: how much of the colour of dawn and dusk there is. height: of the sun, -1 to 1.
  function light(theme, now) {
    const at = hour(theme, now), height = Math.sin(((at.hour - 6) / 12) * Math.PI);
    return { ...at, height, day: smooth(height, -0.12, 0.3), low: Math.max(0, 1 - Math.abs(height - 0.08) / 0.3) };
  }
  const tints = (theme) => ({ night: theme.day?.night || DAY.night, dusk: theme.day?.dusk || DAY.dusk });

  // How bright a lamp burns at this moment, around 1. seed makes every lamp different.
  const flicker = (now, seed, depth = 0.1) => (globalThis.FolkShow?.on?.('flicker') === false ? 1 : 1 - depth + depth * Math.sin(now / 90 + seed) * Math.sin(now / 230 + seed * 2));

  // ---------- which weather it is ----------

  // The kinds that can happen now: those with a chance, in one of their `months` (1 to 12) when they name any.
  function kindsFor(theme, month) {
    const kinds = isObject(theme.weather?.kinds) ? theme.weather.kinds : {};
    return Object.entries(kinds).filter(([, k]) => isObject(k) && num(k.chance, 1, 0) > 0 && (!Array.isArray(k.months) || k.months.includes(month)));
  }

  // One day's weather from midnight on, drawn from the date: every tab and panel shows the same, also after a reload.
  let plan = { key: '', list: [] };
  function planFor(theme, now) {
    const d = new Date(now), midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const key = `${midnight}|${JSON.stringify(theme.weather)}`;
    if (key === plan.key) return plan.list;
    const kinds = kindsFor(theme, d.getMonth() + 1), list = [], seed = (midnight / 864e5) % 1000;
    let at = midnight, last = null;
    for (let i = 0; kinds.length && at < midnight + 25 * 36e5 && i < 3000; i++) {
      const open = kinds.length > 1 ? kinds.filter(([id]) => id !== last) : kinds; // never the same twice in a row
      let pick = chance(seed, i) * open.reduce((sum, [, k]) => sum + num(k.chance, 1, 0), 0);
      const [id, kind] = open.find(([, k]) => (pick -= num(k.chance, 1, 0)) < 0) || open[open.length - 1];
      const [lo, hi] = Array.isArray(kind.minutes) ? kind.minutes : [kind.minutes, kind.minutes];
      const from = num(lo, 10, 0.5, LONGEST), to = Math.max(from, num(hi, from, 0.5, LONGEST));
      const end = at + (from + (to - from) * chance(seed + 0.5, i)) * 60e3;
      list.push({ id, kind, start: at, end });
      at = end; last = id;
    }
    plan = { key, list };
    return list;
  }

  // The weather now: [{ id, kind, amount }], amount 0..1. While one kind makes way for the next there are two.
  const asked = new URLSearchParams(location.search).get('weather'); // ?weather=rain holds one kind, to see how it looks
  function weather(theme, now) {
    if (asked) { const kind = theme.weather?.kinds?.[asked]; return isObject(kind) ? [{ id: asked, kind, amount: 1 }] : []; }
    if (!isObject(theme.weather) || globalThis.FolkShow?.on?.('weather') === false) return [];
    const list = planFor(theme, now), out = [];
    const i = list.findIndex((w) => now < w.end);
    for (const w of [list[i - 1], list[i]]) {
      if (!w) continue;
      const fade = Math.min(num(w.kind.fade, FADE_S, 0.1, 600) * 1000, (w.end - w.start) / 2);
      const amount = Math.min((now - w.start) / fade, 1, 1 - (now - w.end) / fade); // goes while the next one comes
      if (amount > 0 && globalThis.FolkShow?.weatherOn?.(theme, w.id) !== false) out.push({ id: w.id, kind: w.kind, amount: w.start === list[0].start ? Math.min(1, 1 - (now - w.end) / fade) : amount });
    }
    return out;
  }

  // What all weather does to the light together: dim and fog 0..1, the colour of the air, and a flash 0..1.
  function air(list, now) {
    const sum = { dim: 0, fog: 0, color: null, flash: 0 };
    for (const { kind, amount } of list) {
      sum.dim = Math.max(sum.dim, num(kind.dim, 0, 0, 1) * amount);
      sum.fog = Math.max(sum.fog, num(kind.fog, 0, 0, 1) * amount);
      if (typeof kind.color === 'string' && (num(kind.dim, 0) || num(kind.fog, 0))) sum.color = kind.color;
      if (isObject(kind.flash) && globalThis.FolkShow?.on?.('flash') !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const every = num(kind.flash.every, 20, 3, 3600) * 1000, n = Math.floor(now / every), since = now - (n + chance(n % 1000, 7) * 0.8) * every;
        if (since >= 0 && since < 450) sum.flash = Math.max(sum.flash, num(kind.flash.strength, 0.5, 0, 1) * amount * (1 - since / 450));
      }
    }
    return sum;
  }

  // ---------- where every drop is ----------

  // Calls draw(x, y, up, alpha, look) for all that falls or drifts, in tiles. area: { x, y, w, h } in view. open(tx, ty)
  // tells whether something may land on a tile. A drop is worked out from the time alone, so nothing has to be kept.
  function particles(list, area, open, now, draw, top = Infinity) {
    let left = MAX_PARTICLES;
    list.forEach(({ kind, amount }, which) => {
      if (!isObject(kind.particles)) return;
      const p = { ...PARTICLES, ...kind.particles }, [dx, dy] = Array.isArray(p.drift) ? p.drift.map((v) => num(v, 0, -60, 60)) : [0, 0];
      const height = Math.min(top, num(p.height, PARTICLES.height, 0.1, 40)), fall = num(p.fall, PARTICLES.fall, 0, 60);
      const life = fall > 0 ? height / fall : num(p.life, PARTICLES.life, 0.2, 60);
      const count = Math.min(left, Math.round(num(p.amount, PARTICLES.amount, 0, 5) * area.w * area.h * amount));
      left -= count;
      for (let i = 0; i < count; i++) {
        const seed = i + which * 5000, t = now / 1000 / (life * (0.8 + 0.4 * chance(seed, 1))) + chance(seed, 2);
        const turn = Math.floor(t) % 997, k = t - Math.floor(t);
        const x = area.x + mod(chance(seed, turn + 3) * area.w - area.x, area.w), y = area.y + mod(chance(seed, turn + 1003) * area.h - area.y, area.h);
        if (!open(Math.floor(x), Math.floor(y))) continue;
        const back = (1 - k) * life, sway = num(p.sway, 0, 0, 5) * Math.sin(t * 6 + seed);
        const edge = fall > 0 ? Math.min(1, k * 8) : Math.min(1, k * 4, (1 - k) * 4);
        draw(x - dx * back + sway, y - dy * back, fall > 0 ? height * (1 - k) : height * chance(seed, 4), edge * num(p.opacity, 0.6, 0, 1), p, fall);
      }
    });
  }

  // Weather stays out of rooms, unless the room is `open` to the sky.
  const openTo = (map) => (x, y) => { const t = map.at(x, y); return !t || !t.room || map.rooms[t.room]?.open === true || t.type === 'corridor'; };

  // ---------- clouds of colour behind everything ----------

  const CLOUDS = { colors: ['#3a4a9a'], size: 28, amount: 0.5, strength: 0.5, seed: 1 };
  const CLOUD_TILES = 80; // the picture repeats after this many tiles
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // Smooth noise from 0 to 1 that repeats after `cells`.
  function noiseOf(cells, seed) {
    const at = Array.from({ length: cells * cells }, (_, i) => chance(i % 9973, seed + i / 9973)), ease = (k) => k * k * (3 - 2 * k);
    return (x, y) => {
      const i = Math.floor(x * cells), j = Math.floor(y * cells), u = ease(x * cells - i), v = ease(y * cells - j);
      const of = (a, b) => at[mod(b, cells) * cells + mod(a, cells)], top = of(i, j) + (of(i + 1, j) - of(i, j)) * u, low = of(i, j + 1) + (of(i + 1, j + 1) - of(i, j + 1)) * u;
      return top + (low - top) * v;
    };
  }

  // The theme's `world.clouds` as a picture to add to the dark behind the rooms, or null. It repeats without a seam. flat: in steps, for
  // pixel art; otherwise smooth, for 3D. across: how many pixels it is wide, `tiles` how many tiles that covers.
  let kept = [];
  function clouds(theme, flat, across) {
    const own = theme.world?.clouds;
    if (!isObject(own) || globalThis.FolkShow?.on?.('clouds') === false) return null;
    const key = JSON.stringify([own, flat, across]), before = kept.find((k) => k.key === key);
    if (before) return before;
    const c = { ...CLOUDS, ...own }, seed = num(c.seed, 1, 0, 9999), cells = Math.round(CLOUD_TILES / num(c.size, CLOUDS.size, 6, CLOUD_TILES));
    const colors = (Array.isArray(c.colors) ? c.colors : []).filter((v) => /^#[0-9a-f]{6}$/i.test(v)).map((v) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)));
    if (!colors.length) return null;
    const layers = [1, 2, 4, 8].map((k) => noiseOf(cells * k, seed + k)), bend = [noiseOf(cells, seed + 41), noiseOf(cells, seed + 53)], mix = noiseOf(Math.max(2, Math.round(cells * 0.7)), seed + 67);
    const least = 0.68 - num(c.amount, CLOUDS.amount, 0, 1) * 0.36, strength = num(c.strength, CLOUDS.strength, 0, 1);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'); canvas.width = canvas.height = across;
    const image = ctx.createImageData(across, across), out = image.data;
    for (let y = 0, o = 0; y < across; y++) for (let x = 0; x < across; x++, o += 4) {
      const u = x / across, v = y / across, p = u + (bend[0](u, v) - 0.5) * 0.7 / cells, q = v + (bend[1](u, v) - 0.5) * 0.7 / cells;
      const thick = (layers[0](p, q) + layers[1](p, q) * 0.5 + layers[2](p, q) * 0.25 + layers[3](p, q) * 0.125) / 1.875;
      const seen = smooth(thick, least, least + 0.34) * strength, threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      const much = flat ? Math.floor(seen * 12 + threshold) / 12 : seen;
      const at = smooth(mix(p, q), 0.28, 0.72) * (colors.length - 1), a = colors[Math.floor(at)], b = colors[Math.min(colors.length - 1, Math.floor(at) + 1)], k = at % 1;
      for (let i = 0; i < 3; i++) out[o + i] = (a[i] + (b[i] - a[i]) * k) * much + (flat ? 0 : threshold); // the little bit extra hides the steps between dark colours
      out[o + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    const made = { key, canvas, tiles: CLOUD_TILES };
    kept = [made, ...kept].slice(0, 2);
    return made;
  }

  globalThis.FolkSky = { light, flicker, tints, weather, air, particles, openTo, clouds, MAX: MAX_PARTICLES };
})();
