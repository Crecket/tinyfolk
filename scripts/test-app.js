#!/usr/bin/env node
// A quick test in a real browser: every theme opens in 2D and 3D without errors, and a hostile theme or file name cannot run code.
// It takes no pictures. Usage: node scripts/test-app.js [a part of the names of the tests to run]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, sleep, startServer, until } from '../test/server.js';
import { findBrowser, openBrowser } from './headless.js';

const AT_ONCE = Math.max(2, Math.min(6, Math.floor(os.availableParallelism() / 2)));

async function open(browser, server, query, ready, what, screen = { width: 480, height: 320 }) {
  const page = await browser.page(screen);
  await page.go(`${server.at}/?${query}`);
  await page.until(ready, 90, what);
  return page;
}

// The page starts with this quality. Without a graphics card a frame in high quality can take seconds, and every page waits for it.
const inQuality = (quality) => ({ before: `localStorage.setItem('tinyfolk-quality', '${quality}')` });

// The world with made-up agents, long enough for them to walk and work.
async function opens({ browser, server }, id, mode, quality = 'low') {
  await server.post('/theme', { id });
  const page = await open(browser, server, `demo&mode=${mode}`, () => folk.size > 3 && !!document.querySelector('.world-canvas') && !document.getElementById('loading'), 'the world', { width: 480, height: 320, ...inQuality(quality) });
  await sleep(3000);
  assert.deepEqual(page.errors, []);
  assert.equal(await page.run(() => pageTheme.id), id);
  await page.leave();
}

// The U key leaves only the world, and U or the settings key brings the rest back.
async function hidesTheRest({ browser, server }) {
  const page = await open(browser, server, 'demo&mode=2d&settings', () => folk.size > 3 && !!document.querySelector('.world-canvas') && !document.getElementById('loading'), 'the world');
  await page.size(1400, 800);
  const look = () => page.run(() => {
    const shown = (id) => getComputedStyle(document.querySelector(id)).visibility === 'visible', { x, y, width, height } = document.getElementById('world').getBoundingClientRect();
    return { world: [x, y, width, height], header: shown('header'), side: shown('#side'), zoom: shown('#zoom') };
  });
  const usual = { world: [300, 48, 1100, 752], header: true, side: true, zoom: true };
  const still = () => page.until(() => !document.getAnimations().some((a) => a.transitionProperty), 5, 'the bar and the settings to stop moving');
  await still();
  assert.deepEqual(await look(), usual);
  await page.press('u');
  const [x] = (await look()).world;
  assert(x > 0, 'the world glides to its new size');
  await still();
  assert.deepEqual(await look(), { world: [0, 0, 1400, 800], header: false, side: false, zoom: false });
  await page.press('u');
  await still();
  assert.deepEqual(await look(), usual);
  await page.press('u');
  await page.press(',');
  await still();
  assert.deepEqual(await look(), usual);
  assert.deepEqual(page.errors, []);
  await page.leave();
}

// The button in the settings opens a window with every theme, and a click on one shows it.
async function picksATheme({ browser, server }) {
  await server.post('/theme', { id: 'fantasy' });
  const page = await open(browser, server, 'mode=2d&settings&loading=off', () => !!pageTheme.id && !!document.querySelector('#theme img'), 'the button', { width: 390, height: 760, phone: true });
  const press = async (selector) => {
    const at = await page.run((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, selector);
    await page.click(...at);
  };
  await press('#theme');
  const shown = await page.run(() => ({ themes: document.querySelectorAll('.picker[open] .picker-theme').length, now: document.querySelector('.picker-theme[aria-current]').textContent, first: [...document.querySelectorAll('.picker-theme')].slice(0, 3).map((b) => b.getBoundingClientRect().top), wide: document.documentElement.scrollWidth }));
  assert.equal(shown.themes, (await server.get('/themes')).themes.length);
  assert.equal(shown.now, 'Castle');
  assert(shown.first[0] === shown.first[1] && shown.first[2] > shown.first[0], 'two in a row');
  assert.equal(shown.wide, 390);
  await press('.picker-theme');
  const id = await until(async () => page.run(() => pageTheme.id !== 'fantasy' && document.querySelector('#theme span').textContent === pageTheme.name && pageTheme.id), 20000);
  assert(id, 'the page shows the theme that was clicked');
  assert.equal((await server.get('/themes')).current, id);
  assert.equal(await page.run(() => document.querySelector('.picker').open), false);
  await page.until(() => theme.id === pageTheme.id && !!world && world.ready(), 20, 'the world of the theme that was clicked');
  assert.deepEqual(page.errors, []);
  await page.leave();
}

// Another theme, or 3D: the world on the screen goes on until the next one is made, and that one is then there at once.
async function goesOnMeanwhile({ browser, server }) {
  await server.post('/theme', { id: 'fantasy' });
  const page = await open(browser, server, 'mode=2d&loading=off&demo&patience=140', () => !!pageTheme.id && !!world && world.settled(), 'the world', { width: 480, height: 320, ...inQuality('low') });
  await page.run(() => {
    window.madeAhead = [];
    const prepare = world.prepare;
    world.prepare = async (t, o) => { const made = await prepare(t, o); window.madeAhead.push({ made, for: t.id, solid: o.solid, still: theme.id, flat: !world.painter(), covered: !!document.querySelector('#loading') }); return made; };
  });
  const arrives = (id, solid) => page.until(`(() => theme.id === '${id}' && !!world.painter() === ${solid} && world.settled() && !FolkLoading.busy())`, 150, `${id} ${solid ? 'in 3D' : 'in 2D'}`);
  await server.post('/theme', { id: 'neon' });
  await arrives('neon', false);
  await page.run(() => { document.getElementById('m-3d').click(); });
  await arrives('neon', true);
  await server.post('/theme', { id: 'hunters' });
  await sleep(300);
  await server.post('/theme', { id: 'desk' }); // another choice before the first one is made
  await arrives('desk', true);
  const seen = await page.run(() => window.madeAhead);
  assert.deepEqual(seen.filter((s) => s.made).map((s) => [s.for, s.solid, s.still, s.flat, s.covered]), [['neon', false, 'fantasy', true, false], ['neon', true, 'neon', true, false], ['desk', true, 'neon', false, false]]);
  assert.equal(await page.run(() => [...document.querySelectorAll('#world canvas')].filter((c) => c.style.visibility === 'hidden').length), 0, 'no unfinished world stays behind');
  assert.deepEqual(page.errors, []);
  await page.leave();
}

// On a phone fingers move, zoom, turn and tilt the world, and the page itself stays as it is.
async function takesFingers({ browser, server }, mode) {
  await server.post('/theme', { id: 'fantasy' });
  const page = await open(browser, server, `mode=${mode}&loading=off`, () => !!pageTheme.id && !!world && world.ready() && world.debug().rooms?.length > 1, 'the world', { width: 390, height: 760, phone: true, ...inQuality('low') });
  if (mode === '3d') await page.until(() => !!world.painter()?.ready(), 90, 'the 3D world');
  await page.run(() => { // four who stay at their work, so a tap finds them where they were
    for (const [i, activity] of ['editing', 'reading', 'testing', 'planning'].entries()) folk.set(`p${i}`, { id: `p${i}`, parent: null, role: 'main', type: null, projectId: '/try', project: 'try', color: '#d4a64a', name: `p${i}`, state: 'working', activity, tool: null, target: null, detail: null, born: Date.now(), last: Date.now() });
    render();
  });
  await sleep(1500);
  // Two rooms far apart say how the view lies: where the first one is, and how far and in which direction the last one is from it.
  const look = async () => { await sleep(400); return page.run(() => { const { rooms, following } = world.debug(), a = rooms[0].at, b = rooms.at(-1).at; return { x: a[0], y: a[1], far: Math.hypot(b[0] - a[0], b[1] - a[1]), angle: Math.atan2(b[1] - a[1], b[0] - a[0]), tilt: world.painter()?.inside.view.tilt, following, page: visualViewport.scale, wide: innerWidth }; }); };
  const start = await look();
  await page.touch([[[200, 400], [260, 450]]]);
  const moved = await look();
  assert(moved.x > start.x + 25 && moved.y > start.y + 15, 'one finger moves the view along');
  await page.touch([[[150, 400], [90, 400]], [[250, 400], [310, 400]]]);
  const near = await look();
  assert(near.far > moved.far * 1.6, `two fingers apart zoom in: ${moved.far} to ${near.far}`);
  await page.touch([[[90, 400], [150, 400]], [[310, 400], [250, 400]]]);
  const back = await look();
  assert(back.far < near.far * 0.7, 'two fingers together zoom out');
  if (mode === '3d') {
    await page.touch([[[120, 400], [150, 330]], [[270, 400], [240, 470]]]);
    const turned = await look(), by = Math.atan2(Math.sin(turned.angle - back.angle), Math.cos(turned.angle - back.angle));
    assert(by > 0.2, `it turns along with two fingers: ${by}`);
    await page.touch([[[150, 350], [150, 450]], [[250, 350], [250, 450]]]);
    assert(Math.abs((await look()).tilt - turned.tilt) > 0.2, 'two fingers down tilt the view');
  }
  // A tap on someone who stands still follows them, and they stay followed. A sign can lie over one of them: then the next one is tried.
  await page.run(() => world.setZoom('fit')); await sleep(600);
  let followed = null;
  for (let i = 0; i < 40 && !followed; i++) {
    const spot = await page.run((i) => { const { positions } = world.debug(), w = innerWidth, top = document.querySelector('.world-canvas').getBoundingClientRect().top; const inView = positions.filter((q) => !q.walking && q.at && q.at[0] > 20 && q.at[0] < w - 20 && q.at[1] > 90 && q.at[1] < 560), p = inView[i % inView.length]; return p && [p.at[0], p.at[1] + top]; }, i);
    if (!spot) { await sleep(1000); continue; }
    await page.touch([[spot, spot]]);
    followed = (await look()).following;
  }
  assert(followed, 'a tap follows someone');
  const { page: scale, wide } = await look();
  assert.equal(scale, 1); assert.equal(wide, 390);
  assert.deepEqual(page.errors, []);
  await page.leave();
}

// After sleep or a restart of the driver the graphics card is empty: the world comes back, with new reflections and shadows.
async function comesBack({ browser, server }) {
  await server.post('/theme', { id: 'fridge' });
  const page = await open(browser, server, 'demo&mode=3d&loading=off', () => !!pageTheme.id && !!world?.painter() && world.ready() && world.settled(), 'the 3D world', { width: 480, height: 320, ...inQuality('low') });
  const lost = () => page.run(() => world.painter().gl.isContextLost());
  await page.run(() => { window.before = world.painter().inside.scene.environment.uuid; window.card = world.painter().gl.getExtension('WEBGL_lose_context'); window.card.loseContext(); });
  assert.equal(await lost(), true);
  await sleep(300);
  await page.run(() => window.card.restoreContext());
  await page.until(() => !world.painter().gl.isContextLost() && world.painter().inside.scene.environment.uuid !== window.before, 30, 'the reflections to be made again');
  await sleep(1000);
  assert.deepEqual(page.errors, []);
  await page.leave();
}

async function runsNoCode({ browser, server }) {
  const attack = '<img src=x onerror="window.hacked=1">';
  fs.mkdirSync(path.join(server.themes, 'hostile'));
  fs.writeFileSync(path.join(server.themes, 'hostile', 'theme.json'), JSON.stringify({ name: attack, extends: 'fantasy', names: [attack], colors: { bg: `red;}</style>${attack}` }, activities: { editing: { verb: attack, icon: attack } } }));
  const theme = await until(async () => (await server.get('/themes')).themes.find((t) => t.name === attack));
  assert(theme, 'the theme did not load');
  await server.post('/theme', { id: theme.id });
  await server.event('s', 'UserPromptSubmit', { prompt: attack });
  await server.event('s', 'PreToolUse', { tool_name: 'Edit', tool_input: { file_path: `/work/shop/${attack}.js` } });
  for (const view of ['scene', 'list']) {
    const page = await open(browser, server, `mode=2d&view=${view}`, () => folk.size > 0, 'the page');
    await sleep(1500);
    assert.equal(await page.run(() => typeof window.hacked), 'undefined', `code ran in the ${view} view`);
    assert.deepEqual(page.errors, []);
    await page.leave();
  }
}

// Every test has a server and a browser of its own: without a graphics card, 3D pages in one browser keep each other from drawing.
async function alone(file, run) {
  const server = await startServer(), browser = await openBrowser(file);
  try { await run({ browser, server }); } finally { await browser.close(); await server.stop(); }
}

async function main() {
  const file = findBrowser();
  assert(file, 'No browser found. Install Chrome, Edge or Chromium, or set TINYFOLK_BROWSER to the path of one.');
  const themes = fs.readdirSync(path.join(ROOT, 'themes')).filter((f) => f.endsWith('.json')).map((f) => path.basename(f, '.json'));
  const only = process.argv[2] || '', tests = [['a hostile theme or file name runs no code', runsNoCode], ['the U key hides everything but the world', hidesTheRest], ['the window with every theme changes the theme', picksATheme], ['a world goes on until the next one is made', goesOnMeanwhile], ['the 3D world comes back after the graphics were lost', comesBack], ...['2d', '3d'].map((mode) => [`fingers move the world in ${mode.toUpperCase()}`, (on) => takesFingers(on, mode)]), ...themes.flatMap((id) => ['2d', '3d'].map((mode) => [`${id} opens in ${mode.toUpperCase()}`, (on) => opens(on, id, mode)])), ['the highest quality opens in 3D', (on) => opens(on, 'fantasy', '3d', 'high')]].filter(([name]) => name.includes(only));
  const one = async () => {
    for (let next = tests.shift(); next; next = tests.shift()) {
      const [name, run] = next;
      await alone(file, run).then(() => console.log(`ok  ${name}`), (e) => { console.error(`FAILED  ${name}: ${e.message}`); process.exitCode = 1; });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, one));
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
