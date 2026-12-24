#!/usr/bin/env node
// Counts what the 3D world draws: triangles and draw calls in a frame, split into the picture, the shadows and the close-up, and
// into what they are for. With --time it also times whole frames.
// Usage: node scripts/measure-3d.js <theme id> [--size 3840x2160] [--people 20] [--views far,middle,near] [--quality all|high,medium,low,...]
//        [--time] [--card] [--pictures folder] [--parts 8] [--port <a free one>] [--change <theme ids> [--mode 2d]]
// Counting draws nothing, so it is quick at any size. --time and --pictures do draw, without the graphics card: such times are only
// good to compare with each other. --card uses the real graphics card, with the browser that TINYFOLK_BROWSER names.
// --change desk,neon goes from this theme to those, one after another, and says how long the page stood still on the way: in 3D, or in 2D
// with --mode 2d. It draws nothing either, so that is only the work of the page itself.
// It starts a server and a browser of its own and stops both.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, openBrowser } from './headless.js';
import { ownFolder } from './own-folder.js';
import { freePort } from '../test/server.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEWS = ['far', 'middle', 'near'];
// What the settings can be set to, one at a time: a name, and what the page finds in its storage.
const SETTINGS = {
  high: { 'tinyfolk-quality': 'high' },
  medium: { 'tinyfolk-quality': 'medium' },
  low: { 'tinyfolk-quality': 'low' },
  'sharpness medium': { 'tinyfolk-sharpness': 'half' },
  'sharpness low': { 'tinyfolk-sharpness': 'low' },
  'shadows off': { 'tinyfolk-shadows': 'off' },
  'detail medium': { 'tinyfolk-detail': 'medium' },
  'detail low': { 'tinyfolk-detail': 'low' },
  'all frames': { 'tinyfolk-frames': 'full' },
  '60 frames': { 'tinyfolk-frames': '60' },
  '30 frames': { 'tinyfolk-frames': '30' },
};
const stop = (text) => { console.error(text); process.exit(1); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const option = (name, or) => { const at = args.indexOf(`--${name}`); return at < 0 ? or : args.splice(at, 2)[1] || or; };
const flag = (name) => { const at = args.indexOf(`--${name}`); if (at >= 0) args.splice(at, 1); return at >= 0; };
const [width, height] = option('size', '3840x2160').split('x').map(Number), people = Number(option('people', 20)), port = Number(option('port', 0)) || await freePort(), parts = Number(option('parts', 8));
const views = option('views', VIEWS.join()).split(','), pictures = option('pictures', ''), quality = option('quality', 'high'), timed = flag('time'), card = flag('card'), changes = option('change', '').split(',').filter(Boolean), mode = option('mode', '3d');
const tried = quality === 'all' ? Object.keys(SETTINGS) : quality.split(',');
const [id] = args;
if (!id || args.length > 1 || !width || !height || views.some((v) => !VIEWS.includes(v)) || tried.some((q) => !SETTINGS[q])) stop(`Usage: node scripts/measure-3d.js <theme id> [--size 3840x2160] [--people 20] [--views ${VIEWS.join()}] [--quality all or some of: ${Object.keys(SETTINGS).join(', ')}] [--time] [--card] [--pictures folder] [--parts 8] [--port <a free one>]`);

// ---------- in the page ----------

// Before the page's own code: storage, a clock that can stand still, and a way to time every frame or to skip the drawing.
const prepare = (stored, draws) => {
  localStorage.clear();
  for (const [k, v] of Object.entries({ 'tinyfolk-quality': 'high', ...stored })) localStorage.setItem(k, v);
  window.measure = { draws, frames: null, held: null };
  if (!draws) document.addEventListener('DOMContentLoaded', () => { const style = document.createElement('style'); style.id = 'counting'; style.textContent = 'canvas { visibility: hidden }'; document.head.append(style); });
  for (const name of ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const real = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function (...given) { window.measure.drew = true; if (window.measure.draws) real.apply(this, given); };
  }
  const ask = window.requestAnimationFrame.bind(window), pixel = new Uint8Array(4);
  window.requestAnimationFrame = (then) => ask((t) => {
    if (window.measure.held) { window.measure.held.push(then); return; }
    const start = performance.now();
    window.measure.drew = false;
    then(t);
    const { frames, gl } = window.measure;
    if (!frames || !window.measure.drew) return; // the page has other callbacks, and skips frames when a setting asks for fewer
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits until the card is done
    frames.push(performance.now() - start);
  });
};

// Draws one frame and keeps it on the screen; without the card a frame can take seconds. goOn starts the page again.
const freeze = () => new Promise((done) => {
  const m = window.measure;
  m.kept = m.draws; m.draws = true;
  const style = document.getElementById('counting'); if (style) style.disabled = true;
  requestAnimationFrame(() => requestAnimationFrame(() => { m.held = []; done(); }));
});
const goOn = () => { const m = window.measure, then = m.held; m.held = null; m.draws = m.kept; for (const f of then) requestAnimationFrame(f); };

const fill = (count, activities) => {
  folk.clear(); world.clear();
  for (let i = 0; i < count; i++) {
    const parent = i % 3 ? `m${i - (i % 3)}` : null;
    folk.set(`m${i}`, { id: `m${i}`, parent, role: parent ? 'sub' : 'main', type: null, projectId: '/try', project: 'try', color: '#d4a64a', name: `m${i}`, state: 'working', activity: activities[i % activities.length], tool: null, target: null, detail: null, born: Date.now(), last: Date.now() });
  }
  render();
};

const lookFrom = (view) => {
  const { view: v } = world.painter().inside, d = world.debug();
  world.follow(null); world.setZoom('fit');
  if (view === 'middle') v.dist *= 0.4;
  if (view === 'near') { const at = d.positions.find((p) => p.id === 'm0').tile; v.dist = 9; v.tilt = 1.05; v.target.set(at[0], 0, at[1]); }
};

// Counts one frame in which the shadows are drawn too, by asking three.js for every mesh it draws: without a scene that is for a
// shadow. A corner that triangles share is worked out once, so `corners` says more about the work than the triangles do.
const count = () => new Promise((done) => {
  const { renderer, scene } = world.painter().inside, real = renderer.renderBufferDirect, kind = (o) => { for (let at = o; at; at = at.parent) if (at.name) return at.name; return 'other'; };
  let out, corners, drawn = false, shaded = false, tries = 0;
  const begin = () => { out = { picture: {}, shadows: {}, 'close-up': {} }; corners = 0; drawn = shaded = false; };
  renderer.renderBufferDirect = function (camera, from, geometry, material, object, group) {
    const pass = out[!from ? 'shadows' : from === scene ? 'picture' : 'close-up'], all = geometry.attributes.position.count, times = object.isInstancedMesh ? object.count : 1;
    if (from === scene) drawn = true; else if (!from) shaded = true;
    if (times) { const it = (pass[kind(object)] ||= [0, 0]); it[1]++; if (object.isMesh) { it[0] += ((geometry.index ? geometry.index.count : all) / 3) * times; corners += all * times; } }
    return real.apply(this, arguments);
  };
  const look = () => {
    if (!drawn || (!shaded && scene.children.some((o) => o.isDirectionalLight && o.castShadow) && ++tries < 30)) { begin(); requestAnimationFrame(look); return; }
    renderer.renderBufferDirect = real;
    done({ out, corners, pixels: renderer.domElement.width * renderer.domElement.height, scale: world.painter().scale() * 16 });
  };
  begin(); requestAnimationFrame(look);
});

// Times frames for some seconds. The first one waits for work from before, so it does not count.
const time = (seconds) => new Promise((done) => {
  const m = window.measure;
  m.gl = world.painter().inside.renderer.getContext(); m.frames = [];
  const begin = () => {
    if (!m.frames.length) { setTimeout(begin, 5); return; }
    const start = performance.now(); m.frames = [];
    setTimeout(() => { const list = m.frames.sort((a, b) => a - b), took = performance.now() - start; m.frames = null; done({ ms: list[list.length >> 1] ?? 0, slow: list[Math.floor(list.length * 0.95)] ?? 0, fps: (list.length * 1000) / took }); }, seconds * 1000);
  };
  begin();
});

// Goes to another theme and keeps the time of every frame until the curtain is open again. Stalls count per part of the way.
const change = (id) => new Promise((done) => {
  const start = performance.now(), parts = { before: [], behind: [], after: [] }, link = WebGL2RenderingContext.prototype.linkProgram, at = {};
  let last = start, programs = 0, ended = 0;
  WebGL2RenderingContext.prototype.linkProgram = function (...given) { programs++; return link.apply(this, given); };
  const step = () => {
    const now = performance.now(), closed = !!document.querySelector('#loading.closed'), there = pageTheme.id === id;
    if (closed) at.closed ||= now - start;
    if (there && !closed && at.closed) at.open ||= now - start;
    parts[at.open ? 'after' : at.closed ? 'behind' : 'before'].push(now - last);
    last = now;
    if (at.open && !ended) ended = now + 2500;
    if ((ended && now > ended) || now - start > 45000) { WebGL2RenderingContext.prototype.linkProgram = link; done({ at, programs, parts: Object.fromEntries(Object.entries(parts).map(([k, l]) => [k, { longest: Math.max(0, ...l), stood: l.filter((g) => g > 50).reduce((a, g) => a + g - 16, 0), frames: l.length }])) }); return; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  fetch('/theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
});

// ---------- the tables ----------

const sum = (pass) => Object.values(pass).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
const n = (v) => Math.round(v).toLocaleString('en');
const row = (first, ...cells) => console.log(first.padEnd(30) + cells.map((c) => String(c).padStart(13)).join(''));

// Waits until a few frames in a row count nearly the same, because detail comes and goes a piece at a time. Effects always change a little.
async function settled(page) {
  let before = 0, same = 0, c;
  for (let i = 0; i < 80 && same < 6; i++) {
    c = await page.run(count);
    const now = sum(c.out.picture)[0] + sum(c.out.shadows)[0];
    same = Math.abs(now - before) < before * 0.005 ? same + 1 : 0; before = now;
    await sleep(120);
  }
  return c;
}

let browser, server;
const totals = [];
let printed = false;
function printTotals() {
  if (!totals.length || printed) return;
  printed = true;
  row('totals', 'triangles', 'in shadows', 'corners', 'calls', 'in shadows', 'pixels', ...(timed ? ['ms a frame', 'slowest 5%', 'frames/s'] : []), 'loading ms');
  for (const { q, view, c, t, loading } of totals) {
    const [a, b] = sum(c.out.picture), [x, y] = sum(c.out.shadows);
    row(`${q}, ${view}`, n(a + x), n(x), n(c.corners), n(b + y), n(y), n(c.pixels), ...(t ? [t.ms.toFixed(1), t.slow.toFixed(1), t.fps.toFixed(1)] : []), n(loading));
  }
}

async function main() {
  const file = findBrowser();
  if (!file) throw new Error('No browser found. Install Chrome, Edge or Chromium, or set TINYFOLK_BROWSER to the path of one.');
  const own = await ownFolder();
  if (await fetch(`http://127.0.0.1:${port}/state`).then(() => true, () => false)) throw new Error(`Something already runs on port ${port}. Pick another one with --port.`);
  server = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, TINYFOLK_TEST: '1', TINYFOLK_PORT: String(port), ...(own && { TINYFOLK_THEMES: own }) } });
  let up = false;
  for (let i = 0; i < 50 && !up; i++) { await sleep(100); up = await fetch(`http://127.0.0.1:${port}/state`).then((r) => r.ok, () => false); }
  if (!up) throw new Error('The test server did not start.');
  await fetch(`http://127.0.0.1:${port}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  browser = await openBrowser(file, { card });
  const activities = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/meta.json'), 'utf8')).activities.filter((a) => a !== 'default' && a !== 'asking');
  console.log(`${id}, ${width} by ${height}, ${people} people. ${changes.length ? 'Changing the theme.' : 'Triangles and draw calls in one frame.'}${timed && !card ? ' Times are without the graphics card: only compare them.' : ''}\n`);
  const errors = [];
  if (changes.length) {
    const page = await browser.page({ width, height, before: `(${prepare})(${JSON.stringify(SETTINGS[tried[0]])}, false)` });
    await page.go(`http://127.0.0.1:${port}/?mode=${mode}&loading=off&weather=clear&daylight=day`);
    await page.until(() => !!pageTheme.id && !!world, 20, 'the page');
    await page.run(fill, people, activities);
    await page.until(() => world.ready() && world.settled(), 50, 'the world to be ready');
    await sleep(1500);
    row(`to, in ${mode}, ms`, 'curtain shuts', 'opens', 'longest stop', 'behind it', 'after it', 'stood still', 'new shaders');
    for (const to of changes) {
      const { at, parts: p, programs } = await page.run(change, to);
      row(`  ${to}`, n(at.closed || 0), n(at.open || 0), n(p.before.longest), n(p.behind.longest), n(p.after.longest), n(p.before.stood + p.behind.stood + p.after.stood), programs);
    }
    if (page.errors.length) throw new Error(page.errors.join('\n'));
    return;
  }
  for (const q of tried) {
    const page = await browser.page({ width, height, before: `(${prepare})(${JSON.stringify(SETTINGS[q])}, ${timed})` });
    const began = Date.now();
    await page.go(`http://127.0.0.1:${port}/?mode=3d&loading=off&weather=clear&daylight=day`);
    await page.until(() => !!pageTheme.id && !!world, 20, 'the page');
    await page.run(fill, people, activities); // an empty page explains how to begin instead
    await page.until(() => world.ready() && !!world.painter() && world.painter().upToDate(), 50, 'the world to be ready');
    const loading = Date.now() - began;
    for (const view of views) {
      await page.run(lookFrom, view); await sleep(500);
      const c = await settled(page), t = timed ? await page.run(time, 4) : null;
      const shares = {};
      for (const [pass, list] of Object.entries(c.out)) for (const [name, [a, b]] of Object.entries(list)) { const s = (shares[name] ||= { name, picture: 0, shadows: 0, 'close-up': 0, calls: 0 }); s[pass] += a; s.calls += b; }
      totals.push({ q, view, c, t, loading });
      if (parts) {
        row(`${q}, ${view} (${c.scale.toFixed(0)} px a tile)`, 'picture', 'shadows', 'draw calls');
        const list = Object.values(shares).sort((a, b) => b.picture + b.shadows - a.picture - a.shadows), rest = list.splice(parts);
        if (rest.length) list.push(rest.reduce((a, b) => ({ name: `${rest.length} others`, picture: a.picture + b.picture, shadows: a.shadows + b.shadows, calls: a.calls + b.calls })));
        for (const s of list) row(`  ${s.name}`, n(s.picture), n(s.shadows), n(s.calls));
        console.log('');
      }
      if (pictures) {
        await page.run(freeze);
        fs.mkdirSync(pictures, { recursive: true });
        fs.writeFileSync(path.join(pictures, `${id}-${q.replace(/ /g, '-')}-${view}.png`), await page.picture());
        await page.run(goOn);
      }
    }
    errors.push(...page.errors);
    await page.leave();
  }
  printTotals();
  if (errors.length) { console.log(`\nErrors in the page:\n${[...new Set(errors)].join('\n')}`); process.exitCode = 1; }
}

const end = async () => { server?.kill(); await browser?.close(); };
process.on('SIGINT', () => (printTotals(), end()).then(() => process.exit(130)));
process.on('SIGTERM', () => (printTotals(), end()).then(() => process.exit(143)));
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(end);
