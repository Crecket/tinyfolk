#!/usr/bin/env node
// Takes the picture of a theme's world for the website and the README: site/world-<id>.jpg, 1280x650, in 3D, without names and bubbles.
// It also makes the small one for the window where people choose a theme: themes/previews/<id>.jpg. For someone's own theme it makes only that one, preview.jpg in its folder.
// Usage: node scripts/site-picture.js <theme id> [--light day|night] [--closer 0.8] [--down 0] [--out file.jpg]
// --closer: how far the camera is, compared with the whole world in view. --down: how many tiles it looks further to the front.
// themes/previews/made.json keeps how each was taken, so without options it is taken the same way again.
// It starts a server and a browser of its own and stops both. Without the graphics card, so it takes about half a minute.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, openBrowser } from './headless.js';
import { freePort } from '../test/server.js';
import { lookOfTheme } from './theme-look.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name, or) => { const at = args.indexOf(`--${name}`); return at < 0 ? or : args.splice(at, 2)[1] || or; };
const MADE = path.join(ROOT, 'themes', 'previews', 'made.json'), read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readMade = () => { try { return JSON.parse(fs.readFileSync(MADE, 'utf8')); } catch { return {}; } };
const given = { light: option('light', ''), closer: option('closer', ''), down: option('down', '') }, out = option('out', ''), id = args[0], last = readMade()[id] || {};
const light = given.light || last.light || 'day', closer = Number(given.closer || last.closer || 0.8), down = Number(given.down || last.down || 0);
if (!/^[a-z0-9-]+$/.test(id || '')) { console.error('Usage: node scripts/site-picture.js <theme id> [--light day|night] [--closer 0.8] [--down 0] [--out file.jpg]'); process.exit(1); }

const HIDDEN = ['names', 'summaries', 'results', 'activity', 'moods', 'rooms', 'urgent', 'arrows', 'colors', 'feelings', 'greetings'];
const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const port = await freePort(), url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, TINYFOLK_TEST: '1', TINYFOLK_PORT: String(port) } });
let browser;
try {
  for (let i = 0; i < 50 && !(await fetch(`${url}/version`).catch(() => null)); i++) await wait(0.2);
  await fetch(`${url}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  browser = await openBrowser(findBrowser(), {});
  const page = await browser.page({ width: 1280, height: 650, before: `localStorage.setItem('tinyfolk-hidden', '${JSON.stringify(HIDDEN)}')` });
  await page.go(`${url}/?mode=3d&loading=off&demo&weather=clear&daylight=${light}`);
  await page.until(() => !!pageTheme.id && !!world.painter()?.ready(), 90, 'the world');
  await page.run(() => {
    const style = document.createElement('style');
    style.textContent = 'header, button, #world *:not(canvas):not(:has(canvas)) { display: none !important } #world { height: 100vh !important }';
    document.head.append(style); dispatchEvent(new Event('resize'));
  });
  await wait(14); // people walk to their rooms
  await page.run((closer, down) => { const { view } = world.painter().inside; world.setZoom?.(1.05); view.dist *= closer; view.target.z += down; }, closer, down);
  await page.run(() => { for (const canvas of document.querySelectorAll('#world canvas')) if (canvas.getContext('2d')) canvas.style.display = 'none'; }); // bubbles
  await wait(6);
  const picture = await page.picture(null, 88), save = (file, data) => { fs.writeFileSync(`${file}.new`, data); fs.renameSync(`${file}.new`, file); console.log(file); }; // takes the place of a link, so it never writes to where that points
  const small = async () => Buffer.from(await page.run(async (data) => {
    const img = new Image(), canvas = document.createElement('canvas');
    img.src = `data:image/jpeg;base64,${data}`;
    await img.decode();
    canvas.width = 480; canvas.height = 244;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, 480, 244);
    return canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
  }, picture.toString('base64')), 'base64');
  const own = path.join((await fetch(`${url}/themes`).then((r) => r.json())).folder, id);
  if (out) save(out, picture);
  else if (fs.existsSync(path.join(own, 'theme.json'))) save(path.join(own, 'preview.jpg'), await small());
  else { save(path.join(ROOT, 'site', `world-${id}.jpg`), picture); save(path.join(ROOT, 'themes', 'previews', `${id}.jpg`), await small());
    const made = { ...readMade(), [id]: { look: lookOfTheme(id, read), light, closer, down } };
    fs.writeFileSync(MADE, `{\n${Object.keys(made).sort().map((k) => `  "${k}": ${JSON.stringify(made[k])}`).join(',\n')}\n}\n`);
  }
  if (page.errors.length) { console.error(page.errors.join('\n')); process.exitCode = 1; }
} finally { await browser?.close(); server.kill(); }
