// The rules in meta.json and the themes: META, THEMES and which theme is on. watch.js loads them again when their files change.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_THEME, createThemes, OWN_FOLDER } from './themes.js';
import { ROOT } from './folders.js';
import { HERE, DATA, KEEP_FILES, readJson } from './env.js';
import { settings, replaceSettings, changeSettings } from './settings.js';
import { renameAll } from './names.js';

// People's own themes: next to the settings, so an update never touches them. See themes.js.
const OWN_THEMES = path.resolve(process.env.TINYFOLK_THEMES || path.join(DATA, OWN_FOLDER));
if (KEEP_FILES) try { fs.mkdirSync(OWN_THEMES, { recursive: true }); } catch (err) { console.error(`could not create ${OWN_THEMES}: ${err.message}`); }
const themeFiles = createThemes({ dir: ROOT, own: OWN_THEMES });
const THEME_GUIDE = path.join(ROOT, '.claude', 'skills', 'new-theme', 'SKILL.md');

let META = {};
let THEMES = {};
let themeId = null;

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
  replaceSettings({ ...settings, theme: followed(theme), projects: { ...projects, ...Object.fromEntries(moved.map(([id, p]) => [id, { ...p, theme: followed(p.theme) }])) } });
}

// The saved theme if it exists, else TINYFOLK_THEME, else the default, else any theme.
function pickTheme() {
  followRetired();
  themeId = [settings.theme, followed(process.env.TINYFOLK_THEME), DEFAULT_THEME].find(hasTheme) || Object.keys(THEMES)[0];
  renameAll();
}

function setTheme(asked) {
  const id = followed(asked);
  if (!hasTheme(id)) return false;
  changeSettings({ theme: id });
  return true;
}

export { OWN_THEMES, themeFiles, THEMES, themeId, setTheme, loadConfig, THEME_GUIDE, META, pickTheme, hasTheme };
