// Loads the themes: ours from themes/, and people's own from a folder that updates never touch, each with its art next to it:
// <own>/<id>/theme.json, sprites/{parts/<layer>,tiles,furniture}/*.json and models/{furniture,characters}.json.
// A theme's own art gets a private name, "<id>--<name>", in the theme and on the server. So it can never clash with ours or with
// another theme's, and the page and the extension need to know nothing about it.
import fs from 'node:fs';
import path from 'node:path';
import { LIMITS, isBuiltIn, limited, readJsonIn, short } from './safe.js';

export const FORMAT = 1; // goes up when a theme written for the old format needs a change; say what in the theme guide
export const OWN_FOLDER = 'my-themes';
export const DEFAULT_THEME = 'hunters'; // for who never chose one: a new install, the homepage and the demo (site/server.js)
export const THEME_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/i; // no double dash: that splits a private name
const NAME = { test: (name) => /^[\w-]+$/.test(name) && !isBuiltIn(name) };
const ART = /^((?:[\w-]+\/)+)([a-z0-9]+(?:-[a-z0-9]+)*)--([\w-]+)\.json$/i, LONGEST = 300; // a private name in an address
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl)a?\([\d\s.,%/]+\))$/i; // never url(...): a theme may come from a stranger
const TILE_KEYS = new Set(['outside', 'corridor', 'wall', 'wallTop', 'door', 'floor', 'tile', 'ground']);
const EDGE_KEYS = new Set(['along', 'down', 'corner']); // the pieces of a fence or hedge, in `edges`

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const privateName = (id, name) => `${id}--${name}`;

// Objects are merged key by key, null takes a key away, and anything else replaces what was there.
function merge(base, change) {
  const out = { ...base };
  for (const [k, v] of Object.entries(change)) {
    if (k === '__proto__') continue;
    if (v === null) delete out[k];
    else out[k] = isObject(v) && isObject(out[k]) ? merge(out[k], v) : v;
  }
  return out;
}

const jsonNames = (dir) => {
  try { return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && NAME.test(f.slice(0, -5))).map((f) => f.slice(0, -5)); } catch { return []; }
};

export function createThemes({ dir, own, log = console.error }) {
  // folder: the file has to be inside it, also when it is a link.
  const read = (folder, file, most) => {
    try { return readJsonIn(folder, file, most); }
    catch (err) { log(`could not read ${file}: ${short(err.message)}`); return null; }
  };
  const readIf = (folder, file) => { const v = fs.existsSync(file) ? read(folder, file) : null; return isObject(v) ? v : {}; };
  // The same for someone's own theme, which may come from a stranger, with everything in it a sensible size.
  const readOwn = (home, file, most) => {
    const v = fs.existsSync(file) ? read(home, file, most) : null;
    try { return isObject(v) ? limited(v, (what) => log(`${file} has ${what}, and the rest of it is left out`)) : null; } catch (err) { log(`could not use ${file}: ${short(err.message)}`); return null; }
  };
  const spriteIn = (root, rel) => fs.existsSync(path.join(root, 'sprites', `${rel}.json`));
  let extra = new Map(); // own theme id -> what is in its folder
  let retired = {}; // themes that are no longer in the list, id -> theme; its `replacedBy` is the one that took its place

  function artOf(id) {
    const home = path.join(own, id), sprites = path.join(home, 'sprites');
    const modelsIn = (kind) => readOwn(home, path.join(home, 'models', `${kind}.json`)) || {}, named = (list) => Object.fromEntries(Object.entries(isObject(list) ? list : {}).filter(([n]) => !n.split('/').some(isBuiltIn)));
    const models = { furniture: named(modelsIn('furniture')), parts: named(modelsIn('characters').parts) };
    let layers = [];
    try { layers = fs.readdirSync(path.join(sprites, 'parts')).filter((l) => NAME.test(l)); } catch {}
    return { home, models,
      tiles: new Set(jsonNames(path.join(sprites, 'tiles'))),
      furniture: new Set([...jsonNames(path.join(sprites, 'furniture')), ...Object.keys(models.furniture)]),
      parts: new Set([...layers.flatMap((l) => jsonNames(path.join(sprites, 'parts', l)).map((n) => `${l}/${n}`)), ...Object.keys(models.parts)]) };
  }

  const partName = (id, art, v) => { if (!art.parts.has(v)) return v; const [layer, name] = v.split('/'); return `${layer}/${privateName(id, name)}`; };

  // The theme with the private name of every piece of its own art.
  function withPrivateNames(theme, id, art) {
    const mine = (set, v) => (set.has(v) ? privateName(id, v) : v);
    const tool = (v) => (art.parts.has(`prop/${v}`) ? privateName(id, v) : v);
    const walk = (v, key, parent, solid) => {
      if (Array.isArray(v)) return v.map((x) => walk(x, key, parent, solid));
      if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [solid && key === 'tiles' ? mine(art.tiles, k) : key === 'tools' && !parent ? tool(k) : key === 'turns' ? mine(art.furniture, k) : k, walk(x, k, key, solid || k === 'world3d')]));
      if (typeof v !== 'string') return v;
      if (key === 'prop' || parent === 'tools') return tool(v); // `tools` of a class: { activity: tool }
      if (key === 'piece' || key === 'asleep' || (!solid && EDGE_KEYS.has(key)) || parent === 'turns' || (key === 'on' && parent === 'reacts')) return mine(art.furniture, v);
      if (solid ? key === 'door' || key === 'model' : key === 'id' && parent === 'furniture') return mine(art.furniture, v);
      if (!solid && TILE_KEYS.has(key)) return mine(art.tiles, v);
      return partName(id, art, v);
    };
    return walk(theme, '', '', false);
  }

  function clean(theme) {
    if (!isObject(theme.colors)) return theme;
    return { ...theme, colors: Object.fromEntries(Object.entries(theme.colors).filter(([, v]) => COLOR.test(v))) };
  }

  const withoutMark = (theme) => { if (!theme) return null; const { replacedBy, ...rest } = theme; return rest; };
  // The theme to show for someone who once picked `id`: another one when ours of that name was retired.
  const follow = (id) => (typeof id === 'string' && Object.hasOwn(retired, id) && retired[id].replacedBy) || id;

  // All themes by id. last: the themes from before, to keep the good version of one that is broken or half saved now.
  function load(last = {}) {
    const ours = {};
    for (const id of jsonNames(path.join(dir, 'themes'))) {
      const t = read(dir, path.join(dir, 'themes', `${id}.json`));
      if (isObject(t)) ours[id] = clean(t); else if (last[id]) ours[id] = last[id];
    }
    retired = {};
    for (const id of jsonNames(path.join(dir, 'themes', 'retired'))) { const t = read(dir, path.join(dir, 'themes', 'retired', `${id}.json`)); if (isObject(t)) retired[id] = clean(t); }
    let ids = [];
    try { ids = fs.readdirSync(own).filter((id) => THEME_ID.test(id) && !isBuiltIn(id) && fs.existsSync(path.join(own, id, 'theme.json'))); } catch {}
    const raw = new Map(ids.map((id) => [id, readOwn(path.join(own, id), path.join(own, id, 'theme.json'), LIMITS.theme)]));
    extra = new Map(ids.map((id) => [id, artOf(id)]));
    const done = {};
    const finish = (id, busy = []) => {
      if (done[id]) return done[id];
      const t = raw.get(id);
      if (!isObject(t)) { if (last[id]) done[id] = last[id]; return last[id] || null; }
      if (t.format > FORMAT) log(`theme ${id} is made for a newer Tinyfolk, so parts of it may not work until you update`);
      let whole = t;
      if (typeof t.extends === 'string' && !isBuiltIn(t.extends)) {
        const base = t.extends !== id && raw.has(t.extends) && !busy.includes(t.extends) ? finish(t.extends, [...busy, id]) : ours[t.extends] || withoutMark(retired[t.extends]);
        if (base) whole = merge({ ...base, name: id }, t); else log(`theme ${id} extends "${short(t.extends, 60)}", which does not exist`);
      }
      if (typeof whole.name !== 'string') whole = { ...whole, name: id };
      return (done[id] = clean(withPrivateNames(whole, id, extra.get(id))));
    };
    for (const id of ids) try { finish(id); } catch (err) { log(`could not use theme ${id}: ${short(err.message)}`); if (last[id]) done[id] = last[id]; } // one broken theme leaves the others alone
    const all = Object.entries({ ...ours, ...done }); // someone's own theme wins, also when we add one of that name later
    const nameOf = ([id, t]) => (typeof t.name === 'string' && t.name) || id;
    return Object.fromEntries(all.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en', { sensitivity: 'base', numeric: true }))); // every list shows them in this order
  }

  // Where a file under /sprites/ is: { root, rel }, for a private name in its theme's folder, or ours when only its model is their own.
  function sprite(rel) {
    const [, folder, id, name] = (rel.length <= LONGEST && ART.exec(rel)) || [];
    const art = id && extra.get(id);
    const ours = path.join(dir, 'sprites');
    if (!art) return { root: ours, rel };
    return spriteIn(art.home, folder + name) ? { root: art.home, rel: `sprites/${folder}${name}.json` } : { root: ours, rel: `${folder}${name}.json` };
  }

  // That file as data, or an error when it is not there or not a normal file of its theme.
  const readSprite = (rel) => { const { root, rel: at } = sprite(rel); return readJsonIn(root, path.join(root, at)); };

  // The small picture of a theme, for the window where someone chooses one: preview.jpg in the folder of their own theme, or ours.
  const preview = (id) => (extra.has(id) ? { root: extra.get(id).home, rel: 'preview.jpg' } : { root: path.join(dir, 'themes', 'previews'), rel: `${id}.jpg` });

  // sprites/parts/index.json with everyone's own parts added.
  function partsIndex() {
    const index = { ...readIf(dir, path.join(dir, 'sprites', 'parts', 'index.json')) };
    for (const [id, art] of extra) for (const part of art.parts) {
      const [layer, name] = part.split('/');
      if (spriteIn(art.home, `parts/${part}`) || spriteIn(dir, `parts/${part}`)) index[layer] = [...(index[layer] || []), privateName(id, name)];
    }
    return index;
  }

  // models/furniture.json or models/characters.json with everyone's own models added. kind: "furniture" or "characters".
  function models(kind) {
    const all = readIf(dir, path.join(dir, 'models', `${kind}.json`)), out = kind === 'furniture' ? { ...all } : { ...all, parts: { ...all.parts } };
    for (const [id, art] of extra) {
      const list = kind === 'furniture' ? art.models.furniture : art.models.parts, to = kind === 'furniture' ? out : out.parts;
      const named = (n) => (kind === 'furniture' ? (art.furniture.has(n) ? privateName(id, n) : n) : partName(id, art, n));
      for (const [n, m] of Object.entries(list)) if (isObject(m)) to[named(n)] = typeof m.like === 'string' ? { ...m, like: m.like !== n && Object.hasOwn(list, m.like) ? named(m.like) : m.like } : m;
    }
    return out;
  }

  return { load, follow, sprite, readSprite, preview, partsIndex, models, isOwn: (id) => extra.has(id), hasOwn: () => extra.size > 0 };
}
