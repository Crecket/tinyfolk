// Keeps what Haiku wrote for sessions and helpers, so a server restart shows it again instead of asking again.
import { readSaved, writeJson } from './tokens.js';

const KEEP_MS = 14 * 864e5;
const KEEP_MAX = 500; // of each kind

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// file: where it is kept, or null to keep it in memory.
export function createCache(file) {
  const saved = (file && readSaved(file)) || {};
  const load = (kind) => new Map(isObject(saved[kind]) ? Object.entries(saved[kind]).filter(([, v]) => isObject(v)) : []);
  const kinds = { sessions: load('sessions'), names: load('names') };

  function prune(map) {
    const newest = [...map].filter(([, v]) => Date.now() - v.savedAt < KEEP_MS).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, KEEP_MAX);
    map.clear();
    for (const [id, v] of newest) map.set(id, v);
  }

  // Merges fields into an entry. Written at once: it changes a few times a minute at most, and a restart can come any moment.
  function put(kind, id, fields) {
    const map = kinds[kind];
    map.set(id, { ...map.get(id), ...fields, savedAt: Date.now() });
    prune(map);
    if (file) writeJson(file, Object.fromEntries(Object.entries(kinds).map(([k, m]) => [k, Object.fromEntries(m)])));
  }

  return { get: (kind, id) => kinds[kind].get(id) || null, put };
}
