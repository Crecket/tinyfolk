// The world view: rooms on a grid that pixel folk walk between, with speech bubbles and a hover card.
// Plain script that sets globalThis.FolkWorld. Needs FolkSprite (extension/sprite.js, served at /sprites/sprite.js) and FolkLook (look.js).
// One world draws into one container for any list of workers, so a page can show several (one per project).
// Signs, name tags, bubbles and arrows are in client/labels.js.
// It draws flat by itself; a theme's 3D mode puts the painter of client/world3d.js under the same labels, bubbles and cards.
// Theme fields: .claude/skills/new-theme/fields.md. Tile and furniture format: .claude/skills/pixel-art/SKILL.md.
(function () {
  'use strict';

  const T = 16; // tile size in pixels
  const PALETTE = {
    O: '#1d1724', u: '#b9875a', w: '#9a6b3f', v: '#74502e', q: '#a9adb6', s: '#8b8f99', t: '#6b6f79',
    g: '#4f7d3a', h: '#3f6a2e', l: '#7fb04f', d: '#b49a6a', e: '#957d52', r: '#d0452f', f: '#ff7a2a',
    y: '#f0b030', p: '#e9dfc4', k: '#3a3640', m: '#c3cad6', b: '#4a6fa5', n: '#6e4a8a', c: '#c9a46a',
  };
  const PLAIN = { outside: '#4f7d3a', corridor: '#b49a6a', wall: '#8b8f99', door: '#9a6b3f', gate: '#9a6b3f', floor: '#b9875a' }; // until art loads
  const WORLD = { cell: [10, 8], outside: 'grass', corridor: 'path', wall: 'wall-stone', door: 'door', floor: 'floor-wood' };
  const BUBBLE = { ms: 6000, fade: 900, bg: '#fff7e6', text: '#1d1724', border: '#1d1724', max: 34 };
  const HOVER = { linger: 300 };
  const WALK_SPEED = 3; // tiles a second, varied per person
  const MAX_WALK_MS = 7000; // long walks speed up
  const ENTRANCE = { seconds: 1.4, move: 'grow', helpers: 'gate', effect: { seconds: 1.4, ring: { color: '#ffe9b0', size: 2.2, grow: true, up: 0.05 }, light: { color: '#ffe9b0', reach: 2.5 }, particles: { colors: ['#ffffff', '#ffe9b0'], count: 14, speed: [0.6, 1.6], spread: 80, life: [0.5, 1], gravity: 1, size: 0.07, glow: true } } }; // for a theme without its own
  const EXIT = { seconds: 0.9, move: 'shrink', effect: { seconds: 1, particles: { colors: ['#ffffff', '#ffe9b0', '#d8d0f0'], count: 20, speed: [0.7, 1.5], spread: 95, life: [0.4, 0.9], gravity: -0.2, size: 0.12, opacity: 0.9 } } }; // how everyone leaves for another theme, unless the theme says so
  const EXIT_SPREAD_MS = 500; // not all in the same moment
  const NEXT_ENTRANCE_MS = 450; // several at once come in one after another
  const HANDOVER = { seconds: 1.6, keep: 2, maxMs: 25000 };
  const GATE_FADE_MS = 400; // workers fade in and out at the gate's end of the path
  const MIN_ZOOM = 0.25, MAX_ZOOM = 8;
  const FRAME_MS = 400; // furniture animation speed unless the piece or the theme says otherwise
  const LAYERS = ['stand', 'floor', 'wall'];
  const CROWD = { stand: 6, grow: 2 }; // world keys of a theme's `crowd`
  const SHRINK_MS = 20000; // a crowded room keeps its extra furniture and size this long after the crowd thins

  const S = () => globalThis.FolkSprite;
  const L = () => globalThis.FolkLook;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const int = (v, d, min, max) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, Math.round(+v))) : d);
  const str = (v, d) => (typeof v === 'string' && v ? v : d);
  const hash = (text) => (S() ? S().hash(text) : 0);

  // ---------- art: tiles and furniture, loaded on demand and shared by every world ----------

  const art = { tiles: {}, furniture: {}, asked: new Set(), pending: 0, version: 0 };

  const early = new Map(); // "tiles/floor" -> the promise of a file that is on its way for a world to come
  const get = (base, key) => fetch(`${base}${key}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));

  function want(kind, id, base) {
    const key = kind + '/' + id;
    if (!/^[\w-]+$/.test(id) || art.asked.has(key)) return;
    art.asked.add(key);
    art.pending++;
    (early.get(key) || get(base, key))
      .then((a) => {
        if (!a || !a.frames || !Array.isArray(a.frames.default) || !a.frames.default.length) throw new Error('no default frame');
        art[kind][id] = a; art.version++;
      })
      .catch((err) => console.warn('[world]', key + ':', err.message))
      .finally(() => { art.pending--; early.delete(key); });
  }

  // Calls ask(kind, id) for every tile and piece of furniture a theme's world is drawn with.
  function askArt(theme, cfg, ask) {
    for (const id of [...cfg.outsides, cfg.beyond, theme.world.shore?.tile, theme.world.shore?.paths?.tile]) if (typeof id === 'string' && id) ask('tiles', id);
    for (const f of [...cfg.scenery, ...cfg.scatter]) if (typeof f?.id === 'string') ask('furniture', f.id);
    for (const id of [...globalThis.FolkEffects.pieces(theme), ...globalThis.FolkTally.pieces(theme), ...globalThis.FolkPets.pieces(theme), ...globalThis.FolkTraffic.pieces(theme), ...edgePieces(theme)]) ask('furniture', id);
    for (const kind of ['outside', 'corridor', 'wall', 'door', 'floor', 'wallTop', 'gate']) if (cfg[kind]) ask('tiles', cfg[kind]);
    for (const [, s] of roomDefs(theme)) {
      const r = (s && s.room) || {}, edge = edgeOf(theme, r);
      for (const id of [edge?.ground, edge?.door]) if (id) ask('tiles', id);
      for (const k of ['floor', 'wall', 'wallTop']) if (typeof r[k] === 'string') ask('tiles', r[k]);
      for (const a of [r.areas, r.walls].flatMap((l) => (Array.isArray(l) ? l : []))) for (const k of ['floor', 'wall']) if (typeof a?.[k] === 'string') ask('tiles', a[k]);
      const pieces = [r.furniture, ...extrasOf(r).map((g) => g.furniture)].flatMap((l) => (Array.isArray(l) ? l : []));
      for (const f of pieces) if (f && typeof f.id === 'string') ask('furniture', f.id);
    }
  }

  // Where scattered things stand: [{ id, x, y, size, turn }] in tiles, always the same for the same map, so 2D and 3D agree.
  // list: [{ id, chance, beyond, shore }]. far: how many tiles past the edge of the map it goes on. free(x, y, out): whether a tile may have one.
  const SCATTER_BEYOND = 14;
  function scatterOf(map, list, far = SCATTER_BEYOND, free = () => true) {
    const found = [], chance = (key) => (hash(key) % 10000) / 10000, taken = new Set(); // not on top of bridges and other things outside
    for (const f of map.furniture) for (let j = 0; j < f.h / T; j++) for (let i = 0; i < f.w / T; i++) taken.add(`${f.x + i},${f.y + j}`);
    for (let y = -far; y < map.H + far; y++) for (let x = -far; x < map.W + far; x++) {
      if ((map.at(x, y)?.type || 'outside') !== 'outside' || taken.has(`${x},${y}`) || map.shore?.path?.(x + 0.5, y + 0.5) < 0.6) continue;
      const out = Math.max(-x, x - map.W + 1, -y, y - map.H + 1, 0); // tiles past the edge of the map
      for (const s of list) {
        const key = `${s.id}${x},${y}`, sea = Array.isArray(s.shore) && map.shore ? map.shore.at(x + 0.5, y + 0.5) : null;
        if (sea !== null && (sea < s.shore[0] || sea > s.shore[1])) continue;
        if (out < (s.beyond || 0) || !free(x, y, out) || chance(key) >= s.chance) continue;
        found.push({ id: s.id, x: x + 0.2 + chance(key + 'x') * 0.6, y: y + 0.2 + chance(key + 'y') * 0.6, size: 0.75 + chance(key + 's') * 0.5, turn: chance(key + 'r') * Math.PI * 2 });
        break;
      }
    }
    return found;
  }

  // Fetches another theme's art while this one still shows. It does not count as new art, so nothing on the screen is built again.
  function preload(theme, base = '/sprites/') {
    if (!theme?.world) return Promise.resolve();
    askArt(theme, settings(theme), (kind, id) => {
      const key = kind + '/' + id;
      if (!/^[\w-]+$/.test(id) || art.asked.has(key) || early.has(key)) return;
      early.set(key, get(base, key).then((a) => { if (a?.frames?.default?.length && early.delete(key)) { art.asked.add(key); art[kind][id] = a; } return a; }));
    });
    return Promise.allSettled(early.values());
  }

  function sizeOf(a) {
    const rows = a.frames.default[0] || [];
    return [Math.max(1, (rows[0] || '').length), Math.max(1, rows.length)];
  }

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

  // ---------- theme settings and layout ----------

  function settings(theme) {
    const w = theme.world && typeof theme.world === 'object' ? theme.world : {};
    const palette = { ...PALETTE };
    for (const [ch, hex] of Object.entries(w.palette || {})) if (ch.length === 1 && /^#[0-9a-f]{6}$/i.test(hex)) palette[ch] = hex;
    const cell = Array.isArray(w.cell) ? w.cell : [];
    const num = (v, d) => (Number.isFinite(+v) && +v >= 0 ? +v : d);
    const b = theme.bubble || {}, hv = theme.hover || {};
    return {
      cell: [int(cell[0], WORLD.cell[0], 5, 40), int(cell[1], WORLD.cell[1], 5, 40)],
      outside: str([w.outside].flat()[0], WORLD.outside), outsides: [w.outside].flat().filter((id) => typeof id === 'string'),
      paths: Array.isArray(w.paths) ? w.paths : [], size: Array.isArray(w.size) ? w.size : [], endless: w.endless === true, beyond: str(w.beyond, ''), scenery: Array.isArray(w.furniture) ? w.furniture : [], scatter: Array.isArray(w.scatter) ? w.scatter.filter((f) => typeof f?.id === 'string') : [], travel: w.travel && typeof w.travel === 'object' ? w.travel : null, handover: theme.handover && typeof theme.handover === 'object' ? theme.handover : null, corridor: str(w.corridor, WORLD.corridor), wall: str(w.wall, WORLD.wall),
      door: str(w.door, WORLD.door), floor: str(w.floor, WORLD.floor), wallTop: str(w.wallTop, ''), palette,
      gate: str(w.gate && w.gate.tile, str(w.door, WORLD.door)),
      colWidths: sizes(w.colWidths), rowHeights: sizes(w.rowHeights),
      bubble: { ms: num(b.ms, BUBBLE.ms), fade: num(b.fade, BUBBLE.fade), bg: str(b.bg, BUBBLE.bg), text: str(b.text, BUBBLE.text), border: str(b.border, BUBBLE.border), max: int(b.max, BUBBLE.max, 8, 80) },
      hover: { linger: num(hv.linger, HOVER.linger) },
    };
  }

  const GATE = '@gate'; // room id of the theme's gate, never a station id
  const SIDES = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };

  // How many grid cells a room covers: `room.span` [cols, rows], one cell by default.
  function spanOf(r) {
    const sp = Array.isArray(r && r.span) ? r.span : [];
    return [int(sp[0], 1, 1, 10), int(sp[1], 1, 1, 10)];
  }

  // A room's own outline, drawn in the theme as rows of characters: # wall, . floor, D door, a space is outside.
  const planOf = (r) => (Array.isArray(r?.plan) && r.plan.length && r.plan.every((row) => typeof row === 'string') ? r.plan.slice(0, 99).map((row) => row.slice(0, 99)) : null);
  const PLAN = { '#': 'wall', '.': 'floor', D: 'door' };

  // The rooms to build: one per station, plus the gate when the theme's world has one.
  function roomDefs(theme) {
    const defs = Object.entries(theme.stations || {}).map(([id, s]) => [id, s || {}]);
    const g = theme.world && theme.world.gate;
    if (g && typeof g === 'object') defs.push([GATE, { label: 'Gate', ...g }]);
    return defs;
  }

  // Per grid column widths or row heights in tiles; a missing or broken entry means the cell size.
  const sizes = (list) => (Array.isArray(list) ? list.map((v) => int(v, 0, 0, 60)) : []);
  const colWidth = (cfg, i) => (cfg.colWidths[i - 1] >= 5 ? cfg.colWidths[i - 1] : cfg.cell[0]);
  const rowHeight = (cfg, i) => (cfg.rowHeights[i - 1] >= 5 ? cfg.rowHeights[i - 1] : cfg.cell[1]);

  // The tiles a room may use: the grid cells it spans, added up.
  function areaOf(cfg, gx, gy, [sw, sh]) {
    let aw = 0, ah = 0;
    for (let i = gx; i < gx + sw; i++) aw += colWidth(cfg, i);
    for (let i = gy; i < gy + sh; i++) ah += rowHeight(cfg, i);
    return [aw, ah];
  }

  // Rooms from the theme's stations, doors and corridors between neighbours, and which tiles can be walked on.
  // levels: how far each crowded room has gone past its spots (see crowdLevel): first its `extra` groups, then growth.
  // The coast takes longest, so a world that is made ahead asks for the rest first and then for that, in steps.
  function layout(theme, cfg, levels) {
    const map = layRooms(theme, cfg, levels);
    map.shore = globalThis.FolkShore.field(theme, map);
    return map;
  }
  function layRooms(theme, cfg, levels = {}) {
    const rooms = {};
    let cols = 1, rows = 1;
    roomDefs(theme).forEach(([id, s], i) => {
      const r = s.room && typeof s.room === 'object' ? s.room : {};
      const gx = int(s.x, (i % 4) + 1, 1, 50), gy = int(s.y, Math.floor(i / 4) + 1, 1, 50);
      const [sw, sh] = spanOf(r), [aw, ah] = areaOf(cfg, gx, gy, [sw, sh]);
      const w = int(r.w, aw - 2, 3, aw), h = int(r.h, ah - 2, 3, ah);
      const extra = id === GATE ? [] : extrasOf(r);
      const level = id === GATE ? 0 : int(levels[id], 0, 0, extra.length + crowdOf(theme, id).grow), plan = planOf(r);
      const groups = extra.slice(0, level);
      const grow = Math.max(0, level - extra.length);
      rooms[id] = { id, gx, gy, sw, sh, plan, place: Array.isArray(r.at) ? r.at : null, palette: { ...cfg.palette, ...r.palette }, paletteKey: r.palette ? JSON.stringify(r.palette) : '',
        w: plan ? Math.max(...plan.map((row) => row.length)) : w + grow, h: plan ? plan.length : h + grow, ox: Math.floor((aw - w) / 2), oy: Math.floor((ah - h) / 2), grow, level,
        label: s.label || id, emoji: s.emoji || '',
        floor: str(r.floor, cfg.floor), wall: str(r.wall, cfg.wall), wallTop: str(r.wallTop, cfg.wallTop || str(r.wall, cfg.wall)),
        areas: r.areas, walls: r.walls, wear: r.wear && typeof r.wear === 'object' && !Array.isArray(r.wear) ? r.wear : null, open: r.open === true, rise: Math.min(3, Math.max(0, +r.rise || 0)), square: r.corners === 'square', edge: edgeOf(theme, r),
        furniture: [r.furniture, ...groups.map((g) => g.furniture)].flatMap((l) => (Array.isArray(l) ? l : [])).filter((f) => f && typeof f.id === 'string'),
        spots: [r.spots, ...groups.map((g) => g.spots)].flatMap((l) => (Array.isArray(l) ? l : [])).filter((p) => p && Number.isFinite(+p.x) && Number.isFinite(+p.y)) };
      if (rooms[id].place) return; // stands where the theme says, outside the grid
      cols = Math.max(cols, gx + sw - 1); rows = Math.max(rows, gy + sh - 1);
    });
    // A grown room widens its last grid column and row, so rooms never overlap.
    const colW = Array.from({ length: cols + 2 }, (_, i) => colWidth(cfg, i));
    const rowH = Array.from({ length: rows + 2 }, (_, i) => rowHeight(cfg, i));
    for (const r of Object.values(rooms).filter((r) => !r.place)) {
      const lc = r.gx + r.sw - 1, lr = r.gy + r.sh - 1;
      colW[lc] = Math.max(colW[lc], colWidth(cfg, lc) + r.grow); rowH[lr] = Math.max(rowH[lr], rowHeight(cfg, lr) + r.grow);
    }
    const colX = [0, 0], rowY = [0, 0];
    for (let i = 2; i <= cols + 1; i++) colX[i] = colX[i - 1] + colW[i - 1];
    for (let i = 2; i <= rows + 1; i++) rowY[i] = rowY[i - 1] + rowH[i - 1];
    for (const r of Object.values(rooms)) {
      r.x0 = r.place ? int(r.place[0], 0, 0, 400) : colX[r.gx] + r.ox; r.y0 = r.place ? int(r.place[1], 0, 0, 400) : rowY[r.gy] + r.oy; r.x1 = r.x0 + r.w - 1; r.y1 = r.y0 + r.h - 1;
    }
    const all = Object.values(rooms), loose = all.every((r) => r.place);
    const W = int(cfg.size[0], 0, 0, 400) || Math.max(loose ? 0 : colX[cols + 1], ...all.map((r) => r.x1 + 1 + (r.place ? 1 : 0)));
    const H = int(cfg.size[1], 0, 0, 400) || Math.max(loose ? 0 : rowY[rows + 1], ...all.map((r) => r.y1 + 1 + (r.place ? 1 : 0)));
    const outside = (x, y) => (cfg.outsides.length > 1 ? { type: 'outside', art: cfg.outsides[hash(`${x},${y}`) % cfg.outsides.length] } : { type: 'outside' });
    const tiles = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => outside(x, y)));
    const at = (x, y) => (tiles[y] && tiles[y][x]) || null;
    for (const r of Object.values(rooms)) {
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
        if (r.plan) {
          const type = PLAN[r.plan[y - r.y0][x - r.x0]];
          if (type && at(x, y)) tiles[y][x] = { type, room: r.id };
          continue;
        }
        const edge = x === r.x0 || x === r.x1 || y === r.y0 || y === r.y1;
        if (at(x, y)) tiles[y][x] = { type: edge ? 'wall' : 'floor', room: r.id, top: y === r.y0 };
      }
    }
    // Inside a room: `areas` with a floor of their own, and low `walls` that split it up. Both count from its top left floor tile.
    const inside = (r, list, change) => {
      for (const a of Array.isArray(list) ? list : []) {
        const x0 = r.x0 + 1 + int(a?.x, 0, 0, 99), y0 = r.y0 + 1 + int(a?.y, 0, 0, 99);
        for (let y = y0; y < y0 + int(a?.h, 1, 1, 99); y++) for (let x = x0; x < x0 + int(a?.w, 1, 1, 99); x++) {
          const t = at(x, y);
          if (t && t.room === r.id && t.type === 'floor') change(t, a);
        }
      }
    };
    for (const r of Object.values(rooms)) {
      inside(r, r.areas, (t, a) => { t.art = str(a.floor, r.floor); });
      inside(r, r.walls, (t, a) => { t.type = 'wall'; t.inner = true; t.art = str(a.wall, r.wall); });
    }
    // Furniture counts from the room's top left floor tile. Standing pieces block the tiles under their `base` rows;
    // rugs (layer "floor") and wall pieces (layer "wall", which may sit on the walls at -1) block nothing.
    const furniture = [];
    for (const r of Object.values(rooms)) {
      for (const f of r.furniture) {
        const a = art.furniture[f.id] || {};
        const layer = LAYERS.includes(f.layer) ? f.layer : LAYERS.includes(a.layer) ? a.layer : 'stand';
        const min = layer === 'stand' ? 0 : -9;
        const x = r.x0 + 1 + int(f.x, 0, min, 99), y = r.y0 + 1 + int(f.y, 0, min, 99);
        const [pw, ph] = a.frames ? sizeOf(a) : [T, T];
        const n = a.frames ? a.frames.default.length : 1;
        const ms = int(f.ms, int(a.ms, FRAME_MS, 50, 60000), 50, 60000);
        furniture.push({ id: f.id, x, y, w: pw, h: ph, layer, animated: n > 1, ms, phase: int(f.phase, 0, 0, 600000) });
        if (layer !== 'stand') continue;
        const tall = Math.ceil(ph / T), base = int(f.base, int(a.base, tall, 1, tall), 1, tall);
        for (let j = tall - base; j < tall; j++) for (let i = 0; i < Math.ceil(pw / T); i++) {
          const t = at(x + i, y + j);
          if (t && t.type === 'floor') t.blocked = true;
        }
      }
    }
    // What stands or floats outside, counted from the top left of the world. With `"layer": "stand"` people walk around it.
    for (const f of cfg.scenery) {
      const a = art.furniture[f?.id];
      if (!a?.frames) continue;
      const [pw, ph] = sizeOf(a), n = a.frames.default.length;
      furniture.push({ id: f.id, x: int(f.x, 0, -20, 400), y: int(f.y, 0, -20, 400), w: pw, h: ph, layer: f.layer === 'stand' ? 'stand' : 'floor', animated: n > 1, ms: int(f.ms, int(a.ms, FRAME_MS, 50, 60000), 50, 60000), phase: int(f.phase, 0, 0, 600000) });
      if (f.layer !== 'stand') continue;
      const tall = Math.ceil(ph / T), low = int(f.base, int(a.base, tall, 1, tall), 1, tall);
      for (let j = tall - low; j < tall; j++) for (let i = 0; i < Math.ceil(pw / T); i++) { const t = at(int(f.x, 0, -20, 400) + i, int(f.y, 0, -20, 400) + j); if (t?.type === 'outside') t.blocked = true; }
    }
    // Paths the theme lays itself, such as gangways between carriages: for rooms that stand outside the grid, which get none.
    for (const p of cfg.paths) for (let y = int(p?.y, 0, 0, 400); y < int(p?.y, 0, 0, 400) + int(p?.h, 1, 1, 99); y++) for (let x = int(p?.x, 0, 0, 400); x < int(p?.x, 0, 0, 400) + int(p?.w, 1, 1, 99); x++) if (at(x, y)?.type === 'outside') tiles[y][x] = { type: 'corridor' };
    const free = cfg.travel?.free === true; // no paths: one crosses the outside from door to door
    if (!free) linkRooms(all.filter((r) => !r.place), tiles, colX, rowY);
    const gate = rooms[GATE] ? openGate(rooms[GATE], theme.world.gate, tiles, W, H, free) : null;
    const edges = layEdges(rooms, tiles, (x, y) => outside(x, y).art || cfg.outside);
    const walkable = (x, y) => { const t = at(x, y); return !!t && !t.blocked && (t.type === 'floor' || t.type === 'door' || t.type === 'corridor' || t.type === 'gate' || (free && t.type === 'outside')); };
    return { rooms, tiles, furniture, edges, W, H, outsideArt: (x, y) => outside(x, y).art, at, walkable, gate, reachable: reachFrom(tiles, walkable) };
  }

  // What a room has around it in place of walls: `room.edge`, by name from `world.edges` or written out. Null for walls.
  function edgeOf(theme, r) {
    const e = typeof r?.edge === 'string' ? theme.world?.edges?.[r.edge] : r?.edge;
    if (!e || typeof e !== 'object' || typeof e.along !== 'string') return null;
    return { along: e.along, down: str(e.down, e.along), corner: str(e.corner, ''), ground: str(e.ground, ''), door: str(e.door, '') };
  }
  const edgePieces = (theme) => [...new Set(roomDefs(theme).map(([, s]) => edgeOf(theme, s?.room)).filter(Boolean).flatMap((e) => [e.along, e.down, e.corner]).filter(Boolean))];

  // Lays the ground under every edge, and lists the pieces on it. A tile that only goes on to one side gets half a piece there.
  // Returns [{ id, along, x, y, down, half }], half: -1 for the left or top half, 1 for the right or bottom half, 0 for all of it.
  function layEdges(rooms, tiles, outside) {
    const pieces = [];
    tiles.forEach((row, y) => row.forEach((t, x) => {
      const edge = t.room && rooms[t.room]?.edge;
      if (!edge || t.inner) return;
      if (t.type === 'door' && edge.door) t.art = edge.door;
      if (t.type !== 'wall') return;
      t.edge = true; t.art = edge.ground || outside(x, y);
      const goesOn = (dx, dy) => { const n = tiles[y + dy]?.[x + dx]; return n?.room === t.room && !n.inner && ['wall', 'door', 'gate'].includes(n.type); };
      const run = (id, a, b, down) => { if (a || b) pieces.push({ id, along: edge.along, x, y, down, half: a && b ? 0 : a ? -1 : 1 }); };
      const [left, right, up, below] = [goesOn(-1, 0), goesOn(1, 0), goesOn(0, -1), goesOn(0, 1)];
      run(edge.along, left, right, false); run(edge.down, up, below, true);
      if (edge.corner && ((left || right) === (up || below))) pieces.push({ id: edge.corner, x, y, down: false, half: 0 });
    }));
    return pieces;
  }

  // Tells whether a tile can be walked to from any door or gate. Floor closed in by furniture, such as behind a bar, cannot.
  function reachFrom(tiles, walkable) {
    const seen = new Set(), queue = [];
    const visit = (x, y) => { const k = x + ',' + y; if (!seen.has(k) && walkable(x, y)) { seen.add(k); queue.push([x, y]); } };
    tiles.forEach((row, y) => row.forEach((t, x) => { if (t.type === 'door' || t.type === 'gate') visit(x, y); }));
    if (!queue.length) return walkable; // a single room without doors
    while (queue.length) { const [x, y] = queue.pop(); visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
    return (x, y) => seen.has(x + ',' + y);
  }

  // Each room links to its nearest rooms to the right and below whose grid cells line up with its own: doors in both
  // walls, a corridor between. A room that spans several cells can so get more than one door on a side.
  function linkRooms(list, tiles, colX, rowY) {
    const overlap = (a0, an, b0, bn) => [Math.max(a0, b0), Math.min(a0 + an - 1, b0 + bn - 1)];
    const meets = (...args) => { const [lo, hi] = overlap(...args); return lo <= hi; };
    const nearest = (cands, key) => { const d = Math.min(...cands.map(key)); return cands.filter((b) => key(b) === d); };
    const mid = (start, lo, hi) => Math.floor((start[lo] + start[hi + 1]) / 2);
    for (const a of list) {
      const right = list.filter((b) => b.gx >= a.gx + a.sw && meets(a.gy, a.sh, b.gy, b.sh));
      for (const b of right.length ? nearest(right, (b) => b.gx) : []) {
        const [lo, hi] = overlap(a.gy, a.sh, b.gy, b.sh);
        const row = clampTo(mid(rowY, lo, hi), Math.max(a.y0, b.y0) + 1, Math.min(a.y1, b.y1) - 1);
        for (let x = a.x1; x <= b.x0; x++) tiles[row][x] = { type: x === a.x1 || x === b.x0 ? 'door' : 'corridor', room: tiles[row][x].room };
      }
      const below = list.filter((b) => b.gy >= a.gy + a.sh && meets(a.gx, a.sw, b.gx, b.sw));
      for (const b of below.length ? nearest(below, (b) => b.gy) : []) {
        const [lo, hi] = overlap(a.gx, a.sw, b.gx, b.sw);
        const col = clampTo(mid(colX, lo, hi), Math.max(a.x0, b.x0) + 1, Math.min(a.x1, b.x1) - 1);
        for (let y = a.y1; y <= b.y0; y++) tiles[y][col] = { type: y === a.y1 || y === b.y0 ? 'door' : 'corridor', room: tiles[y][col].room };
      }
    }
  }

  // The gate's opening in the wall on its `side` (bottom by default), with a path out to the edge of the world.
  // Returns the tile where workers appear and vanish: the end of that path, or the opening itself at the edge.
  function openGate(room, g, tiles, W, H, free) {
    if (g.arrive === 'middle') { const c = [Math.floor((room.x0 + room.x1) / 2), Math.floor((room.y0 + room.y1) / 2)]; return { opening: c, edge: c }; }
    const side = SIDES[g.side] ? g.side : 'bottom';
    const [dx, dy] = SIDES[side];
    let x = dx > 0 ? room.x1 : dx < 0 ? room.x0 : Math.floor((room.x0 + room.x1) / 2);
    let y = dy > 0 ? room.y1 : dy < 0 ? room.y0 : Math.floor((room.y0 + room.y1) / 2);
    tiles[y][x] = { type: 'gate', room: room.id };
    const opening = [x, y];
    while (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H && tiles[y + dy][x + dx].type === 'outside') {
      x += dx; y += dy;
      if (!free) tiles[y][x] = { type: 'corridor' };
    }
    return { opening, edge: [x, y] };
  }

  const spotTile = (room, p) => [room.x0 + 1 + int(p.x, 0, 0, 99), room.y0 + 1 + int(p.y, 0, 0, 99)];
  const sameTile = (a, b) => a[0] === b[0] && a[1] === b[1];

  const extrasOf = (r) => (Array.isArray(r.extra) ? r.extra.filter((g) => g && typeof g === 'object') : []);

  // World crowd keys from the theme's `crowd`, then the station's own `crowd`, then the defaults.
  function crowdOf(theme, id) {
    const c = { ...CROWD, ...(theme.crowd || {}), ...((theme.stations || {})[id] || {}).crowd };
    const drawn = planOf((theme.stations || {})[id]?.room); // a drawn outline cannot grow
    return { stand: int(c.stand, CROWD.stand, 0, 99), grow: drawn ? 0 : int(c.grow, CROWD.grow, 0, 10) };
  }

  // How far a room must go for n workers: 0 while its spots and `stand` free floor places hold them, then one step per
  // `extra` group (its spots added), then one step per tile of growth (a row and a column, half their floor counted).
  function crowdLevel(theme, cfg, id, n) {
    const s = (theme.stations || {})[id] || {};
    const r = s.room && typeof s.room === 'object' ? s.room : {};
    const c = crowdOf(theme, id);
    const spots = Array.isArray(r.spots) ? r.spots.length : 0;
    let cap = spots + c.stand, level = 0;
    for (const g of extrasOf(r)) {
      if (n <= cap) return level;
      level++; cap += Math.max(1, Array.isArray(g.spots) ? g.spots.length : 0);
    }
    const [aw, ah] = areaOf(cfg, int(s.x, 1, 1, 50), int(s.y, 1, 1, 50), spanOf(r));
    const fw = int(r.w, aw - 2, 3, aw) - 2, fh = int(r.h, ah - 2, 3, ah) - 2;
    for (let g = 1; g <= c.grow; g++) {
      if (n <= cap) return level;
      level++; cap += Math.floor((fw + fh + 2 * g - 1) / 2);
    }
    return level;
  }

  const clampTo = (v, lo, hi) => (hi < lo ? v : Math.min(hi, Math.max(lo, v)));

  // Shortest path on walkable tiles (breadth first; worlds are small). The goal may be a blocked tile, such as a bench.
  function findPath(map, from, to) {
    const key = (x, y) => y * map.W + x;
    const prev = new Map([[key(from[0], from[1]), null]]);
    const queue = [from];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (x === to[0] && y === to[1]) {
        const path = [];
        for (let k = key(x, y); k !== null; k = prev.get(k)) path.unshift([k % map.W, Math.floor(k / map.W)]);
        return path.slice(1);
      }
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const k = key(nx, ny);
        if (prev.has(k) || nx < 0 || ny < 0 || nx >= map.W || ny >= map.H) continue;
        if (!map.walkable(nx, ny) && !(nx === to[0] && ny === to[1])) continue;
        prev.set(k, key(x, y));
        queue.push([nx, ny]);
      }
    }
    return [to]; // no way through: walk straight there
  }

  // Across the open one goes straight: leaves out the steps between two tiles that see each other over outside tiles.
  function straighten(map, from, path) {
    const open = (x, y) => map.at(x, y)?.type === 'outside' && !map.at(x, y).blocked;
    const sees = ([ax, ay], [bx, by]) => {
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
      for (let i = 1; i < n; i++) {
        const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
        if (!open(Math.floor(x + 0.2), Math.round(y)) || !open(Math.ceil(x - 0.2), Math.round(y))) return false;
      }
      return true;
    };
    const all = [from, ...path], out = [];
    for (let i = 0; i < all.length - 1;) {
      let j = i + 1;
      if (open(...all[j]) || open(...all[i])) for (let k = all.length - 1; k > j; k--) if (sees(all[i], all[k])) { j = k; break; }
      out.push(all[j]); i = j;
    }
    return out;
  }

  // A worker's feet stand at the lower middle of its tile.
  const feet = ([tx, ty]) => ({ x: tx * T + T / 2, y: ty * T + T - 3 });

  // "a few seconds", "3 minutes", "1 hour 5 minutes": for the hover card.
  function longSince(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const n = (v, unit) => `${v} ${unit}${v === 1 ? '' : 's'}`;
    if (s < 10) return 'a few seconds';
    if (s < 60) return n(s, 'second');
    if (s < 3600) return n(Math.floor(s / 60), 'minute');
    const m = Math.floor((s % 3600) / 60);
    return n(Math.floor(s / 3600), 'hour') + (m ? ` ${n(m, 'minute')}` : '');
  }

  // ---------- keys: W, A, S and D move the view of the world the mouse was over last ----------

  const KEYS = { KeyW: [0, 1], KeyA: [-1, 0], KeyS: [0, -1], KeyD: [1, 0] };
  const held = new Set();
  let keyWorld = null;
  const typing = (e) => e.target.closest?.('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]');
  addEventListener('keydown', (e) => { if (KEYS[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e)) held.add(e.code); });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());

  // ---------- one world ----------

  // opts: { onZoom(zoom), onAllLeft() once the last leaving worker is out, byId(id), zoom: number | "fit", base: "/sprites/" }
  function create(container, opts = {}) {
    const base = opts.base || '/sprites/';
    const canvas = document.createElement('canvas');
    canvas.className = 'world-canvas';
    const card = document.createElement('div'); card.className = 'world-card sheet'; card.hidden = true;
    const info = document.createElement('div'); info.className = 'world-info sheet'; info.hidden = true;
    const box = document.createElement('section'), closeUp = document.createElement('canvas'), about = document.createElement('div'), letGo = document.createElement('button');
    box.className = 'world-card world-followed sheet'; box.hidden = true; box.setAttribute('aria-label', 'The character you follow');
    closeUp.className = 'close-up'; closeUp.setAttribute('aria-hidden', 'true');
    letGo.className = 'icon'; letGo.textContent = '\u00d7'; letGo.title = 'Stop following (Esc)'; letGo.setAttribute('aria-label', 'Stop following'); letGo.onclick = () => follow(null);
    box.append(closeUp, about, letGo);
    container.append(canvas, card, info, box);

    let theme = {}, meta = {}, cfg = settings({}), map = null, mapKey = '', bg = null;
    let looks = new Map(), coasts = {}, scattered = {}, beyond = {}; // what is made once for a theme and its map
    let workers = [];
    let first = true;
    const walkers = new Map();
    const groundAt = (x, y) => (painter ? painter.heightAt(x, y) : 0); // only 3D has raised places
    const effects = globalThis.FolkEffects.create(groundAt);
    const life = globalThis.FolkLife.create({ effects });
    const pets = globalThis.FolkPets.create({ findPath, life });
    const traffic = globalThis.FolkTraffic.create();
    const tally = globalThis.FolkTally.create({ effects });
    const changes = (id) => globalThis.FolkTally.changes(theme, id) || globalThis.FolkEffects.changes(theme, id);
    const artNow = (f) => effects.looks(f) || tally.looks(f); // the art this piece has now
    // Everything loose in the world: what the work sets off, the pets, and what comes or slides past.
    function shapesNow(now) {
      const fx = effects.shapes(now);
      fx.pieces.push(...pets.shapes(now).map((p) => ({ ...p, up: p.up + groundAt(p.x, p.y) })), ...traffic.shapes(theme, now));
      fx.passing = globalThis.FolkTraffic.passing(theme, map, now); fx.slid = globalThis.FolkTraffic.slid(theme, now);
      return fx;
    }
    let levels = {}; // room id -> { level, lowSince }: how far past its spots a crowded room has gone
    let zoom = opts.zoom === 'fit' || !Number.isFinite(+opts.zoom) ? 'fit' : +opts.zoom;
    let scale = 1, panX = 0, panY = 0;
    let hovered = null, lingering = null, openRoom = null;
    let mouse = null; // where the mouse is on the world, or null
    let clicked = null; // a person that was clicked shows no card until the mouse has left it
    let infoLeftAt = 0; // when the mouse left the open room sign and its box
    let drag = null, alive = true;
    let coming = false; // the 3D code is still loading, so nothing is drawn yet
    let painter = null, painterFailed = false; // draws the rooms and folk in 3D; null draws them flat
    let following = null, followZoom = null; // the person the view stays with
    let nextEntrance = 0; // when there is room for the next one to come in
    let marks = false; // project flags on folk, for a world that holds more than one project

    const byId = (id) => workers.find((m) => m.id === id) || (opts.byId && opts.byId(id)) || walkers.get(id)?.m || null;

    // extra: { marks } shows each person's project colour as a small flag and on its name tag. { solid } draws in 3D; { coming } waits for that, instead of drawing it flat first.
    function update(list, t, m, extra = {}) {
      workers = list || [];
      marks = !!extra.marks;
      if (next?.made && isFor(next, t, extra.solid)) enterNext(t); else if (next && t !== theme) forgetNext();
      setSolid(!!extra.solid);
      if (coming !== !!extra.coming) { coming = !coming; mapKey = ''; }
      meta = m || {};
      if (t !== theme) {
        const other = (!!theme.id && t?.id !== theme.id) || [...walkers.values()].some((w) => w.exit); // not when a file of the same theme was edited
        theme = t || {};
        cfg = settings(theme);
        mapKey = '';
        levels = {};
        if (other) enterAgain();
      }
      const known = first; first = false;
      const ids = new Set(workers.map((w) => w.id));
      // A worker that is gone walks out through the gate when the world has one; otherwise it vanishes at once.
      for (const [id, w] of walkers) {
        if (ids.has(id) || w.leaving) continue;
        effects.forget(id);
        const handing = map && w.x !== undefined && w.m && canHand(w, w.m);
        if (handing || (map && map.gate && w.x !== undefined && w.m)) Object.assign(w, { leaving: true }, w.give ? {} : { room: null, spot: null, path: null });
        else walkers.delete(id);
      }
      for (const id of looks.keys()) if (!ids.has(id) && !walkers.has(id)) looks.delete(id);
      for (const m of workers) {
        const w = walkers.get(m.id);
        if (!w) {
          const now = Date.now(), turn = known ? now : Math.min(now + 5000, Math.max(now, nextEntrance));
          walkers.set(m.id, { fresh: !known, enter: !known, ...(turn > now && { wait: turn - now }) });
          if (!known) nextEntrance = turn + NEXT_ENTRANCE_MS;
        } else if (w.leaving) Object.assign(w, { leaving: false, goneAt: 0, path: null, room: null, give: null, gave: false }); // came back before it was out
      }
    }

    // Forgets everyone at once, without walking out. The next workers are placed where they are, as on a first load.
    function clear() {
      follow(null); hovered = lingering = null;
      walkers.clear(); effects.clear();
      workers = [];
      first = true;
    }

    // Before another theme takes over everyone disappears, each in the way the theme's `depart` says. Returns how long that takes, in ms.
    function depart() {
      if (!walkers.size || globalThis.FolkEffects.calm()) return 0;
      const now = Date.now(), all = [...walkers.values()].filter((w) => w.x !== undefined && w.m);
      let longest = 0;
      hovered = lingering = null; follow(null);
      for (const w of all) {
        const how = howFor('depart', EXIT, w.m), at = now + Math.random() * EXIT_SPREAD_MS;
        w.path = []; w.give = w.take = null;
        w.exit = { at, ms: how.ms, move: how.move, effect: how.effect, face: w.face || 'right' };
        longest = Math.max(longest, at + how.ms - now);
      }
      return longest;
    }
    // Its effect starts at the moment it goes, which is not the same for everyone.
    function exitStep(w, now) {
      if (now < w.exit.at || w.exit.begun) return;
      w.exit.begun = true;
      if (effects.allowed(theme, w.exit.effect)) effects.start(theme, w.exit.effect, { from: { ...placeOf(w), up: 0 }, now });
    }

    // In another theme the old places mean nothing: everyone comes in through its gate, one after another. Without a gate
    // they stand in their rooms at once.
    function enterAgain() {
      setZoom('fit'); effects.clear();
      const step = Math.min(150, 2500 / (walkers.size || 1));
      let i = 0;
      for (const [id, w] of [...walkers]) {
        if (w.leaving) walkers.delete(id);
        else walkers.set(id, { enter: true, wait: step * i++ });
      }
    }
    const worldReady = () => !coming && !art.pending && (!painter || painter.upToDate());

    // Switches between flat and 3D. Without WebGL the world stays flat.
    function setSolid(on) {
      if (on === !!painter || (on && painterFailed)) return;
      if (painter) { painter.destroy(); painter = null; }
      if (on) {
        painter = newPainter();
        if (!painter) return;
      }
      mapKey = '';
      setZoom('fit');
    }
    function newPainter() {
      try { return globalThis.FolkWorld3D.create(container, canvas, { tileArt, tileColors, palette: () => cfg?.palette || {}, picture: pieceStill, settled: () => !art.pending }); }
      catch (err) { painterFailed = true; console.warn('[world] 3D is not available, drawing flat:', err.message); return null; }
    }

    // ---------- the next world, made while this one goes on ----------

    // It is made by the same functions as always, which then work on another theme and map for a moment: `own` holds those.
    const SLICE_MS = 7, SLOW_SLICE_MS = 100; // work at a time, so every frame of the world on the screen is in time. Where frames take long anyway it gets as much time as they do.
    let next = null; // { theme, text, solid, own, painter, made, part, off }
    const isFor = (job, t, solid) => !!t && job.solid === (!!solid && !painterFailed) && (t === job.theme || (t.id === job.theme.id && JSON.stringify(t) === job.text));
    const mine = () => ({ theme, cfg, map, mapKey, bg, looks, coasts, scattered, beyond, levels });
    const putMine = (o) => { ({ theme, cfg, map, mapKey, bg, looks, coasts, scattered, beyond, levels } = o); };
    function inside(job, work) {
      const kept = mine();
      putMine(job.own);
      try { return work(); } finally { job.own = mine(); putMine(kept); }
    }

    // Makes the world of a theme, so that update() can show it at once. Resolves to whether that worked out.
    async function prepare(t, { solid = false } = {}) {
      if (next && !next.off && isFor(next, t, solid)) { next.theme = t; return next.promise; }
      forgetNext();
      const job = next = { theme: t, text: JSON.stringify(t), solid: solid && !painterFailed, own: { theme: t, cfg: settings(t), map: null, mapKey: '', bg: null, looks: new Map(), coasts: {}, scattered: {}, beyond: {}, levels: {} }, painter: null, made: null, part: 0, off: false };
      job.promise = work(job).catch((err) => { console.error('could not make the next world ahead', err); if (next === job) forgetNext(); return false; });
      return job.promise;
    }
    async function work(job) {
      await preload(job.theme, base);
      job.steps = steps(job);
      let rested = performance.now();
      while (!job.off) {
        const now = performance.now(), until = now + Math.min(SLOW_SLICE_MS, Math.max(SLICE_MS, now - rested));
        let step;
        do { step = inside(job, () => job.steps.next()); } while (!step.done && performance.now() < until);
        if (step.done) { job.part = 1; job.made = step.value; return true; }
        job.part = Math.max(job.part, step.value || 0);
        rested = performance.now();
        await new Promise((r) => setTimeout(r, 0));
      }
      return false;
    }
    function* steps(job) {
      updateLevels(Date.now(), true);
      mapKey = keyOf(crowds());
      map = layRooms(theme, cfg, crowds());
      yield 0.02;
      const coastline = globalThis.FolkShore.fieldSteps(theme, map);
      let it; while (!(it = coastline.next()).done) yield 0.05;
      map.shore = it.value;
      if (!job.solid) {
        const picturing = coastSteps(map);
        while (!picturing.next().done) yield 0.4;
        bg = drawBackground(map); yield 0.7;
        makeScatter(); yield 0.85;
        makeBeyond(); yield 0.95;
        for (const m of workers) { lookOf(m); yield 0.98; }
        return {};
      }
      const brush = painter || (job.painter = newPainter());
      if (!brush) throw new Error('no 3D here');
      if (job.painter) brush.canvas.style.visibility = 'hidden';
      const people = [];
      for (const m of workers) { const look = lookOf(m); people.push({ id: m.id, look, prop: null, size: L().sprite(theme, m).size || 1 }); yield 0.1; }
      const making = brush.ahead(map, theme, people);
      job.stop = () => inside(job, () => making.return());
      let part; while (!(part = making.next()).done) yield 0.1 + part.value * 0.9;
      job.stop = null;
      return part.value;
    }
    function forgetNext() {
      const job = next;
      next = null;
      if (!job) return;
      job.off = true;
      if (job.stop) job.stop(); else job.made?.drop?.();
      job.painter?.destroy();
    }
    // Puts the world that is ready in place of this one.
    function enterNext(t) {
      const job = next, other = !!theme.id && t.id !== theme.id;
      next = null;
      if (painter && !job.solid) { painter.destroy(); painter = null; }
      if (job.painter) { painter = job.painter; painter.canvas.style.visibility = ''; }
      putMine({ ...job.own, theme: t });
      painter?.show(job.made);
      coming = false;
      if (other || [...walkers.values()].some((w) => w.exit)) enterAgain(); else setZoom('fit');
    }

    // How many workers each room should hold, and from that each room's crowd level. A level goes up at once and
    // down only after SHRINK_MS, so furniture and walls do not flicker while workers come and go.
    function updateLevels(now, anew = false) {
      const demand = {};
      for (const m of workers) {
        const w = anew ? null : walkers.get(m.id);
        const id = L().station(theme, m, w && w.room);
        demand[id] = (demand[id] || 0) + 1;
      }
      for (const id of Object.keys(theme.stations || {})) {
        const want = crowdLevel(theme, cfg, id, demand[id] || 0);
        const cur = levels[id] || (levels[id] = { level: 0, lowSince: 0 });
        if (want > cur.level) { cur.level = want; cur.lowSince = 0; }
        else if (want === cur.level) cur.lowSince = 0;
        else if (!cur.lowSince) cur.lowSince = now;
        else if (now - cur.lowSince >= SHRINK_MS) { cur.level = want; cur.lowSince = 0; }
      }
    }

    const crowds = () => Object.fromEntries(Object.entries(levels).map(([id, l]) => [id, l.level]));
    const keyOf = (lv) => art.version + '|' + JSON.stringify([theme.world, theme.stations, lv, FolkShow.on('clouds')]);

    // Rebuilds the rooms and the drawn background when the theme, the loaded art or a room's crowd level changes.
    function ensureMap(now) {
      if (map) updateLevels(now);
      const lv = crowds(), key = keyOf(lv);
      if (key === mapKey && map) return;
      mapKey = key;
      askArt(theme, cfg, (kind, id) => want(kind, id, base));
      const old = map;
      map = layout(theme, cfg, lv);
      if (painter) painter.build(map, theme); else if (!coming) bg = drawBackground(map);
      if (old) keepPlaces(old);
      if (zoom === 'fit') fit();
    }

    // After a rebuild, workers move along with their room. Those on their way somewhere, or whose place in a changed
    // room is now under furniture, pick a spot again from where they stand.
    function keepPlaces(old) {
      for (const w of walkers.values()) {
        if (w.x === undefined) continue;
        const t = old.at(Math.floor(w.x / T), Math.floor(w.y / T));
        const was = t && t.room && old.rooms[t.room], is = was && map.rooms[was.id];
        if (is) {
          const dx = (is.x0 - was.x0) * T, dy = (is.y0 - was.y0) * T;
          w.x += dx; w.y += dy;
          if (w.spot) w.spot = [w.spot[0] + dx / T, w.spot[1] + dy / T];
        }
        // A stool stands on a blocked tile, so the room's own spots count too.
        const kept = is && w.spot && (map.walkable(w.spot[0], w.spot[1]) || is.spots.some((p) => sameTile(spotTile(is, p), w.spot)));
        const settled = kept && w.room === was.id && !(w.path && w.path.length);
        if (!settled) { w.room = null; w.path = null; }
      }
    }

    function tileArt(t) {
      const room = t.room && map.rooms[t.room];
      if (t.art) return t.art;
      if (t.type === 'floor') return room ? room.floor : cfg.floor;
      if (t.type === 'wall') return room ? (t.top ? room.wallTop : room.wall) : cfg.wall;
      return cfg[t.type];
    }

    // The colours a tile's art is made of, most used first, so 3D tiles match the flat ones. Outlines are left out.
    // The colours of a tile, most of it first. part: [column, row, columns, rows], to look at one piece of it only.
    function tileColors(id, type, shared = cfg.palette, part = null) {
      const a = art.tiles[id];
      if (!a) return [PLAIN[type] || PLAIN.floor];
      const palette = { ...a.colors, ...shared }; // as in 2D: the palette comes before the file's own colours
      const count = {};
      const rows = a.frames.default[0], [i, j, nx, ny] = part || [0, 0, 1, 1], cut = (list, k, n) => list.slice(Math.floor((k * list.length) / n), Math.max(Math.floor(((k + 1) * list.length) / n), Math.floor((k * list.length) / n) + 1));
      for (const ch of cut(rows, j, ny).map((row) => cut(row, i, nx)).join('')) if (ch !== 'O' && palette[ch]) count[ch] = (count[ch] || 0) + 1;
      const list = Object.keys(count).sort((p, q) => count[q] - count[p]).slice(0, 3).map((ch) => palette[ch]);
      return list.length ? list : [PLAIN[type] || PLAIN.floor];
    }

    // A furniture piece as a still picture: what 3D shows for a piece that has no model.
    function pieceStill(id) {
      const a = art.furniture[id];
      return a ? picture(a, 0, cfg.palette, 'f/' + id) : null;
    }

    const slides = () => cfg.endless && !!globalThis.FolkTraffic.passingOf(theme)?.ground; // the ground moves, so it is drawn under the map every time
    function drawBackground(mp) {
      const c = document.createElement('canvas');
      c.width = mp.W * T; c.height = mp.H * T;
      const ctx = c.getContext('2d'), sea = coast(mp);
      if (sea) { drawSea(ctx, mp); ctx.drawImage(sea.still, -sea.far, -sea.far); }
      for (let y = 0; y < mp.H; y++) for (let x = 0; x < mp.W; x++) {
        const t = mp.tiles[y][x];
        if ((sea || slides()) && t.type === 'outside') continue;
        const id = tileArt(t), a = art.tiles[id];
        const r = t.room && mp.rooms[t.room];
        if (r?.plan && t.type === 'wall' && !t.edge) { drawHull(ctx, mp, r, t, x, y, a, id); continue; }
        if (a) ctx.drawImage(picture(a, 0, r ? r.palette : cfg.palette, 't/' + id + (r ? r.paletteKey : '')), x * T, y * T);
        else { ctx.fillStyle = PLAIN[t.type]; ctx.fillRect(x * T, y * T, T, T); }
        if (t.type === 'outside') addClouds(ctx, x, y, 1);
      }
      for (const e of mp.edges) {
        const a = art.furniture[e.id];
        if (!a) continue;
        const [x, y, w, h] = !e.half ? [0, 0, T, T] : e.down ? [0, e.half > 0 ? T / 2 : 0, T, T / 2] : [e.half > 0 ? T / 2 : 0, 0, T / 2, T];
        ctx.drawImage(picture(a, 0, cfg.palette, 'f/' + e.id), x, y, w, h, e.x * T + x, e.y * T + y, w, h);
      }
      // Rugs and wall pieces that do not move are part of the background; standing pieces are drawn with the folk.
      for (const layer of ['floor', 'wall']) for (const f of mp.furniture) {
        const a = art.furniture[f.id];
        if (a && f.layer === layer && !f.animated && !changes(f.id)) ctx.drawImage(picture(a, 0, cfg.palette, 'f/' + f.id), f.x * T, f.y * T);
      }
      return c;
    }

    // The coast of `world.shore` as pictures, made once for every map: { still, foam, far }, far in pixels. Null without one.
    function coast(mp) {
      const steps = coastSteps(mp);
      for (;;) { const { done, value } = steps.next(); if (done) return value; }
    }
    function* coastSteps(mp) {
      if (!mp.shore) return null;
      const ground = art.tiles[mp.shore.tile], path = art.tiles[mp.shore.paths?.tile];
      if ((!ground || (mp.shore.paths && !path)) && art.pending) return null; // it is slow to make, so not before its tiles are here
      if (coasts.from !== mp.shore || coasts.ground !== ground || coasts.path !== path) {
        const made = yield* globalThis.FolkShore.pictureSteps(mp.shore, mp, T, ground && picture(ground, 0, cfg.palette, 't/' + mp.shore.tile), path && picture(path, 0, cfg.palette, 't/' + mp.shore.paths.tile));
        coasts = { from: mp.shore, ground, path, made: { ...made, far: globalThis.FolkShore.FAR * T } };
      }
      return coasts.made;
    }
    // The outside tiles under the whole map, also under rooms, for a coast to lie on.
    function drawSea(ctx, mp) {
      for (let y = 0; y < mp.H; y++) for (let x = 0; x < mp.W; x++) { const id = mp.outsideArt(x, y) || cfg.outside, a = art.tiles[id]; if (a) ctx.drawImage(picture(a, 0, cfg.palette, 't/' + id), x * T, y * T); }
      addClouds(ctx, 0, 0, Math.max(mp.W, mp.H));
    }
    // What of the coast lies past the edge of the map, and the foam, which moves.
    function drawCoast(ctx, now) {
      const sea = coast(map);
      if (!sea) return;
      if (cfg.endless) {
        ctx.save(); ctx.beginPath();
        onScreen(ctx, null, (x, y, w, h) => ctx.rect(x, y, w, h));
        ctx.clip(); ctx.drawImage(sea.still, -sea.far, -sea.far); ctx.restore();
      }
      if (!sea.foam.length) return;
      ctx.drawImage(sea.foam[globalThis.FolkShore.foamFrame(map.shore, now)], -sea.far, -sea.far);
      for (const f of map.furniture) if (f.layer !== 'stand' && !f.animated && (map.at(f.x, f.y)?.type || 'outside') === 'outside') drawPiece(ctx, f, now); // bridges and roofs go over it
    }

    // The theme's clouds of colour over `n` by `n` outside tiles, counted from the top left of the world.
    function addClouds(ctx, x, y, n) {
      const clouds = globalThis.FolkSky.clouds(theme, true, 80 * T / 2);
      if (!clouds) return;
      const of = clouds.canvas.width / clouds.tiles, at = (v) => (((v % clouds.tiles) + clouds.tiles) % clouds.tiles) * of;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(clouds.canvas, at(x), at(y), n * of, n * of, x * T, y * T, n * T, n * T);
      ctx.restore();
    }

    // A wall of a drawn outline: corners towards the outside are cut off slantwise, and the outer edge gets a line.
    function drawHull(ctx, mp, r, t, x, y, a, id) {
      const free = (dx, dy) => { const n = mp.at(x + dx, y + dy); return !n || n.room !== r.id; };
      const [up, right, down, left] = [free(0, -1), free(1, 0), free(0, 1), free(-1, 0)];
      const px = x * T, py = y * T, tl = [px, py], tr = [px + T, py], br = [px + T, py + T], bl = [px, py + T];
      const shape = r.square ? null : up && left && !down && !right ? [tr, br, bl] : up && right && !down && !left ? [tl, br, bl] : down && left && !up && !right ? [tl, tr, br] : down && right && !up && !left ? [tl, tr, bl] : null;
      const back = !mp.shore && art.tiles[mp.outsideArt?.(x, y) || cfg.outside]; // a coast is already there
      if (back) ctx.drawImage(picture(back, 0, cfg.palette, 't/' + (mp.outsideArt?.(x, y) || cfg.outside)), px, py);
      if (shape && !mp.shore) addClouds(ctx, x, y, 1);
      ctx.save();
      if (shape) { ctx.beginPath(); shape.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.clip(); }
      if (a) ctx.drawImage(picture(a, 0, r.palette, 't/' + id + r.paletteKey), px, py); else { ctx.fillStyle = PLAIN.wall; ctx.fillRect(px, py, T, T); }
      ctx.restore();
      ctx.strokeStyle = r.palette.O; ctx.lineWidth = 1.5; ctx.beginPath();
      if (shape) { const slant = up && left ? [bl, tr] : up && right ? [tl, br] : down && left ? [tl, br] : [bl, tr]; ctx.moveTo(...slant[0]); ctx.lineTo(...slant[1]); }
      else for (const [on, p, q] of [[up, tl, tr], [right, tr, br], [down, bl, br], [left, tl, bl]]) if (on) { ctx.moveTo(...p); ctx.lineTo(...q); }
      ctx.stroke(); ctx.lineWidth = 1;
    }

    function drawPiece(ctx, f, now, shake = 0) {
      const id = artNow(f), a = art.furniture[id], n = a?.frames.default.length;
      if (!a) return;
      const frame = n > 1 ? Math.floor((now + f.phase) / f.ms) % n : 0;
      ctx.drawImage(picture(a, frame, cfg.palette, 'f/' + id), (f.x + shake) * T, f.y * T);
    }

    // ---------- spots and walking ----------

    // A free spot for the worker's activity, then any free spot. Past the spots, workers stand around on free floor,
    // every other tile first so they do not touch, and away from the doors. Past that they share the least used tiles.
    // A subagent picks what is nearest its parent when the parent is in the same room.
    // A person drawn bigger than a tile (a session) also takes the tiles left and right of its own, so nobody stands
    // inside it, and it keeps clear of folk on those tiles itself.
    function pickSpot(room, m, id) {
      const taken = new Map(), wideAt = new Set();
      for (const [other, w] of walkers) {
        if (other === id || !w.spot || w.room !== room.id) continue;
        const k = w.spot.join(',');
        taken.set(k, (taken.get(k) || 0) + 1);
        if (w.m && L().role(theme, w.m).size > 1) wideAt.add(k);
      }
      const wide = L().role(theme, m).size > 1;
      const side = (t) => [[t[0] - 1, t[1]], [t[0] + 1, t[1]]].map((q) => q.join(','));
      const used = (t) => (taken.get(t.join(',')) || 0)
        + side(t).filter((k) => wideAt.has(k) || (wide && taken.get(k))).length;
      const parent = m.parent && walkers.get(m.parent);
      const near = parent && parent.room === room.id && parent.spot;
      const dist = (t) => (near ? Math.abs(t[0] - near[0]) + Math.abs(t[1] - near[1]) : 0);
      const byNear = (list) => (near ? [...list].sort((p, q) => dist(p.tile) - dist(q.tile)) : list);
      const spots = room.spots.map((p) => ({ tile: spotTile(room, p), face: p.face, for: Array.isArray(p.for) ? p.for : null, pose: p.pose, prop: p.prop, wear: p.wear }));
      const free = (s) => !used(s.tile);
      // Resting places come in kinds, such as a chair and a bed: take any that is free, so a room fills up mixed.
      if (m.state === 'sleepy') {
        const rest = spots.filter((s) => s.pose && free(s));
        if (rest.length) return rest[Math.floor(Math.random() * rest.length)];
      }
      const mine = spots.filter((s) => s.for && s.for.includes(m.activity));
      const general = spots.filter((s) => !s.for);
      const chosen = byNear(mine).find(free) || byNear(general).find(free) || byNear(spots).find(free);
      if (chosen) return chosen;
      const isSpot = new Set(spots.map((s) => s.tile.join(',')));
      const byDoor = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([a, b]) => (map.at(a, b) || {}).type === 'door');
      const floor = [];
      for (let y = room.y0 + 1; y < room.y1; y++) for (let x = room.x0 + 1; x < room.x1; x++) {
        if (map.at(x, y)?.type === 'floor' && map.reachable(x, y) && !isSpot.has(x + ',' + y)) floor.push({ t: [x, y], rank: (byDoor(x, y) ? 2 : 0) + ((x + y) % 2) });
      }
      if (!floor.length) return { tile: spots.length ? spots[0].tile : [room.x0 + 1, room.y0 + 1], crowded: true };
      floor.sort((p, q) => p.rank - q.rank || dist(p.t) - dist(q.t) || hash(id + p.t) - hash(id + q.t));
      const open = floor.find((f) => !used(f.t));
      if (open) return { tile: open.t, face: open.t[0] > room.x0 + room.w / 2 ? 'left' : 'right' };
      const least = floor.reduce((best, f) => (used(f.t) < used(best.t) ? f : best), floor[0]);
      return { tile: least.t, crowded: true };
    }

    function moveTo(w, m, id, roomId, now) {
      const room = map.rooms[roomId];
      if (!room) return;
      const spot = pickSpot(room, m, id);
      w.room = roomId; w.spot = spot.tile; w.pose = spot.pose || null; w.prop = spot.prop || null; w.wear = spot.wear || null; w.face = spot.face === 'left' ? 'left' : 'right'; w.activity = m.activity;
      w.jitter = spot.crowded ? [(hash(id + 'x') % 9) - 4, (hash(id + 'y') % 5) - 2] : [0, 0];
      if (w.x === undefined) {
        const viaGate = w.enter && map.gate, shown = w.fresh ? entranceOf(m) : null;
        const beside = shown?.helpers === 'parent' && m.parent ? placeBeside(walkers.get(m.parent), id) : null;
        const from = beside || (viaGate ? map.gate.edge : spot.tile);
        w.enter = false; w.path = [];
        Object.assign(w, feet(from)); w.arrivedAt = now;
        if (shown) comeIn(w, m, shown, now); else if (viaGate) w.enteredAt = now; // fades in
        if (from === spot.tile) return;
      }
      walkTo(w, m, id, spot.tile);
    }

    // How someone new comes in: the theme's `arrive`, with its own values for sessions and helpers. null: only a short fade.
    function entranceOf(m) {
      if (!FolkShow.on('entrance') || globalThis.FolkEffects.calm()) return null;
      return howFor('arrive', ENTRANCE, m);
    }
    // `arrive` or `depart` of the theme for this worker, over the defaults.
    function howFor(field, normal, m) {
      const own = theme[field] && typeof theme[field] === 'object' ? theme[field] : {}, role = own[m.parent ? 'helper' : 'session'];
      const a = { ...normal, ...own, ...(role && typeof role === 'object' ? role : {}) };
      return { ...a, ms: Math.min(field === 'depart' ? 3 : 8, Math.max(0.2, +a.seconds || normal.seconds)) * 1000 };
    }
    function comeIn(w, m, how, now) {
      w.arrive = { at: now, ms: how.ms, move: how.move };
      if (effects.allowed(theme, how.effect)) effects.start(theme, how.effect, { from: { ...placeOf(w), up: 0 }, now });
    }
    // Where a worker is in tiles, from the middle of its tile.
    const placeOf = (w) => ({ x: w.x / T, y: w.y / T - 5 / T });
    const arriving = (w, now) => !!w.arrive && now < w.arrive.at + w.arrive.ms;

    // A free tile next to someone, the nearest first and beside it rather than behind.
    function placeBeside(p, id) {
      if (!p || p.leaving || p.x === undefined || !p.spot) return null;
      const taken = new Set([...walkers].filter(([other, w]) => other !== id && w.spot).map(([, w]) => w.spot.join(',')));
      const [x, y] = p.spot, near = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const t = map.at(x + dx, y + dy);
        if ((dx || dy) && t?.type === 'floor' && t.room === p.room && map.reachable(x + dx, y + dy) && !taken.has(`${x + dx},${y + dy}`)) near.push({ t: [x + dx, y + dy], far: Math.hypot(dx, dy * 1.3) + (dx ? 0 : 0.8) });
      }
      return near.sort((a, b) => a.far - b.far)[0]?.t || null;
    }

    // ---------- handing over ----------

    // A finished helper brings something to its session's character before it goes. The theme's `handover` says what.
    const canHand = (w, m) => !!(cfg.handover && !w.gave && m.parent && FolkShow.on('handover') && !arriving(w, Date.now()) && placeBeside(walkers.get(m.parent), m.id));
    function handOver(w, m, id, now, dt) {
      const p = m.parent && walkers.get(m.parent), over = () => { w.gave = true; w.give = null; w.arrivedAt = now; return false; };
      if (w.gave || (!w.give && !canHand(w, m))) return false;
      if (!p || p.leaving || !p.spot || (w.give && now - w.give.since > HANDOVER.maxMs)) return over();
      const place = p.spot.join(',');
      if (!w.give || (w.give.place !== place && !w.give.at)) { // on its way, also when the other one moves on
        const goal = placeBeside(p, id);
        if (!goal) return over();
        w.give = { since: w.give?.since || now, place, prop: L().handed(theme, m) };
        Object.assign(w, { room: p.room, spot: goal, pose: null, wear: null, jitter: [0, 0] });
        walkTo(w, m, id, goal);
        return true;
      }
      if (w.path.length) { step(w, dt); return true; }
      if (p.path?.length || arriving(p, now)) return true; // waits for the other one to stand still
      if (!w.give.at) {
        const ms = Math.min(10, Math.max(0.4, +cfg.handover.seconds || HANDOVER.seconds)) * 1000, keep = Math.min(30, Math.max(0, +(cfg.handover.keep ?? HANDOVER.keep))) * 1000;
        Object.assign(w.give, { at: now, ms });
        p.take = { at: now, half: now + ms / 2, until: now + ms + keep, busy: now + ms, prop: w.give.prop, back: p.face };
        w.toward = [p.x - w.x, p.y - w.y]; p.toward = [w.x - p.x, w.y - p.y];
        w.face = p.x < w.x ? 'left' : 'right'; if (!p.pose) p.face = p.x < w.x ? 'right' : 'left';
        if (effects.allowed(theme, cfg.handover.effect)) { const a = placeOf(w), b = placeOf(p); effects.start(theme, cfg.handover.effect, { from: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, up: 0.6 }, now }); }
      }
      return now - w.give.at < w.give.ms || over();
    }

    function walkTo(w, m, id, tile) {
      const from = [Math.floor(w.x / T), Math.floor(w.y / T)];
      w.path = findPath(map, from, tile);
      if (cfg.travel?.free) w.path = straighten(map, from, w.path);
      const pace = 0.85 + (hash(id) % 30) / 100;
      const len = w.path.reduce((sum, p, i) => sum + Math.hypot(p[0] - (w.path[i - 1] || from)[0], p[1] - (w.path[i - 1] || from)[1]), 1);
      w.speed = Math.max(WALK_SPEED * T * pace * (m.state === 'sleepy' ? 0.6 : 1), (len * T) / (MAX_WALK_MS / 1000));
    }

    const anyLeaving = () => [...walkers.values()].some((w) => w.leaving);

    // A worker that is gone walks to the gate's end of the path, fades out there, and is forgotten.
    function leave(w, id, now, dt) {
      if (w.x === undefined) { walkers.delete(id); return; }
      if (frozen(id, w, now)) { w.goneAt = 0; return; } // fully visible while it is read, also halfway its fade
      if (handOver(w, w.m, id, now, dt)) return;
      if (!map.gate) { walkers.delete(id); return; }
      if (w.goneAt) { if (now - w.goneAt >= GATE_FADE_MS) walkers.delete(id); return; }
      if (!w.path || !w.path.length) {
        const [ex, ey] = map.gate.edge;
        if (Math.floor(w.x / T) === ex && Math.floor(w.y / T) === ey) { w.goneAt = now; return; }
        walkTo(w, w.m, id, map.gate.edge);
      }
      step(w, dt);
    }

    // Out of doors, or in a doorway on the way there: where the theme's `world.travel` clothes and moves count.
    const isOut = (w) => { const t = map.at(Math.floor(w.x / T), Math.floor(w.y / T)); return !t || t.type === 'outside' || t.type === 'corridor' || (t.type === 'door' && !!cfg.travel?.free); };

    // Tired people walk slower.
    const tiredness = (m) => (FolkShow.on('tired') ? L().tiredness(theme, m) : null);
    const tempo = (w) => Math.min(2, Math.max(0.3, +tiredness(w.m)?.pace || 1));

    // Moves a worker along its path at its speed.
    function step(w, dt) {
      let left = w.speed * dt * tempo(w) * (isOut(w) ? Math.min(5, Math.max(0.2, +cfg.travel?.speed || 1)) : 1);
      while (left > 0 && w.path.length) {
        const p = feet(w.path[0]);
        const dx = p.x - w.x, dy = p.y - w.y, d = Math.hypot(dx, dy);
        if (d > 0.5) w.heading = [dx / d, dy / d];
        if (Math.abs(dx) > 0.5) w.facing = dx < 0 ? 'left' : 'right';
        if (d <= left) { w.x = p.x; w.y = p.y; w.path.shift(); left -= d; }
        else { w.x += (dx / d) * left; w.y += (dy / d) * left; left = 0; }
      }
    }

    const frozen = (id, w, now) => id !== following && (hovered === id || (lingering === id && now < w.lingerUntil));

    function advance(w, m, id, now, dt) {
      const dwell = L().scene(theme).dwell;
      const walking = w.path && w.path.length > 0;
      if (w.exit) { exitStep(w, now); return; }
      if (frozen(id, w, now)) return;
      if (w.wait !== undefined) { // its new world comes first, then its turn
        if (!worldReady() || (w.wait -= dt * 1000) > 0) return;
        delete w.wait;
      }
      if (arriving(w, now)) return;
      if (w.take) { if (now < w.take.busy) return; if (!w.take.done) { w.take.done = true; if (!w.pose) w.face = w.take.back; } if (now >= w.take.until) w.take = null; }
      if (m.state === 'done') { if (handOver(w, m, id, now, dt)) return; }
      else if (w.give || w.gave) { Object.assign(w, { give: null, gave: false, room: null, path: [] }); return; } // works again
      if (!walking) {
        const next = L().station(theme, m, w.room);
        const spotWrong = w.room === next && w.activity !== m.activity && m.state === 'working' && !spotFits(w, m);
        if (!w.room || ((next !== w.room || spotWrong) && now - w.arrivedAt >= dwell)) moveTo(w, m, id, next, now);
        if (w.room === next && !spotWrong) w.activity = m.activity; // a wrong spot stays noted until it may move
        return;
      }
      if (now < (w.pausedUntil || 0)) return; // stops to greet someone
      step(w, dt);
      if (!w.path.length) w.arrivedAt = now; // the least stay counts from arrival
    }

    // The theme's `world.travel.effect` plays where someone gets into or out of the travel clothes.
    function changeOutfit(w, now) {
      const effect = cfg.travel?.effect;
      if (effect === undefined || w.x === undefined) return;
      const out = isOut(w), before = w.out;
      w.out = out;
      if (before !== undefined && before !== out && w.path?.length && !w.exit && effects.allowed(theme, effect)) effects.start(theme, effect, { from: { ...placeOf(w), up: 0.45 }, now });
    }

    // Whether the spot the worker stands at still suits its activity (spots without a `for` suit everything).
    function spotFits(w, m) {
      const room = map.rooms[w.room];
      const s = room && room.spots.find((p) => sameTile(spotTile(room, p), w.spot));
      return !s || !Array.isArray(s.for) || s.for.includes(m.activity);
    }

    // ---------- drawing ----------

    const fitScale = () => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(container.clientWidth / (map.W * T), container.clientHeight / (map.H * T))));

    function fit() {
      if (!map) return;
      const cw = container.clientWidth, chh = container.clientHeight;
      if (!cw || !chh) return;
      if (painter) { painter.fit(map); return; }
      scale = fitScale();
      panX = (cw - map.W * T * scale) / 2;
      panY = (chh - map.H * T * scale) / 2;
    }

    // Zooms around a point on screen (the middle by default), so that point stays put.
    function setZoom(z, at) {
      if (z === 'fit') { follow(null); zoom = 'fit'; fit(); }
      else {
        const [cx, cy] = at || [container.clientWidth / 2, container.clientHeight / 2];
        if (painter) {
          painter.zoomTo(+z || 1, cx, cy);
          zoom = scaleNow(); // the painter has its own limits
          if (opts.onZoom) opts.onZoom(zoom);
          return;
        }
        // Out to a bit more than the whole map, not until it is a speck.
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, map ? fitScale() / 1.2 : 0, +z || 1));
        zoom = next;
        panX = cx - (cx - panX) * (next / scale); panY = cy - (cy - panY) * (next / scale);
        scale = next;
      }
      if (opts.onZoom) opts.onZoom(zoom);
    }

    // Keeps the view on one person until something else moves the view. null lets go.
    const INFO_MS = 500; // a room's box stays this long after the mouse leaves it
    const FOLLOW_SCALE = 2.6; // comes at least this close
    function follow(id) {
      if (id === following) return;
      following = id && walkers.has(id) ? id : null;
      if (!following) return;
      setHover(null); lingering = null; clicked = id; // it walks on, also with the mouse still on it
      followZoom = scaleNow() < FOLLOW_SCALE ? FOLLOW_SCALE : null;
    }
    function followStep(dt) {
      const w = following && walkers.get(following);
      if (!w || w.goneAt || w.x === undefined) { follow(null); return; }
      const ease = 1 - Math.exp(-dt * 4), cw = container.clientWidth, chh = container.clientHeight;
      if (followZoom) {
        const next = scaleNow() * (followZoom / scaleNow()) ** ease;
        setZoom(next);
        if (Math.abs(next / followZoom - 1) < 0.02 || Math.abs(scaleNow() / next - 1) > 0.02) followZoom = null; // there, or at the limit
      }
      if (painter) { painter.look(w.x, w.y, ease); return; }
      panX += (cw / 2 - w.x * scale - panX) * ease;
      panY += (chh / 2 - (w.y - T / 2) * scale - panY) * ease;
    }

    // A point in the world on the screen; up is how far it is above the floor, in art pixels.
    const toScreen = (x, y, up = 0) => (painter ? painter.project(x, y, up) : [panX + x * scale, panY + (y - up) * scale]);
    const scaleNow = () => (painter ? painter.scale() : scale);
    const headUp = (w) => T * (w.size || 1) * (painter ? painter.tall * (w.height || 1) : 1);
    const labels = globalThis.FolkLabels.create({ toScreen, headUp });

    let movedAt = -1e9; // when someone last dragged or zoomed
    function frame(nowPerf) {
      if (!alive) return;
      requestAnimationFrame(frame);
      const least = FolkShow.frameMs(held.size > 0 || nowPerf - movedAt < 300);
      if (least && nowPerf - (frame.last || 0) < least - 4) return;
      const dt = Math.min(0.25, (nowPerf - (frame.last || nowPerf)) / 1000);
      frame.last = nowPerf;
      if (painter) FolkShow.drew(nowPerf, !painter.upToDate());
      const cw = container.clientWidth, chh = container.clientHeight;
      if (!cw || !chh || !S() || !L()) return;
      const now = Date.now();
      ensureMap(now);
      const dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(chh * dpr)) {
        canvas.width = Math.round(cw * dpr); canvas.height = Math.round(chh * dpr);
        if (zoom === 'fit') fit();
      }
      const started = FolkDebug.begin(painter?.gl);
      moveByKeys(dt);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;

      const drawn = [];
      for (const m of workers) {
        const w = walkers.get(m.id);
        if (!w) continue;
        w.m = m;
        const standing = w.x !== undefined && !w.exit && !w.path?.length && !arriving(w, now) && !w.give;
        if (w.x !== undefined) w.at = [w.x / T + (w.hop?.x || 0), w.y / T - 5 / T + (w.hop?.y || 0)];
        if (w.at) effects.turn(theme, map, m, w, !!painter, now);
        if (w.at) effects.outcome(theme, map, m, w, standing, !!painter, now); // before the next work sends it elsewhere
        advance(w, m, m.id, now, dt);
        changeOutfit(w, now);
        if (w.x === undefined) continue;
        if (standing && (m.state === 'working' || m.state === 'alert') && !w.path.length && !w.take) effects.work(theme, map, m, w, L().sprite(theme, m).prop, !!painter, now);
        if (w.key !== bubbleKey(m)) { const seen = w.key !== undefined || w.fresh; if (seen) w.bubbleAt = now; w.key = bubbleKey(m); w.since = seen ? now : m.last || now; }
        drawn.push({ m, w });
      }
      const wereLeaving = anyLeaving();
      for (const [id, w] of walkers) {
        if (!w.leaving) continue;
        if (w.exit) exitStep(w, now); else leave(w, id, now, dt);
        if (walkers.has(id)) drawn.push({ m: w.m, w });
      }
      const allLeft = wereLeaving && !anyLeaving();
      life.update(theme, drawn, now);
      pets.update(theme, map, drawn, now, dt);
      traffic.update(theme, now);
      tally.update(theme, map, drawn, now);
      if (following) followStep(dt);
      pointAt(now);
      if (painter) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawSolid(ctx, drawn, now, dt); }
      else if (!coming) { ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * panX, dpr * panY); const fx = drawFlat(ctx, drawn, now); drawSky(ctx, now, dt); drawShine(ctx, fx); }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      labels.draw(ctx, { theme, bubble: cfg.bubble, drawn: drawn.filter((d) => !d.w.exit?.begun), rooms: Object.values(map.rooms), wallUp: painter ? painter.wall * T : 0, openRoom, following, marks, hasCard: (id, w) => hovered === id || (lingering === id && now < w.lingerUntil), view: { w: cw, h: chh, scale: scaleNow() }, now });
      showCard(drawn, now);
      showFollowed(drawn, now);
      placeInfo();
      FolkDebug.end(started, container, painter?.gl, () => ({ name: `${theme.name || theme.id} in ${painter ? '3D' : '2D'}`, size: painter ? [painter.gl.drawingBufferWidth, painter.gl.drawingBufferHeight] : [canvas.width, canvas.height],
        cost: painter?.cost(), kept: painter?.memory(), people: drawn.length, walking: drawn.filter(({ w }) => w.path?.length).length, effects: Object.values(effects.shapes(now)).reduce((n, list) => n + (list?.length || 0), 0), zoom: scaleNow() }));
      if (allLeft && opts.onAllLeft) opts.onAllLeft();
    }

    // Moves the view while W, A, S or D is held.
    function moveByKeys(dt) {
      if (!held.size || (keyWorld && keyWorld !== container && keyWorld.clientWidth)) return;
      let right = 0, ahead = 0;
      for (const k of held) { right += KEYS[k][0]; ahead += KEYS[k][1]; }
      if (!right && !ahead) return;
      follow(null);
      if (zoom === 'fit') { zoom = scaleNow(); if (opts.onZoom) opts.onZoom(zoom); }
      if (painter) { painter.walk(right, ahead, dt); return; }
      const far = container.clientHeight * 0.8 * dt;
      panX -= right * far; panY += ahead * far;
    }

    // The part of the world in view, in pixels of the art. Without `world.endless` it stops at the edge of the map.
    function inView() {
      const x0 = -panX / scale, y0 = -panY / scale, x1 = x0 + container.clientWidth / scale, y1 = y0 + container.clientHeight / scale;
      if (cfg.endless) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      const x = Math.max(0, x0), y = Math.max(0, y0);
      return { x, y, w: Math.max(0, Math.min(map.W * T, x1) - x), h: Math.max(0, Math.min(map.H * T, y1) - y) };
    }

    // The map's place on whole pixels of the screen, so two shades that meet at its edge leave no line. Calls draw(x, y, w, h), and
    // around(x, y, w, h) for each strip past the edge of the map, in pixels of the screen.
    function onScreen(ctx, draw, around) {
      const dpr = devicePixelRatio || 1, at = (v, pan) => Math.round((v * scale + pan) * dpr), W = ctx.canvas.width, H = ctx.canvas.height;
      const x0 = at(0, panX), y0 = at(0, panY), x1 = at(map.W * T, panX), y1 = at(map.H * T, panY), top = Math.max(0, y0), low = Math.min(H, y1);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      draw?.(x0, y0, x1 - x0, y1 - y0);
      if (cfg.endless) for (const [x, y, w, h] of [[0, 0, W, y0], [0, y1, W, H - y1], [0, top, x0, low - top], [x1, top, W - x1, low - top]]) if (w > 0 && h > 0) around?.(x, y, w, h);
      ctx.restore();
    }

    // Trees, stones and flowers that the theme scatters outside (`world.scatter`), as one picture that goes on past the edge of the map.
    // Nobody walks behind them, so they are drawn once.
    function makeScatter() {
      const far = cfg.endless ? SCATTER_BEYOND : 0;
      if (cfg.scatter.length && scattered.key !== mapKey) {
        const c = scattered.canvas = document.createElement('canvas'), g = c.getContext('2d'); c.width = (map.W + far * 2) * T; c.height = (map.H + far * 2) * T;
        for (const s of scatterOf(map, cfg.scatter, far).sort((a, b) => a.y - b.y)) {
          const a = art.furniture[s.id];
          if (!a?.frames) continue;
          const pic = picture(a, 0, cfg.palette, 'f/' + s.id);
          const sunk = Math.min(pic.height - 4, Math.round(-(map.shore?.height(map.shore.at(s.x, s.y)) || 0) * T * 0.7)), h = pic.height - sunk; // below a cliff they stand in the water or the mist
          g.drawImage(pic, 0, 0, pic.width, h, Math.round((s.x + far) * T - pic.width / 2), Math.round((s.y + far) * T - h) + 2, pic.width, h);
        }
        scattered.key = mapKey;
      }
      return far;
    }
    function drawScatter(ctx) {
      if (!cfg.scatter.length) return;
      const far = makeScatter();
      ctx.drawImage(scattered.canvas, -far * T, -far * T);
    }

    // The outside tiles going on past the edge of the map.
    function makeBeyond() {
      if (cfg.endless && beyond.key !== mapKey) {
        const N = globalThis.FolkSky.clouds(theme, true, 80 * T / 2)?.tiles || 24; // as many as it takes for the clouds to go on
        const c = beyond.canvas = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = N * T;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const id = cfg.beyond || map.outsideArt(x, y) || cfg.outside, a = art.tiles[id]; if (a) g.drawImage(picture(a, 0, cfg.palette, 't/' + id), x * T, y * T); }
        if (N > 24) addClouds(g, 0, 0, N);
        beyond.key = mapKey; beyond.pattern = g.createPattern(c, 'repeat');
      }
    }
    function drawBeyond(ctx, slid) {
      if (!cfg.endless) return;
      makeBeyond();
      const v = inView(), size = beyond.canvas.width, by = slid?.ground ? slid.by * T % size : 0, x = by * (slid?.way[0] || 0), y = by * (slid?.way[1] || 0);
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = beyond.pattern; ctx.fillRect(v.x - x, v.y - y, v.w, v.h);
      ctx.restore();
    }

    function drawFlat(ctx, drawn, now) {
      const fx = shapesNow(now);
      drawBeyond(ctx, fx.slid);
      const v = inView(), past = fx.passing.filter((p) => { const w = 12 * T * p.size; return p.x * T > v.x - w && p.x * T < v.x + v.w + w && p.y * T > v.y - w && p.y * T < v.y + v.h + w * 2; });
      for (const p of past) if (p.layer === 'floor') drawShown(ctx, p); // rails lie under the rooms
      ctx.drawImage(bg, 0, 0);
      drawCoast(ctx, now);
      drawScatter(ctx);
      for (const f of map.furniture) if (f.layer !== 'stand' && (f.animated || changes(f.id))) drawPiece(ctx, f, now);
      for (const r of fx.rings) if (!r.upright) drawRing(ctx, r);
      // Back to front by where things touch the floor, so a table hides the legs of a person behind it. A piece sorts
      // a few pixels above its bottom edge, so a person on a stool (feet 3 px above the tile's bottom) sits on top.
      const depth = drawn.map((d) => ({ y: d.w.y + (d.w.pose === 'lie' && !d.w.path?.length ? T * 2 : 0), person: d })); // whoever lies in bed is on top of it
      for (const f of map.furniture) if (f.layer === 'stand') depth.push({ y: f.y * T + f.h - 4, piece: f });
      for (const p of fx.pieces) depth.push({ y: p.still ? (p.y + (p.low || 0)) * T + 6 : 1e6, show: p }); // what flies is in front of all
      for (const p of past) if (p.layer !== 'floor') depth.push({ y: p.up > 3 ? 1e6 : (p.y + p.low) * T + 6, show: p });
      for (const r of fx.rings) if (r.upright) depth.push({ y: r.y * T, ring: r }); // behind the one that steps out of it
      depth.sort((a, b) => a.y - b.y);
      for (const d of depth) {
        if (d.person) drawPerson(ctx, d.person.m, d.person.w, now);
        else if (d.show) drawShown(ctx, d.show);
        else if (d.ring) drawRing(ctx, d.ring);
        else drawPiece(ctx, d.piece, now, fx.shakes.get(d.piece));
      }
      drawDots(ctx, fx.dots.filter((d) => !d.glow));
      return fx;
    }

    // ---------- effects in 2D: FolkEffects says where everything is, this draws it ----------

    const flatY = (o) => (o.y + 5 / T - o.up) * T;
    function drawDots(ctx, dots) {
      for (const d of dots) {
        const x = d.x * T, y = flatY(d), size = Math.max(0.7, d.size * T);
        ctx.globalAlpha = d.alpha; ctx.fillStyle = ctx.strokeStyle = d.color;
        if (!d.streak) { ctx.fillRect(x - size / 2, y - size / 2, size, size); continue; }
        const vy = d.vy - d.vup, k = (d.length * T) / (Math.hypot(d.vx, vy) || 1);
        ctx.lineWidth = size; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - d.vx * k, y - vy * k); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function drawRing(ctx, r) {
      const x = r.x * T, y = flatY(r), half = (r.size / 2) * T;
      ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, half * (r.upright ? 0.7 : 1)), Math.max(0.1, half * (r.upright ? 1 : 0.5)), 0, 0, Math.PI * 2);
      if (r.fill) { ctx.globalAlpha = r.alpha * 0.55; ctx.fillStyle = r.fill; ctx.fill(); }
      ctx.globalAlpha = r.alpha; ctx.strokeStyle = r.color; ctx.lineWidth = Math.max(1, r.width * T); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = 1;
    }
    function drawShown(ctx, p) {
      const id = p.flat || p.id, a = art.furniture[id];
      if (!a) return;
      const pic = picture(a, p.frame || 0, cfg.palette, 'f/' + id), w = pic.width * p.size, h = pic.height * p.size, low = (p.low || 0) * T;
      ctx.save();
      if (p.shade) { ctx.globalAlpha = p.alpha * Math.max(0.08, 0.3 - p.up * 0.015); ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(p.x * T, (p.y + 5 / T) * T, w * 0.38, Math.max(3, h * 0.16), 0, 0, Math.PI * 2); ctx.fill(); } // where it is above the ground
      ctx.globalAlpha = p.alpha; ctx.translate(p.x * T, flatY(p) + low - h / 2);
      if (p.spin) ctx.rotate((p.spin * Math.PI) / 180);
      if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(pic, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    // What shines, over the shade of the night.
    function drawShine(ctx, fx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const l of fx.lights) {
        const x = l.x * T, y = flatY(l), r = l.reach * T, g = ctx.createRadialGradient(x, y, 0, x, y, r), c = rgbOf(l.color), a = Math.min(0.6, l.strength * 0.35);
        g.addColorStop(0, css(c, a)); g.addColorStop(0.4, css(c, a * 0.4)); g.addColorStop(1, css(c, 0));
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (const b of fx.beams) {
        const w = b.width * T, y = (b.y + 5 / T) * T, h = b.height * T, g = ctx.createLinearGradient(0, y - h, 0, y), c = rgbOf(b.color);
        g.addColorStop(0, css(c, 0)); g.addColorStop(1, css(c, b.alpha));
        ctx.fillStyle = g; ctx.fillRect(b.x * T - w / 2, y - h, w, h);
      }
      ctx.restore();
      drawDots(ctx, fx.dots.filter((d) => d.glow));
    }

    // ---------- light and weather in 2D; the 3D painter does its own from the same FolkSky ----------

    const sky = { day: null, low: 0, layer: null, mask: null, maskKey: '' };
    const rgbOf = (hex) => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : 'ffffff', 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const css = (c, alpha = 1) => `rgba(${c.map(Math.round)},${alpha})`;

    function drawSky(ctx, now, dt) {
      const goal = FolkSky.light(theme, now), list = FolkSky.weather(theme, now), air = FolkSky.air(list, now), tints = FolkSky.tints(theme);
      const ease = sky.day === null ? 1 : 1 - Math.exp(-dt * 2.5);
      sky.day = (sky.day || 0) + (goal.day - (sky.day || 0)) * ease; sky.low += (goal.low - sky.low) * ease;
      let tint = between(rgbOf(tints.night), [255, 255, 255], sky.day);
      tint = between(tint, rgbOf(tints.dusk), goal.moving ? sky.low * 0.6 : 0).map((v) => v * (1 - air.dim * 0.6));
      if (Math.min(...tint) < 250) drawShade(ctx, tint, now);
      ctx.save();
      const v = inView();
      ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
      if (air.fog) { ctx.globalAlpha = air.fog * 0.7; ctx.imageSmoothingEnabled = true; const color = air.color || '#c8d0d4'; onScreen(ctx, (...at) => ctx.drawImage(openMask(color), ...at), (...at) => { ctx.fillStyle = color; ctx.fillRect(...at); }); }
      if (list.length) drawFalling(ctx, list, now);
      ctx.restore();
      if (air.flash) { ctx.fillStyle = `rgba(255,255,255,${air.flash * 0.45})`; const v = inView(); ctx.fillRect(v.x, v.y, v.w, v.h); }
    }

    // Colours the whole world, with holes of light around the furniture that shines (`light` in its file).
    function drawShade(ctx, tint, now) {
      const c = sky.layer ||= document.createElement('canvas');
      if (c.width !== map.W * 4 || c.height !== map.H * 4) { c.width = map.W * 4; c.height = map.H * 4; }
      const g = c.getContext('2d'), dark = 1 - Math.min(...tint) / 255;
      g.globalCompositeOperation = 'source-over'; g.fillStyle = css(tint); g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'lighter';
      for (const f of map.furniture) {
        const lamp = art.furniture[artNow(f)]?.light;
        if (!lamp || !FolkShow.on('lamps')) continue;
        const flicker = FolkSky.flicker(now, f.x * 7 + f.y * 5, 0.08);
        const x = (f.x + f.w / T / 2) * 4, y = (f.y + f.h / T / 2) * 4, r = Math.min(20, Math.max(1, +lamp.reach || 4)) * 4 * flicker;
        const glow = g.createRadialGradient(x, y, 0, x, y, r), color = rgbOf(lamp.color || '#ffc070');
        glow.addColorStop(0, css(color, Math.min(1, dark * 1.3))); glow.addColorStop(0.5, css(color, dark * 0.45)); glow.addColorStop(1, css(color, 0));
        g.fillStyle = glow; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.save();
      ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingEnabled = true;
      onScreen(ctx, (...at) => ctx.drawImage(c, ...at), (...at) => { ctx.fillStyle = css(tint); ctx.fillRect(...at); });
      ctx.restore();
    }

    // The tiles under the open sky as a picture of one pixel per tile; drawn large it gives fog a soft edge.
    function openMask(color) {
      const key = mapKey + color;
      if (sky.maskKey === key) return sky.mask;
      const c = document.createElement('canvas'), open = FolkSky.openTo(map); c.width = map.W; c.height = map.H;
      const g = c.getContext('2d'); g.fillStyle = color;
      for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) if (open(x, y)) g.fillRect(x, y, 1, 1);
      sky.maskKey = key; sky.mask = c;
      return c;
    }

    const FALL_TOP = 4; // tiles: from higher up, 2D rain would seem to fall on the room behind
    function drawFalling(ctx, list, now) {
      const v = inView(), area = { x: v.x / T, y: v.y / T, w: v.w / T, h: v.h / T + FALL_TOP };
      if (area.w <= 0 || area.h <= 0) return;
      const open = FolkSky.openTo(map);
      FolkSky.particles(list, area, open, now, (x, y, up, alpha, p, fall) => {
        if (!open(Math.floor(x), Math.floor(y - up))) return;
        const px = x * T, py = (y - up) * T, size = Math.max(0.6, p.size * T);
        ctx.globalAlpha = alpha;
        if (p.shape !== 'streak') { ctx.fillStyle = p.color; ctx.fillRect(px - size / 2, py - size / 2, size, size); return; }
        const dx = +p.drift?.[0] || 0, dy = (+p.drift?.[1] || 0) + fall, len = (p.length * T) / (Math.hypot(dx, dy) || 1);
        ctx.strokeStyle = p.color; ctx.lineWidth = size;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - dx * len, py - dy * len); ctx.stroke();
      }, FALL_TOP);
    }

    // 3D: the painter draws rooms and folk; the floating z goes over the heads in the flat layer on top. Needs-you has its bubble.
    function drawSolid(ctx, drawn, now, dt) {
      const figures = drawn.map(({ m, w }) => {
        const p = poseOf(m, w, now);
        const look = lookOf(m, p.wear);
        w.size = p.role.size; w.height = look.height;
        w.box = { walking: p.walking };
        return { id: m.id, w, look, act: p.act, state: p.fly && p.state === 'idle' ? 'fly' : p.state, walking: p.walking, float: p.float, carry: p.carry, tool: p.tool, ride: p.ride, hop: p.hop, toward: p.state === 'give' ? w.toward : p.hop?.dir || p.glance, grown: p.grown, lift: p.lift, haste: p.haste, droop: p.droop, face: S().face(theme, globalThis.FolkLife.face(theme, m, w, now)), trail: p.float && p.walking && FolkShow.on('trails') ? str(cfg.travel.trail?.color, '') : '', size: p.role.size, alpha: p.alpha,
          prop: p.prop,
          glow: FolkShow.on('glow') ? p.role.glow : null, lit: hovered === m.id || lingering === m.id };
      });
      painter.draw(figures, now, dt, shapesNow(now), artNow);
      for (const f of figures) {
        if (f.state !== 'sleep' && f.state !== 'lie') continue;
        const z = scaleNow() * f.size, [x, y] = f.state === 'lie' ? toScreen(f.w.x, f.w.y - 4, T * 1.1) : toScreen(f.w.x, f.w.y, headUp(f.w));
        const ms = now + (hash(f.id) % 1000);
        S().overlay(ctx, 'sleep', { frame: S().frameAt('walk', ms) >> 2, scale: z, x: x - (T / 2) * z, y: y - 2 * z });
      }
    }

    // What the room they are in makes of their clothes, and on top of that what they wear in bed or at the table there.
    function inRoomWear(w, resting) {
      const room = FolkShow.on('roomwear') ? map.rooms[map.at(Math.floor(w.x / T), Math.floor(w.y / T))?.room]?.wear : null;
      if (!room || !resting) return room || resting || null;
      return { ...room, ...resting, off: [...(room.off || []), ...(resting.off || [])], on: [...(room.on || []), ...(resting.on || [])], colors: { ...room.colors, ...resting.colors } };
    }

    // What a person does right now, for both ways of drawing: its animation, role and how visible it is.
    function poseOf(m, w, now) {
      const still = frozen(m.id, w, now);
      const coming = arriving(w, now), walking = !!(w.path && w.path.length > 0 && !still && !coming && now >= (w.pausedUntil || 0));
      let state = w.leaving ? (walking ? 'walk' : 'idle') : L().spriteState(m, walking);
      if (still && state === 'walk') state = 'idle';
      const out = !!cfg.travel && isOut(w), own = out ? L().sprite(theme, m).travel : null, trip = out ? { ...cfg.travel, ...own } : {};
      const fly = trip.move === 'fly', float = fly || trip.move === 'float'; // one flaps its wings, the other hangs in the air
      const ride = trip.move === 'ride' ? { seat: Math.min(2, Math.max(0, +(trip.seat ?? 0.2) || 0)), lift: Math.min(3, Math.max(0, +trip.lift || 0)) } : null; // sits in or on what it wears
      if ((float || ride) && state === 'walk') state = 'idle';
      const posed = state === 'sleep' && !!w.pose && !walking;
      if (posed) state = w.pose; // "eat" or "lie", from the theme's spot
      const act = globalThis.FolkActs.of(w, now); // falls to pieces, and needs both hands for it
      if (act && !posed) state = 'idle';
      let prop = act ? null : state === 'work' ? L().sprite(theme, m).prop : posed ? w.prop : null, carry = false;
      if (w.give) { // brings it, and halfway the hand-over the other one has it
        if (!walking && w.give.at) state = 'give';
        prop = !w.give.at || now < w.give.at + w.give.ms / 2 ? w.give.prop : null; carry = walking;
        if (!walking && !w.give.at) { state = 'give'; w.toward = null; }
      } else if (w.take && !walking && !posed && m.state !== 'alert') { state = 'give'; prop = now >= w.take.half ? w.take.prop : null; }
      const step = state === 'alert' && FolkShow.on('urgent') ? L().urgency(theme, m, now) : null, tired = tiredness(m); // waits for you, longer and longer
      const k = coming ? (now - w.arrive.at) / w.arrive.ms : 1, here = coming ? Math.min(1, Math.max(0, (k - 0.3) / 0.45)) : 1, soft = 1 - (1 - here) ** 3;
      // Done workers fade, unless the world has a gate: there walking out shows they are done.
      let alpha = m.state === 'done' && !map.gate ? 0.45 : 1;
      if (coming) alpha *= Math.min(1, here * 2);
      if (w.enteredAt) alpha *= Math.min(1, (now - w.enteredAt) / GATE_FADE_MS);
      const going = w.exit ? Math.min(1, Math.max(0, (now - w.exit.at) / w.exit.ms)) : 0, by = going && w.exit.move;
      if (going) alpha *= by === 'fade' ? 1 - going : Math.min(1, (1 - going) * 4);
      if (by === 'spin') w.face = Math.floor(going * going * 14) % 2 ? (w.exit.face === 'left' ? 'right' : 'left') : w.exit.face;
      const dip = by === 'jump' ? (going < 0.25 ? -0.12 * Math.sin(going * 4 * Math.PI) : ((going - 0.25) / 0.75) ** 2 * 5) : by === 'rise' ? going ** 2 * 3 : by && by !== 'fade' ? Math.sin(Math.min(1, going * 2.5) * Math.PI) * 0.3 : 0;
      if (w.goneAt) alpha *= Math.max(0, 1 - (now - w.goneAt) / GATE_FADE_MS);
      const tool = state === 'work' ? globalThis.FolkEffects.tool(theme, prop, m.activity) : null, hop = w.hop = tool?.move === 'jump' && !still ? globalThis.FolkEffects.jump(m.id, tool, now) : null;
      return { walking, state, prop, carry, tool, hop, ride, grown: by === 'shrink' || by === 'spin' ? Math.max(0.05, 1 - Math.max(0, going - 0.25) ** 2 * 1.8) : coming && w.arrive.move === 'grow' ? 0.25 + 0.75 * soft : 1, lift: going ? dip : coming && w.arrive.move === 'drop' ? (1 - soft) * 3 : L().hop(step, m.id, now) + globalThis.FolkLife.joy(w, now), haste: state === 'work' ? 1 : L().haste(step || { haste: tired?.pace }), droop: tired ? Math.min(1, Math.max(0, +tired.droop || 0)) : 0, glance: now < (w.glance?.until || 0) ? w.glance.to : null, wear: out ? own || cfg.travel.wear : inRoomWear(w, posed && w.wear), float, fly, act, alpha, role: L().role(theme, m) };
    }

    function drawPerson(ctx, m, w, now) {
      const { walking, state, prop, wear, float, fly, act, ride, hop, alpha, role, tool, grown, lift, haste, glance } = poseOf(m, w, now);
      const look = lookOf(m, wear);
      const facing = act?.move === 'spin' ? (Math.sin(globalThis.FolkActs.spun(act)) < 0 ? 'left' : 'right') : hop?.dir && Math.abs(hop.dir[0]) > 0.2 ? (hop.dir[0] < 0 ? 'left' : 'right') : glance && Math.abs(glance[0]) > 2 ? (glance[0] < 0 ? 'left' : 'right') : walking ? w.facing : w.face || 'right';
      // A session may be drawn bigger than its helpers (the theme's `roles`), its feet on the same spot.
      const f = role.size * grown;
      w.size = role.size;
      const high = ride?.lift || 0;
      const x = Math.round(w.x + (hop?.x || 0) * T - (T * f) / 2 + (walking ? 0 : w.jitter[0])), bob = (float ? Math.sin(now / 420 + hash(m.id)) * 1.5 - 2 : high ? Math.sin(now / 520 + hash(m.id)) * 1.5 - high * T : 0) - (lift + (hop?.up || 0)) * T, y = Math.round(w.y + (hop?.y || 0) * T - (T - 1) * f + (walking ? 0 : w.jitter[1]) + bob);
      const ms = now * haste + (hash(m.id) % 1000);
      if (float && walking && cfg.travel.trail && FolkShow.on('trails')) drawTrail(ctx, w, y + (T * f) / 2, f, now, alpha);
      if (high || hop?.up) { ctx.globalAlpha = alpha * 0.25; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(w.x + (hop?.x || 0) * T, w.y + (hop?.y || 0) * T, 6 * f, 2 * f, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = alpha;
      if (role.glow && FolkShow.on('glow')) drawGlow(ctx, role.glow, w.x, y + (T * f) / 2, f);
      if (hovered === m.id || lingering === m.id) {
        ctx.fillStyle = 'rgba(255,255,255,.25)';
        ctx.beginPath(); ctx.ellipse(w.x, w.y + 1, 8 * f, 3 * f, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (alpha > 0.02) {
        // The pixel folk have no frames of their own for these: eating is slow work, and lying is sleep.
        const drawn = fly ? 'walk' : { eat: 'work', lie: 'sleep', give: 'idle' }[state] || state;
        if (act && act.move !== 'spin') {
          const { picture: whole, ...where } = S().still(look, { state: drawn, facing, face: mienOf(m, w, now, drawn) });
          ctx.save(); ctx.translate(x - S().PAD * f, y - S().PAD * f); globalThis.FolkActs.flat(ctx, whole, act, { ...where, f }); ctx.restore();
        } else S().draw(ctx, look, { state: drawn, frame: state === 'eat' ? Math.floor(ms / 900) : S().frameAt(drawn, ms), facing, scale: f, x, y, prop, face: mienOf(m, w, now, drawn), ...(tool?.move && handling(tool, m.id, now)) });
        if (state === 'alert') S().overlay(ctx, 'alert', { frame: S().frameAt('alert', ms), scale: f, x, y });
        if (state === 'sleep' || state === 'lie') S().overlay(ctx, 'sleep', { frame: S().frameAt('walk', ms) >> 2, scale: f, x, y });
      }
      if (marks && m.color && FolkShow.on('colors') && alpha > 0.5) drawFlag(ctx, m.color, x + T * f - 3, y - 2);
      ctx.globalAlpha = 1;
      w.box = { x, y: y - 2 * f, w: T * f, h: (T + 2) * f + 1, walking };
    }

    // The pixels of its face right now; asleep it keeps its eyes closed.
    const mienOf = (m, w, now, state) => (state === 'sleep' ? null : S().facePixels(S().face(theme, globalThis.FolkLife.face(theme, m, w, now)), now));

    // How a pixel person uses its tool: which of its two working frames, and how far the tool is from the hand, in pixels.
    function handling({ move, rate }, id, now) {
      const E = globalThis.FolkEffects, n = E.beats(id, rate, now), k = n % 1;
      if (move === 'swing') return k > 0.15 && k < E.STRIKE ? { frame: 0, shift: [0, k < 0.35 ? -1 : -3] } : { frame: 1, shift: [k < 0.15 ? 0 : 1, 0] };
      if (move === 'drill') return { frame: 1, shift: [k < 0.75 ? Math.floor(now / 70) % 2 : -1, 0] };
      if (move === 'jump') return k > 0.24 && k < E.STRIKE ? { frame: 0, shift: [0, -3] } : { frame: 1, shift: [0, 0] };
      if (move === 'cast') return { frame: 0, shift: [0, k > 0.5 && k < 0.9 ? -4 : -2] };
      return { frame: Math.floor(n * (move === 'write' ? 4 : 1)), shift: [0, 0] };
    }

    // Puffs behind one that flies, getting smaller and fainter.
    function drawTrail(ctx, w, y, f, now, alpha) {
      const [hx, hy] = w.heading || [1, 0], { color = '#ffffff', length = 1.2 } = cfg.travel.trail;
      ctx.fillStyle = str(color, '#ffffff');
      for (let i = 0; i < 6; i++) {
        const k = ((now / 500 + i / 6) % 1), size = 3 * f * (1 - k) + 0.6, side = Math.sin(i * 4.1) * k * 3;
        ctx.globalAlpha = alpha * (1 - k) * 0.8;
        ctx.fillRect(w.x - hx * (5 * f + k * length * T) - hy * side - size / 2, y - hy * (5 * f + k * length * T) + hx * side - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }

    // A faint round glow behind a person, in its project's colour.
    function drawGlow(ctx, color, cx, cy, f) {
      const r = T * f;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, color + '8c');
      g.addColorStop(0.5, color + '44');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }

    // A small pennant on a pole over the person's shoulder, in its project's colour.
    function drawFlag(ctx, color, x, y) {
      ctx.fillStyle = '#1d1724';
      ctx.fillRect(x, y, 1, 8);
      ctx.fillRect(x + 1, y, 6, 5);
      ctx.fillStyle = color;
      ctx.fillRect(x + 1, y + 1, 5, 3);
    }

    // wear: a change of clothes from the theme, such as for in bed.
    function lookOf(m, wear) {
      const spec = L().dressed(L().sprite(theme, m), wear);
      const key = JSON.stringify([spec.parts, spec.colors, spec.shades, spec.hair, spec.creatures, spec.body, spec.height, spec.build]);
      let l = looks.get(m.id);
      if (!l || l.key !== key) { 
        const look = S().compose(m.id, spec);
        look.also = (wear?.on || []).filter((p) => !look.layers.includes(p)); // parts that only 3D has
        look.key += look.also;
        l = { key, look }; looks.set(m.id, l);
      }
      return l.look;
    }

    function bubbleKey(m) {
      return [m.state, m.activity, m.target && m.target.file, m.detail].join('|');
    }

    // Who a worker is and what it is doing, for its card and for the box of the one that is followed.
    function aboutHtml(m, w, now) {
      const parent = m.parent && byId(m.parent);
      const who = parent ? `Helper of ${esc(parent.name)}` : m.parent ? 'Helper' : 'Main session';
      const lines = [
        `<div class="head"><b>${esc(m.name)}</b> <span>${esc(L().title(theme, m))}</span></div>`,
        m.summary ? `<div class="say">${esc(m.summary.text)}</div>` : '',
        `<div class="${m.summary ? 'for' : 'say'}">${esc(L().describe(meta, m))}</div>`,
        `<div class="for">${m.state === 'working' || !m.state ? 'For' : 'Like this for'} ${longSince(now - (w.since || now))}</div>`,
        `<dl>`,
        m.title ? `<dt>Session</dt><dd>${esc(m.title)}</dd>` : '',
        m.project ? `<dt>Project</dt><dd><i class="swatch" style="background:${esc(m.color || '#888')}"></i>${esc(m.project)}</dd>` : '',
        `<dt>Role</dt><dd>${who}${m.background ? ', runs in the background' : ''}</dd>`,
        m.model ? `<dt>Model</dt><dd>${esc(FolkNotes.modelName(m.model))}</dd>` : '',
        m.tokens ? `<dt>Used</dt><dd>${esc(FolkNotes.both(m.tokens))}</dd>` : '',
        m.context ? `<dt>Context</dt><dd>${esc(FolkNotes.contextText(m))}<i class="meter"><i style="width:${Math.round(m.context.share * 100)}%"></i></i></dd>` : '',
        m.finished?.[0]?.text ? `<dt>Last helper</dt><dd>${esc(m.finished[0].name)}: ${esc(m.finished[0].text)}</dd>` : '',
        `<dt>In the world</dt><dd>${esc(L().doing(theme, m))}</dd>`,
        `</dl>`,
      ];
      return lines.join('');
    }

    // The one that is followed: a box in the corner with a close-up of it, live, and what its card says.
    const CLOSE_UP = 104; // pixels wide and high
    let boxHtml = '';
    function showFollowed(drawn, now) {
      const it = following && drawn.find((d) => d.m.id === following);
      box.hidden = !it;
      if (!it) return;
      const { m, w } = it, html = aboutHtml(m, w, now);
      if (html !== boxHtml) about.innerHTML = boxHtml = html;
      box.classList.toggle('small', container.clientWidth < 960 && container.clientHeight < 560); // the followed one is in the middle: do not cover it
      closeUp.hidden = !FolkShow.on('closeup');
      if (closeUp.hidden) return;
      const size = Math.round(CLOSE_UP * (devicePixelRatio || 1)), back = theme.ui?.closeUp;
      closeUp.style.background = /^#[0-9a-f]{6}$/i.test(back || '') ? back : '';
      if (closeUp.width !== size) closeUp.width = closeUp.height = size;
      if (!painter?.closeUp?.(m.id, closeUp)) drawCloseUp(m, w, now, size);
    }
    // The flat one, also while the 3D one is being made.
    function drawCloseUp(m, w, now, size) {
      const { state, prop, wear, tool, haste } = poseOf(m, w, now), c = closeUp.getContext('2d'), f = Math.max(1, Math.floor(size / (T + 4)));
      const drawn = { eat: 'work', lie: 'sleep', give: 'idle' }[state] || state, ms = now * haste + (hash(m.id) % 1000);
      const at = { scale: f, x: Math.round((size - T * f) / 2), y: Math.round(size - (T + 1) * f) };
      c.clearRect(0, 0, size, size);
      S().draw(c, lookOf(m, wear), { state: drawn, frame: state === 'eat' ? Math.floor(ms / 900) : S().frameAt(drawn, ms), facing: 'right', prop, face: mienOf(m, w, now, drawn), ...at, ...(tool?.move && handling(tool, m.id, now)) });
      if (state === 'sleep' || state === 'lie') S().overlay(c, 'sleep', { frame: S().frameAt('walk', ms) >> 2, ...at });
    }

    // The hovered (or just left) worker's card: who it is and what it is doing.
    let cardHtml = '';
    function showCard(drawn, now) {
      const id = hovered || (lingering && walkers.get(lingering) && now < walkers.get(lingering).lingerUntil ? lingering : null);
      const it = id && drawn.find((d) => d.m.id === id);
      if (!it || id === following) { card.hidden = true; if (!hovered) lingering = null; return; }
      const { m, w } = it, html = aboutHtml(m, w, now);
      if (html !== cardHtml) card.innerHTML = cardHtml = html;
      card.hidden = false;
      const [sx, sy] = toScreen(w.x, w.y, headUp(w));
      const cw = container.clientWidth, chh = container.clientHeight;
      const room = sx + 14 + card.offsetWidth <= cw - 4;
      const left = Math.max(4, room ? sx + 14 : sx - 14 - card.offsetWidth); // right of the worker, or left when there is no room
      const top = Math.min(chh - card.offsetHeight - 4, Math.max(4, sy - card.offsetHeight / 2));
      card.style.left = left + 'px'; card.style.top = top + 'px';
    }

    function placeInfo() {
      const sign = openRoom && labels.sign(openRoom);
      if (!sign) { info.hidden = true; return; }
      info.hidden = false;
      info.style.left = Math.max(4, Math.min(container.clientWidth - info.offsetWidth - 4, sign.x)) + 'px';
      info.style.top = (sign.y + sign.h + 4) + 'px';
    }

    function openInfo(id) {
      openRoom = openRoom === id ? null : id; infoLeftAt = Date.now();
      if (!openRoom) return;
      const s = (id === GATE ? theme.world.gate : (theme.stations || {})[id]) || {};
      const { list, rest } = id === GATE ? { list: [] } : L().stationInfo(theme, meta, id);
      const items = list.map((a) => `<li>${esc(a.verb)}${a.tools.length ? ': ' + a.tools.map(esc).join(', ') : ''}</li>`);
      if (rest) items.push('<li>resting: waiting for your next prompt</li>');
      if (id === GATE) items.push('<li>new workers walk in here, and finished ones walk out</li>');
      info.innerHTML = `${s.about ? `<p>${esc(s.about)}</p>` : ''}${items.length ? `<ul>${items.join('')}</ul>` : 'Nothing sends workers here yet.'}`;
    }

    // ---------- mouse: hover freezes a worker, drag pans, click opens ----------

    function local(e) {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }

    // In 3D: the nearest person whose outline on the screen, from feet to head, is under the pointer.
    function hitSolid(sx, sy) {
      let best = null, front = -Infinity;
      for (const [id, w] of walkers) {
        if (!w.box) continue;
        const [fx, fy] = toScreen(w.x, w.y), [hx, hy] = toScreen(w.x, w.y, headUp(w));
        const half = Math.max(8, scaleNow() * T * 0.35 * (w.size || 1));
        if (Math.abs(sx - (fx + hx) / 2) <= half && sy >= hy - 4 && sy <= fy + 4 && fy > front) { best = id; front = fy; }
      }
      return best;
    }

    function hit(sx, sy) {
      if (painter) return hitSolid(sx, sy);
      const x = (sx - panX) / scale, y = (sy - panY) / scale;
      const pad = Math.max(0, 6 / scale - 2);
      let best = null;
      for (const [id, w] of walkers) { // also the ones on their way out
        const b = w.box;
        if (b && x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) {
          if (!best || w.y > walkers.get(best).y) best = id;
        }
      }
      return best;
    }

    function setHover(id) {
      if (id === hovered) return;
      if (hovered) { const w = walkers.get(hovered); if (w) { w.lingerUntil = Date.now() + cfg.hover.linger; lingering = hovered; } }
      hovered = id;
      canvas.style.cursor = drag ? 'grabbing' : id ? 'pointer' : 'grab';
    }

    // Looks again at what is under the mouse, every frame: folk walk and the view moves, also while the mouse does not.
    function pointAt(now) {
      if (drag) return;
      const id = mouse && hit(...mouse);
      if (id !== clicked) clicked = null;
      setHover(id && id !== clicked ? id : null);
      canvas.style.cursor = id ? 'pointer' : 'grab';
      if (mouse && (labels.arrowAt(...mouse) || labels.signAt(...mouse))) canvas.style.cursor = 'pointer';
      if (!openRoom) return;
      if ((mouse && labels.signAt(...mouse)?.id === openRoom) || info.matches(':hover')) infoLeftAt = now;
      else if (!touched && now - infoLeftAt > INFO_MS) openRoom = null; // for a finger it stays until the next tap
    }

    // ---------- fingers: one moves the view, two zoom around the point between them, and in 3D they also turn and tilt ----------

    const fingers = new Map(); // pointer id -> [x, y]
    let touched = false, swiped = false, grip = null; // grip: what two fingers are doing, chosen by how they start to move
    const SLOP = 6; // pixels a finger may move and still be a tap
    const pairOf = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, wide: Math.max(20, Math.hypot(b[0] - a[0], b[1] - a[1])), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
    function moveView(x0, y0, x1, y1) {
      if (zoom === 'fit') { zoom = scaleNow(); if (opts.onZoom) opts.onZoom(zoom); }
      if (painter) painter.slide(x0, y0, x1, y1); else { panX += x1 - x0; panY += y1 - y0; }
    }
    // Both the same way is tilting; anything else is zooming and twisting.
    function choose(from, to) {
      const together = Math.hypot(to.x - from.x, to.y - from.y), apart = Math.abs(to.wide - from.wide), arc = Math.abs(turned(from, to)) * to.wide / 2;
      if (Math.max(together, apart, arc) < SLOP) return null;
      return painter && Math.abs(to.y - from.y) > 1.5 * Math.max(apart, arc, Math.abs(to.x - from.x)) ? 'tilt' : 'zoom';
    }
    const turned = (from, to) => Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));

    canvas.addEventListener('pointerdown', (e) => {
      touched = e.pointerType === 'touch';
      if (!touched) return;
      if (e.isPrimary) { fingers.clear(); swiped = false; }
      keyWorld = container; mouse = null; drag = null; setHover(null);
      fingers.set(e.pointerId, local(e));
      if (fingers.size === 2) { swiped = true; grip = { how: null, last: pairOf() }; }
    });
    canvas.addEventListener('pointermove', (e) => {
      touched = e.pointerType === 'touch';
      const before = touched && fingers.get(e.pointerId);
      if (!before) return;
      const [x, y] = local(e);
      if (fingers.size === 1) {
        if (!swiped && Math.hypot(x - before[0], y - before[1]) <= SLOP) return;
        if (!swiped) { swiped = true; follow(null); }
        moveView(...before, x, y);
      }
      fingers.set(e.pointerId, [x, y]);
      if (fingers.size === 2) {
        const now = pairOf(), { last } = grip;
        grip.how ||= choose(last, now);
        if (!grip.how) return;
        if (grip.how === 'tilt') painter.turn(0, now.y - last.y);
        else {
          followZoom = null;
          setZoom(scaleNow() * (now.wide / last.wide), [last.x, last.y]);
          if (painter) painter.twist(turned(last, now), last.x, last.y);
          if (!following) moveView(last.x, last.y, now.x, now.y);
        }
        grip.last = now;
      }
      movedAt = performance.now();
    });
    const lift = (e) => { if (fingers.delete(e.pointerId)) grip = fingers.size === 2 ? { how: null, last: pairOf() } : null; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && !(painter && e.button === 2)) return;
      const [x, y] = local(e);
      drag = { x, y, panX, panY, moved: false, slide: e.button === 2 || e.shiftKey, button: e.button };
    });
    canvas.addEventListener('mousemove', (e) => {
      if (touched) return; // a tap also sends this, and nothing stays under a finger
      keyWorld = container;
      if (!e.buttons) drag = null; // let go where the page could not see it
      const [x, y] = mouse = local(e);
      if (drag) {
        if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) > 4) { drag.moved = true; if (!painter || drag.slide) follow(null); if (zoom === 'fit' && (!painter || drag.slide)) { zoom = scaleNow(); if (opts.onZoom) opts.onZoom(zoom); } }
        if (drag.moved) movedAt = performance.now();
        if (drag.moved && painter) { // dragging turns the camera; with the right button or Shift it moves the view
          if (drag.slide) painter.slide(drag.x, drag.y, x, y); else painter.turn(x - drag.x, y - drag.y);
          if (zoom === 'fit') painter.fit(map); // stays whole while it turns
          drag.x = x; drag.y = y; setHover(null); return;
        }
        if (drag.moved) { panX = drag.panX + x - drag.x; panY = drag.panY + y - drag.y; setHover(null); return; }
      }
    });
    canvas.addEventListener('contextmenu', (e) => { if (painter || touched) e.preventDefault(); });
    canvas.addEventListener('mouseleave', () => { mouse = null; setHover(null); });
    // Scrolling zooms around the mouse pointer; a trackpad's small steps give a smooth zoom.
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      followZoom = null; movedAt = performance.now();
      const step = Math.max(-100, Math.min(100, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY));
      setZoom(scaleNow() * Math.exp(-step * 0.0015), local(e));
    }, { passive: false });
    addEventListener('mouseup', onUp);
    function onUp(e) {
      if (!drag) return;
      const wasDrag = drag.moved || drag.button === 2;
      drag = null;
      if (wasDrag || (touched && swiped) || e.target !== canvas) return;
      const [x, y] = local(e);
      const arrow = labels.arrowAt(x, y);
      if (arrow) { follow(arrow.id); return; }
      const sign = labels.signAt(x, y);
      if (sign) { openInfo(sign.id); return; }
      const id = hit(x, y);
      if (id) { follow(id); return; }
      follow(null);
      openRoom = null;
      lingering = null; // a click on empty ground lets a just-left worker walk on right away
    }

    const onEscape = (e) => { if (e.key === 'Escape') { follow(null); openRoom = null; } };
    addEventListener('keydown', onEscape);

    requestAnimationFrame(frame);

    return {
      update,
      clear,
      follow,
      setZoom,
      zoomBy: (f) => setZoom(scaleNow() * f),
      zoom: scaleNow,
      depart,
      prepare,
      ahead: () => next?.part || 0, // how far prepare() is
      ready: () => !painter || painter.ready(),
      settled: () => !!mapKey && worldReady(), // everything of the theme it was last given is on the screen
      progress: () => (painter ? painter.progress() : 1),
      painter: () => painter,
      pets: () => pets.all(), // for tests: may be changed
      traffic: () => traffic.all(), // the same
      anyLeaving,
      destroy() { alive = false; forgetNext(); if (painter) painter.destroy(); removeEventListener('mouseup', onUp); removeEventListener('keydown', onEscape); box.remove(); canvas.remove(); card.remove(); info.remove(); },
      // For tests: the hovered worker id, and every worker's position in container pixels.
      debug: () => ({ hovered, following, arrows: labels.arrows(), labels: labels.debug(), weather: FolkSky.weather(theme, Date.now()).map((w) => [w.id, w.amount]), cost: painter && painter.cost(), levels: Object.fromEntries(Object.entries(levels).map(([id, l]) => [id, l.level])), positions: workers.map((m) => { const w = walkers.get(m.id); return w && w.x !== undefined ? { id: m.id, name: m.name, room: w.room, at: toScreen(w.x, w.y, T / 2), walking: !!(w.path && w.path.length), tile: [w.x / T, w.y / T] } : null; }).filter(Boolean),
        effects: effects.shapes(Date.now()), signs: [...walkers.values()].filter((w) => w.sign && Date.now() >= w.sign.at && Date.now() < w.sign.until).map((w) => w.sign.text),
        pets: pets.all().map((q) => ({ id: q.id, at: q.x === undefined ? null : toScreen(q.x * T, q.y * T, 4), tile: [q.x, q.y], asleep: q.asleep, walking: !!q.path?.length, visits: q.visit })),
        giving: [...walkers].filter(([, w]) => w.give?.at).map(([id]) => id),
        leaving: [...walkers].filter(([, w]) => w.leaving).map(([id, w]) => ({ id, at: toScreen(w.x, w.y, T / 2) })),
        gate: map && map.gate, rooms: map && Object.values(map.rooms).map((r) => ({ id: r.id, x0: r.x0, y0: r.y0, w: r.w, h: r.h, at: toScreen(r.x0 * T, r.y0 * T) })) }),
    };
  }

  globalThis.FolkWorld = { preload, create, settings, scatterOf, T };
})();
