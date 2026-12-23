// Where everything is: the project folder, and the one folder where a copy of the repo saves its settings, counts and people's own themes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const DATA_FOLDER = path.join(ROOT, 'data');

// These were saved in the project folder itself before there was a data folder.
const OLD_NAMES = ['.theme', 'my-themes', 'tokens.json', 'haiku-spend.json', 'haiku-cache.json', 'haiku-history.jsonl', '.haiku', 'events.log'];

// The settings file had a longer name before 1.1.0.
export function renameOldSettings(folder) {
  const to = path.join(folder, 'settings.json');
  try {
    const old = fs.readdirSync(folder).find((name) => /^\w+\.settings\.json$/.test(name));
    if (old && !fs.existsSync(to)) fs.renameSync(path.join(folder, old), to);
  } catch {} // no folder yet
}

// Moves what an older version left in the project folder. A file that is already in the data folder stays as it is.
export function bringOldFiles(log = console.log) {
  for (const name of OLD_NAMES) {
    const from = path.join(ROOT, name), to = path.join(DATA_FOLDER, name);
    if (!fs.existsSync(from) || fs.existsSync(to)) continue;
    try { fs.mkdirSync(DATA_FOLDER, { recursive: true }); fs.renameSync(from, to); log(`moved ${name} to ${path.basename(DATA_FOLDER)}/`); }
    catch (err) { console.error(`could not move ${name} to ${DATA_FOLDER}: ${err.message}`); }
  }
}
