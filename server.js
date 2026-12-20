// claude-mates MVP server: takes Claude Code hook events, keeps mate state, pushes it to browsers over WebSocket.
// No dependencies. Run with: node server.js
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.MATES_PORT || 4747);
const HOST = '127.0.0.1';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const LOG = path.join(DIR, 'events.log');

const NAMES = ['Pip', 'Wren', 'Moss', 'Bean', 'Fig', 'Juno', 'Kiwi', 'Nori', 'Olive', 'Pebble', 'Quill', 'Rue', 'Sprout', 'Tansy', 'Umi', 'Vale', 'Willow', 'Yuzu', 'Zinnia', 'Basil', 'Clover', 'Dot', 'Ember', 'Fern', 'Gus', 'Hazel', 'Iris', 'Jinx', 'Lark', 'Maple', 'Nib', 'Poppy'];

const mates = new Map();   // id -> mate
const pending = new Map(); // session_id -> [{ toolUseId, name, type }] Agent tool calls waiting for their subagent
const gone = new Set();    // agent ids already removed; late events for them are ignored
const clients = new Set(); // WebSocket sockets

const hash = (s) => crypto.createHash('sha1').update(String(s)).digest().readUInt32BE(0);
// ---------- themes: names, emoji, role titles and colours, from themes/*.json ----------

const THEMES = Object.fromEntries(fs.readdirSync(path.join(DIR, 'themes')).filter((f) => f.endsWith('.json')).flatMap((f) => {
  try { return [[f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, 'themes', f), 'utf8'))]]; }
  catch (err) { console.error(`skipping theme ${f}: ${err.message}`); return []; }
}));
const THEME_FILE = path.join(DIR, '.theme');
let themeId = [readTheme(), process.env.MATES_THEME, 'office'].find((t) => t && THEMES[t]) || Object.keys(THEMES)[0];

function readTheme() { try { return fs.readFileSync(THEME_FILE, 'utf8').trim(); } catch { return null; } }
const theme = () => ({ id: themeId, ...THEMES[themeId] });

// An explicit [Name] tag wins; otherwise the theme's name list, picked by a stable hash of the id.
function nameFor(m) {
  if (m.tag) return m.tag;
  const list = THEMES[themeId]?.names?.length ? THEMES[themeId].names : NAMES;
  return list[hash(m.id) % list.length];
}

function setTheme(id) {
  if (!THEMES[id]) return false;
  themeId = id;
  fs.writeFile(THEME_FILE, id, () => {});
  for (const m of mates.values()) m.name = nameFor(m);
  broadcast(snapshot());
  return true;
}

const snapshot = () => ({ type: 'snapshot', theme: theme(), mates: [...mates.values()] });
const TAG = /^\s*\[([^\]\n]{1,24})\]/;

// ---------- state ----------

function ensure(id, init = {}) {
  let m = mates.get(id);
  if (!m) {
    m = { id, parent: null, tag: null, name: null, type: null, project: null, state: 'sleepy', tool: null, hue: hash(id) % 360, born: Date.now(), last: Date.now(), ...init };
    m.name = nameFor(m);
    mates.set(id, m);
  }
  return m;
}

function set(m, patch) {
  Object.assign(m, patch, { last: Date.now() });
  broadcast({ type: 'mate', mate: m });
}

// Remove a finished mate after a short wave, unless it became active again (SubagentStop can fire more than once).
function remove(id, delay = 4000) {
  setTimeout(() => {
    const m = mates.get(id);
    if (!m || m.state !== 'done' || Date.now() - m.last < delay - 100) return;
    mates.delete(id);
    if (m.parent) gone.add(id);
    broadcast({ type: 'remove', id });
  }, delay);
}

const tagName = (text) => { const t = TAG.exec(text || ''); return t ? t[1].trim() : null; };

// Claude Code writes <session>/subagents/agent-<id>.meta.json with the Agent call's description and tool_use_id.
// Undocumented, so it is only a better first guess; PostToolUse(Agent) confirms the name later.
function readMeta(transcriptPath, agentId, tries = 10) {
  return new Promise((resolve) => {
    if (!transcriptPath?.endsWith('.jsonl') || !/^[\w-]+$/.test(agentId)) return resolve(null);
    const file = path.join(transcriptPath.slice(0, -6), 'subagents', `agent-${agentId}.meta.json`);
    const attempt = (n) => fs.readFile(file, 'utf8', (err, txt) => {
      if (!err) { try { return resolve(JSON.parse(txt)); } catch {} }
      if (n <= 1) return resolve(null);
      setTimeout(() => attempt(n - 1), 200);
    });
    attempt(tries);
  });
}

function handle(e) {
  const ev = e.hook_event_name;
  const sid = e.session_id;
  if (!ev || !sid) return;
  const project = e.cwd ? path.basename(e.cwd) : null;
  if (e.agent_id && gone.has(e.agent_id)) return;
  const main = ensure(sid, { project });
  // Events fired inside a subagent carry agent_id.
  const actor = e.agent_id ? ensure(e.agent_id, { parent: sid, type: e.agent_type || null, project }) : main;

  switch (ev) {
    case 'SessionStart':
      set(main, { state: 'sleepy', tool: null });
      break;
    case 'UserPromptSubmit':
      set(main, { state: 'working', tool: null });
      break;
    case 'PreToolUse': {
      if (e.tool_name === 'Agent' || e.tool_name === 'Task') {
        const input = e.tool_input || {};
        const list = pending.get(sid) || [];
        list.push({ toolUseId: e.tool_use_id, name: tagName(input.description) || tagName(input.prompt), type: input.subagent_type || null });
        pending.set(sid, list);
      }
      set(actor, { state: 'working', tool: e.tool_name });
      break;
    }
    case 'PostToolUse': {
      if (e.tool_name === 'Agent' || e.tool_name === 'Task') {
        // The response names the subagent that ran this call: fix the name if the first guess was wrong.
        const list = pending.get(sid) || [];
        const i = list.findIndex((p) => p.toolUseId === e.tool_use_id);
        const p = i >= 0 ? list.splice(i, 1)[0] : null;
        const kid = mates.get(e.tool_response?.agentId);
        const name = p?.name || tagName(e.tool_input?.description) || tagName(e.tool_input?.prompt);
        if (kid && name && kid.name !== name) set(kid, { tag: name, name });
      }
      set(actor, { state: 'working', tool: null });
      break;
    }
    case 'PermissionRequest':
      set(actor, { state: 'alert', tool: e.tool_name || actor.tool });
      break;
    case 'Notification': {
      const idle = /waiting for your input|idle/i.test(`${e.message || ''} ${e.notification_type || ''}`);
      set(actor, { state: idle ? 'sleepy' : 'alert' });
      break;
    }
    case 'PreCompact':
      set(main, { state: 'working', tool: 'compacting' });
      break;
    case 'SubagentStart': {
      // First guess: the oldest pending Agent call of the same type. Wrong when subagents start in parallel.
      const list = pending.get(sid) || [];
      const guess = list.find((p) => !p.claimed && (!p.type || p.type === e.agent_type)) || list.find((p) => !p.claimed);
      if (guess) { guess.claimed = true; if (guess.name) { actor.tag = guess.name; actor.name = guess.name; } }
      set(actor, { state: 'working', tool: null, type: e.agent_type || guess?.type || null });
      // Better: the meta file says exactly which Agent call this is.
      readMeta(e.transcript_path, e.agent_id).then((meta) => {
        if (!meta || !mates.has(actor.id)) return;
        const exact = list.find((p) => p.toolUseId === meta.toolUseId);
        if (exact && guess && exact !== guess) { guess.claimed = false; exact.claimed = true; }
        const name = tagName(meta.description) || exact?.name;
        if (name && actor.name !== name) set(actor, { tag: name, name });
      });
      break;
    }
    case 'SubagentStop':
      set(actor, { state: 'done', tool: null });
      remove(actor.id);
      break;
    case 'Stop':
      set(main, { state: 'sleepy', tool: null });
      break;
    case 'SessionEnd':
      for (const m of mates.values()) {
        if (m.id === sid || m.parent === sid) { set(m, { state: 'done', tool: null }); remove(m.id); }
      }
      pending.delete(sid);
      break;
  }
}

// Mates that go quiet doze off, then leave.
setInterval(() => {
  const now = Date.now();
  for (const m of mates.values()) {
    const quiet = now - m.last;
    if (m.state === 'done') continue;
    if (quiet > 30 * 60e3) { mates.delete(m.id); broadcast({ type: 'remove', id: m.id }); }
    else if (m.state === 'working' && quiet > 10 * 60e3) set(m, { state: 'sleepy', tool: null, last: m.last });
  }
}, 15e3);

// ---------- raw event log (local only, for checking what Claude sends) ----------

function clip(v, depth = 0) {
  if (typeof v === 'string') return v.length > 300 ? v.slice(0, 300) + '…' : v;
  if (Array.isArray(v)) return depth > 3 ? '[…]' : v.slice(0, 20).map((x) => clip(x, depth + 1));
  if (v && typeof v === 'object') {
    if (depth > 3) return '{…}';
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clip(x, depth + 1)]));
  }
  return v;
}

// ---------- WebSocket (server -> client text frames only) ----------

function frame(str) {
  const data = Buffer.from(str);
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x81, len])
    : len < 65536 ? Buffer.from([0x81, 126, len >> 8, len & 255])
    : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(len)); return b; })()]);
  return Buffer.concat([head, data]);
}

function broadcast(msg) {
  const f = frame(JSON.stringify({ v: 1, ...msg }));
  for (const s of clients) s.write(f);
}

function allowedOrigin(origin) {
  if (!origin) return true;
  if (origin === `http://localhost:${PORT}` || origin === `http://127.0.0.1:${PORT}`) return true;
  return /^(chrome|moz)-extension:\/\//.test(origin);
}

// ---------- HTTP ----------

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/event') {
    if (!allowedOrigin(req.headers.origin)) { res.writeHead(403).end(); return; }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
    req.on('end', () => {
      res.writeHead(204).end();
      let e;
      try { e = JSON.parse(body); } catch { return; }
      fs.appendFile(LOG, JSON.stringify({ t: new Date().toISOString(), ...clip(e) }) + '\n', () => {});
      try { handle(e); } catch (err) { console.error('event error:', err.message); }
    });
    return;
  }
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(path.join(DIR, 'index.html')).pipe(res);
    return;
  }
  if (req.method === 'GET' && req.url === '/themes') {
    const list = Object.entries(THEMES).map(([id, t]) => ({ id, name: t.name || id }));
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ current: themeId, themes: list }));
    return;
  }
  if (req.method === 'POST' && req.url === '/theme') {
    if (!allowedOrigin(req.headers.origin)) { res.writeHead(403).end(); return; }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => {
      let id = null;
      try { id = JSON.parse(body).id; } catch {}
      res.writeHead(setTheme(id) ? 204 : 400).end();
    });
    return;
  }
  if (req.method === 'GET' && req.url === '/state') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([...mates.values()]));
    return;
  }
  res.writeHead(404).end();
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (req.url !== '/ws' || !key || !allowedOrigin(req.headers.origin)) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  clients.add(socket);
  socket.write(frame(JSON.stringify({ v: 1, ...snapshot() })));
  // Clients never send data; any close frame (opcode 8) ends the connection.
  socket.on('data', (d) => { if ((d[0] & 0x0f) === 8) socket.end(); });
  const drop = () => clients.delete(socket);
  socket.on('close', drop);
  socket.on('error', drop);
});

// A text heartbeat every 20 s keeps connections alive; Chrome only keeps an extension's background awake for real messages.
setInterval(() => broadcast({ type: 'ping' }), 20e3);

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  // Port taken: either claude-mates is already running (fine) or something else is.
  http.get({ host: HOST, port: PORT, path: '/state', timeout: 1000 }, (res) => {
    if (res.statusCode === 200) console.log(`claude-mates is already running on http://localhost:${PORT}`);
    else console.log(`Port ${PORT} is used by another program. Start with MATES_PORT=<port> npm start`);
    process.exit(res.statusCode === 200 ? 0 : 1);
  }).on('error', () => {
    console.log(`Port ${PORT} is used by another program. Start with MATES_PORT=<port> npm start`);
    process.exit(1);
  });
});

server.listen(PORT, HOST, () => console.log(`claude-mates on http://localhost:${PORT}`));
