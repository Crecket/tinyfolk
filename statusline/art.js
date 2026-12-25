// Draws people in their room from the theme's own pixel art, without a browser, and turns the pixels into coloured terminal text.
// The rooms, the looks and the characters come from the code of the page and the extension.
import fs from 'node:fs';
import path from 'node:path';

// A picture, and the little of a canvas that sprite.js needs for people who look to the right.
export class Picture {
  constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); }
  put(from, dx, dy) {
    dx = Math.round(dx); dy = Math.round(dy);
    for (let y = Math.max(0, -dy); y < from.height && y + dy < this.height; y++) for (let x = Math.max(0, -dx); x < from.width && x + dx < this.width; x++) {
      const i = (y * from.width + x) * 4;
      if (from.data[i + 3]) this.data.set(from.data.subarray(i, i + 4), ((y + dy) * this.width + x + dx) * 4);
    }
  }
  part(x, y, w, h) { const p = new Picture(w, h); p.put(this, -x, -y); return p; }
  mirrored() {
    const p = new Picture(this.width, this.height);
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) { const i = (y * this.width + x) * 4; p.data.set(this.data.subarray(i, i + 4), ((y + 1) * this.width - 1 - x) * 4); }
    return p;
  }
  getContext() { return { createImageData: (w, h) => new Picture(w, h), putImageData: (p, x, y) => this.put(p, x, y), drawImage: (p, x, y) => this.put(p, x, y) }; }
}
globalThis.OffscreenCanvas = Picture;
for (const file of ['client/common.js', 'extension/sprite.js', 'extension/look.js', 'client/world/art.js', 'client/world/layout.js']) await import(`../${file}`);
const { FolkCommon, FolkSprite, FolkLook, FolkArt, FolkLayout } = globalThis, { T, art } = FolkArt;
const { PAD, SIZE } = FolkSprite, WHOLE = SIZE + PAD * 2; // a person with room around it for a tool

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// themeFiles: from createThemes, for the art of people's own themes.
export async function createArt(themeFiles) {
  const fileOf = (rel) => { const { root, rel: at } = themeFiles.sprite(rel); return path.join(root, at); };
  await FolkSprite.load('', async (rel) => (rel === 'parts/index.json' ? themeFiles.partsIndex() : readJson(fileOf(rel))));

  function want(kind, id) {
    if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || art.asked.has(`${kind}/${id}`)) return;
    art.asked.add(`${kind}/${id}`);
    try { const a = readJson(fileOf(`${kind}/${id}.json`)); if (a?.frames?.default?.length) art[kind][id] = a; } catch {} // without it the plain colour shows
  }
  const pictures = new Map();
  function picture(kind, id, frame, palette, key) {
    const a = art[kind][id], k = `${kind}/${id}|${frame}|${key}`;
    if (!a) return null;
    if (!pictures.has(k)) {
      const rows = a.frames.default[frame % a.frames.default.length], [w, h] = FolkArt.sizeOf(a), p = new Picture(w, h), colors = { ...a.colors, ...palette };
      rows.slice(0, h).forEach((row, y) => { for (let x = 0; x < Math.min(w, row.length); x++) if (row[x] !== '.' && colors[row[x]]) p.data.set([...FolkArt.rgbOf(colors[row[x]]), 255], (y * w + x) * 4); });
      pictures.set(k, p);
    }
    return pictures.get(k);
  }

  // The map of a theme, with the art of only the rooms that are asked for.
  const worlds = new Map();
  function worldOf(theme, rooms) {
    const key = `${theme.name}|${rooms}`;
    if (worlds.has(key)) return worlds.get(key);
    const cfg = FolkLayout.settings(theme), stations = Object.fromEntries(rooms.map((id) => [id, theme.stations?.[id]]));
    for (const id of [...cfg.outsides, cfg.outside, cfg.corridor, cfg.wall, cfg.wallTop, cfg.door, cfg.gate, cfg.floor]) want('tiles', id);
    for (const s of Object.values(stations)) {
      const r = s?.room || {}, edge = typeof r.edge === 'string' ? theme.world?.edges?.[r.edge] : r.edge;
      for (const id of [r.floor, r.wall, r.wallTop, edge?.ground, edge?.door, ...FolkCommon.list(r.areas).map((a) => a?.floor), ...FolkCommon.list(r.walls).map((a) => a?.wall)]) want('tiles', id);
      for (const id of [edge?.along, edge?.down, edge?.corner, ...FolkCommon.list(r.furniture).map((f) => f?.id)]) want('furniture', id);
    }
    const world = { cfg, map: FolkLayout.layRooms(theme, cfg) };
    worlds.set(key, world);
    return world;
  }

  function tile({ cfg, map }, x, y) {
    const t = map.at(x, y), room = t?.room && map.rooms[t.room];
    if (!t) return null;
    const id = t.art || (room && t.type === 'floor' ? room.floor : room && t.type === 'wall' ? (t.top ? room.wallTop : room.wall) : cfg[t.type]);
    const p = picture('tiles', id, 0, room ? room.palette : cfg.palette, room ? room.id : '');
    if (p) return p;
    const plain = new Picture(T, T);
    for (let i = 0; i < plain.data.length; i += 4) plain.data.set([...FolkArt.rgbOf(FolkArt.PLAIN[t.type]), 255], i);
    return plain;
  }

  // Where someone is in their room, always the same place for the same work. Whoever rests takes a chair or a bed when there is one.
  function spotOf(map, room, m) {
    const mine = room.spots.filter((s) => (m.state === 'sleepy' ? s.pose : s.for?.includes?.(m.activity))), open = room.spots.filter((s) => !s.for), from = [mine, open, room.spots].find((l) => l.length);
    if (from) { const s = from[FolkSprite.hash(m.id) % from.length]; return { ...s, tile: FolkLayout.spotTile(room, s) }; }
    const [cx, cy] = [(room.x0 + room.x1) >> 1, (room.y0 + room.y1) >> 1];
    return { tile: map.at(cx, cy)?.type === 'floor' ? [cx, cy] : [room.x0 + 1, room.y0 + 1] };
  }

  function person(theme, m, now, spot = {}) {
    const resting = m.state === 'sleepy' ? spot.pose : null, look = FolkLook.dressed(FolkLook.sprite(theme, m), resting && spot.wear), who = FolkSprite.compose(m.id, look);
    const state = resting === 'eat' ? 'work' : FolkLook.spriteState(m), out = new Picture(WHOLE, WHOLE), ctx = out.getContext();
    FolkSprite.draw(ctx, who, { state, frame: FolkSprite.frameAt(state, now), x: PAD, y: PAD, prop: m.state === 'working' ? look.prop : resting ? spot.prop : null });
    const whole = spot.face === 'left' ? out.mirrored() : out;
    const mark = m.state === 'alert' ? 'alert' : m.state === 'sleepy' && resting !== 'eat' ? 'sleep' : null;
    if (mark) FolkSprite.overlay(whole.getContext(), mark, { x: PAD, y: PAD, frame: Math.floor(now / 500) });
    return whole;
  }

  // A window of w by h pixels into the room where this person is.
  function scene(theme, m, now, w, h) {
    const id = FolkLook.station(theme, m), out = new Picture(w, h);
    const world = id && theme.world ? worldOf(theme, [id]) : null, room = world?.map.rooms[id];
    if (!room) { out.put(person(theme, m, now), (w - WHOLE) / 2, (h - WHOLE) / 2 - 1); return out; } // a theme without rooms
    const { map, cfg } = world, spot = spotOf(map, room, m), [px, py] = [spot.tile[0] * T, spot.tile[1] * T - 2];
    const within = (v, low, high) => Math.round(Math.min(Math.max(v, low), Math.max(low, high)));
    const left = within(px + T / 2 - w / 2, 0, map.W * T - w), top = within(py + 7 - h / 2, 0, map.H * T - h);
    for (let y = Math.floor(top / T); y * T < top + h; y++) for (let x = Math.floor(left / T); x * T < left + w; x++) { const p = tile(world, x, y); if (p) out.put(p, x * T - left, y * T - top); }
    for (const e of map.edges) { const p = picture('furniture', e.id, 0, cfg.palette, ''); if (p) out.put(p, e.x * T - left, e.y * T - top); }
    const pieceOf = (f) => picture('furniture', f.id, f.animated ? Math.floor((now + f.phase) / f.ms) : 0, cfg.palette, '');
    for (const layer of ['floor', 'wall']) for (const f of map.furniture) { const p = f.layer === layer && pieceOf(f); if (p) out.put(p, f.x * T - left, f.y * T - top); }
    // Back to front by where things touch the floor, as on the page. Whoever lies in bed is on top of it.
    const standing = map.furniture.filter((f) => f.layer === 'stand').map((f) => ({ p: pieceOf(f), x: f.x * T, y: f.y * T, foot: f.y * T + f.h - 4 })).filter((t) => t.p);
    standing.push({ p: person(theme, m, now, spot), x: px - PAD, y: py - PAD, foot: py + T - 1 + (m.state === 'sleepy' && spot.pose === 'lie' ? T * 2 : 0) });
    for (const t of standing.sort((a, b) => a.foot - b.foot)) out.put(t.p, t.x - left, t.y - top);
    return out;
  }

  return { scene, person };
}

// Two pixels in every character: the upper half of the block, and what is behind it.
export function toText(p) {
  const lines = [];
  for (let y = 0; y < p.height; y += 2) {
    let line = '\x1b[0m', last = '';
    for (let x = 0; x < p.width; x++) {
      const at = (row) => { const i = (row * p.width + x) * 4; return row < p.height && p.data[i + 3] ? `${p.data[i]};${p.data[i + 1]};${p.data[i + 2]}` : null; };
      const a = at(y), b = at(y + 1), style = !a && !b ? '0' : a && b ? `0;38;2;${a};48;2;${b}` : `0;38;2;${a || b}`;
      if (style !== last) line += `\x1b[${last = style}m`;
      line += !a && !b ? ' ' : a ? '▀' : '▄';
    }
    lines.push(`${line}\x1b[0m`);
  }
  return lines;
}
