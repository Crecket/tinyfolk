// What everyone and every project is called, and the colour of a project.
import path from 'node:path';
import { hash } from './env.js';
import { THEMES, themeId, hasTheme } from './config.js';
import { settings } from './settings.js';
import { folk } from './folk.js';
import { written } from './texts.js';

const NAMES = ['Pip', 'Wren', 'Moss', 'Bean', 'Fig', 'Juno', 'Kiwi', 'Nori', 'Olive', 'Pebble', 'Quill', 'Rue', 'Sprout', 'Tansy', 'Umi', 'Vale', 'Willow', 'Yuzu', 'Zinnia', 'Basil', 'Clover', 'Dot', 'Ember', 'Fern', 'Gus', 'Hazel', 'Iris', 'Jinx', 'Lark', 'Maple', 'Nib', 'Poppy'];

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
const TAG = /^\s*\[([^\]\n]{1,24})\]/;

const tagName = (text) => { const t = TAG.exec(text || ''); return t ? t[1].trim() : null; };

export { renameAll, projectInfo, nameFor, tagName, nameThemeOf, namesOf, TAG };
