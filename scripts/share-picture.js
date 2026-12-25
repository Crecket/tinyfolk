#!/usr/bin/env node
// Takes the picture that chat apps and social media show with a link to the website: site/share.jpg, 1200x630.
// It is often shown at a third of that size, so everything on it is big: the name, one sentence and a few characters from different themes.
// Usage: node scripts/share-picture.js [--out file.jpg]
import fs from 'node:fs';
import path from 'node:path';
import { createThemes, DEFAULT_THEME } from '../server/themes.js';
import { ROOT, startServer } from '../test/server.js';
import { findBrowser, openBrowser } from './headless.js';
import { logo } from './logo.js';

const at = process.argv.indexOf('--out'), out = at < 0 ? path.join(ROOT, 'site', 'share.jpg') : process.argv[at + 1];

// Who stands there, from left to right: their theme, the title of their look in it, a number that picks their variety, what they do and what they say.
const PEOPLE = [
  { theme: 'airport', title: 'Captain', pick: 1, state: 'walk' },
  { theme: 'museum', title: 'Marble statue', pick: 2, state: 'walk', says: 'running tests' },
  { theme: 'fridge', title: 'Milk carton', pick: 1, state: 'idle' },
  { theme: 'neon', title: 'Hacker', pick: 2, state: 'work', activity: 'running', says: 'editing app.js' },
  { theme: 'deepsea', title: 'Captain', pick: 4, state: 'walk', left: true },
  { theme: 'train', title: 'Conductor', pick: 5, state: 'alert', says: 'needs you!', urgent: true, left: true },
];

const background = fs.readFileSync(path.join(ROOT, 'site', `world-${DEFAULT_THEME}.jpg`)).toString('base64');
const PAGE = `<!DOCTYPE html><meta charset="utf-8"><style>
  body { margin: 0; padding-top: 44px; box-sizing: border-box; width: 1200px; height: 630px; position: relative; overflow: hidden; text-align: center; color: #fff4dc; font: 700 43px/1.25 "Segoe UI", system-ui, sans-serif; }
  .world { position: absolute; inset: -14px; background: url(data:image/jpeg;base64,${background}) 50% 0 / 1500px auto; filter: blur(5px) brightness(.52) saturate(1.15); }
  svg { position: relative; display: block; height: 138px; margin: 0 auto 22px; fill: #fff4dc; filter: drop-shadow(0 7px 0 rgba(0, 0, 0, .45)); }
  p { position: relative; margin: 0; text-shadow: 0 3px 10px rgba(0, 0, 0, .7); }
  .grass { position: absolute; inset: auto 0 0; height: 54px; background: linear-gradient(#7db35a 0 14px, #5f9643 14px 24px, #6b4a30 24px); }
  canvas { position: absolute; left: 0; top: 0; }
  .say { position: absolute; transform: translateX(-50%); padding: 7px 18px 9px; border-radius: 14px; background: #fff7e6; color: #1d1724; font-size: 27px; white-space: nowrap; box-shadow: 0 5px 0 rgba(0, 0, 0, .35); }
  .say::after { content: ""; position: absolute; left: 50%; bottom: -11px; margin-left: -11px; border: solid transparent; border-width: 12px 11px 0; border-top-color: #fff7e6; }
  .urgent { background: #e0453a; color: #fff; } .urgent::after { border-top-color: #e0453a; }
</style><div class="world"></div>${logo('tinyfolk')}<p>Show every Claude Code agent<br>as a little character</p><div class="grass"></div><canvas width="1200" height="630"></canvas>`;

const themes = createThemes({ dir: ROOT, own: path.join(ROOT, 'none') }).load();
const server = await startServer();
let browser;
try {
  browser = await openBrowser(findBrowser());
  const page = await browser.page({ width: 1200, height: 630 });
  await page.go(`${server.at}/version`); // any address of the server: the page is written into it
  await page.until(() => document.readyState === 'complete' && location.pathname === '/version', 10, 'the server');
  await page.run(async (html, people, themes) => {
    document.open(); document.write(html); document.close();
    for (const src of ['/look.js', '/sprites/sprite.js']) await new Promise((yes, no) => { document.head.append(Object.assign(document.createElement('script'), { src, onload: yes, onerror: no })); });
    const S = globalThis.FolkSprite, ctx = document.querySelector('canvas').getContext('2d'), scale = 10, size = S.SIZE * scale, floor = 588;
    await S.load('', (file) => fetch(`/sprites/${file}`).then((r) => r.json()));
    people.forEach((p, i) => {
      const own = themes[p.theme], look = own.classes.main.find((c) => c.title === p.title), theme = { ...own, classes: { ...own.classes, main: [look] } };
      const spec = globalThis.FolkLook.sprite(theme, { id: `share-${p.pick}`, role: 'main', parent: null, state: 'working', activity: p.activity || 'reading' });
      const middle = 30 + 1140 * (i + 0.5) / people.length, x = Math.round(middle - size / 2), y = floor - size;
      S.draw(ctx, S.compose(`share-${p.pick}`, spec), { state: p.state, frame: 1, facing: p.left ? 'left' : 'right', scale, x, y, prop: p.state === 'work' ? spec.prop : null });
      if (p.says) document.body.append(Object.assign(document.createElement('div'), { className: `say${p.urgent ? ' urgent' : ''}`, textContent: p.says, style: `left: ${Math.round(middle)}px; bottom: ${630 - y + 38}px` }));
    });
  }, PAGE, PEOPLE, Object.fromEntries(PEOPLE.map((p) => [p.theme, themes[p.theme]])));
  await new Promise((done) => setTimeout(done, 400));
  fs.writeFileSync(out, await page.picture(null, 90));
  console.log(out);
  if (page.errors.length) { console.error(page.errors.join('\n')); process.exitCode = 1; }
} finally { await browser?.close(); await server.stop(); }
