// The package, the plugin and the browser extension always have the same version: scripts/bump-version.js raises them together.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT } from './server.js';

const versionIn = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')).version;

for (const file of ['.claude-plugin/plugin.json', 'extension/manifest.json']) {
  test(`${file} has the version of package.json`, () => assert.equal(versionIn(file), versionIn('package.json')));
}
