#!/usr/bin/env node
// Plays a theme with made-up workers and takes pictures, so you can see all of it without a real session: the world by day and
// by night, every class in every pose, every action with what it sets off, helpers that hand over, arrivals and every kind of weather.
// Usage: node scripts/try-theme.js <theme id> [--mode 2d|3d] [--only world,sides,rooms,cast,actions,turns,events,weather,moving,passers] [--actions reading,web] [--classes knight] [--rooms library] [--light day|night] [--size 1600x900] [--out folder]
// It starts a server and a browser of its own and stops both. Your sessions and settings are not touched.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, openBrowser } from './headless.js';
import { short } from '../server/safe.js';
import { ownFolder } from './own-folder.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARTS = ['world', 'sides', 'rooms', 'cast', 'actions', 'turns', 'events', 'weather', 'moving', 'passers'];
const stop = (text) => { console.error(text); process.exit(1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const option = (name, or) => { const at = args.indexOf(`--${name}`); return at < 0 ? or : args.splice(at, 2)[1] || or; };
const mode = option('mode', '2d'), only = option('only', PARTS.filter((p) => (p !== 'sides' || mode === '2d') && p !== 'moving' && p !== 'passers').join()).split(','), out = path.resolve(option('out', path.join(os.tmpdir(), 'tinyfolk-pictures')));
const known = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/meta.json'), 'utf8')).activities, actions = option('actions', known.filter((a) => a !== 'default').join()).split(',');
const classes = option('classes', '').split(',').filter(Boolean).map((c) => c.toLowerCase());
const roomsAsked = option('rooms', '').split(',').filter(Boolean), light = option('light', ''), [wide, high] = option('size', '900x600').split('x').map(Number);
const [id] = args;
if (!id || args.length > 1 || !['2d', '3d'].includes(mode) || only.some((p) => !PARTS.includes(p)) || actions.some((a) => !known.includes(a))) stop(`Usage: node scripts/try-theme.js <theme id> [--mode 2d|3d] [--only ${PARTS.join()}] [--actions reading,web] [--classes knight] [--out folder]\nActions: ${known.join(', ')}`);
const file = findBrowser();
if (!file) stop('No browser found. Install Chrome, Edge or Chromium, or set TINYFOLK_BROWSER to the path of one. In WSL it has to be a Linux one: npx playwright install chromium-headless-shell');

const solid = mode === '3d', VIEW = solid ? { width: 480, height: 360 } : { width: 520, height: 400 }, CELL = { width: 280, height: 200 };
const freePort = () => new Promise((yes) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => yes(port)); }); });

// ---------- in the page ----------

// Puts these workers in the world. fresh: they come in now; otherwise they stand at their place at once.
const put = (list, fresh) => {
  if (!fresh) { folk.clear(); world.clear(); }
  for (const w of list) folk.set(w.id, { parent: null, role: w.parent ? 'sub' : 'main', type: null, projectId: '/try', project: 'try', color: '#d4a64a', name: w.id, state: 'working', activity: 'thinking', tool: null, target: null, detail: null, born: Date.now(), ...folk.get(w.id), ...w, last: Date.now() });
  render();
};
const lookAt = (id) => { world.follow(id); const v = world.painter()?.inside.view; if (v) { v.dist = 9; v.tilt = 1.05; } else world.setZoom(4); };
// Waits until something plays near this worker, holds the clock `hold` ms later and tells what there was to see.
const catchEffect = (id, wait, hold) => new Promise((done) => {
  const real = (window.realNow = window.realNow || Date.now.bind(Date)), end = real() + wait;
  const near = () => {
    const at = world.debug().positions.find((p) => p.id === id)?.tile, e = world.debug().effects, seen = {};
    if (!at) return seen;
    const close = (s) => Math.hypot(s.x - at[0], s.y - at[1]) < 4;
    for (const kind of ['dots', 'rings', 'beams', 'lights']) { const n = e[kind].filter(close).length; if (n) seen[kind] = n; }
    const pieces = [...new Set(e.pieces.filter(close).map((p) => p.id.split('--').pop()))];
    if (pieces.length) seen.pieces = pieces.join(' ');
    return seen;
  };
  const look = setInterval(() => {
    const seen = near();
    if (!Object.keys(seen).length && real() < end) return;
    clearInterval(look);
    setTimeout(() => { const now = real(), then = near(); Date.now = () => now; done({ ...seen, ...then }); }, hold);
  }, 25);
});
const goOn = () => { if (window.realNow) Date.now = window.realNow; };

// ---------- the pictures ----------

const middle = { x: (VIEW.width - CELL.width) / 2, y: (VIEW.height - CELL.height) / 2 + 20, ...CELL };
const cells = { sides: [], world: [], rooms: [], cast: [], actions: [], turns: [], events: [], weather: [], moving: [], passers: [] }, report = [];
let port, browser, server;

async function openPage(query = '', size = VIEW) {
  const page = await browser.page({ ...size, before: `localStorage.setItem('tinyfolk-shadows', 'off')` });
  await page.go(`http://127.0.0.1:${port}/?mode=${mode}&loading=off${query}${query.includes('weather=') ? '' : '&weather=clear'}${query.includes('daylight=') ? '' : '&daylight=day'}`);
  await page.until(() => !!pageTheme.id && !!world && world.ready(), solid ? 50 : 20, 'the world to be ready');
  if (solid) await page.until(() => !!world.painter()?.ready(), 90, 'the 3D world');
  pages.push(page);
  return page;
}
const pages = [];
const tell = (name, seen) => report.push(`${short(name, 60).padEnd(20)} ${Object.entries(seen).map(([k, v]) => (k === 'pieces' ? v : `${v} ${k}`)).join(', ') || 'NOTHING'}`);

async function snap(page, name, who, wait, hold, part) {
  await page.run(lookAt, who); await sleep(solid ? 1500 : 350);
  const seen = await page.run(catchEffect, who, wait, hold);
  await sleep(solid ? 900 : 120);
  cells[part].push({ name, png: await page.picture(middle) });
  await page.run(goOn);
  return seen;
}

// Actions in different rooms go together, so nobody's effect gets mixed up with another's.
function rounds(theme) {
  const byRoom = new Map(), result = [];
  for (const a of actions) { const room = (theme.activities?.[a] || theme.activities?.default)?.station; byRoom.set(room, [...(byRoom.get(room) || []), a]); }
  for (const list of byRoom.values()) list.forEach((a, i) => { (result[i] = result[i] || []).push(a); });
  return result;
}

// What this action may set off: by the room's and the theme's reactions, and by the tools people use for it.
function effectsOf(theme, action) {
  const act = theme.activities?.[action] || theme.activities?.default || {}, tools = [act.prop, ...Object.values(theme.classes || {}).map((c) => c?.sprite?.tools?.[action])].flat();
  const reacts = [...(theme.stations?.[act.station]?.reacts || []), ...(theme.reacts || [])].filter((r) => r.result === undefined && (r.when === undefined || [r.when].flat().includes(action)));
  return [...reacts, ...tools.map((t) => theme.tools?.[t]).filter((t) => t?.effect)].map((r) => ({ ...(theme.effects?.[r.effect] || {}), ...(r.every !== undefined && { every: r.every }) }));
}
// How long to wait for the first of them, and how far into it the picture is best, in ms.
function momentOf(effects) {
  if (!effects.length) return [1200, 0];
  const longest = Math.max(...effects.flatMap((e) => [e.every].flat()).map((v) => (typeof v === 'number' ? v : 2.4)));
  return [Math.min(longest, 25) * 1000 + 3000, effects.every((e) => e.every === 'strike' || !e.particles?.over) ? 220 : 550];
}

async function takeActions(theme) {
  const todo = rounds(theme), order = new Map(actions.map((a, i) => [a, i]));
  const lane = async () => {
    const page = await openPage();
    for (let list = todo.shift(); list; list = todo.shift()) {
      await page.run(put, list.map((a) => ({ id: a, activity: a, state: a === 'asking' ? 'alert' : 'working' })));
      await sleep(list.some((a) => effectsOf(theme, a).some((e) => e.pile)) ? 5500 : solid ? 2500 : 900); // a pile needs a moment to grow
      for (const a of list) tell(a, await snap(page, a, a, ...momentOf(effectsOf(theme, a)), 'actions'));
    }
    await page.leave();
  };
  await Promise.all(Array.from({ length: solid ? 2 : 4 }, lane));
  cells.actions.sort((a, b) => order.get(a.name) - order.get(b.name));
}

// How a bubble looks, and what happens, when a turn ends.
async function takeTurns(theme) {
  const page = await openPage();
  for (const result of ['done', 'failed', 'stopped']) {
    await page.run(put, [{ id: 'one', activity: 'planning' }]); await sleep(solid ? 2500 : 900); await page.run(lookAt, 'one'); await sleep(solid ? 1500 : 300);
    await page.run((how) => { Object.assign(folk.get('one'), { state: 'sleepy', turn: { result: how, at: Date.now() } }); render(); }, result);
    tell(`turn ${result}`, await snap(page, `a turn that is ${result}`, 'one', 1200, 150, 'turns'));
  }
  // The last step of how someone gets more urgent.
  const longest = Math.max(0, ...(theme.moods?.waiting?.urgent || []).map((u) => u?.after || 0)) || 120;
  await page.run(put, [{ id: 'one', activity: 'planning', state: 'alert', asked: Date.now() - (longest + 5) * 1000 }]); await sleep(solid ? 2500 : 900);
  tell('waits very long', await snap(page, 'someone who waits very long', 'one', 9000, 250, 'turns'));
  await page.leave();
}

async function takeEvents(theme) {
  const page = await openPage(), testing = { id: 'one', activity: 'testing' };
  for (const ok of [true, false]) {
    await page.run(put, [testing]); await sleep(solid ? 2500 : 900); await page.run(lookAt, 'one'); await sleep(solid ? 1500 : 300);
    await page.run((good) => { folk.get('one').outcome = { activity: 'testing', ok: good, at: Date.now() }; render(); }, ok);
    tell(ok ? 'goes well' : 'fails', await snap(page, ok ? 'work that goes well' : 'work that fails', 'one', 2000, 150, 'events'));
  }
  await page.run(put, [{ id: 'one', activity: 'planning' }]); await sleep(solid ? 2500 : 900);
  await page.run(put, [{ id: 'new helper', parent: 'one', activity: 'planning' }], true);
  tell('a helper comes in', await snap(page, 'a helper comes in', 'new helper', 3000, 200, 'events'));
  await page.run(put, [{ id: 'new session', activity: 'planning' }], true);
  tell('a session comes in', await snap(page, 'a session comes in', 'new session', 6000, 200, 'events'));
  if (!theme.handover) { report.push('hand-over            not in this theme'); return; }
  await page.run(put, [{ id: 'one', activity: 'planning' }, { id: 'helper', parent: 'one', activity: 'planning' }]); await sleep(solid ? 2500 : 900);
  await page.run(put, [{ id: 'helper', parent: 'one', state: 'done', activity: 'reporting' }], true); await page.run(lookAt, 'one');
  await page.until(() => world.debug().giving.length > 0, 25, 'the hand-over').then(async () => { await sleep(solid ? 600 : 500); cells.events.push({ name: 'hand-over', png: await page.picture(middle) }); report.push('hand-over            seen'); }, () => report.push('hand-over            NOTHING'));
  await page.leave();
}

async function takeWorld(theme) {
  await Promise.all((light ? [light] : theme.day === false ? ['day'] : ['day', 'night']).map(async (light) => {
    const page = await openPage(`&demo&daylight=${light}`, { width: wide, height: high });
    await sleep(solid ? 6000 : 7000);
    fs.writeFileSync(path.join(out, `${id}-${mode}-${light}.png`), await page.picture());
    console.log(path.join(out, `${id}-${mode}-${light}.png`));
    await page.leave();
  }));
}

// What is around the world: in 3D from the front, the right, the back and the left, low and as far away as people can go, in 2D zoomed all the way out.
const CELL_SIDE = { width: 800, height: 500 };
async function takeSides() {
  const page = await openPage(`&demo&daylight=${light || 'day'}`, solid ? CELL_SIDE : { width: 1600, height: 1000 });
  if (!solid) {
    await page.run(() => { for (let i = 0; i < 12; i++) document.getElementById('z-out').click(); });
    await sleep(3000);
    cells.sides.push({ name: 'zoomed out', png: await page.picture() });
  } else for (const [i, name] of ['front', 'right', 'back', 'left'].entries()) {
    await page.run((angle) => { const v = world.painter().inside.view; Object.assign(v, { angle, tilt: 1.15 }); v.far ||= v.dist * 1.15; v.dist = v.far; }, i * Math.PI / 2);
    await sleep(i ? 2500 : 5000);
    cells.sides.push({ name: `from the ${name}`, png: await page.picture() });
  }
  await page.leave();
}

// What comes by on a route, at four moments on its way, and the landscape that slides past behind it.
async function takeMoving(theme) {
  if (!theme.traffic && !theme.world.passing) { report.push('moving               not in this theme'); return; }
  const page = await openPage(`&demo&daylight=${light || 'day'}`, CELL_SIDE);
  await sleep(solid ? 5000 : 2500);
  for (const part of [0.2, 0.4, 0.6, 0.8]) {
    await page.run((k) => { for (const r of world.traffic()) if (!r.way.loop) { const own = globalThis.FolkTraffic.journeyOf(r.k); r.runs = [{ slot: 0, at: Date.now() - own.way.time * k * 1000, turns: {}, ...own }]; r.next = Infinity; } }, part);
    await sleep(solid ? 2500 : 600);
    cells.moving.push({ name: `${part * 100}% of the way`, png: await page.picture() });
  }
  await page.leave();
}

// Everything of `traffic` up close, with all that may come along, at two moments a beat apart.
async function takePassers(theme) {
  const kinds = Object.keys(theme.traffic || {});
  if (!kinds.length) { report.push('passers              not in this theme'); return; }
  const page = await openPage();
  await page.run(put, [{ id: 'one', activity: 'planning' }]); await sleep(solid ? 3000 : 1000); // an empty world shows its help over the picture
  for (const kind of kinds) for (const beat of [0, 1]) {
    await page.run((id, second) => {
      const T = globalThis.FolkTraffic, all = world.traffic(), r = all.find((q) => q.id === id), real = (window.realNow = window.realNow || Date.now.bind(Date)), rooms = world.debug().rooms;
      if (!r || !rooms) return;
      if (!second) {
        const now = real(), W = Math.max(...rooms.map((o) => o.x0 + o.w)), H = Math.max(...rooms.map((o) => o.y0 + o.h)), inside = (p) => p.x > W * 0.3 && p.x < W * 0.7 && p.y - p.up > H * 0.35 && p.y - p.up < H * 0.7;
        for (const q of all) { q.runs = []; q.next = Infinity; }
        let own, spot, share = 0.5;
        for (let i = 0; i < 200; i++) { own = r.way.loop ? r : T.journeyOf(r.k); share = 0.15 + 0.7 * Math.random(); spot = T.spotAt(own.way, T.farAt(own.way, own.way.time * share)); if (inside(spot)) break; }
        if (!r.way.loop) r.runs = [{ slot: 0, turns: {}, ...own, at: now - own.way.time * share * 1000, along: new Set([].concat(r.k.behind || []).keys()) }];
        const [a, b] = [rooms[0], rooms.find((q) => q.x0 !== rooms[0].x0)];
        window.closeTo = { now, spot, a, b }; Date.now = () => now;
      } else { const next = window.closeTo.now + (r.k.beat || 220); Date.now = () => next; return; }
      const { spot, a, b } = window.closeTo, view = world.painter()?.inside.view;
      world.follow(null);
      if (view) { view.target.set(spot.x, 0.3, spot.y - spot.up); view.tilt = Math.PI / 4; view.dist = 9 + spot.up * 1.4; return; }
      world.setZoom('fit');
      const now = world.debug().rooms, [p, q] = [now.find((o) => o.id === a.id), now.find((o) => o.id === b.id)], f = (q.at[0] - p.at[0]) / (q.x0 - p.x0), on = [p.at[0] + (spot.x - p.x0) * f, p.at[1] + (spot.y - spot.up - p.y0) * f];
      world.setZoom(3, on);
    }, kind, beat);
    await sleep(solid ? 1500 : 400);
    cells.passers.push({ name: beat ? `${kind}, a beat later` : kind, png: await page.picture() });
  }
  await page.leave();
}

// Every room up close, with a few people at each of its activities, or resting there. In 2D they are cut from one big picture.
const CELL_ROOM = { width: 800, height: 560 };
async function takeRooms(theme) {
  const page = await openPage(`&daylight=${light || 'night'}`, solid ? CELL_ROOM : { width: 2000, height: 1150 }), types = Object.keys(theme.classes || {});
  const crowd = (room) => {
    const doing = Object.keys(theme.activities || {}).filter((a) => a !== 'default' && a !== 'asking' && theme.activities[a].station === room);
    return Array.from({ length: Math.max(room === theme.rest ? 9 : 5, doing.length * 2) }, (_, i) => ({ id: `${room} ${i}`, name: `${i}`, type: i % 4 ? types[1 + (i % (types.length - 1))] : 'main', parent: i % 4 ? `${room} ${i - (i % 4)}` : null, activity: doing[i % doing.length] || 'thinking', state: room === theme.rest ? 'sleepy' : 'working' }));
  };
  const rooms = Object.keys(theme.stations || {}).filter((s) => !roomsAsked.length || roomsAsked.includes(s));
  if (!solid) { await page.run(put, rooms.flatMap(crowd)); await sleep(12000); }
  const whole = solid ? null : await page.picture(); // cutting rooms out of one picture is far quicker than a picture of each
  for (const room of rooms) {
    if (solid) {
      await page.run(put, crowd(room)); await page.until(() => !!world.painter(), 20, 'the 3D world');
      await page.run((at) => { const r = world.debug().rooms.find((x) => x.id === at), v = world.painter().inside.view; world.follow(null); v.target.set(r.x0 + r.w / 2, 0.3, r.y0 + r.h / 2); v.dist = Math.max(r.w, r.h * 1.4) * 1.05; v.tilt = 0.9; }, room);
      await sleep(9000);
    }
    const clip = solid ? undefined : await page.run((at) => { const { rooms: all, positions } = world.debug(), r = all.find((x) => x.id === at), [p, q] = [positions[0], positions.find((o) => Math.abs(o.tile[0] - positions[0].tile[0]) > 3)], f = (q.at[0] - p.at[0]) / (q.tile[0] - p.tile[0]), c = document.querySelector('canvas').getBoundingClientRect(); return { x: Math.max(0, c.left + p.at[0] + (r.x0 - 1 - p.tile[0]) * f), y: Math.max(0, c.top + p.at[1] + (r.y0 - 5.5 - p.tile[1]) * f), width: (r.w + 2) * f, height: (r.h + 7) * f }; }, room);
    cells.rooms.push({ name: room, png: whole || await page.picture(), cut: clip });
  }
  await page.leave();
}

async function takeWeather(theme) {
  const kinds = Object.keys(theme.weather?.kinds || {}).slice(0, MOST_KINDS), todo = [...kinds];
  if (!kinds.length) { report.push('weather              not in this theme'); return; }
  const lane = async () => { for (let kind = todo.shift(); kind !== undefined; kind = todo.shift()) {
    const page = await openPage(`&weather=${encodeURIComponent(kind)}`, CELL_WIDE);
    await page.run(put, ['planning', 'reading', 'testing', 'web'].map((a) => ({ id: a, activity: a }))); // an empty page shows how to install instead
    await sleep(solid ? 3500 : 2000);
    cells.weather.push({ name: kind, png: await page.picture() });
    await page.leave();
  } };
  await Promise.all(Array.from({ length: solid ? 2 : 4 }, lane));
  cells.weather.sort((a, b) => kinds.indexOf(a.name) - kinds.indexOf(b.name));
}
const MOST_KINDS = 30;
const CELL_WIDE = { width: 420, height: 300 };

// Every class in every pose next to each other: standing, walking, working, sitting, in bed, waiting for you, travelling, and its stunts.
const ROW_2D = { width: 730, height: 92 }, ROW_3D = { width: 1000, height: 190 };
const lineUp = (title, solid) => {
  const L = globalThis.FolkLook, S = globalThis.FolkSprite, t = pageTheme, entries = Object.entries(t.classes || {});
  const [type] = entries.find(([, c]) => [c].flat().some((x) => x.title === title));
  let m;
  for (let i = 0; i < 500; i++) { m = { id: `cast ${i}`, role: type === 'main' ? 'main' : 'sub', type, state: 'working', activity: 'thinking' }; if (L.cls(t, m).title === title) break; }
  const act = (L.cls(t, m).feelings || []).concat(t.life?.feelings || []).map((f) => f.act).filter(Boolean).map((a) => a.move || a)[0], bed = Object.values(t.stations).flatMap((s) => s.room?.spots || []).find((s) => s.pose === 'lie')?.wear;
  const out = L.sprite(t, m).travel || t.world?.travel?.wear, how = out?.move || t.world?.travel?.move, working = (activity) => ({ state: 'work', prop: L.sprite(t, { ...m, activity }).prop }), held = act && { move: act, seed: 5 };
  const poses = [{ state: 'idle' }, { state: 'idle', back: true }, { state: 'walk', walking: true }, working('reading'), working('building'), working('searching'), { state: 'eat', prop: 'mug' }, { state: 'lie', wear: bed }, { state: 'alert' }, { state: how === 'fly' ? 'fly' : how === 'float' ? 'idle' : 'walk', walking: true, float: how === 'fly' || how === 'float', wear: out }, ...(act ? [{ state: 'idle', act: { ...held, k: 0.19 } }, { state: 'idle', act: { ...held, k: 0.45 } }, { state: 'idle', act: { ...held, k: 0.74 } }] : [])];
  const lookOf = (wear) => { const look = S.compose(m.id, L.dressed(L.sprite(t, m), wear)); look.also = (wear?.on || []).filter((p) => !look.layers.includes(p)); look.key += look.also; return look; };
  const face = S.face(t, 'neutral'), size = L.role(t, m).size;
  if (solid) {
    const p = world.painter(), draw = p.castDraw ||= p.draw, x0 = Math.max(...world.debug().rooms.map((r) => r.x0 + r.w)) + 26, y0 = 20; // past what is scattered around the map
    p.inside.view.target.set(x0 + (poses.length - 1) * 0.625, 0.4, y0 - 0.3); Object.assign(p.inside.view, { dist: poses.length * 0.55, tilt: 1.3, angle: 0 });
    p.draw = (list, now, dt) => draw(poses.map((q, i) => ({ id: `${title}${i}`, w: { x: (x0 + i * 1.25) * 16, y: y0 * 16, jitter: [0, 0], path: [], spot: null }, look: lookOf(q.wear), size, alpha: 1, haste: 1, face, toward: q.back ? [0.2, -1] : [0.35, 1], ...q })), now, dt);
    return true;
  }
  const f = 3, w = document.createElement('canvas'); w.width = 730; w.height = 92; w.id = 'cast'; document.getElementById('cast')?.remove(); w.style.cssText = 'position:fixed;left:0;top:0;z-index:9999'; document.body.append(w);
  const c = w.getContext('2d'); c.fillStyle = t.colors?.station || '#555'; c.fillRect(0, 0, w.width, w.height);
  poses.filter((q) => !q.back).forEach((q, i) => {
    const drawn = { eat: 'work', lie: 'sleep', fly: 'walk' }[q.state] || q.state, x = 14 + i * 57, y = 32, look = lookOf(q.wear), o = { state: drawn, frame: 1, scale: f, prop: q.prop, face: S.facePixels(face, 0) };
    if (!q.act || q.act.move === 'spin') { S.draw(c, look, { ...o, x, y }); return; }
    const { picture, ...where } = S.still(look, o); c.imageSmoothingEnabled = false; c.save(); c.translate(x - 4 * f, y - 4 * f); globalThis.FolkActs.flat(c, picture, q.act, { ...where, f }); c.restore();
  });
  return true;
};
async function takeCast(theme) {
  const titles = [...new Set(Object.values(theme.classes || {}).flat().map((c) => c?.title).filter(Boolean))].filter((t) => !classes.length || classes.some((c) => t.toLowerCase().includes(c)));
  const size = solid ? ROW_3D : ROW_2D, page = await openPage('', size);
  await page.run(put, [{ id: 'one', activity: 'planning' }]); await sleep(solid ? 2500 : 500);
  await page.run(() => { const s = document.createElement('style'); s.textContent = 'header, #side, .toolbar, .zoom { display: none !important } #scene, .world-canvas { inset: 0 }'; document.head.append(s); dispatchEvent(new Event('resize')); });
  for (const title of titles) { await page.run(lineUp, title, solid); await sleep(solid ? 4500 : 60); cells.cast.push({ name: title, png: await page.picture({ x: 0, y: 0, ...size }) }); }
  await page.leave();
}

// All pictures of one part on one sheet, with their names.
async function sheet(part) {
  const list = cells[part], size = { weather: CELL_WIDE, moving: CELL_SIDE, passers: VIEW, sides: solid ? CELL_SIDE : { width: 1600, height: 1000 }, cast: solid ? ROW_3D : ROW_2D, rooms: CELL_ROOM }[part] || CELL, across = { weather: 3, rooms: 2, moving: 2, passers: 4, sides: solid ? 2 : 1, cast: solid ? 1 : 2 }[part] || 5;
  if (!list.length) return;
  const width = Math.min(across, list.length) * (size.width + 8) + 8, height = Math.ceil(list.length / across) * (size.height + 30) + 8;
  const page = await browser.page({ width, height });
  await page.run((items, w) => {
    document.body.style.cssText = 'margin:8px 0 0 8px;background:#16181d;color:#fff;font:13px sans-serif;display:flex;flex-wrap:wrap;gap:8px';
    return Promise.all(items.map(({ name, src, cut }) => { const f = document.createElement('div'), img = new Image(); f.style.width = `${w}px`; f.textContent = name; img.src = src; img.style.display = 'block'; const frame = document.createElement('div'); if (cut) { frame.style.cssText = `width:${cut.width}px;height:${cut.height}px;overflow:hidden`; img.style.margin = `${-cut.y}px 0 0 ${-cut.x}px`; } frame.append(img); f.prepend(frame); document.body.append(f); return img.decode(); })).then(() => true);
  }, list.map((c) => ({ name: c.name, cut: c.cut, src: `data:image/png;base64,${c.png.toString('base64')}` })), size.width);
  const to = path.join(out, `${id}-${mode}-${part}.png`);
  fs.writeFileSync(to, await page.picture());
  await page.leave();
  console.log(to);
}

async function main() {
  fs.mkdirSync(out, { recursive: true });
  port = await freePort();
  const own = await ownFolder();
  server = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, TINYFOLK_TEST: '1', TINYFOLK_PORT: String(port), ...(own && { TINYFOLK_THEMES: own }) } });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) { await sleep(100); up = await fetch(`http://127.0.0.1:${port}/state`).then((r) => r.ok, () => false); }
  if (!up) throw new Error('The test server did not start.');
  await fetch(`http://127.0.0.1:${port}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  browser = await openBrowser(file);
  const first = await browser.page(VIEW);
  await first.go(`http://127.0.0.1:${port}/?mode=2d&loading=off`);
  await first.until(() => !!pageTheme.id, 20, 'the page');
  const theme = await first.run(() => pageTheme);
  if (theme.id !== id) throw new Error(`There is no theme "${id}", or its file is broken. node scripts/check-theme.js ${id} tells more.`);
  if (solid && !(theme.modes || []).includes('3d')) throw new Error(`${id} has no 3D mode: "modes" in the theme does not name it.`);
  if (!theme.world) throw new Error(`${id} has no "world", so there is nothing to walk around in.`);
  await first.leave();
  const jobs = { world: takeWorld, sides: takeSides, rooms: takeRooms, cast: takeCast, actions: takeActions, turns: takeTurns, events: takeEvents, weather: takeWeather, moving: takeMoving, passers: takePassers };
  // In 3D the parts go one after another: this browser draws without a graphics card.
  if (solid) for (const p of only) await jobs[p](theme); else await Promise.all(only.map((p) => jobs[p](theme)));
  for (const p of only) await sheet(p);
  if (report.length) console.log(`\nWhat was seen:\n${report.sort((a, b) => known.indexOf(a.split(' ')[0]) - known.indexOf(b.split(' ')[0])).map((r) => `  ${short(r, 300)}`).join('\n')}`);
  const errors = [...new Set(pages.flatMap((p) => p.errors))];
  if (errors.length) { console.log(`\nErrors in the page:\n${errors.map((e) => `  ${short(e, 500)}`).join('\n')}`); process.exitCode = 1; }
}

const end = async () => { await browser?.close(); server?.kill(); };
process.on('SIGINT', () => end().then(() => process.exit(130)));
process.on('SIGTERM', () => end().then(() => process.exit(143)));
main().catch((e) => { console.error(short(e.message, 500)); process.exitCode = 1; }).finally(end);
