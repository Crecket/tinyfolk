// The coast around the rooms, from the theme's `world.shore`: every room gets an irregular island of ground under it, with bands of shallow
// water and moving foam around it. Rooms close together share one island. It is worked out from a few numbers, the same in 2D and 3D: here is
// where the coast runs and its 2D picture; materials3d.js colours it in 3D.
(() => {
  const SHORE = { width: 1.4, wobble: 1.2, size: 4, seed: 1 };
  const PER = 4; // the distance to the coast is worked out this many times per tile, and between those it is read off
  const FAR = 14; // tiles past the edge of the map that a coast may reach
  const BLEND = 1.2; // tiles from which two rooms start to share an island
  const FOAM_FRAMES = 4, MAX_WATER = 4;
  const LEAN = 0.45; // how far a cliff leans outwards, per tile it is high
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const { num, isObject } = globalThis.FolkCommon, MOST_LAND = 400, MOST_LINES = 100; // each one costs time for every place in the world
  const isColor = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const chance = (x, y, seed) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };

  // The same as chance() for whole numbers, remembered per seed: noise() asks for the same few corners over and over.
  const corners = new Map();
  function corner(i, j, seed) {
    let known = corners.get(seed);
    if (!known || known.size > 50000) corners.set(seed, known = new Map());
    const key = (i + 32768) * 65536 + j + 32768;
    let v = known.get(key);
    if (v === undefined) known.set(key, v = chance(i, j, seed));
    return v;
  }

  // Smooth noise from 0 to 1, one hill about every tile.
  function noise(x, y, seed) {
    const i = Math.floor(x), j = Math.floor(y), ease = (k) => k * k * (3 - 2 * k), u = ease(x - i), v = ease(y - j);
    const top = corner(i, j, seed) * (1 - u) + corner(i + 1, j, seed) * u, low = corner(i, j + 1, seed) * (1 - u) + corner(i + 1, j + 1, seed) * u;
    return top * (1 - v) + low * v;
  }

  // Paths over the land: { tile, lines: [{ points: [[x, y], ...], half }] }, or null. A line of one point is a round place.
  function pathsOf(own) {
    if (!isObject(own) || typeof own.tile !== 'string') return null;
    const lines = (Array.isArray(own.lines) ? own.lines : []).slice(0, MOST_LINES).map((l) => (Array.isArray(l) ? { points: l } : l)).filter((l) => isObject(l) && Array.isArray(l.points));
    const good = lines.map((l) => ({ points: l.points.slice(0, MOST_LINES).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])), half: num(l.width, num(own.width, 1.6, 0.4, 12), 0.4, 12) / 2 })).filter((l) => l.points.length);
    return good.length ? { tile: own.tile, lines: good } : null;
  }
  // The pieces of those lines, each with the box around it, so most of them can be passed over.
  const piecesOf = (lines) => lines.flatMap(({ points, half }) => Array.from({ length: Math.max(1, points.length - 1) }, (_, i) => {
    const [ax, ay] = points[i], [bx, by] = points[i + 1] || points[i];
    return { ax, ay, dx: bx - ax, dy: by - ay, long: (bx - ax) ** 2 + (by - ay) ** 2, half, x0: Math.min(ax, bx) - half, x1: Math.max(ax, bx) + half, y0: Math.min(ay, by) - half, y1: Math.max(ay, by) + half };
  }));
  // How far a place is from the edge of the nearest path, below 0 on it.
  function fromPath(pieces, x, y) {
    let least = 99;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (p.x0 - x > least || x - p.x1 > least || p.y0 - y > least || y - p.y1 > least) continue;
      const k = p.long ? Math.min(1, Math.max(0, ((x - p.ax) * p.dx + (y - p.ay) * p.dy) / p.long)) : 0, dx = x - p.ax - p.dx * k, dy = y - p.ay - p.dy * k, d = Math.sqrt(dx * dx + dy * dy) - p.half;
      if (d < least) least = d;
    }
    return least + (noise(x * 0.8, y * 0.8, 31) - 0.5) * 0.5;
  }

  // The theme's shore with every number in its range, or null.
  function settings(theme) {
    const own = theme.world?.shore;
    if (!isObject(own) || typeof own.tile !== 'string') return null;
    let last = 0;
    const water = (Array.isArray(own.water) ? own.water : []).filter((w) => isColor(w?.color)).slice(0, MAX_WATER).map((w) => ({ color: w.color, to: (last = Math.max(last + 0.05, num(w.to, last + 1, 0, 12))), strength: num(w.strength, 1, 0, 1) }));
    return {
      tile: own.tile, width: num(own.width, SHORE.width, 0, 6), wobble: num(own.wobble, SHORE.wobble, 0, 4), size: num(own.size, SHORE.size, 1, 30), seed: num(own.seed, SHORE.seed, 0, 9999),
      wet: isColor(own.wet) ? own.wet : null, water, drop: num(own.drop, 0, 0, 4), billows: num(own.billows, 0, 0, 4), paths: pathsOf(own.paths), cliff: isColor(own.cliff) ? own.cliff : isColor(own.wet) ? own.wet : null, shine: num(own.shine, 1, 0, 1), foam: isColor(own.foam?.color) ? { color: own.foam.color, seconds: num(own.foam.seconds, 6, 1, 60) } : null,
      ripples: isColor(own.ripples?.color) ? { color: own.ripples.color, strength: num(own.ripples.strength, 0.5, 0, 1) } : null,
      land: (Array.isArray(own.land) ? own.land : []).slice(0, MOST_LAND).filter((l) => isObject(l) && Number.isFinite(l.x) && Number.isFinite(l.y)), reach: last,
    };
  }

  // A room as blocks of tiles, [x from, x to, y from, y to], which is all it takes to know how far a place is from it.
  function rowsOf(map, room) {
    const rows = [];
    for (let y = room.y0; y <= room.y1; y++) {
      let from = null, to = null;
      for (let x = room.x0; x <= room.x1; x++) if (map.at(x, y)?.room === room.id) { from ??= x; to = x; }
      if (from === null) continue;
      const above = rows.at(-1);
      if (above?.[0] === from && above[1] === to + 1 && above[3] === y) above[3]++; else rows.push([from, to + 1, y, y + 1]);
    }
    return rows;
  }
  const away = (rows, x, y) => {
    let least = Infinity;
    for (let i = 0; i < rows.length; i++) {
      const [from, to, top, low] = rows[i], dx = x < from ? from - x : x > to ? x - to : 0, dy = y < top ? top - y : y > low ? y - low : 0, d = dx * dx + dy * dy;
      if (d < least) least = d;
    }
    return Math.sqrt(least);
  };

  // How far every place is from the coast: { at(x, y) } in tiles, below 0 on land, above it in the water. Null without a shore.
  // It takes a moment, so fieldSteps is there to do it in small steps, with a yield between them, while another world is on the screen.
  const kept = new Map(), KEPT = 3; // what it was worked out from -> the field, for the last few
  function field(theme, map) {
    const steps = fieldSteps(theme, map);
    for (;;) { const { done, value } = steps.next(); if (done) return value; }
  }
  function* fieldSteps(theme, map) {
    const s = settings(theme);
    if (!s) return null;
    const rooms = Object.values(map.rooms), own = (r) => theme.stations?.[r.id]?.room?.shore ?? (theme.stations?.[r.id] ? undefined : theme.world.gate?.room?.shore);
    const key = JSON.stringify([s, map.W, map.H, rooms.map((r) => [r.id, r.x0, r.y0, r.x1, r.y1, own(r)])]);
    if (kept.has(key)) return kept.get(key);
    const shapes = rooms.filter((r) => own(r) !== false).map((r) => ({ rows: rowsOf(map, r), box: [r.x0, r.x1 + 1, r.y0, r.y1 + 1], width: num(own(r), s.width, 0, 6) }));
    const land = s.land.map((l) => ({ x: l.x, y: l.y, width: num(l.r, 1, 0.3, 10) }));
    const w = (map.W + FAR * 2) * PER + 1, h = (map.H + FAR * 2) * PER + 1, out = new Float32Array(w * h), ways = s.paths && new Float32Array(w * h).fill(99);
    const slack = s.wobble / 2 + BLEND, near = [], trails = s.paths && piecesOf(s.paths.lines);
    for (let j = 0, o = 0; j < h; j++) {
      const y = j / PER - FAR, level = shapes.filter(({ box, width }) => Math.max(box[2] - y, y - box[3]) < width + slack + s.reach + 1); // the ones this row can reach
      if (j % 4 === 3) yield;
      for (let i = 0; i < w; i++, o++) {
        const x = i / PER - FAR;
        near.length = 0;
        for (const shape of level) if (Math.max(shape.box[0] - x, x - shape.box[1]) < shape.width + slack + s.reach + 1) near.push(shape);
        if (!near.length && !land.length) { out[o] = 99; continue; }
        const bend = (noise(x / s.size, y / s.size, s.seed) * 0.7 + noise((x / s.size) * 2.3, (y / s.size) * 2.3, s.seed + 9) * 0.3 - 0.5) * s.wobble;
        let sea = 99;
        const join = (d) => { const k = Math.max(BLEND - Math.abs(sea - d), 0) / BLEND; sea = Math.min(sea, d) - k * k * BLEND * 0.25; }; // where two come together they flow into each other
        for (const { rows, width } of near) join(away(rows, x, y) - width - bend * Math.min(1, width));
        for (let n = 0; n < land.length; n++) {
          const l = land[n], dx = x - l.x, dy = y - l.y, far = dx * dx + dy * dy, own = l.width + bend * Math.min(1, l.width), most = sea + BLEND + own;
          if (most > 0 && far < most * most) join(Math.sqrt(far) - own); // further away it changes nothing
        }
        out[o] = sea;
        if (ways && sea < 0) ways[o] = fromPath(trails, x, y);
      }
    }
    const read = (from) => (x, y) => {
      const u = Math.min(w - 1.001, Math.max(0, (x + FAR) * PER)), v = Math.min(h - 1.001, Math.max(0, (y + FAR) * PER)), i = Math.floor(u), j = Math.floor(v), o = j * w + i, a = u - i, b = v - j;
      return (from[o] * (1 - a) + from[o + 1] * a) * (1 - b) + (from[o + w] * (1 - a) + from[o + w + 1] * a) * b;
    };
    // With a cliff, 2D shows its face below the land, so there the water starts where that ends: `foot` is how far it is from there.
    const low = Math.round(s.drop * PER), feet = low ? out.slice() : out;
    for (let o = w; low && o < feet.length; o++) for (let k = 1; k <= low && o - k * w >= 0; k++) feet[o] = Math.min(feet[o], out[o - k * w]);
    const at = read(out), lean = s.drop * LEAN;
    // How high the ground is in 3D that far from the coast: 0 on land, down a cliff to the water.
    const height = (sea) => { const k = lean ? Math.min(1, Math.max(0, sea / lean)) : 0; return k * -s.drop; };
    const made = { ...s, at, foot: read(feet), path: ways ? read(ways) : null, height, lean, far: FAR };
    kept.set(key, made);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value);
    return made;
  }

  // Where the foam is at a part of its coming and going (0 to 1): how far out, and how wide it is there. It breaks up in places.
  const foamAt = (x, y, k) => { const n = noise(x * 0.9, y * 0.9, 5); return { out: 0.1 + 0.3 * (0.5 - 0.5 * Math.cos((k + n * 0.4) * Math.PI * 2)), wide: 0.15 * noise(x * 1.7, y * 1.7, 8) - 0.01 }; };

  // How light the face of a cliff is at a place: a lit edge, blocks with cracks between them, and darker towards its foot.
  function rock(shore, x, y, dither) {
    let deep = 0;
    while (deep < shore.drop && shore.at(x, y - deep) >= 0) deep += 0.0625;
    const row = Math.floor(deep / 0.55 + noise(x * 0.7, 1, 3)), crack = Math.abs(((x * 1.3 + noise(x, row, 4) + row * 0.37) % 1) - 0.5) > 0.44;
    return deep < 0.1 ? 1.35 : (crack ? 0.62 : 0.92 + (chance(Math.floor(x * 1.3 + row * 0.37), row, 6) - 0.5) * 0.24) * (1 - 0.45 * Math.min(1, deep / shore.drop + dither * 0.3));
  }

  // The coast as pixel art of `t` pixels a tile, `far` tiles larger than the map on every side: { still, foam: [canvas, ...] }.
  // ground, way: the tiles of the land and of its paths as a canvas.
  function pictures(...given) {
    const steps = pictureSteps(...given);
    for (;;) { const { done, value } = steps.next(); if (done) return value; }
  }
  function* pictureSteps(shore, map, t, ground, way) {
    const w = (map.W + FAR * 2) * t, h = (map.H + FAR * 2) * t, rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const make = () => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const ctx = canvas.getContext('2d'); return { canvas, ctx, image: ctx.createImageData(w, h) }; };
    const still = make(), foam = shore.foam ? Array.from({ length: FOAM_FRAMES }, make) : [], dots = (c) => c?.getContext('2d').getImageData(0, 0, c.width, c.height), tile = dots(ground), gravel = shore.path && dots(way);
    const put = (image, o, [r, g, b], alpha = 255) => { image.data[o] = r; image.data[o + 1] = g; image.data[o + 2] = b; image.data[o + 3] = alpha; };
    const water = shore.water.map((b) => ({ ...b, rgb: rgb(b.color) })), wet = shore.wet && rgb(shore.wet), cliff = shore.drop && shore.cliff && rgb(shore.cliff), white = shore.foam && rgb(shore.foam.color);
    for (let y = 0; y < h; y++) {
      if (y % 8 === 7) yield;
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4, u = (x + 0.5) / t - FAR, v = (y + 0.5) / t - FAR, land = shore.at(u, v), s = land < 0 ? land : shore.drop ? shore.foot(u, v) : land;
        if (s > shore.reach + 0.5) { x += 3; continue; } // far out at sea: nothing to draw
        const dither = ((BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 - 0.5) * 0.5;
        if (land >= 0 && s < 0) {
          if (cliff) put(still.image, o, cliff.map((c) => c * rock(shore, u, v, dither)));
        } else if (s < 0) {
          if (wet && s > -0.28 + dither * 0.3) put(still.image, o, wet);
          else { const from = gravel && shore.path(u, v) < dither * 0.5 ? gravel : tile; if (from) { const i = ((y % from.height) * from.width + (x % from.width)) * 4; put(still.image, o, from.data.subarray(i, i + 3)); } }
        } else {
          const drift = shore.billows ? (noise(u * 0.16, v * 0.3, 41) * 0.7 + noise(u * 0.5, v * 0.9, 42) * 0.3 - 0.5) * 2 * shore.billows : 0, band = water.find((b) => s + drift < b.to + dither);
          if (band) put(still.image, o, band.rgb, Math.round(band.strength * 255));
        }
        if (s > -0.2 && s < 0.7 && (land >= 0 || !shore.drop)) foam.forEach(({ image }, i) => { const f = foamAt(u, v, i / (FOAM_FRAMES * 2 - 2)); if (Math.abs(s - f.out) < f.wide) put(image, o, white, 235); });
      }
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

  globalThis.FolkShore = { field, fieldSteps, settings, pictures, pictureSteps, foamFrame, FAR };
})();
