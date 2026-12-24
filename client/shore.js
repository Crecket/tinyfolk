// The coast around the rooms, from the theme's `world.shore`: every room gets an irregular island of ground under it, with bands of shallow
// water and moving foam around it. Rooms close together share one island. It is worked out from a few numbers, the same in 2D and 3D: here is
// where the coast runs and its 2D picture; materials3d.js colours it in 3D.
(() => {
  const SHORE = { width: 1.4, wobble: 1.2, size: 4, seed: 1 };
  const PER = 4; // the distance to the coast is worked out this many times per tile, and between those it is read off
  const FAR = 14; // tiles past the edge of the map that a coast may reach
  const BLEND = 1.2; // tiles from which two rooms start to share an island
  const FOAM_FRAMES = 4, MAX_WATER = 4;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const num = (v, or, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const isColor = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const chance = (x, y, seed) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };

  // Smooth noise from 0 to 1, one hill about every tile.
  function noise(x, y, seed) {
    const i = Math.floor(x), j = Math.floor(y), ease = (k) => k * k * (3 - 2 * k), u = ease(x - i), v = ease(y - j);
    const top = chance(i, j, seed) * (1 - u) + chance(i + 1, j, seed) * u, low = chance(i, j + 1, seed) * (1 - u) + chance(i + 1, j + 1, seed) * u;
    return top * (1 - v) + low * v;
  }

  // The theme's shore with every number in its range, or null.
  function settings(theme) {
    const own = theme.world?.shore;
    if (!isObject(own) || typeof own.tile !== 'string') return null;
    let last = 0;
    const water = (Array.isArray(own.water) ? own.water : []).filter((w) => isColor(w?.color)).slice(0, MAX_WATER).map((w) => ({ color: w.color, to: (last = Math.max(last + 0.05, num(w.to, last + 1, 0, 12))), strength: num(w.strength, 1, 0, 1) }));
    return {
      tile: own.tile, width: num(own.width, SHORE.width, 0, 6), wobble: num(own.wobble, SHORE.wobble, 0, 4), size: num(own.size, SHORE.size, 1, 30), seed: num(own.seed, SHORE.seed, 0, 9999),
      wet: isColor(own.wet) ? own.wet : null, water, foam: isColor(own.foam?.color) ? { color: own.foam.color, seconds: num(own.foam.seconds, 6, 1, 60) } : null,
      ripples: isColor(own.ripples?.color) ? { color: own.ripples.color, strength: num(own.ripples.strength, 0.5, 0, 1) } : null,
      land: (Array.isArray(own.land) ? own.land : []).filter((l) => isObject(l) && Number.isFinite(l.x) && Number.isFinite(l.y)), reach: last,
    };
  }

  // A room as rows of tiles, [x from, x to, y], which is all it takes to know how far a place is from it.
  function rowsOf(map, room) {
    const rows = [];
    for (let y = room.y0; y <= room.y1; y++) {
      let from = null, to = null;
      for (let x = room.x0; x <= room.x1; x++) if (map.at(x, y)?.room === room.id) { from ??= x; to = x; }
      if (from !== null) rows.push([from, to + 1, y]);
    }
    return rows;
  }
  const away = (rows, x, y) => {
    let least = Infinity;
    for (const [from, to, at] of rows) { const dx = Math.max(from - x, 0, x - to), dy = Math.max(at - y, 0, y - at - 1); least = Math.min(least, dx * dx + dy * dy); }
    return Math.sqrt(least);
  };

  // How far every place is from the coast: { at(x, y) } in tiles, below 0 on land, above it in the water. Null without a shore.
  let kept = { key: '', field: null };
  function field(theme, map) {
    const s = settings(theme);
    if (!s) return null;
    const rooms = Object.values(map.rooms), own = (r) => theme.stations?.[r.id]?.room?.shore ?? (theme.stations?.[r.id] ? undefined : theme.world.gate?.room?.shore);
    const key = JSON.stringify([s, map.W, map.H, rooms.map((r) => [r.id, r.x0, r.y0, r.x1, r.y1, own(r)])]);
    if (kept.key === key) return kept.field;
    const shapes = rooms.filter((r) => own(r) !== false).map((r) => ({ rows: rowsOf(map, r), box: [r.x0, r.x1 + 1, r.y0, r.y1 + 1], width: num(own(r), s.width, 0, 6) }));
    for (const l of s.land) shapes.push({ x: l.x, y: l.y, width: num(l.r, 1, 0.3, 10) });
    const w = (map.W + FAR * 2) * PER + 1, h = (map.H + FAR * 2) * PER + 1, out = new Float32Array(w * h);
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
      const x = i / PER - FAR, y = j / PER - FAR;
      const slack = s.wobble / 2 + BLEND, near = shapes.filter(({ box, width }) => !box || Math.max(box[0] - x, x - box[1], box[2] - y, y - box[3]) < width + slack + s.reach + 1);
      if (!near.length) { out[o] = 99; continue; }
      const bend = noise(x / s.size, y / s.size, s.seed) * 0.7 + noise((x / s.size) * 2.3, (y / s.size) * 2.3, s.seed + 9) * 0.3 - 0.5;
      let sea = 99;
      for (const { rows, width, x: lx, y: ly } of near) {
        const d = (rows ? away(rows, x, y) : Math.hypot(x - lx, y - ly)) - width - bend * s.wobble * Math.min(1, width);
        const k = Math.max(BLEND - Math.abs(sea - d), 0) / BLEND; // where two come together they flow into each other
        sea = Math.min(sea, d) - k * k * BLEND * 0.25;
      }
      out[o] = sea;
    }
    const at = (x, y) => {
      const u = Math.min(w - 1.001, Math.max(0, (x + FAR) * PER)), v = Math.min(h - 1.001, Math.max(0, (y + FAR) * PER)), i = Math.floor(u), j = Math.floor(v), o = j * w + i, a = u - i, b = v - j;
      return (out[o] * (1 - a) + out[o + 1] * a) * (1 - b) + (out[o + w] * (1 - a) + out[o + w + 1] * a) * b;
    };
    kept = { key, field: { ...s, at, far: FAR } };
    return kept.field;
  }

  // Where the foam is at a part of its coming and going (0 to 1): how far out, and how wide it is there. It breaks up in places.
  const foamAt = (x, y, k) => { const n = noise(x * 0.9, y * 0.9, 5); return { out: 0.1 + 0.3 * (0.5 - 0.5 * Math.cos((k + n * 0.4) * Math.PI * 2)), wide: 0.15 * noise(x * 1.7, y * 1.7, 8) - 0.01 }; };

  // The coast as pixel art of `t` pixels a tile, `far` tiles larger than the map on every side: { still, foam: [canvas, ...] }.
  // ground: the tile of the land as a canvas.
  function pictures(shore, map, t, ground) {
    const w = (map.W + FAR * 2) * t, h = (map.H + FAR * 2) * t, rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const make = () => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const ctx = canvas.getContext('2d'); return { canvas, ctx, image: ctx.createImageData(w, h) }; };
    const still = make(), foam = shore.foam ? Array.from({ length: FOAM_FRAMES }, make) : [], tile = ground?.getContext('2d').getImageData(0, 0, ground.width, ground.height);
    const put = (image, o, [r, g, b], alpha = 255) => { image.data[o] = r; image.data[o + 1] = g; image.data[o + 2] = b; image.data[o + 3] = alpha; };
    const water = shore.water.map((b) => ({ ...b, rgb: rgb(b.color) })), wet = shore.wet && rgb(shore.wet), white = shore.foam && rgb(shore.foam.color);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, u = (x + 0.5) / t - FAR, v = (y + 0.5) / t - FAR, s = shore.at(u, v);
      if (s > shore.reach + 0.5) { x += 3; continue; } // far out at sea: nothing to draw
      const dither = ((BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 - 0.5) * 0.5;
      if (s < 0) {
        if (wet && s > -0.28 + dither * 0.3) put(still.image, o, wet);
        else if (tile) { const from = ((y % tile.height) * tile.width + (x % tile.width)) * 4; put(still.image, o, tile.data.subarray(from, from + 3)); }
      } else {
        const band = water.find((b) => s < b.to + dither);
        if (band) put(still.image, o, band.rgb, Math.round(band.strength * 255));
      }
      if (s > -0.2 && s < 0.7) foam.forEach(({ image }, i) => { const f = foamAt(u, v, i / (FOAM_FRAMES * 2 - 2)); if (Math.abs(s - f.out) < f.wide) put(image, o, white, 235); });
    }
    for (const { ctx, image } of [still, ...foam]) ctx.putImageData(image, 0, 0);
    return { still: still.canvas, foam: foam.map((f) => f.canvas) };
  }
  // Which of those foam pictures shows now. It goes up the beach and back.
  function foamFrame(shore, now) {
    if (globalThis.FolkShow?.on?.('surf') === false) return 1;
    const round = FOAM_FRAMES * 2 - 2, i = Math.floor((now / 1000 / shore.foam.seconds) * round) % round;
    return i < FOAM_FRAMES ? i : round - i;
  }

  globalThis.FolkShore = { field, settings, pictures, foamFrame, FAR };
})();
