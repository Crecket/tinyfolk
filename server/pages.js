// The open pages and extensions: their WebSocket connections and what they get to see.
import crypto from 'node:crypto';
import { SHOWN, openable } from './env.js';
import { OWN_THEMES, THEME_GUIDE, META, THEMES, themeId } from './config.js';
import { settings } from './settings.js';
import { folk } from './folk.js';
import { totals } from './usage.js';
import { fromHereOrExtension, allowedHost } from './web.js';

const stats = { events: 0, lastEventAt: null, startedAt: Date.now() }; // events: hook events this server received
const clients = new Set(); // WebSocket sockets

const theme = () => ({ id: themeId, ...THEMES[themeId] });

// meta tells pages which tools lead to which activity, for the station info panels.
// theme is the current one; themes holds all of them, so a page can show a different theme per project.
const snapshot = () => ({
  type: 'snapshot',
  theme: theme(),
  themes: Object.fromEntries(Object.entries(THEMES).map(([id, t]) => [id, { id, ...t }])),
  settings,
  ownThemes: { folder: openable(OWN_THEMES), guide: SHOWN ? openable(THEME_GUIDE) : THEME_GUIDE }, // for the dialog that explains how to make one
  meta: { tools: META.tools || {}, activities: META.activities || [], describe: META.describe || {} },
  folk: [...folk.values()],
  stats,
  ...totals(),
});

function frame(str) {
  const data = Buffer.from(str);
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x81, len])
    : len < 65536 ? Buffer.from([0x81, 126, len >> 8, len & 255])
    : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(len)); return b; })()]);
  return Buffer.concat([head, data]);
}

// The short frames in what a page sent, as { opcode, text }. A page only says whether it is hidden, so a longer frame is not ours.
function* framesIn(data) {
  for (let at = 0; at + 6 <= data.length;) {
    const len = data[at + 1] & 0x7f, from = at + 6;
    if (!(data[at + 1] & 0x80) || len > 125 || from + len > data.length) break;
    yield { opcode: data[at] & 0x0f, text: Buffer.from(data.subarray(from, from + len).map((b, i) => b ^ data[at + 2 + (i % 4)])).toString() };
    at = from + len;
  }
}

// Texts made from prompts and replies, and token counts, stay on the local page: the extension draws on other websites.
// A list of what may pass, so a new field stays here until someone adds it.
const WEBSITE_FIELDS = ['id', 'parent', 'role', 'name', 'type', 'background', 'project', 'color', 'state', 'activity', 'tool', 'target', 'detail', 'turn', 'asked', 'hue', 'born', 'last'];
const forWebsites = (m) => ({ ...Object.fromEntries(WEBSITE_FIELDS.map((k) => [k, m[k]])), ...(m.typed && { detail: null }) });
function forExtension(msg) {
  if (msg.type === 'totals') return null;
  if (msg.type === 'person') return { ...msg, person: forWebsites(msg.person) };
  if (msg.type !== 'snapshot') return msg;
  return { type: msg.type, theme: msg.theme, meta: msg.meta, folk: msg.folk.map(forWebsites) };
}

const MAX_QUEUED = 8e6; // bytes; a client this far behind has stopped reading, and it can connect again

function broadcast(msg) {
  for (const extension of [false, true]) {
    const to = [...clients].filter((s) => !!s.isExtension === extension);
    const own = to.length && (extension ? forExtension(msg) : msg);
    if (!own) continue;
    const f = frame(JSON.stringify({ v: 1, ...own }));
    for (const s of to) { if (s.writableLength > MAX_QUEUED) s.destroy(); else s.write(f); }
  }
}

// A page or the extension connects.
function connect(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (req.url !== '/ws' || !key || !allowedHost(req.headers.host) || !fromHereOrExtension(req.headers.origin)) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.isExtension = /-extension:/.test(req.headers.origin || '');
  clients.add(socket);
  socket.write(frame(JSON.stringify({ v: 1, ...(socket.isExtension ? forExtension(snapshot()) : snapshot()) })));
  socket.on('data', (d) => {
    for (const { opcode, text } of framesIn(d)) {
      if (opcode === 8) socket.end(); // the page closes the connection
      if (opcode === 1) socket.isHidden = text === 'hidden';
    }
  });
  socket.on('end', () => socket.end());
  const drop = () => clients.delete(socket);
  socket.on('close', drop);
  socket.on('error', drop);
}

// A text heartbeat every 20 s keeps connections alive; Chrome only keeps an extension's background awake for real messages.
setInterval(() => broadcast({ type: 'ping' }), 20e3);

export { stats, clients, connect, snapshot, broadcast };
