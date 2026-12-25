// Reads files that may come from a stranger, such as someone else's theme, and cleans text from them.
import fs from 'node:fs';
import path from 'node:path';

export const LIMITS = { file: 8e6, theme: 2e6, list: 1000, keys: 3000, text: 2000, depth: 40, art: 1024 }; // bytes, bytes, entries, entries, characters, levels, pixels. Ours use at most a third

// Names that every object already has, such as "constructor": as the name of a theme or a piece they would be found where nothing is.
export const isBuiltIn = (name) => name in Object.prototype;

// The real path of a file inside a folder, or an error when a link leads out of it or it is no normal file. A pipe or a device would never end.
export function realFile(folder, file, most = LIMITS.file) {
  const top = fs.realpathSync(folder), real = fs.realpathSync(file);
  if (!real.startsWith(top + path.sep)) throw new Error('it is a link to a place outside its folder');
  const st = fs.statSync(real);
  if (!st.isFile()) throw new Error('it is not a normal file');
  if (st.size > most) throw new Error(`it is larger than ${most / 1e6} MB`);
  return real;
}
export const readJsonIn = (folder, file, most) => JSON.parse(fs.readFileSync(realFile(folder, file, most), 'utf8'));

// The same data with lists, objects and texts that are far too long cut off, so nobody has to loop over a million rooms. cut(what) hears about each.
export function limited(value, cut = () => {}, depth = 0) {
  if (typeof value === 'string') { if (value.length <= LIMITS.text) return value; cut(`a text of ${value.length} characters`); return value.slice(0, LIMITS.text); }
  if (!value || typeof value !== 'object') return value;
  if (depth >= LIMITS.depth) throw new Error(`it is nested more than ${LIMITS.depth} levels deep`);
  if (Array.isArray(value)) { if (value.length > LIMITS.list) cut(`a list of ${value.length} entries`); return value.slice(0, LIMITS.list).map((v) => limited(v, cut, depth + 1)); }
  const all = Object.entries(value).filter(([k]) => k !== '__proto__');
  if (all.length > LIMITS.keys) cut(`an object of ${all.length} entries`);
  return Object.fromEntries(all.slice(0, LIMITS.keys).map(([k, v]) => [k, limited(v, cut, depth + 1)]));
}

// Names and files can hold anything: without control characters they cannot change the terminal or start a line of their own.
export const plain = (text) => String(text ?? '').replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]+/gu, ' ').trim();
export const short = (text, most = 200) => { const t = plain(text); return t.length > most ? `${t.slice(0, most - 1)}…` : t; };
