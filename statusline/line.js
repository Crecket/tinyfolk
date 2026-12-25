#!/usr/bin/env node
// The status line of Claude Code with everyone in their room: `node scripts/setup.js --statusline` turns it on. Claude Code runs this
// every few seconds with JSON about the session on stdin, and shows what it prints. Someone's own status line stays on top.
// Without a server it shows only you. It always ends well, because Claude Code shows nothing at all after an error.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { askWindows } from '../hooks/windows.js';
import { ROOT } from '../server/folders.js';
import { DEFAULT_THEME, OWN_FOLDER, createThemes } from '../server/themes.js';
import { createArt, toText } from './art.js';
import { DATA, readOwn } from './own.js';
import { arrange, restText } from './places.js';
import { cut, pad, plain, wrap } from './text.js';

const { FolkLook } = globalThis;
const PORT = Number(process.env.TINYFOLK_PORT || 4747), ASK_MS = 700, OWN_MS = 5000;
const MARGIN = 4; // Claude Code keeps this many columns for itself
const ME = 34, OTHER = 24, HIGH = 18, WORDS = 28; // the width of your room, of another room and of the words next to yours, and how high a room is, in pixels
const LEAST_ROWS = 24; // in a lower window the rooms would take too much of it
const OLD_MS = 2 * 24 * 3600e3;
const RED = '#ff6b5e';

const color = (hex, text) => { const n = parseInt(hex.slice(1), 16); return `\x1b[38;2;${n >> 16};${(n >> 8) & 255};${n & 255}m${text}\x1b[0m`; };
const bold = (text) => `\x1b[1m${text}\x1b[0m`, dim = (text) => `\x1b[2m${text}\x1b[0m`;
const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
const readJson = (file) => { try { return json(fs.readFileSync(file, 'utf8')); } catch { return null; } };

// ---------- what Claude Code and the server say ----------

const askHere = (route) => new Promise((done) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, path: route, timeout: ASK_MS, agent: false }, (res) => { let text = ''; res.setEncoding('utf8').on('data', (c) => { text += c; }).on('end', () => done(json(text))).on('error', () => done(null)); });
  req.on('timeout', () => req.destroy()).on('error', () => done(null)).end();
});
const askAll = (ask) => Promise.all(['/state', '/themes', '/settings'].map(ask));

// Who is there, which theme is on and the settings: from the server here, or from the one on Windows. folk is null when neither runs.
async function askServer() {
  let [folk, themes, settings] = await askAll(askHere);
  if (!Array.isArray(folk)) [folk, themes, settings] = await askAll(async (route) => json((await askWindows('GET', route))?.text));
  if (!Array.isArray(folk)) return { folk: null, settings: readJson(path.resolve(process.env.TINYFOLK_SETTINGS || path.join(DATA, 'settings.json'))) || {} };
  return { folk: folk.filter((m) => m && typeof m.id === 'string'), current: themes?.current, settings: settings || {} };
}

// The status line that was there before ours, run the way Claude Code runs it.
function ownLine(input) {
  const command = readOwn()?.command;
  if (typeof command !== 'string' || !command) return Promise.resolve('');
  const [program, ...args] = process.platform !== 'win32' ? ['sh', '-c'] : process.env.MSYSTEM ? ['bash', '-c'] : ['powershell', '-NoProfile', '-Command'];
  return new Promise((done) => {
    const child = spawn(program, [...args, command], { stdio: ['pipe', 'pipe', 'ignore'], timeout: OWN_MS, windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
    child.stdin.on('error', () => {}).end(input);
    child.on('error', () => done('')).on('close', () => done(out.replace(/\s+$/, '')));
  });
}

// ---------- what is remembered until the next time ----------

const FOLDER = path.join(DATA, 'tmp', 'statusline');
const memoryOf = (id) => path.join(FOLDER, `${String(id).replace(/[^\w-]/g, '')}.json`);
function remember(file, value) {
  try {
    if (!fs.existsSync(file)) {
      fs.mkdirSync(FOLDER, { recursive: true });
      for (const name of fs.readdirSync(FOLDER)) { const old = path.join(FOLDER, name); if (Date.now() - fs.statSync(old).mtimeMs > OLD_MS) fs.rmSync(old, { force: true }); }
    }
    const half = `${file}.${process.pid}`; // two runs can overlap
    fs.writeFileSync(half, JSON.stringify(value));
    fs.renameSync(half, file);
  } catch {} // then it only remembers nothing
}

// ---------- drawing ----------

function doing(theme, m) {
  if (m.state === 'unknown') return '';
  if (m.state !== 'working') return FolkLook.doing(theme, m);
  const verb = String(FolkLook.activity(theme, m).verb || m.activity).replace(/ (to|for|with|through|at|in|on|of)$/, ''), what = m.target?.file || m.detail; // the page puts the file after it
  return what ? `${verb}: ${what}` : verb;
}
const callText = (people) => (people.length ? `! ${[...new Set(people.map((m) => m.project || m.name))].join(', ')} ${people.length > 1 ? 'need' : 'needs'} you` : '');

function textLine(theme, me, helpers, calls, width) {
  const parts = [me.name, doing(theme, me), helpers.length ? `${helpers.length} ${helpers.length > 1 ? 'helpers' : 'helper'}` : ''].map(plain).filter(Boolean), call = plain(callText(calls));
  const text = cut(parts.join('  '), call ? Math.max(0, width - call.length - 2) : width); // who needs you is never cut off
  return [text && color(theme.colors?.accent || '#f0b030', text), call && color(RED, cut(call, width))].filter(Boolean).join('  ');
}

async function draw(input, { folk, current, settings }, { width, rows, now }) {
  const themeFiles = createThemes({ dir: ROOT, own: path.resolve(process.env.TINYFOLK_THEMES || path.join(DATA, OWN_FOLDER)), log: () => {} }), themes = themeFiles.load();
  const has = (id) => typeof id === 'string' && Object.hasOwn(themes, id);
  const usual = [current, themeFiles.follow(settings.theme), DEFAULT_THEME].find(has) || Object.keys(themes)[0];
  const themeOf = (m) => { const own = themeFiles.follow(settings.projects?.[m.projectId]?.theme); return themes[has(own) ? own : usual]; };

  const id = String(input.session_id || 'you'), folder = input.workspace?.current_dir || input.cwd || '';
  const me = folk?.find((m) => m.id === id) || { id, role: 'main', name: input.session_name || folder.split(/[\\/]/).filter(Boolean).pop() || 'You', state: 'unknown', activity: 'thinking' }; // no server, or no prompt yet
  const helpers = (folk || []).filter((m) => m.parent === me.id && m.state !== 'done');
  const calls = (folk || []).filter((m) => m.state === 'alert' && m.id !== me.id && m.parent !== me.id && !settings.projects?.[m.projectId]?.hidden);
  const roomOf = (m) => FolkLook.station(themeOf(m), m);
  if (width < ME + 1 + 16 || rows < LEAST_ROWS) return [textLine(themeOf(me), me, helpers, calls, width)];

  const words = Math.min(WORDS, width - ME - 1), slots = Math.max(0, Math.floor((width - ME - 1 - words) / (OTHER + 1)));
  const file = memoryOf(id), kept = arrange(readJson(file), me, [...helpers, ...calls], now, slots, roomOf);
  remember(file, kept);

  const art = await createArt(themeFiles), mine = kept.me.shown, theme = themeOf(mine), room = toText(art.scene(theme, mine, now, ME, HIGH));
  const unseen = calls.filter((m) => !kept.places.some((p) => p.id === m.id));
  const beside = [
    [me.name, (t) => color(theme.colors?.accent || '#f0b030', bold(t))], ...wrap(doing(theme, mine), words, 2).map((t) => [t, (s) => (mine.state === 'alert' ? color(RED, s) : s)]),
    [helpers.length ? `${helpers.length} ${helpers.length > 1 ? 'helpers' : 'helper'}` : '', dim], ...wrap(restText(kept.rest.filter((m) => !calls.includes(m))), words, 2).map((t) => [t, dim]), [callText(unseen), (t) => color(RED, t)],
  ].filter(([t]) => plain(t));
  const last = kept.places.findLastIndex((p) => p.id), others = kept.places.slice(0, last + 1).map((p) => p.shown || null);
  const pictures = others.map((m) => (m ? toText(art.scene(themeOf(m), m, now, OTHER, HIGH)) : null));
  const from = Math.max(0, Math.floor((room.length - beside.length) / 2));
  const lines = room.map((row, i) => { const [t, style] = beside[i - from] || ['', (s) => s]; return [`${row} ${style(pad(t, words))}`, ...pictures.map((p) => p?.[i] ?? ' '.repeat(OTHER))].join(' '); });
  if (others.length) {
    const label = (m) => { if (!m) return ' '.repeat(OTHER); const other = calls.some((c) => c.id === m.id), t = pad(other ? `! ${m.project || m.name} needs you` : `${m.name}, ${doing(themeOf(m), m)}`, OTHER); return m.state === 'alert' ? color(RED, t) : dim(t); };
    lines.push(`\x1b[0m${' '.repeat(ME + 1 + words)} ${others.map(label).join(' ')}`);
  }
  return lines;
}

async function main() {
  const input = process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8'), columns = Number(process.env.COLUMNS) || 80;
  const own = ownLine(input), said = await askServer(), size = { width: Math.max(1, columns - MARGIN), rows: Number(process.env.LINES) || 40, now: Date.now() };
  const theirs = await own;
  if (theirs) process.stdout.write(`${theirs}\n`); // first, so it shows also when drawing takes too long
  let lines = [];
  try { lines = await draw(json(input) || {}, said, size); } catch (err) { if (process.env.TINYFOLK_LOG) console.error(err); }
  process.stdout.write(lines.filter(Boolean).map((l) => `${l}\n`).join(''));
}

main().catch(() => {}).finally(() => { process.exitCode = 0; });
