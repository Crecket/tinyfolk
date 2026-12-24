// tinyfolk server: takes Claude Code hook events, turns them into worker metadata, pushes it to browsers over WebSocket.
// No dependencies. Run with: npm start
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { discover, recentWords, hasHistory } from './discover.js';
import { createTokens, pricer } from './tokens.js';
import { createContext } from './context.js';
import { createHaiku } from './haiku.js';
import { createCache } from './haiku-cache.js';
import { askSummary, askRecap, askName } from './notes.js';
import { DEFAULT_THEME, createThemes, OWN_FOLDER } from './themes.js';
import { ROOT, DATA_FOLDER, bringOldFiles, renameOldSettings } from './folders.js';
import { fromHost } from './from-host.js';
import { startLog, logFileIn, full } from './log.js';

const PORT = Number(process.env.TINYFOLK_PORT || 4747);
const HOST = process.env.TINYFOLK_HOST || '127.0.0.1'; // another one only inside a container, which opens the port to this computer alone
const HERE = path.join(ROOT, 'server');
// Saved state (settings, events.log) goes in TINYFOLK_DATA when set: the plugin points it at CLAUDE_PLUGIN_DATA,
// because the plugin folder changes with every update. With npm start it is the data folder of the project.
const DATA = path.resolve(process.env.TINYFOLK_DATA || DATA_FOLDER);
// Test mode (TINYFOLK_TEST=1) is for throwaway servers: no session scan, so only events sent to it show,
// and settings stay in memory, so changing them never writes settings.json.
const TEST = /^(1|true|yes|on)$/i.test(process.env.TINYFOLK_TEST || '');
const KEEP_FILES = !TEST || !!process.env.TINYFOLK_DATA; // a test server only writes counts and history to a folder it was given
// 'plugin' when the plugin's SessionStart hook started this server; only those are replaced after an update.
const STARTED_BY = process.env.TINYFOLK_STARTED_BY === 'plugin' ? 'plugin' : 'manual';
const LOG_FILE = KEEP_FILES ? logFileIn(DATA) : null;
startLog(STARTED_BY === 'plugin' ? null : LOG_FILE); // hooks/start.js already sends what the plugin's server says to that file
// After an error nobody caught, the state can be wrong: say what happened and stop. The plugin starts a new one with the next event.
process.on('uncaughtException', (err) => { console.error(`tinyfolk stopped by an error\n${full(err)}`); process.exit(1); });
process.on('unhandledRejection', (err) => console.error(`something in the background failed\n${full(err)}`));
if (KEEP_FILES) try { fs.mkdirSync(DATA, { recursive: true }); } catch (err) { console.error(`could not create ${DATA}: ${err.message}`); }
const LOG = path.join(DATA, 'events.log');
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; } })();
const stats = { events: 0, lastEventAt: null, startedAt: Date.now() }; // events: hook events this server received
if (!TEST && !process.env.TINYFOLK_DATA) bringOldFiles();
if (!TEST) renameOldSettings(DATA);

const NAMES = ['Pip', 'Wren', 'Moss', 'Bean', 'Fig', 'Juno', 'Kiwi', 'Nori', 'Olive', 'Pebble', 'Quill', 'Rue', 'Sprout', 'Tansy', 'Umi', 'Vale', 'Willow', 'Yuzu', 'Zinnia', 'Basil', 'Clover', 'Dot', 'Ember', 'Fern', 'Gus', 'Hazel', 'Iris', 'Jinx', 'Lark', 'Maple', 'Nib', 'Poppy'];

const folk = new Map();   // id -> person
const pending = new Map(); // session_id -> [{ toolUseId, name, type }] Agent tool calls waiting for their subagent
const gone = new Map();    // agent id -> when it stopped, for agents already removed; late events for them are ignored
const stopped = new Map(); // agent id -> when it sent SubagentStop; a SubagentStart arriving just after it is ignored
const hooked = new Set();  // person ids that got a hook event: hooks win over the session scan for these
const ended = new Map();   // session id -> when it sent SessionEnd; the scan ignores it until it sends events again
let scannedLive = new Set(); // session and subagent ids the last scan saw running; they never time out
let scannedBusy = new Set(); // those of them that were at work; they do not doze off during a long tool call
const clients = new Set(); // WebSocket sockets

const hash = (s) => crypto.createHash('sha1').update(String(s)).digest().readUInt32BE(0);
// ---------- config: meta.json (how events become metadata) and themes/*.json (how metadata looks) ----------
// Both reload live when their files change.

// People's own themes: next to the settings, so an update never touches them. See themes.js.
const OWN_THEMES = path.resolve(process.env.TINYFOLK_THEMES || path.join(DATA, OWN_FOLDER));
if (KEEP_FILES) try { fs.mkdirSync(OWN_THEMES, { recursive: true }); } catch (err) { console.error(`could not create ${OWN_THEMES}: ${err.message}`); }
const themeFiles = createThemes({ dir: ROOT, own: OWN_THEMES });
// In WSL people open folders from Windows, which knows them by another path.
// In a container they know the project folder by its path outside it.
const SHOWN = process.env.TINYFOLK_SHOWN_FOLDER;
const openable = (p) => (SHOWN && p.startsWith(ROOT) ? SHOWN + p.slice(ROOT.length) : process.env.WSL_DISTRO_NAME && p.startsWith('/') && !p.startsWith('/mnt/') ? `\\\\wsl.localhost\\${process.env.WSL_DISTRO_NAME}${p.replaceAll('/', '\\')}` : p);
const THEME_GUIDE = path.join(ROOT, '.claude', 'skills', 'new-theme', 'SKILL.md');

let META = {};
let THEMES = {};
let themeId = null;

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (err) { console.error(`could not read ${path.relative(ROOT, file)}: ${err.message}`); return null; }
}

// Turn rule lists into compiled regexes once; a broken pattern is skipped with a warning.
const compile = (rules) => (Array.isArray(rules) ? rules : []).flatMap((r) => {
  if (typeof r?.match !== 'string') { console.error('a rule without a match in meta.json is skipped'); return []; }
  try { return [{ ...r, re: new RegExp(r.match, 'i') }]; }
  catch (err) { console.error(`bad pattern ${JSON.stringify(r.match)} in meta.json: ${err.message}`); return []; }
});

const hasTheme = (id) => typeof id === 'string' && Object.hasOwn(THEMES, id);

function loadConfig() {
  const meta = readJson(path.join(HERE, 'meta.json'));
  if (meta) META = { ...meta, toolPatterns: compile(meta.toolPatterns), commands: compile(meta.commands), kinds: compile(meta.kinds) };
  const themes = themeFiles.load(THEMES);
  if (Object.keys(themes).length) THEMES = themes;
  pickTheme();
}

// Whoever picked a theme that was retired gets the one that took its place. Someone's own theme of that name stays.
const followed = (id) => (hasTheme(id) ? id : themeFiles.follow(id));
function followRetired() {
  const { theme, projects } = settings, moved = Object.entries(projects).filter(([, p]) => p.theme && followed(p.theme) !== p.theme);
  if (followed(theme) === theme && !moved.length) return;
  settings = { ...settings, theme: followed(theme), projects: { ...projects, ...Object.fromEntries(moved.map(([id, p]) => [id, { ...p, theme: followed(p.theme) }])) } };
}

// The saved theme if it exists, else TINYFOLK_THEME, else the default, else any theme.
function pickTheme() {
  followRetired();
  themeId = [settings.theme, followed(process.env.TINYFOLK_THEME), DEFAULT_THEME].find(hasTheme) || Object.keys(THEMES)[0];
  renameAll();
}

let reloadTimer = null;
// Open pages reload themselves when the page's own files or the art change, so edits show up without a manual refresh.
const PAGE_FILES = [
  { dir: path.join(ROOT, 'client') },
  { dir: path.join(ROOT, 'sprites'), recursive: true },
  { dir: path.join(ROOT, 'models') },
  { dir: path.join(ROOT, 'extension'), only: (f) => f === 'look.js' || f === 'sprite.js' },
];
const stoppedWatching = (what) => (err) => console.error(`changes in ${what} no longer show by themselves: ${err.message}`);
let pageTimer = null;
function pageReload(ms) {
  clearTimeout(pageTimer);
  pageTimer = setTimeout(() => { broadcast({ type: 'reload' }); console.log('page files changed: pages reload'); }, ms);
}
function watchPage() {
  for (const { dir, only, recursive } of PAGE_FILES) {
    try {
      fs.watch(dir, { recursive: !!recursive }, (_, file) => {
        if (!file || (only && !only(String(file)))) return;
        pageReload(300);
      }).on('error', stoppedWatching(dir));
    } catch (err) { console.error(`not watching ${path.relative(ROOT, dir) || '.'} for page changes: ${err.message}`); }
  }
}

function watchConfig() {
  const reload = () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      try { loadConfig(); broadcast(snapshot()); console.log('config reloaded'); }
      catch (err) { console.error(`config reload failed, keeping the old config: ${err.message}`); }
    }, 200);
  };
  // Watch the folder, not single files: editors often replace files, which ends a watch on the file itself.
  for (const target of [HERE, path.join(ROOT, 'themes')]) {
    try {
      fs.watch(target, (_, file) => { if (target !== HERE || file === 'meta.json') reload(); }).on('error', stoppedWatching(target));
    } catch (err) { console.error(`not watching ${path.relative(ROOT, target) || '.'}: ${err.message}`); }
  }
  try {
    fs.watch(OWN_THEMES, { recursive: true }, (_, file) => {
      if (String(file || '').split(/[\\/]/).some((part) => part.startsWith('.'))) return; // a backup with git changes files in .git all the time
      reload();
      if (path.basename(String(file || '')) !== 'theme.json') pageReload(500); // pages keep art, so new art needs a fresh page
    }).on('error', stoppedWatching(OWN_THEMES));
  } catch (err) { if (err.code !== 'ENOENT') console.error(`not watching ${OWN_THEMES}: ${err.message}`); }
  if (TEST) return;
  let settingsTimer = null;
  try {
    fs.watch(path.dirname(SETTINGS_FILE), (_, file) => {
      if (file !== path.basename(SETTINGS_FILE)) return;
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(() => {
        const before = settings;
        try { loadSettings(); } catch (err) { console.error(`settings reload failed: ${err.message}`); return; }
        if (settings !== before) { settingsChanged(); console.log('settings reloaded'); }
      }, 200);
    }).on('error', stoppedWatching(SETTINGS_FILE));
  } catch (err) { console.error(`not watching ${SETTINGS_FILE}: ${err.message}`); }
}

const theme = () => ({ id: themeId, ...THEMES[themeId] });

// ---------- settings: settings.json, editable by hand and through POST /settings ----------
// Holds the theme, the layout, whether Haiku writes summaries and its daily limit in dollars, the order of the side by side panels, the panels snapped to a half or quarter
// of the window, and per-project name, colour, theme and hidden flag.
// Projects are keyed by folder.
// A broken file is logged and the last good settings stay. The old .theme file is read once, when there is no settings file yet.

const SETTINGS_FILE = path.resolve(process.env.TINYFOLK_SETTINGS || path.join(DATA, 'settings.json'));
const OLD_THEME_FILE = path.join(DATA, '.theme');
const DEFAULT_SETTINGS = { theme: null, layout: 'together', order: [], snaps: {}, projects: {}, haiku: { on: false, dailyLimit: 0.5 } };
const SNAP_PLACES = ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
let settings = DEFAULT_SETTINGS;
let savedText = null; // what we last wrote or read, so our own write does not count as a change
let fileBroken = false; // the file on disk could not be parsed: keep a copy before writing over it

const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// Keep only fields of the right type; anything else is dropped.
function cleanProject(p) {
  if (!p || typeof p !== 'object') return null;
  const out = {};
  if (str(p.name, 60)) out.name = str(p.name, 60);
  if (isColor(p.color)) out.color = p.color.toLowerCase();
  if (str(p.theme, 60)) out.theme = str(p.theme, 60);
  if (typeof p.hidden === 'boolean') out.hidden = p.hidden;
  return out;
}

// Snapped panels: { "<folder>": "left" | "top-right" | ... }. Bad entries are logged and dropped.
function cleanSnaps(snaps) {
  if (!snaps || typeof snaps !== 'object' || Array.isArray(snaps)) { console.error('settings: snaps must be an object, ignored'); return null; }
  const out = {};
  for (const [id, place] of Object.entries(snaps).slice(0, 500)) {
    if (str(id, 500) && SNAP_PLACES.includes(place)) out[id] = place;
    else console.error(`settings: snap ${JSON.stringify(place)} for ${id.slice(0, 80)} is not a place, ignored`);
  }
  return out;
}

// Merge a partial change into settings: top-level fields replace, projects merge one by one, a project set to null is removed.
function mergeSettings(base, change) {
  const next = { ...base, projects: { ...base.projects } };
  if ('theme' in change) next.theme = str(change.theme, 60);
  if ('layout' in change) next.layout = str(change.layout, 40) || 'together';
  if ('order' in change) {
    const ok = Array.isArray(change.order) && change.order.length <= 500 && change.order.every((id) => typeof id === 'string' && id.length <= 500);
    if (ok) next.order = [...new Set(change.order)];
    else console.error('settings: order must be a list of project folders, ignored');
  }
  if (change.haiku && typeof change.haiku === 'object') {
    const { on, dailyLimit } = change.haiku;
    next.haiku = { ...next.haiku };
    if (typeof on === 'boolean') next.haiku.on = on;
    if (Number.isFinite(dailyLimit) && dailyLimit >= 0) next.haiku.dailyLimit = dailyLimit;
  }
  if ('snaps' in change) next.snaps = cleanSnaps(change.snaps) || next.snaps || {};
  if (change.projects && typeof change.projects === 'object') {
    for (const [id, p] of Object.entries(change.projects)) {
      if (!str(id, 500)) continue;
      const clean = p === null ? null : cleanProject({ ...next.projects[id], ...p });
      if (clean) next.projects[id] = clean; else delete next.projects[id];
    }
  }
  return next;
}

function loadSettings() {
  if (TEST) return;
  let text;
  try { text = fs.readFileSync(SETTINGS_FILE, 'utf8'); }
  catch (err) {
    if (err.code !== 'ENOENT') { console.error(`could not read ${SETTINGS_FILE}: ${err.message}`); return; }
    if (savedText !== null) return; // deleted while running: keep the settings, the next change writes the file again
    let old = null;
    try { old = fs.readFileSync(OLD_THEME_FILE, 'utf8').trim(); } catch {}
    settings = mergeSettings(settings, { theme: old });
    saveSettings();
    if (old) console.log(`moved the theme from .theme to ${path.basename(SETTINGS_FILE)}`);
    return;
  }
  fileBroken = false;
  if (text === savedText) return;
  fileBroken = true;
  let parsed;
  try { parsed = JSON.parse(text); } catch (err) { console.error(`${SETTINGS_FILE} is broken, keeping the last good settings: ${err.message}`); return; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { console.error(`${SETTINGS_FILE} is not an object, keeping the last good settings`); return; }
  fileBroken = false;
  if (parsed.haiku?.on === false && parsed.haiku.dailyLimit === 2) delete parsed.haiku.dailyLimit; // the standard limit from before 1.4.1, saved without anyone choosing it
  settings = mergeSettings(DEFAULT_SETTINGS, parsed);
  savedText = text;
}

// Write to a temporary file and rename it, so a reader never sees half a file.
function saveSettings() {
  if (TEST) return;
  const text = JSON.stringify(settings, null, 2) + '\n';
  const tmp = `${SETTINGS_FILE}.tmp`;
  try {
    if (fileBroken) {
      fs.copyFileSync(SETTINGS_FILE, `${SETTINGS_FILE}.broken`);
      console.error(`${SETTINGS_FILE} was broken: a copy is in ${path.basename(SETTINGS_FILE)}.broken`);
      fileBroken = false;
    }
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, SETTINGS_FILE);
    savedText = text;
  }
  catch (err) { console.error(`could not save ${SETTINGS_FILE}: ${err.message}`); }
}

function changeSettings(change) {
  settings = mergeSettings(settings, change);
  saveSettings();
  settingsChanged();
}

function settingsChanged() {
  for (const m of folk.values()) if (m.projectId) Object.assign(m, projectInfo(m.projectId));
  pickTheme();
  broadcast(snapshot());
}

// Colours for projects without one in the settings, picked by folder name so a project keeps its colour.
const PROJECT_COLORS = ['#d4a64a', '#5b9bd5', '#70ad47', '#c55a8f', '#8e6cc9', '#e07b39', '#3fa7a0', '#b5534e', '#7f8c3a', '#4a6fd4'];

// Project fields for a person, from the folder its session runs in. The full folder path is the stable id.
function projectInfo(cwd) {
  if (typeof cwd !== 'string' || !cwd) return {};
  const own = settings.projects[cwd] || {};
  const folder = path.basename(cwd) || cwd;
  return { projectId: cwd, project: own.name || folder, color: own.color || PROJECT_COLORS[hash(folder) % PROJECT_COLORS.length] };
}

// The theme a worker's name comes from: its project's own theme in the settings, else the page theme.
function nameThemeOf(m) {
  const own = m.projectId && settings.projects[m.projectId]?.theme;
  return hasTheme(own) ? own : themeId;
}

function namesOf(id) {
  const names = hasTheme(id) && Array.isArray(THEMES[id].names) ? THEMES[id].names.filter((n) => typeof n === 'string' && n) : [];
  return names.length ? names : NAMES;
}

// An explicit [Name] tag wins, then a name Haiku gave it in this theme. Otherwise a name from its theme's list that no other worker of that theme has: the
// worker's current name if it is still free, else the one at a stable hash of the id, else the next free one after it.
// Once the list runs out, the least used names repeat.
function nameFor(m, keep = m.name) {
  if (m.tag) return m.tag;
  const tid = nameThemeOf(m);
  const nick = written.get('names', m.id);
  if (nick?.theme === tid && nick.name) return nick.name;
  const list = namesOf(tid);
  const uses = new Map();
  for (const o of folk.values()) if (o !== m && o.name && nameThemeOf(o) === tid) uses.set(o.name, (uses.get(o.name) || 0) + 1);
  if (keep && list.includes(keep) && !uses.has(keep)) return keep;
  const start = hash(m.id) % list.length;
  let best = list[start];
  for (let i = 0; i < list.length; i++) {
    const name = list[(start + i) % list.length];
    if ((uses.get(name) || 0) < (uses.get(best) || 0)) best = name;
  }
  return best;
}

// After a theme or config change: oldest workers pick first, and each keeps its name if the list still has it.
function renameAll() {
  const order = [...folk.values()].sort((a, b) => a.born - b.born);
  const old = new Map(order.map((m) => [m, m.name]));
  for (const m of order) m.name = null;
  for (const m of order) m.name = nameFor(m, old.get(m));
}

function setTheme(asked) {
  const id = followed(asked);
  if (!hasTheme(id)) return false;
  changeSettings({ theme: id });
  return true;
}

// ---------- metadata: what a worker is doing, on what ----------

const firstMatch = (rules, text, key) => rules?.find((r) => r.re.test(text))?.[key] || null;

function fileTarget(file, cwd) {
  const rel = cwd && file.startsWith(cwd + '/') ? file.slice(cwd.length + 1) : file;
  const base = path.basename(rel);
  const dir = path.dirname(rel);
  return {
    file: base,
    ext: path.extname(base).slice(1).toLowerCase(),
    dir: dir === '.' ? '' : path.isAbsolute(dir) ? path.basename(dir) : dir,
    kind: firstMatch(META.kinds, rel, 'kind') || 'other',
  };
}

// The first two words of a command, when they look like a program and its subcommand. Flags and long words can hold a password or a key.
function commandWords(cmd) {
  const [program, second] = cmd.split(/\s+/);
  const words = [];
  if (/^[\w.:@-]+$/.test(program)) words.push(program);
  if (/^[a-z][\w.:-]{0,23}$/i.test(second || '') && !/^(echo|printf|export)$/.test(program)) words.push(second);
  return words.join(' ') || null;
}

// Neutral description of a tool call. Only names leave this function: file names, a command's first words, a host name.
function describe(e) {
  const tool = e.tool_name || null;
  const input = e.tool_input || {};
  let activity = META.tools?.[tool] || firstMatch(META.toolPatterns, tool || '', 'activity') || 'tool';
  let detail = null;
  let target = null;
  if (typeof input.command === 'string') {
    const cmd = input.command.trim().replace(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/, ''); // what runs after going to a folder
    activity = firstMatch(META.commands, cmd, 'activity') || activity;
    detail = commandWords(cmd);
  }
  const file = input.file_path || input.notebook_path;
  if (typeof file === 'string') target = fileTarget(file, e.cwd);
  else if (typeof input.url === 'string') { try { detail = new URL(input.url).hostname; } catch {} }
  else if (tool === 'Agent' || tool === 'Task') detail = tagName(input.description) || input.subagent_type || null;
  else if (typeof input.pattern === 'string' && !detail) detail = input.pattern.slice(0, 40);
  return { activity, tool, target, detail };
}

const IDLE = { activity: 'thinking', tool: null, target: null, detail: null };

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
const TAG = /^\s*\[([^\]\n]{1,24})\]/;

// ---------- state ----------

function ensure(id, init = {}) {
  let m = folk.get(id);
  if (!m) {
    m = { id, parent: null, role: init.parent ? 'sub' : 'main', tag: null, name: null, title: null, type: null, background: false, projectId: null, project: null, color: null, cwd: null, host: null, state: 'sleepy', ...IDLE, hue: hash(id) % 360, born: Date.now(), last: Date.now(), ...(init.parent ? {} : textsOf(id)), ...init };
    m.name = nameFor(m);
    folk.set(id, m);
  }
  return m;
}

// How a tool call ended, for themes that react to it: only what kind of work it was and whether it went well.
const outcomeOf = (e, ok) => ({ activity: describe(e).activity, ok, at: Date.now() });

// turn: how the last piece of work ended, { result: 'done' | 'failed' | 'stopped', at }, until new work starts.
const turnOf = (m, result) => (m.turn?.result === result ? m.turn : { result, at: Date.now() }); // an end can be reported twice
function set(m, patch) {
  if (patch.state === 'working') m.turn = null;
  if (patch.state && (patch.state === 'alert') !== (m.state === 'alert')) m.asked = patch.state === 'alert' ? Date.now() : null; // since when it waits for you
  Object.assign(m, patch, { last: Date.now() });
  broadcast({ type: 'person', person: m });
}

// Remove a finished person after a short wave, unless it became active again (SubagentStop can fire more than once).
// final: the agent will never come back, so late events for it are ignored. A helper that only handed back
// its result can be messaged again, so it is not final and reappears with its next event.
function remove(id, delay = 4000, final = true) {
  setTimeout(() => {
    const m = folk.get(id);
    if (!m || m.state !== 'done' || Date.now() - m.last < delay - 100) return;
    const stoppedAt = stopped.get(id) || m.last;
    forget(id);
    if (m.parent && final) gone.set(id, stoppedAt);
  }, delay);
}

// Tools that end an agent's work without a SubagentStop, such as handing a result back (meta.json endTools).
const endsWork = (tool) => (META.endTools || []).includes(tool);

function forget(id) {
  folk.delete(id);
  journals.delete(id);
  transcripts.delete(id);
  tokens.forget(id);
  context.forget(id);
  hooked.delete(id);
  stopped.delete(id);
  broadcast({ type: 'remove', id });
}

const tagName = (text) => { const t = TAG.exec(text || ''); return t ? t[1].trim() : null; };

// Name, type and background flag from a subagent's meta file (see readMeta), when they add something.
function applyMeta(m, meta, fallbackName = null) {
  if (!meta || !folk.has(m.id)) return;
  const patch = {};
  const name = tagName(meta.description) || fallbackName;
  if (name && m.name !== name) Object.assign(patch, { tag: name, name });
  if (!m.type && meta.agentType) patch.type = meta.agentType;
  if (meta.requestShape === 'background' && !m.background) patch.background = true;
  if (Object.keys(patch).length) set(m, patch);
}

// Claude Code writes <session>/subagents/agent-<id>.meta.json with the Agent call's description and tool_use_id.
// Undocumented, so it is only a better first guess; PostToolUse(Agent) confirms the name later.
function readMeta(transcriptPath, agentId, tries = 10) {
  return new Promise((resolve) => {
    if (typeof transcriptPath !== 'string' || !transcriptPath.endsWith('.jsonl') || !/^[\w-]+$/.test(agentId)) return resolve(null);
    const file = path.join(transcriptPath.slice(0, -6), 'subagents', `agent-${agentId}.meta.json`);
    const attempt = (n) => fs.readFile(file, 'utf8', (err, txt) => {
      if (!err) { try { return resolve(JSON.parse(txt)); } catch {} }
      if (n <= 1) return resolve(null);
      setTimeout(() => attempt(n - 1), 200);
    });
    attempt(tries);
  });
}

// ---------- tokens: what every agent used, counted from its transcript ----------

const transcripts = new Map(); // agent id -> { file, main }: transcripts that may have grown since they were counted
const context = createContext();
const tokens = createTokens({
  price: pricer(readJson(path.join(HERE, 'prices.json'))?.models),
  file: KEEP_FILES ? path.join(DATA, 'tokens.json') : null,
  onChange: (id) => {
    const m = folk.get(id);
    if (m) { m.tokens = tokens.of(id); m.model = tokens.modelOf(id); m.context = context.of(id, tokens.contextOf(id), m.model); broadcast({ type: 'person', person: m }); }
    sendTotals();
  },
});
setInterval(() => {
  for (const [id, t] of transcripts) tokens.refresh(id, t.file, t.main);
  transcripts.clear();
}, 5e3);

const subagentFile = (transcriptPath, agentId) => (typeof transcriptPath === 'string' && transcriptPath.endsWith('.jsonl') && /^[\w-]+$/.test(agentId)
  ? path.join(transcriptPath.slice(0, -6), 'subagents', `agent-${agentId}.jsonl`) : null);

function countLater(e) {
  if (e.agent_id) transcripts.set(e.agent_id, { file: e.agent_transcript_path || subagentFile(e.transcript_path, e.agent_id), main: false });
  else if (e.transcript_path) transcripts.set(e.session_id, { file: e.transcript_path, main: true });
}

// The numbers at the top of the page.
const totals = () => ({ tokensToday: tokens.onDay(), haiku: haiku.info() });
let totalsTimer = null;
function sendTotals() {
  totalsTimer ||= setTimeout(() => { totalsTimer = null; broadcast({ type: 'totals', ...totals() }); }, 1000);
}

// ---------- texts by Haiku: session summaries, helper names and recaps (off unless settings.haiku.on) ----------

const SUMMARY_MS = 60e3;
const MAX_STEPS = 25;
const FINISHED_SHOWN = 5;
// The extension does not count: it stays connected all day and never shows these texts.
// Neither does a page in a hidden tab or a minimised window: nobody reads them there. What happened meanwhile is summed up on return.
const someoneLooks = () => [...clients].some((s) => !s.isExtension && !s.isHidden);
const haiku = createHaiku({ dir: DATA, persist: KEEP_FILES, config: () => settings.haiku, watched: someoneLooks, onChange: sendTotals });
const journals = new Map(); // session id -> what happened since its last summary
// What Haiku wrote, kept over a restart. sessions: id -> { askedAt, summary, finished }. names: helper id -> { theme, name }.
const written = createCache(KEEP_FILES ? path.join(DATA, 'haiku-cache.json') : null);
const tasks = new Map();    // helper id -> what it was asked to do
const finishedAt = new Map(); // helper id -> when it last finished, because a finish can be reported twice

// The texts a session had before a restart.
function textsOf(id) {
  const { summary, finished } = written.get('sessions', id) || {};
  return { ...(typeof summary?.text === 'string' ? { summary } : {}), ...(Array.isArray(finished) ? { finished } : {}) };
}

const taskText = (description) => (typeof description === 'string' ? description.replace(TAG, '').trim() : '') || null;

// Change what a page shows about a person without counting it as activity, so timers based on m.last are not disturbed.
function show(m, patch) {
  Object.assign(m, patch);
  if (folk.get(m.id) === m) broadcast({ type: 'person', person: m });
}

function stepText(e) {
  const d = describe(e);
  const what = str(e.tool_input?.description, 160) || [d.target?.dir, d.target?.file].filter(Boolean).join('/') || d.detail || e.tool_name;
  return `${d.activity}: ${what}`;
}

// Notes what a session did, for its next summary. Helpers' own steps are left out: they get a recap when they finish.
function keepJournal(e) {
  if (e.agent_id) return;
  const j = journals.get(e.session_id) || { request: null, steps: [], said: null, transcript: null, dirty: false, at: written.get('sessions', e.session_id)?.askedAt || 0, busy: false };
  journals.set(e.session_id, j);
  if (typeof e.transcript_path === 'string' && e.transcript_path.endsWith('.jsonl')) j.transcript = e.transcript_path;
  const ev = e.hook_event_name;
  if (ev === 'UserPromptSubmit' && typeof e.prompt === 'string' && !e.prompt.startsWith('<')) j.request = e.prompt; // <tags> are Claude Code's own messages
  if (ev === 'PreToolUse') j.steps = [...j.steps, stepText(e)].slice(-MAX_STEPS);
  j.said = ev === 'Stop' ? str(e.last_assistant_message, 20000) : null;
  if (['UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'Stop'].includes(ev)) j.dirty = true;
}

async function summarise(main, j) {
  j.busy = true; j.dirty = false; j.at = Date.now();
  written.put('sessions', main.id, { askedAt: j.at });
  const steps = j.steps;
  j.steps = [];
  try {
    const words = j.transcript ? await recentWords(j.transcript) : {};
    const text = await askSummary(haiku, { request: j.request || words.request, previous: main.summary?.text, steps, said: j.said || words.said, state: main.state });
    if (!text) { j.steps = [...steps, ...j.steps].slice(-MAX_STEPS); return; }
    if (text === main.summary?.text) return;
    show(main, { summary: { text, at: Date.now() } });
    written.put('sessions', main.id, { summary: main.summary });
    haiku.note({ t: Date.now(), kind: 'summary', id: main.id, name: main.name, session: main.title, project: main.project, text });
  } finally { j.busy = false; }
}

setInterval(() => {
  if (!haiku.ready()) return;
  for (const [id, j] of journals) {
    const main = folk.get(id);
    if (!main || main.state === 'done' || !j.dirty || j.busy || Date.now() - j.at < SUMMARY_MS) continue;
    summarise(main, j).catch((err) => console.error(`summary failed: ${err.message}`));
  }
}, 5e3);

// Remember a helper's task and, unless it has a [Name] tag, swap its list name for one that fits the task.
const nameByTask = (kid, description) => giveTaskName(kid, description).catch((err) => console.error(`could not name ${kid.name}: ${err.message}`));
async function giveTaskName(kid, description) {
  const task = taskText(description);
  if (!task || tasks.has(kid.id)) return;
  tasks.set(kid.id, task);
  if (kid.tag || written.get('names', kid.id)) return; // it has a name, maybe from before a restart
  const themeOfName = nameThemeOf(kid);
  const themeName = THEMES[themeOfName]?.name;
  const names = namesOf(themeOfName);
  const taken = () => [...folk.values()].filter((m) => m !== kid).map((m) => m.name);
  const start = hash(kid.id) % Math.max(1, names.length - 8); // other examples per helper, so names don't all sound alike
  const name = await askName(haiku, { task, themeName: themeName || themeOfName, examples: names.slice(start, start + 8), taken: taken() });
  if (!name || kid.tag || taken().some((n) => n.toLowerCase() === name.toLowerCase())) return;
  written.put('names', kid.id, { theme: themeOfName, name });
  show(kid, { name: nameFor(kid) });
}

// A helper is done: count its tokens, list it on its session's card and ask for a recap of its report.
async function finishHelper(kid, report, file) {
  if (Date.now() - (finishedAt.get(kid.id) || 0) < 60e3) return;
  finishedAt.set(kid.id, Date.now());
  const parent = folk.get(kid.parent);
  const entry = { id: kid.id, name: kid.name, at: Date.now(), tokens: null, text: null };
  const showEntry = () => {
    if (!parent) return;
    show(parent, { finished: [entry, ...(parent.finished || []).filter((f) => f.id !== kid.id)].sort((a, b) => b.at - a.at).slice(0, FINISHED_SHOWN) });
    written.put('sessions', parent.id, { finished: parent.finished });
  };
  const count = async () => { await tokens.refresh(kid.id, file, false); entry.tokens = tokens.of(kid.id); showEntry(); };
  await count();
  const recap = report ? askRecap(haiku, { task: tasks.get(kid.id), report }) : null;
  entry.text = await recap;
  entry.name = kid.name;
  if (entry.text) show(kid, { said: entry.text }); // the helper says its result while it waves and walks out
  showEntry();
  // The last reply can reach the transcript seconds after the hook, so count again before writing it down.
  for (const wait of [1500, 5000]) { await new Promise((r) => setTimeout(r, wait)); await count(); }
  if (!folk.has(kid.id)) tokens.forget(kid.id); // counting again opened its transcript again
  haiku.note({ t: entry.at, kind: 'recap', id: kid.id, name: kid.name, session: parent?.title || parent?.name || null, project: kid.project, text: entry.text, tokens: entry.tokens });
}

// A finished helper stays a little longer when it has a result to say.
const waveMs = () => (haiku.ready() ? 9000 : 4000);

const longestText = (input) => Object.values(input || {}).filter((v) => typeof v === 'string').sort((a, b) => b.length - a.length)[0] || null;

function helperFinished(kid, e, report) {
  const file = e.agent_transcript_path || subagentFile(e.transcript_path, kid.id);
  finishHelper(kid, report, file).catch((err) => console.error(`could not finish ${kid.name}: ${err.message}`));
}

const metaFailed = (err) => console.error(`could not use a helper's meta file: ${err.message}`);

// Every hook is its own process, so events can arrive out of order: a start this soon after a stop is the late start
// of the same run, a later one means the helper was given more work.
const LATE_START_MS = 5e3;
// Events of an ended session that arrive within this time were already on their way. Later ones mean it runs again.
const LATE_EVENT_MS = 30e3;

// Count what a helper used without showing it.
function countUnseen(e) {
  tokens.refresh(e.agent_id, e.agent_transcript_path || subagentFile(e.transcript_path, e.agent_id), false).then(() => { if (!folk.has(e.agent_id)) tokens.forget(e.agent_id); });
}

// Takes the Agent call of this event out of the calls that wait for their helper.
function takePending(e) {
  const list = pending.get(e.session_id) || [];
  const i = list.findIndex((p) => p.toolUseId === e.tool_use_id);
  return i >= 0 ? list.splice(i, 1)[0] : null;
}

// Events that say nothing about work: a chat that was never used stays out of sight when only these come in.
const EMPTY_EVENTS = ['SessionStart', 'SessionEnd', 'Notification'];

function handle(e, used = false) {
  const ev = e.hook_event_name;
  const sid = e.session_id;
  if (!ev || !sid) return;
  if (ev === 'SubagentStart') {
    const stoppedAt = stopped.get(e.agent_id) || gone.get(e.agent_id);
    if (stoppedAt && Date.now() - stoppedAt > LATE_START_MS) for (const list of [stopped, gone, finishedAt]) list.delete(e.agent_id);
  }
  if (e.agent_id && gone.has(e.agent_id)) return;
  if (Date.now() - (ended.get(sid) || 0) < LATE_EVENT_MS && !['SessionStart', 'UserPromptSubmit'].includes(ev)) {
    if (ev === 'SubagentStop' && e.agent_id) countUnseen(e);
    return;
  }
  // Claude Code's own helpers have no type and only report that they stopped: count their tokens, show nothing.
  if (ev === 'SubagentStop' && e.agent_id && !e.agent_type && !folk.has(e.agent_id)) {
    gone.set(e.agent_id, Date.now());
    countUnseen(e);
    return;
  }
  // A new or cleared chat shows from its first prompt on. One that is opened again has a history, and shows at once.
  if (!used && !e.agent_id && !folk.has(sid) && EMPTY_EVENTS.includes(ev)) {
    if (ev === 'SessionEnd') { ended.set(sid, Date.now()); return; }
    ended.delete(sid);
    if (typeof e.transcript_path === 'string') hasHistory(e.transcript_path).then((yes) => { if (yes && !folk.has(sid) && !ended.has(sid)) handle(e, true); }).catch(() => {});
    return;
  }
  ended.delete(sid);
  const isNewMain = !folk.has(sid);
  const main = ensure(sid, projectInfo(e.cwd));
  // Events fired inside a subagent carry agent_id. SubagentStart is missed when the server starts after it,
  // so the first event of a subagent may be a tool call: read its meta file then to get its name.
  const isNew = e.agent_id && !folk.has(e.agent_id);
  // A subagent belongs to its session's project, even when it works in another folder.
  const actor = e.agent_id ? ensure(e.agent_id, { parent: sid, type: e.agent_type || null, ...projectInfo(main.projectId || e.cwd) }) : main;
  hooked.add(sid);
  if (e.agent_id) hooked.add(e.agent_id);
  const newTitle = typeof e.session_title === 'string' && e.session_title && main.title !== e.session_title;
  if (newTitle) main.title = e.session_title;
  // The folder the session runs in, for the resume command on the page. The session scan has the folder the session
  // started in, which is what `claude --resume` needs, so it wins; this is only the first guess.
  if (!main.cwd && typeof e.cwd === 'string' && path.isAbsolute(e.cwd)) main.cwd = e.cwd;
  if (isNew && ev !== 'SubagentStart') readMeta(e.transcript_path, e.agent_id).then((meta) => { applyMeta(actor, meta); nameByTask(actor, meta?.description); }).catch(metaFailed);
  if (e.agent_id && (isNewMain || newTitle)) show(main, {}); // the event itself only sends the helper
  context.seen(actor.id, e);
  countLater(e);
  keepJournal(e);

  switch (ev) {
    case 'SessionStart':
      set(main, { state: 'sleepy' });
      break;
    case 'UserPromptSubmit':
      set(main, { state: 'working', ...IDLE });
      break;
    case 'PreToolUse': {
      if (endsWork(e.tool_name)) {
        set(actor, { state: 'done', turn: turnOf(actor, 'done'), ...describe(e) });
        remove(actor.id, waveMs(), false);
        if (actor.parent) helperFinished(actor, e, longestText(e.tool_input)); // the report is in the input, under a field we do not know
        break;
      }
      if (e.tool_name === 'Agent' || e.tool_name === 'Task') {
        const input = e.tool_input || {};
        const list = pending.get(sid) || [];
        list.push({ toolUseId: e.tool_use_id, name: tagName(input.description) || tagName(input.prompt), type: input.subagent_type || null, task: input.description });
        pending.set(sid, list);
      }
      set(actor, { state: 'working', ...describe(e) });
      break;
    }
    case 'PostToolUse': {
      if (endsWork(e.tool_name)) { set(actor, { state: 'done', turn: turnOf(actor, 'done') }); remove(actor.id, waveMs(), false); break; }
      if (e.tool_name === 'Agent' || e.tool_name === 'Task') {
        // The response names the subagent that ran this call: fix the name if the first guess was wrong.
        const p = takePending(e);
        const kid = folk.get(e.tool_response?.agentId);
        const name = p?.name || tagName(e.tool_input?.description) || tagName(e.tool_input?.prompt);
        if (kid && name && kid.name !== name) set(kid, { tag: name, name });
        // A background subagent's Agent call returns at once with isAsync (seen in real runs, undocumented).
        if (kid && e.tool_response?.isAsync && !kid.background) set(kid, { background: true });
      }
      // Keep showing the last activity until the next one starts, so workers don't flicker between tools.
      set(actor, { state: 'working', outcome: outcomeOf(e, true) });
      break;
    }
    case 'PostToolUseFailure':
    case 'PermissionDenied': // auto mode refused the call; a refusal by the user ends the turn with an Interrupt
      takePending(e);
      set(actor, { state: e.is_interrupt ? 'sleepy' : 'working', ...(ev === 'PostToolUseFailure' && !e.is_interrupt && { outcome: outcomeOf(e, false) }) });
      break;
    case 'PermissionRequest':
      set(actor, { state: 'alert', ...describe(e) });
      break;
    case 'Notification': {
      // Seen in a real interactive run: notification_type "permission_prompt", message "Claude needs your permission".
      // "idle_prompt" and "elicitation_dialog" come from the hook docs; other types (such as auth_success) change nothing.
      const text = `${e.notification_type || ''} ${e.message || ''}`;
      if (/idle|waiting for your input/i.test(text)) set(actor, { state: 'sleepy' });
      else if (/permission|elicitation|needs your/i.test(text)) set(actor, { state: 'alert' });
      break;
    }
    case 'PreCompact':
      set(main, { state: 'working', ...IDLE, activity: 'compacting' });
      break;
    case 'SubagentStart': {
      // Start and stop hooks run as separate processes, so a short helper's stop can arrive first.
      if (stopped.has(e.agent_id)) break;
      // First guess: the oldest pending Agent call of the same type. Wrong when subagents start in parallel.
      const list = pending.get(sid) || [];
      const guess = list.find((p) => !p.claimed && (!p.type || p.type === e.agent_type)) || list.find((p) => !p.claimed);
      if (guess) { guess.claimed = true; if (guess.name) { actor.tag = guess.name; actor.name = guess.name; } }
      set(actor, { state: 'working', ...IDLE, type: e.agent_type || guess?.type || null });
      // Better: the meta file says exactly which Agent call this is.
      readMeta(e.transcript_path, e.agent_id).then((meta) => {
        if (!folk.has(actor.id)) return;
        const exact = meta && list.find((p) => p.toolUseId === meta.toolUseId);
        if (exact && guess && exact !== guess) {
          guess.claimed = false;
          exact.claimed = true;
          // The guess gave it another helper's [Name], and its own call has none to replace it.
          if (guess.name && actor.tag === guess.name && !exact.name) { actor.tag = null; show(actor, { name: nameFor(actor, null) }); }
        }
        applyMeta(actor, meta, exact?.name);
        nameByTask(actor, meta?.description || exact?.task || guess?.task);
      }).catch(metaFailed);
      break;
    }
    case 'SubagentStop':
      stopped.set(e.agent_id, Date.now());
      set(actor, { state: 'done', turn: turnOf(actor, 'done') });
      remove(actor.id, waveMs());
      if (actor.parent) helperFinished(actor, e, str(e.last_assistant_message, 100000));
      break;
    case 'Stop': {
      // With helpers still at work it only waits for them.
      const waits = [...folk.values()].some((m) => m.parent === sid && m.state !== 'done');
      set(main, { state: 'sleepy', turn: waits ? null : turnOf(main, 'done') });
      break;
    }
    case 'StopFailure': // the turn ended on an API error, such as a rate limit
      set(actor, { state: 'sleepy', turn: turnOf(actor, 'failed') });
      break;
    case 'Interrupt': // Esc: no Stop follows. Helpers it waited for end too; one that goes on shows again with its next event.
      set(main, { state: 'sleepy', turn: turnOf(main, 'stopped') });
      for (const m of folk.values()) {
        if (m.parent !== sid || m.background || m.state === 'done') continue;
        set(m, { state: 'done', turn: turnOf(m, 'stopped') });
        remove(m.id, 4000, false);
      }
      pending.delete(sid);
      break;
    case 'SessionEnd':
      ended.set(sid, Date.now());
      for (const m of folk.values()) {
        if (m.id === sid || m.parent === sid) { set(m, { state: 'done' }); remove(m.id); }
      }
      pending.delete(sid);
      break;
  }
}

// Folk that go quiet doze off, then leave.
const DONE_MAX_MS = 30e3;
setInterval(() => {
  const now = Date.now();
  for (const m of folk.values()) {
    const quiet = now - m.last;
    // Finished folk normally leave after their wave (see remove); this catches any that missed it.
    if (m.state === 'done') { if (quiet > DONE_MAX_MS) forget(m.id); continue; }
    if (quiet > 30 * 60e3 && !scannedLive.has(m.id)) forget(m.id);
    else if (m.state === 'working' && quiet > 10 * 60e3 && !scannedBusy.has(m.id)) set(m, { state: 'sleepy' });
  }
}, 15e3);

// ---------- session scan: fills gaps hooks leave, such as after a server restart ----------

const SCAN_MS = 20e3;
const STATUS = { busy: 'working', waiting: 'alert', idle: 'sleepy' };

// Set only the fields that changed, so an unchanged scan sends nothing.
function update(m, patch) {
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => JSON.stringify(m[k]) !== JSON.stringify(v)));
  if (Object.keys(changed).length) set(m, changed);
}

function retire(m) {
  if (m.state === 'done') return;
  set(m, { state: 'done' });
  remove(m.id);
}

function applySession(s) {
  if (!s.used && !folk.has(s.sessionId)) return new Set(); // nobody asked it anything yet
  const project = projectInfo(s.cwd);
  const main = ensure(s.sessionId, project);
  if (s.title) update(main, { title: s.title });
  transcripts.set(main.id, { file: s.transcript, main: true });
  // The folder the session started in is a better project id than the first hook's cwd.
  update(main, { cwd: s.cwd, ...project, ...(s.host ? { host: s.host } : {}) });
  update(main, { name: nameFor(main) }); // the project may have changed, and with it the theme names come from
  if (!hooked.has(main.id)) {
    const doing = s.lastTool ? describe({ ...s.lastTool, cwd: s.cwd }) : IDLE;
    update(main, { state: STATUS[s.status] || 'sleepy', ...(s.status === 'busy' ? doing : IDLE) });
  } else if (STATUS[s.status] && s.statusAt > main.last + 2000) {
    // No hook fires when a permission prompt is denied, so the person would wait for you forever.
    // The session file's status is newer than the last hook here: follow it.
    update(main, { state: STATUS[s.status] });
  }
  const running = new Set();
  for (const a of s.subagents) {
    if (gone.has(a.agentId)) continue;
    if (a.lastTool && endsWork(a.lastTool.tool_name)) continue; // handed its result back: idle until messaged again
    running.add(a.agentId);
    const kid = ensure(a.agentId, { parent: s.sessionId, type: a.type, ...project });
    update(kid, project);
    transcripts.set(kid.id, { file: a.transcript, main: false });
    if (tagName(a.description) === null) nameByTask(kid, a.description);
    if (a.background) update(kid, { background: true });
    if (hooked.has(kid.id)) continue;
    const name = tagName(a.description);
    update(kid, { state: 'working', ...(a.lastTool ? describe({ ...a.lastTool, cwd: s.cwd }) : IDLE), ...(name ? { tag: name, name } : {}) });
  }
  // A subagent only the scan knew about has finished once the scan stops listing it. Hooks handle the rest.
  for (const m of folk.values()) {
    if (m.parent === s.sessionId && !running.has(m.id) && !hooked.has(m.id)) retire(m);
  }
  return running;
}

let scanning = false;
async function rescan() {
  if (scanning) return;
  scanning = true;
  try {
    const { live, dead } = await discover();
    const seen = new Set(), busy = new Set();
    for (const s of live) {
      if (ended.has(s.sessionId)) continue;
      seen.add(s.sessionId);
      if (s.status === 'busy') busy.add(s.sessionId);
      for (const id of applySession(s)) { seen.add(id); busy.add(id); }
    }
    scannedLive = seen;
    scannedBusy = busy;
    // Sessions whose process is gone without a SessionEnd (closed window, crash): their folk leave.
    for (const m of folk.values()) {
      if (dead.has(m.id) || dead.has(m.parent)) retire(m);
    }
  } catch (err) {
    console.error(`session scan failed: ${err.message}`);
  } finally {
    scanning = false;
  }
}

// ---------- raw event log (local only, for checking what Claude sends) ----------
// Off unless TINYFOLK_LOG=1. It shows the shape of each event, not its text: prompts, commands, file contents
// and any other long string become "[N chars]". The file is cut to its newest half when it passes LOG_MAX.

const LOG_ON = /^(1|true|yes|on)$/i.test(process.env.TINYFOLK_LOG || '');
const LOG_MAX = 2 * 1024 * 1024;
let logQueue = Promise.resolve(); // writes and trims run one after another, so a trim never drops a new line

function logEvent(e) {
  if (!LOG_ON) return;
  const line = JSON.stringify({ t: new Date().toISOString(), ...clip(e) }) + '\n';
  logQueue = logQueue
    .then(() => fs.promises.appendFile(LOG, line, { mode: 0o600 }))
    .then(trimLog)
    .catch((err) => console.error(`could not write events.log: ${err.message}`));
}

// Past LOG_MAX, keep the newest half of the log, starting at a whole line.
async function trimLog() {
  const { size } = await fs.promises.stat(LOG);
  if (size <= LOG_MAX) return;
  const buf = await fs.promises.readFile(LOG);
  const start = buf.indexOf(10, buf.length - LOG_MAX / 2) + 1;
  await fs.promises.writeFile(LOG, buf.subarray(start));
}

// Paths stay readable; any other long text is replaced by its length.
const looksLikePath = (s) => /^[/~][^\s]*$/.test(s) && s.length < 400;

// Always replaced, however short: a short prompt or command can hold a password too.
const PRIVATE_FIELDS = new Set(['prompt', 'command', 'content', 'old_string', 'new_string', 'last_assistant_message', 'stdout', 'stderr', 'text', 'result', 'query', 'pattern']);

function clip(v, depth = 0, key = '') {
  if (typeof v === 'string' && PRIVATE_FIELDS.has(key)) return `[${v.length} chars]`;
  if (typeof v === 'string') return v.length > 80 && !looksLikePath(v) ? `[${v.length} chars]` : v;
  if (Array.isArray(v)) return depth > 3 ? '[…]' : v.slice(0, 20).map((x) => clip(x, depth + 1, key));
  if (v && typeof v === 'object') {
    if (depth > 3) return '{…}';
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clip(x, depth + 1, k)]));
  }
  return v;
}

// ---------- WebSocket ----------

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
const WEBSITE_FIELDS = ['id', 'parent', 'role', 'name', 'title', 'type', 'background', 'project', 'color', 'state', 'activity', 'tool', 'target', 'detail', 'turn', 'asked', 'hue', 'born', 'last'];
const forWebsites = (m) => Object.fromEntries(WEBSITE_FIELDS.map((k) => [k, m[k]]));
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

function allowedOrigin(origin) {
  if (!origin) return true;
  if (origin === `http://localhost:${PORT}` || origin === `http://127.0.0.1:${PORT}`) return true;
  return /^(chrome|moz)-extension:\/\//.test(origin);
}

// Refuses other host names, so a website that points its own name at 127.0.0.1 cannot read anything here.
const allowedHost = (host) => [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(String(host).toLowerCase());

// ---------- HTTP ----------

const MAX_EVENT = 16e6; // a Write event holds the whole file

function readBody(req, max, done) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (c) => { body += c; if (body.length > max) req.destroy(); });
  req.on('end', () => done(body));
}

function sendFile(res, file, headers) {
  const stream = fs.createReadStream(file);
  stream.on('open', () => { res.writeHead(200, headers); stream.pipe(res); });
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
      if (err2 || !st.isFile()) { res.writeHead(404).end(); return; }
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
  // Other websites may not put the page in a frame and trick the user into clicking it.
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  if (req.method === 'POST' && req.url === '/event') {
    if (!allowedOrigin(req.headers.origin)) { res.writeHead(403).end(); return; }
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
    serveStatic('/sprites/', root, `/sprites/${rel}`, res);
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
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ current: themeId, themes: list, folder: OWN_THEMES }));
    return;
  }
  if (req.method === 'POST' && req.url === '/theme') {
    if (!allowedOrigin(req.headers.origin)) { res.writeHead(403).end(); return; }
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
    if (!allowedOrigin(req.headers.origin)) { res.writeHead(403).end(); return; }
    readBody(req, 1e5, (body) => {
      let change = null;
      try { change = JSON.parse(body); } catch {}
      if (!change || typeof change !== 'object' || Array.isArray(change)) { res.writeHead(400).end(); return; }
      try { changeSettings(change); } catch (err) { console.error(`settings change failed: ${err.message}`); res.writeHead(500).end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(settings));
    });
    return;
  }
  // The plugin's SessionStart hook asks this to decide whether the running server is outdated.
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

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (req.url !== '/ws' || !key || !allowedHost(req.headers.host) || !allowedOrigin(req.headers.origin)) { socket.destroy(); return; }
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
});

// Save the token counts that were still waiting, and leave a line in the log, so a stop never looks like a crash.
const STOPS = { SIGINT: 'Ctrl+C', SIGTERM: 'another program, or a restart by npm run dev', SIGHUP: 'its terminal was closed' };
for (const [signal, why] of Object.entries(STOPS)) process.on(signal, () => { tokens.flush(); console.log(`tinyfolk stopped: ${why}`); process.exit(0); });

// A text heartbeat every 20 s keeps connections alive; Chrome only keeps an extension's background awake for real messages.
setInterval(() => broadcast({ type: 'ping' }), 20e3);

// When replacing an outdated server (TINYFOLK_RETRY=1), the old one may need a moment to free the port.
let retryUntil = /^(1|true|yes|on)$/i.test(process.env.TINYFOLK_RETRY || '') ? Date.now() + 5000 : 0;

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  if (Date.now() < retryUntil) { setTimeout(() => server.listen(PORT, HOST), 200); return; }
  // Port taken: either tinyfolk is already running (fine) or something else is.
  http.get({ host: '127.0.0.1', port: PORT, path: '/version', timeout: 1000 }, async (res) => {
    let text = '', other = null;
    for await (const chunk of res) text += chunk;
    try { other = JSON.parse(text); } catch {}
    // One that a session started from this same folder makes room for one that is started by hand, such as npm run dev.
    if (STARTED_BY === 'manual' && !retryUntil && other?.startedBy === 'plugin' && other.root === ROOT) {
      retryUntil = Date.now() + 5000;
      http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/shutdown', agent: false }, (r) => r.resume()).on('error', () => {}).end();
      setTimeout(() => server.listen(PORT, HOST), 200);
      return;
    }
    if (res.statusCode === 200) console.log(`tinyfolk is already running on http://localhost:${PORT}`);
    else console.error(`Port ${PORT} is used by another program. Start with TINYFOLK_PORT=<port> npm start`);
    process.exit(res.statusCode === 200 ? 0 : 1);
  }).on('timeout', function noAnswer() { this.destroy(new Error('no answer')); }).on('error', () => {
    console.error(`Port ${PORT} is used by another program. Start with TINYFOLK_PORT=<port> npm start`);
    process.exit(1);
  });
});

loadSettings();
try { loadConfig(); } catch (err) { console.error(`could not load the themes and meta.json\n${full(err)}`); }
server.listen(PORT, HOST, () => {
  watchConfig();
  watchPage();
  if (!TEST) { rescan(); setInterval(rescan, SCAN_MS); }
  const notes = [TEST && 'test mode: no session scan, settings not saved', LOG_ON && 'logging events to events.log', DATA !== DATA_FOLDER && `saving to ${DATA}`, `Node.js ${process.version} on ${process.platform}`, LOG_FILE && `log in ${LOG_FILE}`].filter(Boolean);
  console.log(`tinyfolk ${VERSION} on http://localhost:${PORT}${notes.length ? ` (${notes.join('; ')})` : ''}`);
});
