// Runs when a session starts, from plugin.js or as a hook of its own (scripts/setup.js): makes sure the server runs, then forwards the event to it.
// Starts the server in the background when nothing answers, and reuses any tinyfolk server that already answers
// on the port, also one running elsewhere such as in WSL when this runs on Windows. Replaces a server that the
// plugin started earlier on this machine when this plugin copy is a newer version. Always exits 0 within a few seconds, so Claude never waits long.
// Prints {"systemMessage": ...} only when there is something to tell the user, such as the page link.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { askWindows, forWindows } from './windows.js';

const PORT = Number(process.env.TINYFOLK_PORT || 4747);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// CLAUDE_PLUGIN_DATA stays across plugin updates; without it (run by hand) the server saves in the project's data folder.
const DATA = process.env.CLAUDE_PLUGIN_DATA || process.env.TINYFOLK_DATA || path.join(ROOT, 'data');
const PAGE = `http://localhost:${PORT}`;
const LOG_MAX = 1024 * 1024;

// Hard stop, before the limit in plugin.js.
setTimeout(() => process.exit(0), 6500).unref();

// problem: Tinyfolk is off until someone does something. plugin.js keeps that on the screen.
const say = (text, problem = false) => process.stdout.write(JSON.stringify({ systemMessage: text, ...(problem && process.env.CLAUDE_PLUGIN_DATA && { problem }) }) + '\n');

function version() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
}

// True when version a is newer than b, comparing dotted numbers.
function newer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

// Resolves to { status, text }, 'silent' when something took the connection but did not answer in time, or null when nothing listens.
// Windows can need longer than the timeout to refuse a connection, so a timeout before connecting also means nothing listens.
function request(method, urlPath, body, timeout = 600) {
  return new Promise((resolve) => {
    let connected = false;
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: urlPath, timeout, agent: false, headers: body ? { 'Content-Type': 'application/json' } : {} }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('timeout', () => req.destroy());
    req.on('socket', (s) => s.on('connect', () => { connected = true; }));
    req.on('error', () => resolve(connected ? 'silent' : null));
    req.end(body);
  });
}

// null: nothing listens. 'silent': no answer in time. 'other': something that is not tinyfolk. Otherwise the server's /version answer.
async function running() {
  const res = await request('GET', '/version');
  if (!res || res === 'silent') return res;
  try { const info = JSON.parse(res.text); if (info.name === 'tinyfolk') return info; } catch {}
  // Servers from before /version existed answer /state; treat them as version 0 started by hand.
  const state = await request('GET', '/state');
  return state?.status === 200 ? { name: 'tinyfolk', version: '0.0.0', startedBy: 'manual' } : 'other';
}

// True when the server's folder is a path of the other system: a WSL server seen from Windows, or the reverse.
// Such a server cannot be restarted from here, so it is used as it is. The folder itself is not checked,
// because a plugin update removes the folder of the version that started the server.
function otherSystem(root) {
  if (typeof root !== 'string' || !root) return false;
  const windowsPath = /^([A-Za-z]:|\\\\)/.test(root);
  return windowsPath !== (process.platform === 'win32');
}

function startServer(replacing) {
  const logFile = path.join(DATA, 'tmp', 'logs', 'server.log'); // the same place as in server/log.js
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  try { if (fs.statSync(logFile).size > LOG_MAX) fs.truncateSync(logFile, 0); } catch {}
  const out = fs.openSync(logFile, 'a'), logged = fs.fstatSync(out).size;
  const env = { ...process.env, TINYFOLK_DATA: DATA, TINYFOLK_STARTED_BY: 'plugin', TINYFOLK_RETRY: replacing ? '1' : '' };
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'server.js')], { cwd: DATA, env, detached: true, stdio: ['ignore', out, out], windowsHide: true });
  child.unref();
  const server = { stopped: false, why: () => reason(logFile, logged) };
  child.on('exit', () => { server.stopped = true; }).on('error', () => { server.stopped = true; });
  return server;
}

// Why the server stopped, from what it wrote since it started: the line that names the error, or else its last line.
function reason(logFile, from) {
  let lines = [];
  try { lines = fs.readFileSync(logFile).subarray(from).toString().split('\n').map((l) => l.replace(/^[\d-]+ [\d:]+ (ERROR )?/, '').trim()).filter(Boolean); } catch {}
  const line = lines.find((l) => /^\w*Error\b|used by another program/.test(l)) || lines.at(-1);
  return `${line ? line.slice(0, 160).replace(/\.$/, '') : 'it stopped right away'}. More is in ${logFile}`;
}

// Tells how the start went, once that is known. A second server that finds the first one stops too, and that is fine.
async function tellStart(server, news) {
  const until = Date.now() + 4000;
  let up = false;
  while (!up && Date.now() < until) {
    const { stopped } = server;
    up = (await request('GET', '/version'))?.status === 200;
    if (!up && stopped) { say(`Tinyfolk could not start: ${server.why()}`, true); return false; }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  say(up ? news : `Tinyfolk is still starting. Its page will be at ${PAGE}`);
  return true;
}

function readStdin(limit = 1000) {
  return new Promise((resolve) => {
    let text = '';
    process.stdin.setEncoding('utf8');
    const done = () => resolve(text);
    process.stdin.on('data', (c) => { text += c; });
    process.stdin.on('end', done);
    process.stdin.on('error', done);
    setTimeout(done, limit);
  });
}

// The server just started may need a moment; try for up to 2.5 s.
async function forward(event) {
  if (!event.trim()) return;
  const until = Date.now() + 2500;
  while (Date.now() < until) {
    if (await request('POST', '/event', event, 400)) return; // 'silent' too: it has the event, sending again could count it twice
    await new Promise((r) => setTimeout(r, 150));
  }
}

// The first time only: shows the page, so nobody has to look for its address. Not when a script runs Claude, or over SSH.
async function openOnce() {
  const { CLAUDE_PLUGIN_DATA: data, CLAUDE_CODE_SESSION_ATTENDED: attended, SSH_CONNECTION: ssh } = process.env;
  const mark = path.join(data || '', 'page-opened');
  if (!data || ssh || !/^(1|true)$/i.test(attended || '') || fs.existsSync(mark)) return;
  if ((await request('GET', '/version'))?.status !== 200) return; // not up yet: next time
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(mark, `${new Date().toISOString()}\n`);
  const [program, ...args] = { win32: ['rundll32', 'url.dll,FileProtocolHandler'], darwin: ['open'] }[process.platform] || ['xdg-open'];
  await new Promise((resolve) => {
    const child = spawn(program, [...args, PAGE], { detached: true, stdio: 'ignore' });
    child.on('spawn', resolve).on('error', resolve); // without a browser the link in the message is enough
    child.unref();
  });
}

// In WSL: whether Tinyfolk runs on Windows. Then this session shows up there, next to those of Windows.
async function runsOnWindows() {
  if (process.env.CLAUDE_PLUGIN_DATA) return false; // the plugin's own events cannot take that way
  const res = await askWindows('GET', '/version', null, { again: true });
  try { return JSON.parse(res.text).name === 'tinyfolk'; } catch { return false; }
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) {
    say(`Tinyfolk needs Node.js 20 or newer (found ${process.version}): https://nodejs.org`, true);
    return;
  }
  const event = readStdin();
  const mine = version();
  let info = await running();
  if (info === 'silent') info = await running(); // busy for a moment, or stuck
  if (info === null && await runsOnWindows()) {
    await askWindows('POST', '/event', forWindows(await event), { again: true });
    return;
  }
  if (info === null) {
    if (!(await tellStart(startServer(false), `Tinyfolk is running: ${PAGE}`))) return;
  } else if (info === 'other') {
    say(`Tinyfolk cannot start: another program uses port ${PORT}. Close that program, or set TINYFOLK_PORT to a free port, and start a new session.`, true);
    return;
  } else if (info === 'silent') {
    say(`Tinyfolk does not answer on port ${PORT}. If it stays like this, restart your computer or close the program that uses that port.`, true);
  } else if (newer(mine, info.version)) {
    const elsewhere = otherSystem(info.root);
    if (info.startedBy === 'plugin' && !elsewhere) {
      await request('POST', '/shutdown');
      if (!(await tellStart(startServer(true), `Tinyfolk is updated to ${mine}: ${PAGE}`))) return;
    } else if (elsewhere) {
      say(`Tinyfolk ${info.version} is running on another system. Restart it there to get ${mine}.`);
    } else {
      say(`Tinyfolk ${info.version} is running, started by hand. Restart it to get ${mine}.`);
    }
  }
  await forward(await event);
  await openOnce();
}

main().catch((err) => say(`Tinyfolk could not start: ${err.message}`, true)).finally(() => process.exit(0));
