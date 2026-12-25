// Where everything in a world is: reads the theme's settings and lays out its rooms, doors, corridors, furniture and coast on a grid of tiles.
// Nothing here knows a worker or draws. Theme fields: .claude/skills/new-theme/fields.md.
(() => {
  const { int, str, toNumber } = globalThis.FolkCommon;
  const MOST = 400, MOST_ROOMS = 100, MOST_SCATTER = 100; // tiles wide and high, rooms, and kinds of scattered things: a theme may come from a stranger
  const { hash } = globalThis.FolkSprite;
  const { T, art, sizeOf } = globalThis.FolkArt;

  const PALETTE = {
    O: '#1d1724', u: '#b9875a', w: '#9a6b3f', v: '#74502e', q: '#a9adb6', s: '#8b8f99', t: '#6b6f79',
    g: '#4f7d3a', h: '#3f6a2e', l: '#7fb04f', d: '#b49a6a', e: '#957d52', r: '#d0452f', f: '#ff7a2a',
    y: '#f0b030', p: '#e9dfc4', k: '#3a3640', m: '#c3cad6', b: '#4a6fa5', n: '#6e4a8a', c: '#c9a46a',
  };
  const WORLD = { cell: [10, 8], outside: 'grass', corridor: 'path', wall: 'wall-stone', door: 'door', floor: 'floor-wood' };
  const BUBBLE = { ms: 6000, fade: 900, bg: '#fff7e6', text: '#1d1724', border: '#1d1724', max: 34 };
  const HOVER = { linger: 300 };
  const FRAME_MS = 400; // furniture animation speed unless the piece or the theme says otherwise
  const LAYERS = ['stand', 'floor', 'wall'];
  const CROWD = { stand: 6, grow: 2 }; // world keys of a theme's `crowd`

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

  function settings(theme) {
    const w = theme.world && typeof theme.world === 'object' ? theme.world : {};
    const palette = { ...PALETTE };
    for (const [ch, hex] of Object.entries(w.palette || {})) if (ch.length === 1 && /^#[0-9a-f]{6}$/i.test(hex)) palette[ch] = hex;
    const cell = Array.isArray(w.cell) ? w.cell : [];
    const num = (v, d) => (toNumber(v) >= 0 ? toNumber(v) : d);
    const b = theme.bubble || {}, hv = theme.hover || {};
    return {
      cell: [int(cell[0], WORLD.cell[0], 5, 40), int(cell[1], WORLD.cell[1], 5, 40)],
      outside: str([w.outside].flat()[0], WORLD.outside), outsides: [w.outside].flat().filter((id) => typeof id === 'string'),
      paths: Array.isArray(w.paths) ? w.paths : [], size: Array.isArray(w.size) ? w.size : [], endless: w.endless === true, beyond: str(w.beyond, ''), scenery: Array.isArray(w.furniture) ? w.furniture : [], scatter: Array.isArray(w.scatter) ? w.scatter.filter((f) => typeof f?.id === 'string').slice(0, MOST_SCATTER) : [], travel: w.travel && typeof w.travel === 'object' ? w.travel : null, handover: theme.handover && typeof theme.handover === 'object' ? theme.handover : null, corridor: str(w.corridor, WORLD.corridor), wall: str(w.wall, WORLD.wall),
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
    const defs = Object.entries(theme.stations || {}).filter(([id]) => id !== '__proto__').slice(0, MOST_ROOMS).map(([id, s]) => [id, s || {}]);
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
    return [Math.min(aw, MOST), Math.min(ah, MOST)];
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
        areas: r.areas, walls: r.walls, wear: r.wear && typeof r.wear === 'object' && !Array.isArray(r.wear) ? r.wear : null, open: r.open === true, rise: Math.min(3, Math.max(0, toNumber(r.rise) || 0)), square: r.corners === 'square', edge: edgeOf(theme, r),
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
      r.x0 = r.place ? int(r.place[0], 0, 0, 400) : colX[r.gx] + r.ox; r.y0 = r.place ? int(r.place[1], 0, 0, 400) : rowY[r.gy] + r.oy;
      r.x0 = Math.max(0, Math.min(r.x0, MOST - r.w)); r.y0 = Math.max(0, Math.min(r.y0, MOST - r.h)); // nobody can go past the edge of the largest world
      r.x1 = r.x0 + r.w - 1; r.y1 = r.y0 + r.h - 1;
    }
    const all = Object.values(rooms), loose = all.every((r) => r.place);
    const W = int(cfg.size[0], 0, 0, MOST) || Math.min(MOST, Math.max(loose ? 0 : colX[cols + 1], ...all.map((r) => r.x1 + 1 + (r.place ? 1 : 0))));
    const H = int(cfg.size[1], 0, 0, MOST) || Math.min(MOST, Math.max(loose ? 0 : rowY[rows + 1], ...all.map((r) => r.y1 + 1 + (r.place ? 1 : 0))));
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
        for (let x = a.x1; x <= b.x0; x++) if (tiles[row]?.[x]) tiles[row][x] = { type: x === a.x1 || x === b.x0 ? 'door' : 'corridor', room: tiles[row][x].room };
      }
      const below = list.filter((b) => b.gy >= a.gy + a.sh && meets(a.gx, a.sw, b.gx, b.sw));
      for (const b of below.length ? nearest(below, (b) => b.gy) : []) {
        const [lo, hi] = overlap(a.gx, a.sw, b.gx, b.sw);
        const col = clampTo(mid(colX, lo, hi), Math.max(a.x0, b.x0) + 1, Math.min(a.x1, b.x1) - 1);
        for (let y = a.y1; y <= b.y0; y++) if (tiles[y]?.[col]) tiles[y][col] = { type: y === a.y1 || y === b.y0 ? 'door' : 'corridor', room: tiles[y][col].room };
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
    if (!tiles[y]?.[x]) return null; // a `size` too small for its rooms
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

  globalThis.FolkLayout = { GATE, SCATTER_BEYOND, settings, askArt, layout, layRooms, crowdLevel, spotTile, sameTile, scatterOf };
})();
