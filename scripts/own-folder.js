// Where this person's own themes are. The running server knows best: the plugin keeps them outside its own folder.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OWN_FOLDER } from '../themes.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function ownFolder() {
  if (process.env.MATES_THEMES) return path.resolve(process.env.MATES_THEMES);
  try {
    const answer = await fetch(`http://127.0.0.1:${process.env.MATES_PORT || 4747}/themes`, { signal: AbortSignal.timeout(1500) });
    const { folder } = await answer.json();
    if (typeof folder === 'string') return folder;
  } catch {}
  return /[\\/]plugins[\\/]/.test(ROOT) ? '' : path.join(ROOT, OWN_FOLDER); // the plugin's own folder is replaced by updates
}
