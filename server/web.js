// Answers the requests of the page, the extension, the hooks and the tests.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { ROOT } from './folders.js';
import { fromHost } from './from-host.js';
import { full } from './log.js';
import { LIMITS } from './safe.js';
import { PORT, STARTED_BY, VERSION } from './env.js';
import { OWN_THEMES, themeFiles, THEMES, themeId, setTheme } from './config.js';
import { settings, changeSettings } from './settings.js';
import { folk } from './folk.js';
import { tokens } from './usage.js';
import { haiku } from './texts.js';
import { handle } from './events.js';
import { logEvent } from './event-log.js';
import { stats, clients } from './pages.js';

// Our own page, and programs on this computer: those send no Origin, and a browser always does with a POST.
const fromHere = (origin) => !origin || origin === `http://localhost:${PORT}` || origin === `http://127.0.0.1:${PORT}`;
// Also browser extensions. The server cannot tell ours from another one, so they only get what ours needs: the live connection and the theme.
const fromHereOrExtension = (origin) => fromHere(origin) || /^(chrome|moz)-extension:\/\//.test(origin);

// Whether a request may read what is only for our page: who is at work, the texts, the settings. A browser does not say which extension asks, or
// that one does, but it does say that the request is not from our page. Programs on this computer say nothing, and a person may open the address.
const fromPage = ({ origin, 'sec-fetch-site': site, 'sec-fetch-mode': mode }) => fromHere(origin) && (!site || site === 'same-origin' || (site === 'none' && mode === 'navigate'));

// Refuses other host names, so a website that points its own name at 127.0.0.1 cannot read anything here.
const allowedHost = (host) => [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(String(host).toLowerCase());

const PRIVATE = new Set(['/state', '/haiku', '/settings']);
const MAX_EVENT = 16e6; // a Write event holds the whole file

function readBody(req, max, done) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (c) => { body += c; if (body.length > max) req.destroy(); });
  req.on('end', () => done(body));
}

function sendFile(res, file, headers) {
  const stream = fs.createReadStream(file);
  stream.on('open', () => { res.writeHead(200, headers); pipeline(stream, res, () => {}); }); // also closes the file when nobody waits for it any more
  stream.on('error', (err) => { if (err.code !== 'ENOENT') console.error(`could not send ${file}: ${err.message}`); if (res.headersSent) res.destroy(); else res.writeHead(404).end(); });
}

// Read-only files under sprites/, models/ and client/ for the page. Anything that is not a plain path inside the folder is a 404.
const STATIC_TYPES = { json: 'application/json', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', jpg: 'image/jpeg' };
function serveStatic(prefix, root, url, res) {
  const rel = url.slice(prefix.length).split('?')[0];
  const type = STATIC_TYPES[path.extname(rel).slice(1).toLowerCase()];
  // Only plain names: no encoded characters, no '..', no empty or hidden parts, no backslashes.
  const parts = rel.split('/');
  const plain = /^[\w./-]+$/.test(rel) && parts.every((p) => p && !p.startsWith('.'));
  const file = path.join(root, rel);
  if (!type || !plain || !file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
  // realpath as well, so a link inside the folder cannot point outside it.
  fs.realpath(file, (err, real) => {
    let top = null;
    try { top = fs.realpathSync(root); } catch {}
    if (err || !top || !real.startsWith(top + path.sep)) { res.writeHead(404).end(); return; }
    fs.stat(real, (err2, st) => {
      if (err2 || !st.isFile() || st.size > LIMITS.file) { res.writeHead(404).end(); return; }
      sendFile(res, real, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    });
  });
}

const server = http.createServer((req, res) => {
  try { answer(req, res); } catch (err) {
    console.error(`could not answer ${req.method} ${req.url.slice(0, 200)}\n${full(err)}`);
    if (res.headersSent) res.destroy(); else res.writeHead(500).end();
  }
});

function answer(req, res) {
  if (!allowedHost(req.headers.host)) { res.writeHead(403).end(); return; }
  if (req.method === 'GET' && PRIVATE.has(req.url.split('?')[0]) && !fromPage(req.headers)) { res.writeHead(403).end(); return; }
  // Other websites may not put the page in a frame and trick the user into clicking it.
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  if (req.method === 'POST' && req.url === '/event') {
    if (!fromHere(req.headers.origin)) { res.writeHead(403).end(); return; }
    readBody(req, MAX_EVENT, (body) => {
      res.writeHead(204).end();
      let e;
      try { e = JSON.parse(body); } catch { return; }
      stats.events++;
      stats.lastEventAt = Date.now();
      logEvent(e);
      try { handle(fromHost(e)); } catch (err) { console.error(`could not use a ${String(e?.hook_event_name).slice(0, 40)} event\n${full(err)}`); }
    });
    return;
  }
  if (req.method === 'GET' && ['/', '/index.html'].includes(req.url.split('?')[0])) { // ?view=list picks the page's view
    sendFile(res, path.join(ROOT, 'client', 'index.html'), { 'Content-Type': 'text/html; charset=utf-8' });
    return;
  }
  if (req.method === 'GET' && req.url === '/look.js') {
    sendFile(res, path.join(ROOT, 'extension', 'look.js'), { 'Content-Type': 'text/javascript; charset=utf-8' });
    return;
  }
  // The renderer lives in extension/ because content scripts can only run files from the extension itself.
  if (req.method === 'GET' && req.url.split('?')[0] === '/sprites/sprite.js') {
    sendFile(res, path.join(ROOT, 'extension', 'sprite.js'), { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    return;
  }
  if (req.method === 'GET' && themeFiles.hasOwn()) { // the lists with people's own art added
    const url = req.url.split('?')[0], list = url === '/sprites/parts/index.json' ? themeFiles.partsIndex() : url === '/models/furniture.json' ? themeFiles.models('furniture') : url === '/models/characters.json' ? themeFiles.models('characters') : null;
    if (list) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }).end(JSON.stringify(list)); return; }
  }
  if (req.method === 'GET' && req.url.startsWith('/sprites/')) {
    const { root, rel } = themeFiles.sprite(req.url.slice('/sprites/'.length).split('?')[0]);
    serveStatic('/', root, `/${rel}`, res);
    return;
  }
  const [, pictured] = /^\/previews\/([a-z0-9-]+)\.jpg$/i.exec(req.url) || [];
  if (req.method === 'GET' && pictured) {
    const { root, rel } = themeFiles.preview(pictured);
    serveStatic('/previews/', root, `/previews/${rel}`, res);
    return;
  }
  // The page uses the extension's icons, so there is one set of art.
  if (req.method === 'GET' && req.url === '/favicon.ico') { res.writeHead(301, { Location: '/icons/icon-32.png' }); res.end(); return; }
  if (req.method === 'GET' && req.url.startsWith('/icons/')) { serveStatic('/icons/', path.join(ROOT, 'extension', 'icons'), req.url, res); return; }
  if (req.method === 'GET' && req.url.startsWith('/models/')) { serveStatic('/models/', path.join(ROOT, 'models'), req.url, res); return; }
  if (req.method === 'GET' && req.url.startsWith('/client/')) { serveStatic('/client/', path.join(ROOT, 'client'), req.url, res); return; }
  if (req.method === 'GET' && req.url === '/themes') {
    const list = Object.entries(THEMES).map(([id, t]) => ({ id, name: t.name || id }));
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ current: themeId, themes: list, ...(fromPage(req.headers) && { folder: OWN_THEMES }) }));
    return;
  }
  if (req.method === 'POST' && req.url === '/theme') {
    if (!fromHereOrExtension(req.headers.origin)) { res.writeHead(403).end(); return; }
    readBody(req, 1e4, (body) => {
      let id = null;
      try { id = JSON.parse(body).id; } catch {}
      res.writeHead(setTheme(id) ? 204 : 400).end();
    });
    return;
  }
  if (req.method === 'GET' && req.url === '/settings') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(settings));
    return;
  }
  // A partial change: { theme?, layout?, haiku?: { on?, dailyLimit? }, order?: ["<folder>", ...], snaps?: { "<folder>": "<place>" }, projects?: { "<folder>": { name?, color?, theme?, hidden? } | null } }.
  if (req.method === 'POST' && req.url === '/settings') {
    if (!fromHere(req.headers.origin)) { res.writeHead(403).end(); return; }
    readBody(req, 1e5, (body) => {
      let change = null;
      try { change = JSON.parse(body); } catch {}
      if (!change || typeof change !== 'object' || Array.isArray(change)) { res.writeHead(400).end(); return; }
      try { changeSettings(change); } catch (err) { console.error(`settings change failed: ${err.message}`); res.writeHead(500).end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(settings));
    });
    return;
  }
  // hooks/start.js asks this to decide whether the running server is outdated.
  if (req.method === 'GET' && req.url === '/version') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ name: 'tinyfolk', version: VERSION, startedBy: STARTED_BY, root: ROOT }));
    return;
  }
  // Lets the hook replace an outdated server. Only local programs: browsers always send an Origin on a POST.
  if (req.method === 'POST' && req.url === '/shutdown') {
    if (req.headers.origin) { res.writeHead(403).end(); return; }
    res.writeHead(204).end();
    console.log('shutting down: replaced by a newer version');
    tokens.flush();
    server.close();
    for (const s of clients) s.destroy();
    setTimeout(() => process.exit(0), 100);
    return;
  }
  // What Haiku wrote and cost, for the panel on the page: { on, dailyLimit, today, total, problem, kinds, days, history }.
  if (req.method === 'GET' && req.url === '/haiku') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(haiku.details()));
    return;
  }
  if (req.method === 'GET' && req.url === '/state') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([...folk.values()]));
    return;
  }
  res.writeHead(404).end();
}

export { server, fromHereOrExtension, allowedHost };
