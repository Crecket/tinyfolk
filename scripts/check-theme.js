#!/usr/bin/env node
// Checks theme files for what is easy to get wrong and hard to see: names of files that do not exist, activities without a
// room, spots nobody can reach, and in 3D what has no model. Prints problems and exits 1 if there are any; hints do not count.
// Usage: node scripts/check-theme.js [theme id ...], also for people's own themes
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createThemes, FORMAT } from '../server/themes.js';
import { short } from '../server/safe.js';
import { ownFolder } from './own-folder.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TILE = 16;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const broken = [];
const own = await ownFolder(), files = createThemes({ dir: ROOT, own, log: (text) => broken.push(text) }), themes = files.load();
const art = (kind, id) => { const { root, rel } = files.sprite(`${kind}/${id}.json`); return path.join(root, rel); };
const readOr = (file, other) => { try { return read(file); } catch { return other; } };
const exists = (kind, id) => fs.existsSync(art(kind, id));
const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

const models = { characters: files.models('characters').parts || {}, furniture: files.models('furniture') };
const activities = list(readOr('server/meta.json', {}).activities);

// A room as a grid counted from its top left floor tile: which tiles are floor, door or blocked by furniture.
function grid(room, blockers) {
  const tiles = new Map(), key = (x, y) => `${x},${y}`;
  if (Array.isArray(room.plan)) room.plan.forEach((row, y) => [...row].forEach((c, x) => { if (c === '.' || c === 'D') tiles.set(key(x - 1, y - 1), c); }));
  else for (let y = 0; y < room.h - 2; y++) for (let x = 0; x < room.w - 2; x++) tiles.set(key(x, y), '.');
  for (const w of list(room.walls)) for (let y = w.y; y < w.y + (w.h || 1); y++) for (let x = w.x; x < w.x + (w.w || 1); x++) tiles.delete(key(x, y));
  const free = new Set([...tiles.keys()].filter((k) => !blockers.has(k)));
  // The largest connected piece of free floor is where people walk.
  let walk = new Set();
  const left = new Set(free);
  for (const start of free) {
    if (!left.delete(start)) continue;
    const found = new Set([start]);
    for (const at of found) {
      const [x, y] = at.split(',').map(Number);
      for (const [i, j] of near) if (left.delete(key(x + i, y + j))) found.add(key(x + i, y + j));
    }
    if (found.size > walk.size) walk = found;
  }
  return { tiles, walk, key };
}

function checkRoom(id, room, say, isRest) {
  if (Array.isArray(room.plan)) {
    const at = (x, y) => room.plan[y]?.[x] ?? ' ';
    room.plan.forEach((row, y) => [...row].forEach((c, x) => {
      if (!'#.D '.includes(c)) say.problem(`room ${id}: plan has an unknown character "${c}"`);
      if (c === '.' && near.some(([i, j]) => at(x + i, y + j) === ' ')) say.problem(`room ${id}: the floor at row ${y}, column ${x} of the plan is open to the outside`);
    }));
    if (!room.plan.join('').includes('D')) say.problem(`room ${id}: the plan has no door`);
  }
  const known = Array.isArray(room.plan) || (room.w && room.h); // without a size the grid decides, see client/world.js
  const groups = [room, ...list(room.extra)], blockers = new Set(), pieces = [];
  for (const f of groups.flatMap((g) => list(g.furniture))) {
    if (!exists('furniture', f.id)) { say.problem(`room ${id}: no furniture file "${f.id}"`); continue; }
    let piece;
    try { piece = files.readSprite(`furniture/${f.id}.json`); if (!Array.isArray(piece?.size)) throw new Error('it has no size'); } catch (err) { say.problem(`room ${id}: cannot use the furniture file "${f.id}": ${err.message}`); continue; }
    const w = Math.ceil(piece.size[0] / TILE), h = Math.ceil(piece.size[1] / TILE), layer = f.layer || piece.layer || 'stand';
    pieces.push({ ...f, w, h, layer });
    if (layer === 'stand') for (let j = h - Math.min(h, f.base || piece.base || h); j < h; j++) for (let i = 0; i < w; i++) blockers.add(`${f.x + i},${f.y + j}`);
  }
  if (!known) return pieces.map((p) => p.id);
  const { tiles, walk, key } = grid(room, blockers);
  for (const p of pieces) {
    if (p.layer === 'wall' || (p.layer === 'floor' && (p.x < 0 || p.y < 0))) continue; // the second is what the whole room stands on
    for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) if (!tiles.has(key(p.x + i, p.y + j))) { say.problem(`room ${id}: ${p.id} at ${p.x},${p.y} sticks out of the floor`); j = i = 99; }
  }
  const spots = groups.flatMap((g) => list(g.spots)), seen = new Set();
  for (const s of spots) {
    const k = key(s.x, s.y);
    if (!tiles.has(k)) say.problem(`room ${id}: the spot at ${k} is not on the floor`);
    else if (!near.some(([i, j]) => walk.has(key(s.x + i, s.y + j)))) say.problem(`room ${id}: nobody can reach the spot at ${k}`);
    if (seen.has(k)) say.problem(`room ${id}: two spots at ${k}`);
    seen.add(k);
    if (s.prop && !exists('parts/prop', s.prop)) say.problem(`room ${id}: no prop "${s.prop}"`);
  }
  if (!spots.length && id !== 'gate') say.hint(`room ${id} has no spots, so workers stand anywhere`);
  if (isRest && !spots.some((s) => s.pose)) say.hint(`room ${id} is where people rest, but no spot has a pose "eat" or "lie"`);
  return pieces.map((p) => p.id);
}

const many = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string');
// How well one colour can be read on another, from 1 (not at all) to 21. Only for #rrggbb; anything else counts as fine.
const brightness = (hex) => [1, 3, 5].reduce((sum, i, n) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return sum + [0.2126, 0.7152, 0.0722][n] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
const contrast = (a, b) => { if (![a, b].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return 21; const [low, high] = [brightness(a), brightness(b)].sort((p, q) => p - q); return (high + 0.05) / (low + 0.05); };
const MOVES = ['swing', 'hold', 'look', 'write', 'talk', 'drill', 'cast', 'jump'], ENTRANCES = ['grow', 'drop', 'fade'], EXITS = ['shrink', 'spin', 'jump', 'rise', 'fade'], FEELS = ['works', 'fails', 'done', 'failed', 'stopped', 'refreshed', 'working', 'resting', 'waiting'], MOODS = ['busy', 'done', 'failed', 'stopped', 'waiting'], ACTS = ['apart', 'pop', 'melt', 'spin'], TRAVELS = ['walk', 'float', 'fly', 'ride'], LIGHTS = ['day', 'night', 'cycle', 'clock'];

// What the work sets off: every name must exist, and an effect should be used.
function checkEffects(theme, stations, say) {
  const effects = isObject(theme.effects) ? theme.effects : {}, used = new Set();
  const use = (e, where) => { if (e === undefined || isObject(e)) return; used.add(e); if (!isObject(effects[e])) say.problem(`${where}: no effect "${e}" in "effects"`); };
  const standing = new Set([...list(theme.world?.furniture), ...Object.values(stations).flatMap((v) => [...list(v?.room?.furniture), ...list(v?.room?.extra).flatMap((g) => list(g?.furniture))])].map((f) => f?.id));
  for (const [id, e] of Object.entries(effects)) if (e?.turns !== undefined) {
    if (!isObject(e.turns)) { say.problem(`effect ${id}: "turns" is { "a piece": "what it looks like for a while" }`); continue; }
    for (const [from, to] of Object.entries(e.turns)) { if (!standing.has(from)) say.problem(`effect ${id}: "turns" changes "${from}", which stands nowhere`); if (!exists('furniture', to)) say.problem(`effect ${id}: there is no furniture file "${to}"`); }
  }
  const reacts = (r, where, room) => {
    if (!isObject(r)) return;
    use(r.effect, where);
    if (r.effect === undefined) say.problem(`${where}: a reaction without an effect`);
    for (const a of many(r.when)) if (!activities.includes(a)) say.problem(`${where}: "when" names "${a}", which is no activity`);
    if (r.result !== undefined && !['ok', 'failed'].includes(r.result)) say.problem(`${where}: "result" is "ok" or "failed"`);
    const here = new Set([...list(room?.furniture), ...list(room?.extra).flatMap((g) => list(g?.furniture))].map((f) => f?.id));
    for (const f of many(r.on)) if (room && !here.has(f)) say.problem(`${where}: "on" names "${f}", which is not in this room`);
    for (const a of room ? many(r.when) : []) if (theme.activities?.[a] && theme.activities[a].station !== where) say.hint(`${where}: reacts to ${a}, but nobody does that there`);
  };
  for (const [s, v] of Object.entries(stations)) for (const r of list(v?.reacts)) reacts(r, s, v.room);
  for (const r of list(theme.reacts)) reacts(r, 'reacts', null);
  for (const [t, v] of Object.entries(isObject(theme.tools) ? theme.tools : {})) { use(v?.effect, `tool ${t}`); if (v?.move && !MOVES.includes(v.move)) say.problem(`tool ${t}: "move" is one of ${MOVES.join(', ')}`); }
  for (const a of [theme.depart, theme.depart?.session, theme.depart?.helper]) { use(a?.effect, 'depart'); if (a?.move && !EXITS.includes(a.move)) say.problem(`depart: "move" is one of ${EXITS.join(', ')}`); }
  if (theme.ui?.closeUp !== undefined && !/^#[0-9a-f]{3,8}$/i.test(theme.ui.closeUp)) say.problem('ui: "closeUp" is a colour such as "#16241c"');
  if (theme.swap?.gradient && !(Array.isArray(theme.swap.gradient) && theme.swap.gradient.length === 3 && theme.swap.gradient.every((c) => /^#[0-9a-f]{3,8}$/i.test(c)))) say.problem('swap: "gradient" is three colours such as "#16241c"');
  for (const a of [theme.arrive, theme.arrive?.session, theme.arrive?.helper]) { use(a?.effect, 'arrive'); if (a?.move && !ENTRANCES.includes(a.move)) say.problem(`arrive: "move" is one of ${ENTRANCES.join(', ')}`); }
  for (const [a, v] of Object.entries(isObject(theme.activities) ? theme.activities : {})) if (v?.move && !MOVES.includes(v.move)) say.problem(`activity ${a}: "move" is one of ${MOVES.join(', ')}`);
  use(theme.handover?.effect, 'handover');
  for (const [k, v] of Object.entries(isObject(theme.moods) ? theme.moods : {})) { if (!MOODS.includes(k)) say.problem(`moods: "${k}" is no mood; use ${MOODS.join(', ')}`); use(v?.effect, `moods.${k}`); if (v?.effect !== undefined && ['busy', 'waiting'].includes(k)) say.hint(`moods.${k}: "effect" only plays for done, failed and stopped; use "reacts" for this one`); }
  for (const [k, v] of Object.entries({ bubble: theme.bubble, ...(isObject(theme.moods) ? theme.moods : {}) })) {
    const bg = v?.bg ?? theme.bubble?.bg, text = v?.text ?? theme.bubble?.text;
    if (contrast(bg, text) < 3) say.problem(`${k === 'bubble' ? k : `moods.${k}`}: the words (${text}) can hardly be read on "bg" ${bg}`);
  }
  for (const [i, u] of list(theme.moods?.waiting?.urgent).entries()) { use(u?.effect, `moods.waiting.urgent ${i + 1}`); if (!Number.isFinite(u?.after)) say.problem(`moods.waiting.urgent ${i + 1}: "after" is a number of seconds`); }
  const life = isObject(theme.life) ? theme.life : {}, wearsMore = [];
  for (const [id, kind] of Object.entries(isObject(theme.pets?.kinds) ? theme.pets.kinds : {})) {
    if (!isObject(kind) || typeof kind.piece !== 'string') { say.problem(`pets.${id}: needs a "piece", the furniture art to draw`); continue; }
    for (const piece of [kind.piece, kind.asleep]) if (typeof piece === 'string') {
      if (!exists('furniture', piece)) say.problem(`pets.${id}: no furniture file "${piece}"`);
      else if (list(theme.modes).includes('3d') && !models.furniture[piece]) say.hint(`pets.${id}: "${piece}" has no model, so 3D shows nothing`);
    }
    for (const room of many(kind.rooms)) if (!theme.stations?.[room]) say.problem(`pets.${id}.rooms: there is no room "${room}"`);
    for (const f of many(kind.pleases?.face)) wearsMore.push([`pets.${id}.pleases`, f]);
  }
  const drawn = (piece, where) => {
    if (typeof piece !== 'string') return;
    if (!exists('furniture', piece)) say.problem(`${where}: no furniture file "${piece}"`);
    else if (list(theme.modes).includes('3d') && !models.furniture[piece]) say.hint(`${where}: "${piece}" has no model, so 3D shows nothing`);
  };
  const isSpan = (v) => Number.isFinite(v) || (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite));
  const isPoint = (p) => { const at = Array.isArray(p) ? p : p?.at; return Array.isArray(at) && at.length > 1 && at.every(isSpan); };
  for (const [id, k] of Object.entries(isObject(theme.traffic) ? theme.traffic : {})) {
    const where = `traffic.${id}`;
    if (!isObject(k) || !many(k.piece).length) { say.problem(`${where}: needs a "piece", the furniture art to draw`); continue; }
    for (const [i, r] of (Array.isArray(k.routes) ? k.routes : [k.route]).entries()) { const route = Array.isArray(r) ? r : r?.route; if (list(route).length < 2 || !route.every(isPoint)) say.problem(`${where}${k.routes ? ` route ${i + 1}` : ''}: "route" is a list of two or more places such as [10, 4], [10, 4, 2] with a height, [[0, 20], 4] for anywhere between 0 and 20, or { "at": [10, 4], "wait": 5 }`); }
    if (k.back !== undefined && !(k.back >= 0 && k.back <= 1)) say.problem(`${where}: "back" is a chance from 0 to 1`);
    for (const [i, part] of [k, ...list(k.behind)].entries()) {
      const at = i ? `${where}.behind ${i}` : where;
      if (part?.beat < 50) say.problem(`${at}: "beat" ${part.beat} is in milliseconds, so this is too fast to see. For ${part.beat} seconds write ${Math.round(part.beat * 1000)}`);
      if (part?.stray !== undefined && !(part.stray >= 0 && part.stray <= 20)) say.problem(`${at}: "stray" is a number of tiles from 0 to 20`);
      if (i && part?.chance !== undefined && !(part.chance >= 0 && part.chance <= 1)) say.problem(`${at}: "chance" is a number from 0 to 1`);
    }
    for (const part of [k, ...list(k.behind)]) { for (const p of [...many(part?.piece), ...many(part?.poses)]) drawn(p, where); for (const p of Object.values(isObject(part?.views) ? part.views : {})) if (typeof p !== 'string' || !exists('furniture', p)) say.problem(`${where}: no furniture file "${p}"`); }
    for (const [i, b] of list(k.behind).entries()) if (!many(b?.piece).length || !Number.isFinite(b.by)) say.problem(`${where}.behind ${i + 1}: needs a "piece", and "by": how many tiles it is behind`);
  }
  for (const [i, p] of list(theme.world?.paths).entries()) if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) say.problem(`world.paths ${i + 1}: needs "x" and "y", and "w" or "h" for how long it is`);
  const passing = theme.world?.passing;
  if (passing !== undefined) {
    if (!isObject(passing)) say.problem('world.passing: is an object with "speed", "toward" and "lines"');
    if (passing?.toward !== undefined && !['left', 'right', 'up', 'down'].includes(passing.toward)) say.problem('world.passing: "toward" is left, right, up or down');
    if (passing?.ground && theme.world.endless !== true) say.problem('world.passing: "ground" needs "endless": true in the world');
    for (const [i, l] of list(passing?.lines).entries()) {
      const where = `world.passing line ${i + 1}`;
      if (!many(l?.pieces).length) say.problem(`${where}: needs "pieces"`);
      for (const p of many(l?.pieces)) drawn(p, where);
      for (const c of many(l?.scene)) if (!list(passing.scenes).includes(c)) say.problem(`${where}: "${c}" is not in "scenes"`);
    }
  }
  const faces = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'sprites/faces.json'), 'utf8')), ...(isObject(theme.faces) ? theme.faces : {}) };
  const own = Object.values(theme.classes || {}).flat().flatMap((c) => list(c?.feelings).map((f, i) => [`class ${c.title}: feelings ${i + 1}`, f])), feelings = [...list(life.feelings).map((f, i) => [`life.feelings ${i + 1}`, f]), ...own];
  if (own.length && !isObject(theme.life)) say.problem('classes have "feelings", but without "life" in the theme nobody shows any');
  const wears = [...wearsMore, ...feelings.map(([where, f]) => [where, f?.face]), ...list(life.tired).map((f, i) => [`life.tired ${i + 1}`, f?.face]), ...Object.entries(isObject(life.faces) ? life.faces : {}).map(([k, f]) => [`life.faces.${k}`, f])];
  for (const [where, name] of wears) for (const f of many(name)) if (!faces[f]) say.problem(`${where}: there is no face "${f}"; use ${Object.keys(faces).join(', ')}`);
  for (const [where, f] of feelings) {
    use(f?.effect, where);
    if (!many(f?.when).length) say.problem(`${where}: it has no "when"`);
    for (const w of many(f?.when)) if (!FEELS.includes(w)) say.problem(`${where}: "when" names "${w}"; use ${FEELS.join(', ')}`);
    for (const a of many(f?.activity)) if (!activities.includes(a)) say.problem(`${where}: "${a}" is no activity`);
    const act = isObject(f?.act) ? f.act.move : f?.act;
    if (f?.act !== undefined && !ACTS.includes(act)) say.problem(`${where}: "act" is one of ${ACTS.join(', ')}`);
  }
  checkTally(theme, stations, use, say);
  const travel = theme.world?.travel;
  use(travel?.effect, 'world.travel');
  for (const [where, move] of [['world.travel', travel?.move], ...Object.values(theme.classes || {}).flat().map((c) => [`class ${c?.title}: travel`, c?.sprite?.travel?.move])]) if (move !== undefined && !TRAVELS.includes(move)) say.problem(`${where}: "move" is one of ${TRAVELS.join(', ')}`);
  if (theme.day?.first !== undefined && !LIGHTS.includes(theme.day.first)) say.problem(`day: "first" is one of ${LIGHTS.join(', ')}`);
  if (theme.day?.dark !== undefined && !(theme.day.dark >= 0.05 && theme.day.dark <= 0.95)) say.problem('day: "dark" is a number from 0.05 to 0.95, the part of a day that is night');
  for (const [i, t] of list(life.tired).entries()) { use(t?.effect, `life.tired ${i + 1}`); if (!Number.isFinite(t?.at)) say.problem(`life.tired ${i + 1}: "at" is a number, 0.8 for a context that is 80% full`); }
  const still = activities.filter((a) => {
    const v = theme.activities?.[a] || theme.activities?.default || {}, tools = [...many(v.prop), ...Object.values(theme.classes || {}).flatMap((c) => many(c?.sprite?.tools?.[a]))];
    const seen = [...list(stations[v.station]?.reacts), ...list(theme.reacts)].some((r) => r?.result === undefined && (r?.when === undefined || many(r.when).includes(a)));
    return a !== 'default' && !seen && !tools.some((t) => theme.tools?.[t]?.effect);
  });
  if (still.length && Object.keys(effects).length) say.hint(`no effect while they do this: ${still.join(', ')}`);
  for (const e of Object.keys(effects)) if (!used.has(e)) say.hint(`nothing uses the effect ${e}`);
}

// Pieces that change when a task is done: both looks must exist, and the first must stand somewhere.
function checkTally(theme, stations, use, say) {
  const rooms = [...Object.values(stations).map((s) => s?.room), theme.world?.gate?.room], stands = new Set([...list(theme.world?.furniture), ...rooms.flatMap((r) => [...list(r?.furniture), ...list(r?.extra).flatMap((g) => list(g?.furniture))])].map((f) => f?.id));
  for (const [i, t] of (theme.tally === undefined ? [] : [theme.tally].flat()).entries()) {
    const where = `tally ${i + 1}`;
    if (!isObject(t?.turns) || !Object.keys(t.turns).length) { say.problem(`${where}: needs "turns", such as { "lamp": "lamp-lit" }`); continue; }
    for (const w of many(t.when)) if (!['done', 'failed', 'stopped', 'works', 'fails'].includes(w)) say.problem(`${where}: "when" is done, failed, stopped, works or fails`);
    use(t.effect, where);
    for (const [from, to] of Object.entries(t.turns)) {
      for (const id of [from, to]) if (!exists('furniture', id)) say.problem(`${where}: no furniture file "${id}"`); else if (list(theme.modes).includes('3d') && !models.furniture[id]) say.hint(`${where}: "${id}" has no model, so in 3D nothing changes`);
      if (!stands.has(from)) say.hint(`${where}: "${from}" stands nowhere, so nothing will change`);
    }
  }
}

// The small differences between workers of one class, for the whole theme or for a class of its own.
function checkVariety(theme, worn, say) {
  const each = [['variety', theme.variety], ...Object.values(theme.classes || {}).flat().map((c) => [`class ${c?.title}: variety`, c?.sprite?.variety])];
  for (const [where, v] of each) {
    if (v === undefined || v === false) continue;
    if (!isObject(v)) { say.problem(`${where} is an object, or false for a class without it`); continue; }
    for (const key of ['height', 'build']) {
      if (v[key] === undefined) continue;
      if (!Array.isArray(v[key]) || v[key].length !== 2 || !v[key].every(Number.isFinite)) say.problem(`${where}: "${key}" is two numbers, such as [0.95, 1.05]`);
      else if (v[key].some((n) => n < 0.9 || n > 1.1)) say.hint(`${where}: "${key}" stays between 0.9 and 1.1`);
    }
    for (const [i, group] of list(v.parts).entries()) {
      if (!list(group?.of).length) say.problem(`${where}: parts ${i + 1} has no "of", the list to pick from`);
      if (group?.chance !== undefined && !(group.chance >= 0 && group.chance <= 1)) say.problem(`${where}: parts ${i + 1}: "chance" is a number from 0 to 1`);
      for (const p of list(group?.of)) worn.add(p);
    }
    for (const [slot, from] of Object.entries(isObject(v.colors) ? v.colors : {})) if (!list(from).length || !from.every((c) => /^#[0-9a-f]{6}$/i.test(c))) say.problem(`${where}: colors.${slot} is a list of #rrggbb colours`);
  }
}

// The coast around the rooms.
function checkShore(theme, say) {
  const s = theme.world.shore, color = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  if (s === undefined || s === null) return;
  if (!isObject(s) || typeof s.tile !== 'string') { say.problem('world.shore needs "tile", the ground of the land, such as "floor-sand"'); return; }
  if (!exists('tiles', s.tile)) say.problem(`world.shore: no tile "${s.tile}"`);
  for (const [i, w] of list(s.water).entries()) if (!color(w?.color) || !Number.isFinite(w.to)) say.problem(`world.shore: water ${i + 1} is { "color": "#rrggbb", "to": tiles from the coast }`);
  if (list(s.water).length > 4) say.hint('world.shore: only the first 4 bands of water show');
  for (const key of ['foam', 'ripples']) if (s[key] !== undefined && !color(s[key]?.color)) say.problem(`world.shore: ${key} needs a "color" such as "#ffffff"`);
  if (s.cliff !== undefined && !color(s.cliff)) say.problem('world.shore: "cliff" is a colour such as "#6a6470"');
  if (s.cliff !== undefined && !s.drop) say.hint('world.shore: "cliff" only shows with "drop", how high the land is above the water');
  if (s.paths !== undefined) {
    if (!isObject(s.paths) || typeof s.paths.tile !== 'string' || !exists('tiles', s.paths.tile)) say.problem('world.shore: "paths" needs a "tile" that exists, and "lines"');
    const bad = list(s.paths?.lines).filter((l) => !list(l?.points || l).length || list(l?.points || l).some((p) => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])));
    if (bad.length) say.problem('world.shore: a line of "paths" is a list of places, [[x, y], [x, y]], or { "points": [...], "width": 2 }');
  }
  if (s.wet !== undefined && !color(s.wet)) say.problem('world.shore: "wet" is a colour such as "#c2a26a"');
}

function checkTheme(id) {
  const problems = [], hints = [], say = { problem: (t) => problems.push(t), hint: (t) => hints.push(t) };
  const theme = themes[id];
  if (!theme) return { problems: [`there is no theme "${id}", or its file is broken`], hints };
  if (files.isOwn(id)) {
    if (theme.format > FORMAT) say.problem(`it is made for format ${theme.format} and this Tinyfolk knows ${FORMAT}: update Tinyfolk`);
    else if (theme.format !== FORMAT) say.hint(`"format" should be ${FORMAT}, so a later version can tell what to change`);
  }
  const stations = isObject(theme.stations) ? theme.stations : {}, acts = isObject(theme.activities) ? theme.activities : {};

  for (const a of activities) if (!acts[a]) say[acts.default ? 'hint' : 'problem'](`activity ${a} has no entry${acts.default ? ', it uses the default' : ''}`);
  for (const [a, v] of Object.entries(acts)) {
    if (v.station && !stations[v.station]) say.problem(`activity ${a} goes to station "${v.station}", which does not exist`);
  }
  if (theme.rest && !stations[theme.rest]) say.problem(`rest is "${theme.rest}", which is no station`);
  for (const s of Object.keys(stations)) if (s !== theme.rest && !Object.values(acts).some((v) => v.station === s)) say.hint(`nothing sends anyone to station ${s}`);
  if (new Set(list(theme.names)).size < 20) say.hint(`only ${new Set(list(theme.names)).size} different names, 20 or more is better`);

  // Everything that can be worn or held.
  const heads = (l) => list(l).filter((p) => p !== 'person');
  const worn = new Set([theme.body, ...list(theme.hair), ...heads(theme.creatures)].filter(Boolean)), props = new Set([...Object.values(acts).flatMap((v) => many(v?.prop)), ...many(theme.handover?.prop), ...Object.keys(isObject(theme.tools) ? theme.tools : {})]);
  const wear = (w) => [w?.body, ...list(w?.on)].filter(Boolean).forEach((p) => worn.add(p));
  for (const c of Object.values(theme.classes || {}).flat()) {
    for (const p of [c?.sprite?.body, ...list(c?.sprite?.parts), ...list(c?.sprite?.hair), ...heads(c?.sprite?.creatures)].filter(Boolean)) worn.add(p);
    for (const p of [...many(c?.sprite?.prop), ...Object.values(c?.sprite?.tools || {}).flatMap(many)]) props.add(p);
    for (const a of Object.keys(c?.sprite?.tools || {})) if (a !== 'handover' && !activities.includes(a)) say.problem(`class ${c.title}: tools names "${a}", which is no activity`);
    wear(c?.sprite?.travel);
  }
  checkVariety(theme, worn, say);
  for (const r of Object.values(theme.roles || {})) for (const p of list(r?.parts)) worn.add(p);
  wear(theme.world?.travel?.wear);
  const rooms = Object.entries(stations).map(([s, v]) => [s, v?.room]);
  if (isObject(theme.world?.gate)) rooms.push(['gate', theme.world.gate.room]);
  const shades = (where, w) => { if (w?.shades !== undefined && !(list(w.shades).length > 1 && list(w.shades).every((c) => /^#[0-9a-f]{6}$/i.test(c)))) say.problem(`${where}: "shades" is a list of two or more colours such as "#1a1a1a", from dark to light`); };
  shades('world.travel.wear', theme.world?.travel?.wear);
  for (const c of Object.values(theme.classes || {}).flat()) { shades(`class ${c?.title}`, c?.sprite); shades(`class ${c?.title}: travel`, c?.sprite?.travel); }
  for (const [name, room] of rooms) {
    wear(room?.wear);
    for (const w of [room?.wear, ...list(room?.spots).map((s) => s?.wear)]) shades(`room ${name}: wear`, w);
  }
  for (const [, room] of rooms) for (const s of list(room?.spots)) { wear(s.wear); if (s.prop) props.add(s.prop); }
  const solid = list(theme.modes).includes('3d');
  for (const p of worn) if (!exists('parts', p) && !(solid && models.characters[p])) say.problem(`no part "${p}"`);
  for (const p of props) if (!exists('parts/prop', p)) say.problem(`no prop "${p}"`);

  if (!isObject(theme.world)) return { problems, hints };
  const tiles = new Set([theme.world.outside, theme.world.beyond, theme.world.corridor, theme.world.wall, theme.world.wallTop, theme.world.door, theme.world.floor, theme.world.gate?.tile, ...Object.values(isObject(theme.world.edges) ? theme.world.edges : {}).flatMap((e) => [e?.ground, e?.door])].flat().filter((t) => typeof t === 'string'));
  checkEffects(theme, stations, say);
  checkShore(theme, say);
  const pieces = new Set([...list(theme.world.furniture), ...list(theme.world.scatter)].map((f) => f?.id).filter(Boolean));
  for (const f of pieces) if (!exists('furniture', f)) say.problem(`outside: no furniture file "${f}"`);
  for (const e of Object.values(isObject(theme.effects) ? theme.effects : {})) for (const p of [...many(e?.show?.piece), ...many(e?.pile?.piece)]) { if (!exists('furniture', p)) say.problem(`an effect shows "${p}", and there is no such furniture file`); pieces.add(p); }
  for (const [r, room] of rooms) {
    if (!isObject(room)) { say.hint(`station ${r} has no room, so it is an empty one`); continue; }
    const edge = typeof room.edge === 'string' ? theme.world.edges?.[room.edge] : room.edge;
    if (room.edge !== undefined && typeof edge?.along !== 'string') say.problem(`${r}: "edge" needs an entry in world.edges with at least "along"`);
    if (room.open === true && !edge) say.hint(`${r} is outdoors ("open"), but has walls like a room inside; give it an "edge" such as a fence or hedge`);
    for (const p of [edge?.along, edge?.down, edge?.corner].filter(Boolean)) { if (!exists('furniture', p)) say.problem(`${r}: its edge uses "${p}", and there is no such furniture file`); if (p !== edge.down) pieces.add(p); }
    for (const t of [edge?.ground, edge?.door, room.floor, room.wall, room.wallTop, ...list(room.areas).map((a) => a.floor), ...list(room.walls).map((w) => w.wall)]) if (t) tiles.add(t);
    for (const f of checkRoom(r, room, say, r === theme.rest)) pieces.add(f);
  }
  for (const t of tiles) if (!exists('tiles', t)) say.problem(`no tile "${t}"`);

  if (solid) {
    const flat = [...pieces].filter((f) => !models.furniture[f]), bare = [...worn].filter((p) => !models.characters[p]), empty = [...props].filter((p) => !models.characters[p] && !models.characters[`prop/${p}`]);
    for (const id of pieces) {
      const pool = models.furniture[id]?.pool;
      if (pool !== undefined && !(isObject(pool) && typeof pool.color === 'string')) say.problem(`3D model "${id}": pool is { color, reach, strength, at }`);
    }
    if (flat.length) say.hint(`3D: no model, so these show as a flat picture: ${flat.join(', ')}`);
    if (bare.length) say.hint(`3D: no model, so these are left out: ${bare.join(', ')}`);
    if (empty.length) say.hint(`3D: no model for these tools: ${empty.join(', ')}`);
    for (const p of pieces) if (list(models.furniture[p]?.shapes).some(Array.isArray)) say.problem(`the model "${p}" has a list inside its "shapes", which 3D skips: write those shapes in the list itself`);
    for (const m of [theme.world3d?.door, theme.world3d?.ground, ...list(theme.world3d?.scatter).map((s) => s?.model), ...list(theme.world3d?.around).map((a) => a?.model)]) if (typeof m === 'string' && !models.furniture[m]) say.problem(`world3d names the model "${m}", which does not exist`);
  }
  return { problems, hints };
}

let bad = 0;
for (const text of broken) console.log(short(text, 400));
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(themes)) {
  const { problems, hints } = checkTheme(id);
  bad += problems.length;
  console.log(`${id}: ${problems.length ? `${problems.length} problem(s)` : 'looks fine'}`);
  const plain = (text) => short(text.replaceAll(`${id}--`, ''), 400); // the private names of its own art, see server/themes.js
  for (const p of problems) console.log(`  problem: ${plain(p)}`);
  for (const h of hints) console.log(`  hint: ${plain(h)}`);
}
process.exit(bad ? 1 : 0);
