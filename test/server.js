// A server of its own for a test: a free port, an empty data folder, and nothing of your real sessions or settings.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const freePort = () => new Promise((yes) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => yes(port)); }); });

// Asks again until the answer is good, because the server reads files and events in its own time. Resolves to the last answer.
export async function until(ask, ms = 5000) {
  const end = Date.now() + ms;
  let answer = await ask();
  while (!answer && Date.now() < end) { await sleep(50); answer = await ask(); }
  return answer;
}

export async function startServer() {
  const port = await freePort(), at = `http://127.0.0.1:${port}`, home = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-test-')), themes = path.join(home, 'themes');
  fs.mkdirSync(themes);
  const child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, HOME: home, USERPROFILE: home, TINYFOLK_TEST: '1', TINYFOLK_PORT: String(port), TINYFOLK_DATA: home, TINYFOLK_THEMES: themes } });
  const ended = new Promise((yes) => child.once('exit', yes));
  const stop = async () => { child.kill(); await ended; fs.rmSync(home, { recursive: true, force: true }); };
  const get = (route) => fetch(at + route).then((r) => r.json());
  const post = (route, body, headers = {}) => fetch(at + route, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const alive = () => fetch(`${at}/version`).then((r) => r.ok, () => false);
  if (!(await until(alive))) { await stop(); throw new Error('the server did not start'); }
  return {
    port, at, themes, stop, get, post, alive,
    event: (session, name, more) => post('/event', { hook_event_name: name, session_id: session, cwd: '/work/shop', ...more }),
    worker: async (id) => (await get('/state')).find((m) => m.id === id),
    // What someone with this origin is told over the live connection, as text. null when the server refuses the connection.
    listen: (origin) => new Promise((yes) => {
      let heard = '';
      const req = http.get({ port, host: '127.0.0.1', path: '/ws', headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGVzdA==', Origin: origin } });
      req.on('upgrade', (_, socket) => { socket.on('data', (d) => { heard += d; }); socket.on('error', () => {}); yes({ heard: () => heard, send: (data) => socket.write(data), close: () => socket.destroy() }); });
      req.on('error', () => yes(null));
    }),
  };
}
