// Holds the one WebSocket to the local tinyfolk server and relays person state to every tab.
const SERVER = '127.0.0.1:4747', WS_URL = `ws://${SERVER}/ws`, ART = `http://${SERVER}/sprites/`;
const folk = new Map();
let theme = {};
let meta = {}; // meta.json phrases, for the plain sentence in the hover card
const ports = new Set();
const themePorts = new Set(); // tabs with tinyfolk.dev, which only hear which theme it is (site.js)
let ws = null;
let connected = false; // the server answered and its folk are here
let offline = false;   // the last try to reach the server failed, and the tabs know
let retryMs = 3000, retryTimer = null;
const RETRY_MAX = 30000;
const waiting = new Set(); // popups waiting for the first word from the server

function settled() { for (const done of waiting) done(); waiting.clear(); }

function send(port, msg) { try { port.postMessage(msg); } catch {} }
function snapshot() { return { type: 'snapshot', connected, theme, meta, folk: [...folk.values()] }; }
function relay(msg) {
  for (const p of ports) send(p, msg);
  if (msg.type === 'snapshot' && connected) for (const p of themePorts) send(p, { theme: theme.id });
}

function connect() {
  if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(WS_URL);
  ws.onopen = () => { art = null; }; // the server may have restarted with new art
  ws.onclose = () => {
    const news = connected || !offline;
    connected = false; offline = true;
    folk.clear();
    if (news) relay(snapshot());
    settled();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, retryMs);
    retryMs = Math.min(RETRY_MAX, retryMs * 1.5);
  };
  ws.onerror = () => {};
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'snapshot') { theme = msg.theme || {}; meta = msg.meta || {}; folk.clear(); msg.folk.forEach((m) => folk.set(m.id, m)); connected = true; offline = false; retryMs = 3000; relay(snapshot()); settled(); }
    else if (msg.type === 'person') { folk.set(msg.person.id, msg.person); relay(msg); }
    else if (msg.type === 'remove') { folk.delete(msg.id); relay(msg); }
  };
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'theme') {
    themePorts.add(port);
    connect();
    if (connected) send(port, { theme: theme.id });
    port.onMessage.addListener((msg) => {
      if (typeof msg?.choose !== 'string') return;
      fetch(`http://${SERVER}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: msg.choose }) }).catch(() => {}); // not running: the choice stays on the website
    });
    port.onDisconnect.addListener(() => themePorts.delete(port));
    return;
  }
  if (port.name !== 'folk') return;
  ports.add(port);
  connect();
  if (connected || offline) send(port, snapshot()); // otherwise it follows as soon as the server answers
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
  if (msg?.type === 'status') {
    const answer = () => reply({ connected, theme, folk: [...folk.values()] });
    connect();
    if (connected) { answer(); return; }
    let timer = null;
    const once = () => { clearTimeout(timer); waiting.delete(once); answer(); };
    timer = setTimeout(once, 1000);
    waiting.add(once);
    return true;
  }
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
