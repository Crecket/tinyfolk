// The art of the worlds: tiles and furniture, loaded on demand and shared by every world on the page, and each frame of it as a picture.
(() => {
  const T = 16; // tile size in pixels
  const PLAIN = { outside: '#4f7d3a', corridor: '#b49a6a', wall: '#8b8f99', door: '#9a6b3f', gate: '#9a6b3f', floor: '#b9875a' }; // until art loads

  const art = { tiles: {}, furniture: {}, asked: new Set(), pending: 0, version: 0 };

  const early = new Map(); // "tiles/floor" -> the promise of a file that is on its way for a world to come
  const get = (base, key) => fetch(`${base}${key}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));

  // Art larger than this is left out: a file of a few megabytes could ask for a picture that no browser can make.
  const MOST = 1024;
  const fits = (a) => Array.isArray(a?.frames?.default) && a.frames.default.length > 0 && a.frames.default.every((rows) => Array.isArray(rows) && rows.length <= MOST && rows.every((row) => typeof row === 'string' && row.length <= MOST));

  function want(kind, id, base) {
    const key = kind + '/' + id;
    if (!/^[\w-]+$/.test(id) || art.asked.has(key)) return;
    art.asked.add(key);
    art.pending++;
    (early.get(key) || get(base, key))
      .then((a) => {
        if (!fits(a)) throw new Error('no default frame, or one that is too large');
        art[kind][id] = a; art.version++;
      })
      .catch((err) => console.warn('[world]', key + ':', err.message))
      .finally(() => { art.pending--; early.delete(key); });
  }

  function sizeOf(a) {
    const rows = a.frames.default[0] || [];
    return [Math.max(1, (rows[0] || '').length), Math.max(1, rows.length)];
  }

  const rgbOf = (hex) => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : 'ffffff', 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const css = (c, alpha = 1) => `rgba(${c.map(Math.round)},${alpha})`;

  // One frame of a tile or furniture piece as a canvas, in the theme's palette. Cached per palette.
  const picsOf = new WeakMap();
  function picture(a, frame, palette, key) {
    if (!picsOf.has(palette)) picsOf.set(palette, new Map());
    const pics = picsOf.get(palette);
    const k = key + '|' + frame;
    if (pics.has(k)) return pics.get(k);
    const frames = a.frames.default;
    const rows = frames[frame % frames.length] || [];
    const [w, h] = sizeOf(a);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: key.startsWith('t/') });
    const img = ctx.createImageData(w, h);
    const colors = { ...palette, ...(a.colors || {}), ...palette };
    rows.forEach((row, y) => {
      for (let x = 0; x < Math.min(w, row.length); x++) {
        const hex = colors[row[x]];
        if (row[x] === '.' || !hex) continue;
        const n = parseInt(hex.slice(1), 16), i = (y * w + x) * 4;
        img.data[i] = n >> 16; img.data[i + 1] = (n >> 8) & 255; img.data[i + 2] = n & 255; img.data[i + 3] = 255;
      }
    });
    ctx.putImageData(img, 0, 0);
    if (pics.size > 500) pics.clear();
    pics.set(k, c);
    return c;
  }

  globalThis.FolkArt = { T, PLAIN, art, early, get, want, fits, sizeOf, picture, rgbOf, css };
})();
