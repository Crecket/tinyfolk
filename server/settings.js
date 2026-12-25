// The settings: settings.json, editable by hand and through POST /settings.
// Holds the theme, the layout, whether Haiku writes summaries and its daily limit in dollars, the order of the side by side panels, the panels snapped to a half or quarter
// of the window, and per-project name, colour, theme and hidden flag.
// Projects are keyed by folder.
// A broken file is logged and the last good settings stay. The old .theme file is read once, when there is no settings file yet.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, TEST, str } from './env.js';
import { pickTheme } from './config.js';
import { projectInfo } from './names.js';
import { folk } from './folk.js';
import { snapshot, broadcast } from './pages.js';

const SETTINGS_FILE = path.resolve(process.env.TINYFOLK_SETTINGS || path.join(DATA, 'settings.json'));
const OLD_THEME_FILE = path.join(DATA, '.theme');
const DEFAULT_SETTINGS = { theme: null, layout: 'together', order: [], snaps: {}, projects: {}, haiku: { on: false, dailyLimit: 0.5 } };
const SNAP_PLACES = ['left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right'];
let settings = DEFAULT_SETTINGS;
let savedText = null; // what we last wrote or read, so our own write does not count as a change
let fileBroken = false; // the file on disk could not be parsed: keep a copy before writing over it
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

function replaceSettings(next) { settings = next; }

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

export { settings, changeSettings, loadSettings, replaceSettings, SETTINGS_FILE, settingsChanged };
