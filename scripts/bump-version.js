#!/usr/bin/env node
// Raises the version of the package, the plugin and the browser extension together, to the same number. Claude Code only offers people an update when it goes up.
// Usage: node scripts/bump-version.js [patch|minor|major]   (patch: a fix or a small change; minor: something new; major: something old stops working)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PARTS = ['major', 'minor', 'patch'];
const part = PARTS.indexOf(process.argv[2] || 'patch');
if (part < 0) { console.error(`Usage: node scripts/bump-version.js [${PARTS.join('|')}]`); process.exit(1); }
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const next = version.split('.').map((n, i) => (i < part ? n : i === part ? Number(n) + 1 : 0)).join('.');
for (const name of ['package.json', '.claude-plugin/plugin.json', 'extension/manifest.json']) {
  const file = path.join(ROOT, name), text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, text.replace(/("version":\s*")[^"]*/, `$1${next}`));
}
console.log(next);
