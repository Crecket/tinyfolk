// What a theme looks like, as a short code: it changes when the theme, its 3D shapes or its characters do, and not for a new name or text.
// site-picture.js keeps it with every picture, in themes/previews/made.json, and test/previews.test.js says when a picture is out of date.
import { createHash } from 'node:crypto';

const TEXT = new Set(['name', 'names', 'about', 'label', 'copyLabel', 'title', 'emoji', 'icon', 'swap', 'words', 'says', 'activities', 'verbs', 'moods', 'bubble', 'hover']);

// read(file): the text of a file of the project, now or as it once was.
export function lookOfTheme(id, read) {
  const theme = JSON.parse(read(`themes/${id}.json`)), furniture = JSON.parse(read('models/furniture.json')), characters = JSON.parse(read('models/characters.json')).parts || {};
  const used = new Map(), hash = createHash('sha256');
  const note = (text) => { for (const [kind, all] of [['furniture', furniture], ['parts', characters]]) if (Object.hasOwn(all, text) && !used.has(`${kind}/${text}`)) { used.set(`${kind}/${text}`, all[text]); walk(all[text]); } };
  const walk = (value) => {
    if (typeof value === 'string') note(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) { note(key); walk(v); }
  };
  const seen = JSON.stringify(theme, (key, v) => (TEXT.has(key) ? undefined : v));
  walk(JSON.parse(seen));
  hash.update(seen);
  for (const [key, model] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(key).update(JSON.stringify(model));
  return hash.digest('hex').slice(0, 12);
}
