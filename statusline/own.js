// The status line someone had before ours, kept in the data folder: ours shows it on top, and taking ours out puts it back.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_FOLDER } from '../server/folders.js';

export const DATA = path.resolve(process.env.TINYFOLK_DATA || DATA_FOLDER);
const FILE = path.join(DATA, 'statusline.json');

export function readOwn() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')).before || null; } catch { return null; } }
export function saveOwn(before) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE, `${JSON.stringify({ before }, null, 2)}\n`); }
export function forgetOwn() { fs.rmSync(FILE, { force: true }); }
