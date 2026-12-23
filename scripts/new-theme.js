#!/usr/bin/env node
// Starts someone's own theme in the folder that updates never touch, from the small starter world or on top of another theme.
// Usage: node scripts/new-theme.js <id> "<Name>" [--extends fantasy]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT, THEME_ID } from '../server/themes.js';
import { ownFolder } from './own-folder.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const stop = (text) => { console.error(text); process.exit(1); };
const args = process.argv.slice(2), at = args.indexOf('--extends'), base = at < 0 ? '' : args.splice(at, 2)[1];
const [id, name = id] = args;

if (!id || !THEME_ID.test(id) || (at >= 0 && !base)) stop('Usage: node scripts/new-theme.js <id> "<Name>" [--extends <theme id>]\nThe id has letters, numbers and single dashes, such as pirate-island.');
if (fs.existsSync(path.join(ROOT, 'themes', `${id}.json`))) stop(`Tinyfolk already has a theme "${id}". Pick another id.`);
const own = await ownFolder();
if (!own) stop('Start Tinyfolk first (a new Claude Code session does that), so it can tell where your themes are kept.');
const home = path.join(own, id);
if (fs.existsSync(home)) stop(`${home} already exists. Nothing was changed.`);

const starter = fs.readFileSync(path.join(ROOT, '.claude', 'skills', 'new-theme', 'starter.json'), 'utf8');
const head = `{\n  "format": ${FORMAT},\n`;
const text = base
  ? `${head}  "extends": ${JSON.stringify(base)},\n  "name": ${JSON.stringify(name)},\n  "about": ""\n}\n`
  : starter.replace(/^\{\n/, head).replace(/"name": "[^"]*"/, () => `"name": ${JSON.stringify(name)}`);
JSON.parse(text);
fs.mkdirSync(home, { recursive: true });
fs.writeFileSync(path.join(home, 'theme.json'), text);
console.log(`Made ${path.join(home, 'theme.json')}
Its own art goes next to it: sprites/tiles, sprites/furniture, sprites/parts/<layer>, models/furniture.json, models/characters.json.
Check it with: node scripts/check-theme.js ${id}`);
