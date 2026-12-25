#!/usr/bin/env node
// Takes the picture of the browser extension for the website and the README: site/extension.jpg, 1280x640.
// The web page and the bar of the browser around it are made up. What walks on it and the window at the top right are the real
// content.js and popup.html, with a small stand-in for what a browser gives an extension.
// Usage: node scripts/extension-picture.js [--theme neon] [--wait 9] [--out file.jpg]
// Everyone walks around by chance, so take a few and pick one. It needs a font with emoji, or they show as empty boxes.
// It starts a server and a browser of its own and stops both.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT, sleep, startServer } from '../test/server.js';
import { findBrowser, openBrowser } from './headless.js';

const args = process.argv.slice(2);
const option = (name, or) => { const at = args.indexOf(`--${name}`); return at < 0 ? or : args[at + 1] || or; };
const theme = option('theme', 'neon'), seconds = Number(option('wait', 9)), out = option('out', path.join(ROOT, 'site', 'extension.jpg'));
const SITE = 'weekend-baker.example';
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Who is there: [session, folder, what it does last, its helpers].
const PEOPLE = [
  ['a', 'shop', ['Edit', { file_path: '/work/shop/cart.js' }], [['h1', 'Look for old prices', ['Grep', { pattern: 'price' }]], ['h2', 'Run the tests', ['Bash', { command: 'npm test' }]]]],
  ['b', 'garden', ['Read', { file_path: '/work/garden/README.md' }], [['h3', 'Read the docs', ['WebFetch', { url: 'https://nodejs.org/api' }]]]],
  ['c', 'recipes', ['AskUserQuestion', {}], []],
];
async function fill(server) {
  for (const [id, folder, [tool_name, tool_input], helpers] of PEOPLE) {
    const tell = (name, more) => server.event(id, name, { cwd: `/work/${folder}`, ...more });
    await tell('UserPromptSubmit', { prompt: 'hello' });
    for (const [agent_id, description, [tool, input]] of helpers) {
      await tell('PreToolUse', { tool_name: 'Agent', tool_use_id: `t-${agent_id}`, tool_input: { description, prompt: description } });
      await tell('SubagentStart', { agent_id, agent_type: 'general-purpose' });
      await tell('PreToolUse', { agent_id, tool_name: tool, tool_input: input, tool_use_id: `u-${agent_id}` });
    }
    await tell('PreToolUse', { tool_name, tool_input, tool_use_id: `u-${id}` });
  }
}

// What the server tells the extension first, over its live connection.
const snapshotOf = (server) => new Promise((yes, no) => {
  const ws = new WebSocket(`${server.at.replace('http', 'ws')}/ws`, { headers: { Origin: 'chrome-extension://picture' } }); // so it gets what an extension gets
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'snapshot') { ws.close(); yes({ ...m, connected: true }); } };
  ws.onerror = () => no(new Error('no live connection'));
});

// The files background.js hands to a page.
function artFiles() {
  const index = JSON.parse(read('sprites/parts/index.json')), files = { 'palettes.json': JSON.parse(read('sprites/palettes.json')), 'parts/index.json': index };
  for (const [layer, ids] of Object.entries(index)) if (Array.isArray(ids)) for (const id of ids) files[`parts/${layer}/${id}.json`] = JSON.parse(read(`sprites/parts/${layer}/${id}.json`));
  return files;
}

// Stands in for the browser's `chrome`. The page and the window of the extension each load it.
function standIn(DATA) {
  const settings = { enabled: true, sites: [DATA.site, location.hostname], corner: 'br', size: 'm', mode: 'walk', area: 'full', jumping: true, when: 'always' };
  const event = { addListener() {} };
  globalThis.chrome = {
    runtime: {
      sendMessage: (msg, answer) => (msg.type === 'art' ? fetch('/art').then((r) => r.json()).then(answer) : setTimeout(answer, 0, DATA.snapshot)),
      connect: () => ({ onMessage: { addListener: (tell) => setTimeout(tell, 0, DATA.snapshot) }, onDisconnect: event, disconnect() {} }),
    },
    storage: { local: { get: (_, answer) => (answer ? answer(settings) : Promise.resolve(settings)), set: () => Promise.resolve() }, onChanged: event },
    tabs: { query: (_, answer) => answer([{ url: `https://${DATA.site}/` }]), create() {} },
    commands: { getAll: (answer) => answer([{ name: 'toggle-site', shortcut: 'Alt+Shift+M' }]) },
  };
  const real = globalThis.fetch;
  globalThis.fetch = (url, ...more) => (String(url).endsWith(':4747/themes') ? Promise.resolve(new Response(JSON.stringify(DATA.themes))) : real(url, ...more));
}

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Weekend Baker</title><style>
  body { margin: 0; padding: 84px 0 0; background: #fffdf8; color: #33291f; font: 17px/1.6 Georgia, serif; }
  main { display: grid; grid-template-columns: 470px 330px; gap: 36px; margin: 0 0 0 56px; }
  nav { display: flex; gap: 26px; margin: 0 0 26px 56px; font: 600 15px system-ui, sans-serif; color: #8a7a66; } nav b { margin-right: 20px; color: #b0502a; font: 700 22px Georgia, serif; }
  h1 { margin: 0 0 12px; font-size: 42px; line-height: 1.1; } p { margin: 0 0 16px; } svg { display: block; width: 100%; } figure { margin: 0; border-radius: 12px; overflow: hidden; }
  x-browser { position: fixed; z-index: 2147483647; }
  aside { margin-top: 22px; padding: 18px 22px; border-radius: 12px; background: #f6ead6; } aside h2 { margin: 0 0 6px; font-size: 20px; } aside ul { margin: 0; padding-left: 20px; }
</style></head><body>
<nav><b>Weekend Baker</b><span>Recipes</span><span>Basics</span><span>Stories</span></nav>
<main><article><h1>Your first loaf of sourdough</h1>
<p>Flour, water, salt and a lot of waiting. Most of the work is done by the starter, so there is plenty of time to do something else in between.</p>
<p>Mix it in the evening, fold it a few times before bed, and leave it in the fridge until morning. The cold makes the dough easier to shape and gives the bread its taste.</p>
<p>Bake it in a pan with the lid on for the first half. The steam keeps the crust soft, so the loaf can rise.</p></article>
<div><figure><svg viewBox="0 0 330 200"><rect width="330" height="200" fill="#e9b872"/><rect y="142" width="330" height="58" fill="#a8683c"/><ellipse cx="165" cy="146" rx="112" ry="13" fill="#7d4a28"/><path d="M62 140c0-52 46-84 103-84s103 32 103 84z" fill="#c47a3d"/><path d="M62 140c0-52 46-84 103-84 20 0 39 4 55 11-60 4-116 26-140 73z" fill="#d8934f"/><path d="M112 74l24 54M150 60l22 62M190 62l18 56" stroke="#f3d9a8" stroke-width="8" stroke-linecap="round" fill="none"/></svg></figure>
<aside><h2>You need</h2><ul><li>500 g bread flour</li><li>350 g water</li><li>100 g starter</li><li>10 g salt</li></ul></aside></div></main>
<x-browser></x-browser>
<script src="/stand-in.js"></script><script>
  // In a shadow root, so nobody walks on the bar and the window.
  document.querySelector('x-browser').attachShadow({ mode: 'open' }).innerHTML = \`<style>
    .bar { position: fixed; inset: 0 0 auto; display: flex; align-items: center; gap: 14px; height: 56px; padding: 0 18px; background: #dfe3ea; font: 15px system-ui, sans-serif; color: #59616e; }
    .bar i { width: 13px; height: 13px; border-radius: 50%; background: #b6bdc9; } .bar i + i { margin-left: -6px; }
    .address { flex: 1; padding: 8px 18px; border-radius: 18px; background: #fff; color: #30353d; }
    .icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; background: #c5ccd8; } img { width: 24px; image-rendering: pixelated; }
    iframe { position: fixed; top: 62px; right: 16px; width: 320px; height: 100px; border: 0; border-radius: 12px; box-shadow: 0 14px 44px rgba(20, 24, 40, .45), 0 0 0 1px rgba(20, 24, 40, .2); }
  </style><div class="bar"><i></i><i></i><i></i><span class="address">${SITE}</span><span class="icon"><img src="/extension/icons/icon-48.png"></span></div><iframe src="/extension/popup.html"></iframe>\`;
</script>${['look', 'sprite', 'walk', 'content'].map((f) => `<script src="/extension/${f}.js"></script>`).join('')}</body></html>`;

const server = await startServer();
let web, browser;
try {
  await server.post('/theme', { id: theme }, { 'Content-Type': 'application/json' });
  await fill(server);
  await sleep(500);
  const data = { site: SITE, snapshot: await snapshotOf(server), themes: await server.get('/themes') };
  const pages = { '/': PAGE, '/stand-in.js': `(${standIn})(${JSON.stringify(data)})`, '/art': JSON.stringify(artFiles()) };
  web = http.createServer((req, res) => {
    const type = { '.js': 'text/javascript', '.png': 'image/png' }[path.extname(req.url)] || (req.url === '/art' ? 'application/json' : 'text/html');
    const file = /^\/extension\/[\w/-]+\.\w+$/.test(req.url) && path.join(ROOT, req.url);
    let body = pages[req.url] ?? (file && fs.existsSync(file) ? fs.readFileSync(file) : null);
    if (req.url === '/extension/popup.html') body = String(body).replace('<head>', '<head><script src="/stand-in.js"></script>');
    res.writeHead(body === null ? 404 : 200, { 'Content-Type': type }).end(body);
  });
  await new Promise((yes) => { web.listen(0, '127.0.0.1', yes); });
  browser = await openBrowser(findBrowser());
  const page = await browser.page({ width: 1280, height: 640 });
  await page.go(`http://127.0.0.1:${web.address().port}/`);
  await page.until(() => !!document.querySelector('x-browser').shadowRoot.querySelector('iframe').contentDocument?.querySelector('#folk li'), 20, 'the window of the extension');
  await page.run(() => { const frame = document.querySelector('x-browser').shadowRoot.querySelector('iframe'); frame.style.height = `${frame.contentDocument.documentElement.offsetHeight}px`; document.documentElement.append(document.querySelector('x-browser')); });
  await sleep(seconds * 1000); // they walk in
  fs.writeFileSync(out, await page.picture(null, 90));
  console.log(out);
  if (page.errors.length) { console.error(page.errors.join('\n')); process.exitCode = 1; }
} finally { await browser?.close(); web?.close(); await server.stop(); }
