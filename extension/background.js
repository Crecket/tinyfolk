// Holds the one WebSocket to the local claude-mates server and relays mate state to every tab.
const URL = 'ws://127.0.0.1:4747/ws';
const mates = new Map();
let theme = {};
const ports = new Set();
let ws = null;
let connected = false;

function send(port, msg) { try { port.postMessage(msg); } catch {} }
function snapshot() { return { type: 'snapshot', connected, theme, mates: [...mates.values()] }; }
function relay(msg) { for (const p of ports) send(p, msg); }

function connect() {
  if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(URL);
  ws.onopen = () => { connected = true; };
  ws.onclose = () => {
    connected = false;
    mates.clear();
    relay(snapshot());
    setTimeout(connect, 3000);
  };
  ws.onerror = () => {};
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'snapshot') { theme = msg.theme || {}; mates.clear(); msg.mates.forEach((m) => mates.set(m.id, m)); relay(snapshot()); }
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

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'status') { connect(); reply({ connected, count: mates.size }); }
});

connect();
