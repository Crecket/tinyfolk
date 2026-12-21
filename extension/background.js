// Holds the one WebSocket to the local claude-mates server and relays mate state to every tab.
const WS_URL = 'ws://127.0.0.1:4747/ws';
const ART = 'http://127.0.0.1:4747/sprites/';
const mates = new Map();
let theme = {};
let meta = {}; // meta.json phrases, for the plain sentence in the hover card
const ports = new Set();
let ws = null;
let connected = false;

function send(port, msg) { try { port.postMessage(msg); } catch {} }
function snapshot() { return { type: 'snapshot', connected, theme, meta, mates: [...mates.values()] }; }
function relay(msg) { for (const p of ports) send(p, msg); }

function connect() {
  if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(WS_URL);
  ws.onopen = () => { connected = true; art = null; }; // the server may have restarted with new art
  ws.onclose = () => {
    connected = false;
    mates.clear();
    relay(snapshot());
    setTimeout(connect, 3000);
  };
  ws.onerror = () => {};
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'snapshot') { theme = msg.theme || {}; meta = msg.meta || {}; mates.clear(); msg.mates.forEach((m) => mates.set(m.id, m)); relay(snapshot()); }
    else if (msg.type === 'mate') { mates.set(msg.mate.id, msg.mate); relay(msg); }
    else if (msg.type === 'remove') { mates.delete(msg.id); relay(msg); }
  };
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'mates') return;
  ports.add(port);
  connect();
  send(port, snapshot());
  port.onDisconnect.addListener(() => ports.delete(port));
});

// The sprite art for tabs. Content scripts on https pages cannot fetch the local server, so the background
// loads every file once and hands them over as { "palettes.json": {...}, "parts/body/base.json": {...} }.
let art = null;
async function loadArt() {
  const get = (p) => fetch(ART + p).then((r) => (r.ok ? r.json() : Promise.reject(new Error(p))));
  const files = {};
  files['palettes.json'] = await get('palettes.json').catch(() => undefined);
  const index = files['parts/index.json'] = await get('parts/index.json').catch(() => ({}));
  const paths = Object.entries(index || {}).flatMap(([layer, ids]) => (Array.isArray(ids) ? ids : []).map((id) => `parts/${layer}/${id}.json`));
  await Promise.all(paths.map((p) => get(p).then((j) => { files[p] = j; }, () => {})));
  return files;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'status') { connect(); reply({ connected, theme, mates: [...mates.values()] }); }
  if (msg?.type === 'art') {
    art ||= loadArt().then((files) => { if (Object.keys(files).length <= 2) art = null; return files; }); // retry later if the server was down
    art.then(reply, () => { art = null; reply({}); });
    return true;
  }
});

// The keyboard shortcut adds or removes the current site, like the popup's switch.
chrome.commands.onCommand.addListener(async (name, tab) => {
  if (name !== 'toggle-site') return;
  tab ||= (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  let site = '';
  try { const u = new URL(tab.url); if (u.protocol.startsWith('http')) site = u.hostname; } catch {}
  if (!site) return;
  const { sites } = await chrome.storage.local.get({ sites: [] });
  chrome.storage.local.set({ sites: sites.includes(site) ? sites.filter((h) => h !== site) : [...sites, site] });
});

connect();
