// Where this person's own themes are. The running server knows best: the plugin keeps them outside its own folder.
import fs from 'node:fs';
import path from 'node:path';
import { OWN_FOLDER } from '../server/themes.js';
import { ROOT, DATA_FOLDER } from '../server/folders.js';

export async function ownFolder() {
  if (process.env.TINYFOLK_THEMES) return path.resolve(process.env.TINYFOLK_THEMES);
  try {
    const answer = await fetch(`http://127.0.0.1:${process.env.TINYFOLK_PORT || 4747}/themes`, { signal: AbortSignal.timeout(1500) });
    const { folder } = await answer.json();
    if (typeof folder === 'string' && fs.existsSync(folder)) return folder; // a server in a container has another path for it
  } catch {}
  if (/[\\/]plugins[\\/]/.test(ROOT)) return ''; // the plugin's own folder is replaced by updates
  const old = path.join(ROOT, OWN_FOLDER), now = path.join(DATA_FOLDER, OWN_FOLDER);
  return fs.existsSync(old) && !fs.existsSync(now) ? old : now;
}
