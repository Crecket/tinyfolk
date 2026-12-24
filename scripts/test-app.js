#!/usr/bin/env node
// A quick test in a real browser: every theme opens in 2D and 3D without errors, and a hostile theme or file name cannot run code.
// It takes no pictures. Usage: node scripts/test-app.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sleep, startServer, until } from '../test/server.js';
import { findBrowser, openBrowser } from './headless.js';

const servers = [];
let browser;

async function open(server, query, ready, what) {
  const page = await browser.page({ width: 480, height: 320 });
  await page.go(`${server.at}/?${query}`);
  await page.until(ready, 90, what);
  return page;
}

// The world with made-up agents, long enough for them to walk and work.
async function opens(id, mode) {
  const server = await startServer();
  servers.push(server);
  await server.post('/theme', { id });
  const page = await open(server, `demo&mode=${mode}`, () => folk.size > 3 && !!document.querySelector('.world-canvas') && !document.getElementById('loading'), 'the world');
  await sleep(3000);
  assert.deepEqual(page.errors, []);
  assert.equal(await page.run(() => pageTheme.id), id);
  await page.leave();
}

// The U key leaves only the world, and U or the settings key brings the rest back.
async function hidesTheRest() {
  const server = await startServer();
  servers.push(server);
  const page = await open(server, 'demo&mode=2d&settings', () => folk.size > 3 && !!document.querySelector('.world-canvas') && !document.getElementById('loading'), 'the world');
  await page.size(1400, 800);
  const look = () => page.run(() => {
    const shown = (id) => !!document.querySelector(id).getClientRects().length, { x, y, width, height } = document.getElementById('world').getBoundingClientRect();
    return { world: [x, y, width, height], header: shown('header'), side: shown('#side'), zoom: shown('#zoom') };
  });
  const usual = { world: [300, 48, 1100, 752], header: true, side: true, zoom: true };
  assert.deepEqual(await look(), usual);
  await page.press('u');
  assert.deepEqual(await look(), { world: [0, 0, 1400, 800], header: false, side: false, zoom: false });
  await page.press('u');
  assert.deepEqual(await look(), usual);
  await page.press('u');
  await page.press(',');
  assert.deepEqual(await look(), usual);
  assert.deepEqual(page.errors, []);
  await page.leave();
}

async function runsNoCode() {
  const server = await startServer(), attack = '<img src=x onerror="window.hacked=1">';
  servers.push(server);
  fs.mkdirSync(path.join(server.themes, 'hostile'));
  fs.writeFileSync(path.join(server.themes, 'hostile', 'theme.json'), JSON.stringify({ name: attack, extends: 'fantasy', names: [attack], colors: { bg: `red;}</style>${attack}` }, activities: { editing: { verb: attack, icon: attack } } }));
  const theme = await until(async () => (await server.get('/themes')).themes.find((t) => t.name === attack));
  assert(theme, 'the theme did not load');
  await server.post('/theme', { id: theme.id });
  await server.event('s', 'UserPromptSubmit', { prompt: attack });
  await server.event('s', 'PreToolUse', { tool_name: 'Edit', tool_input: { file_path: `/work/shop/${attack}.js` } });
  for (const view of ['scene', 'list']) {
    const page = await open(server, `mode=2d&view=${view}`, () => folk.size > 0, 'the page');
    await sleep(1500);
    assert.equal(await page.run(() => typeof window.hacked), 'undefined', `code ran in the ${view} view`);
    assert.deepEqual(page.errors, []);
    await page.leave();
  }
}

async function main() {
  const file = findBrowser();
  assert(file, 'No browser found. Install Chrome, Edge or Chromium, or set TINYFOLK_BROWSER to the path of one.');
  browser = await openBrowser(file);
  const themes = fs.readdirSync(path.join(ROOT, 'themes')).filter((f) => f.endsWith('.json')).map((f) => path.basename(f, '.json'));
  const tests = [['a hostile theme or file name runs no code', runsNoCode], ['the U key hides everything but the world', hidesTheRest], ...themes.flatMap((id) => ['2d', '3d'].map((mode) => [`${id} opens in ${mode.toUpperCase()}`, () => opens(id, mode)]))];
  await Promise.all(tests.map(([name, run]) => run().then(() => console.log(`ok  ${name}`), (e) => { console.error(`FAILED  ${name}: ${e.message}`); process.exitCode = 1; })));
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(async () => { await browser?.close(); await Promise.all(servers.map((s) => s.stop())); });
