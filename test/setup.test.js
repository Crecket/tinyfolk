// scripts/setup.js on a made-up Claude folder: what it adds, that a second time changes nothing, and that taking it out leaves the rest alone.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT, freePort, startServer, until } from './server.js';

const OTHERS = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } };

async function claudeFolder(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-setup-')), file = path.join(home, 'settings.json'), port = await freePort();
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.writeFileSync(file, JSON.stringify(OTHERS));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: home, TINYFOLK_DATA: path.join(home, 'data'), TINYFOLK_SETTINGS: path.join(home, 'tinyfolk.json'), TINYFOLK_THEMES: path.join(home, 'themes'), TINYFOLK_PORT: String(port) };
  return {
    settings: () => JSON.parse(fs.readFileSync(file, 'utf8')),
    setup: (...args) => new Promise((done) => { execFile(process.execPath, ['scripts/setup.js', ...args], { cwd: ROOT, env }, (err, out) => done({ code: err ? err.code : 0, out })); }),
    home, file,
  };
}
const hooksOf = (settings, event) => (settings.hooks[event] || []).flatMap((e) => e.hooks);

for (const [name, how] of [['with Node.js', []], ['with Docker', ['--docker']]]) {
  test(`setup ${name} adds hooks once, and takes only its own out again`, async (t) => {
    const c = await claudeFolder(t);
    assert.equal((await c.setup(...how)).code, 0);
    const first = c.settings();
    assert.equal(first.model, 'opus');
    assert.equal(hooksOf(first, 'Stop').length, 2, 'the hook that was there and ours');
    await c.setup(...how);
    assert.deepEqual(c.settings(), first);
    await c.setup('--uninstall', ...how.filter((a) => a === '--docker'));
    assert.deepEqual(c.settings(), OTHERS);
  });
}

test('going from Docker to Node.js replaces the hooks, so nothing arrives twice', async (t) => {
  const c = await claudeFolder(t);
  await c.setup('--docker');
  assert.equal(hooksOf(c.settings(), 'SessionStart').length, 0, 'Claude Code cannot post that event');
  assert(Object.values(c.settings().hooks).flat().flatMap((e) => e.hooks).every((h) => h.type === 'http' || h.command === 'say done'), 'none needs Node.js');
  await c.setup();
  assert(Object.values(c.settings().hooks).flat().flatMap((e) => e.hooks).every((h) => h.type === 'command'));
  assert.equal(hooksOf(c.settings(), 'PreToolUse').length, 1);
});

test('with an old install as a plugin nothing is changed, and it says what to do', async (t) => {
  const c = await claudeFolder(t);
  fs.mkdirSync(path.join(c.home, 'plugins'));
  fs.writeFileSync(path.join(c.home, 'plugins', 'installed_plugins.json'), '{"plugins":{"tinyfolk@tinyfolk":[]}}');
  const { code, out } = await c.setup();
  assert.equal(code, 1);
  assert.match(out, /claude plugin uninstall tinyfolk/);
  assert.deepEqual(c.settings(), OTHERS);
});

test('a settings file that links to a place out of reach is left alone', async (t) => {
  const c = await claudeFolder(t);
  fs.rmSync(c.file);
  try { fs.symlinkSync(path.join(c.home, 'elsewhere', 'settings.json'), c.file); } catch { t.skip('no links here'); return; }
  const { code, out } = await c.setup('--docker');
  assert.equal(code, 1);
  assert.match(out, /cannot be reached/);
  assert(fs.lstatSync(c.file).isSymbolicLink());
});

test('the server takes an event the way Claude Code posts it, and answers with nothing', async (t) => {
  const s = await startServer();
  t.after(s.stop);
  const res = await s.event('posted', 'UserPromptSubmit', { prompt: 'hello' });
  assert.equal(res.status, 204);
  assert(await until(() => s.worker('posted')));
});

test('the setup ends with the two extras, and does not offer the status line where it cannot work', async (t) => {
  const c = await claudeFolder(t);
  const { out } = await c.setup();
  assert.match(out, /Browser extension[\s\S]*Load unpacked[\s\S]*Status line[\s\S]*setup\.js" --statusline/);
  assert.match((await c.setup('--statusline')).out, /is on; turn it off with: .*--no-statusline/);
  const inDocker = (await c.setup('--docker')).out;
  assert.match(inDocker, /Browser extension/); assert.match(inDocker, /needs Node\.js/); assert.doesNotMatch(inDocker, /--statusline/);
});
