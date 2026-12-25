#!/usr/bin/env node
// Installs Tinyfolk for a made-up Claude folder with scripts/setup.js, and then runs the hooks it wrote the way Claude Code does: the first
// start, the page, events, a new version taking over and the uninstall. Claude Code itself is not needed. Runs on Windows, macOS and Linux.
// Usage: node scripts/test-install.js [--port 5980]
import { execFile } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = process.argv.indexOf('--port'), PORT = String(at < 0 ? 5980 : process.argv[at + 1]);
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-install-')), data = path.join(home, 'data');
const ENV = { ...process.env, CLAUDE_CONFIG_DIR: home, TINYFOLK_TEST: '1', TINYFOLK_PORT: PORT, TINYFOLK_DATA: data, TINYFOLK_SETTINGS: path.join(home, 'tinyfolk.json'), WSL_DISTRO_NAME: '' }; // never the one on Windows
const get = (route) => fetch(`http://127.0.0.1:${PORT}${route}`);
const post = (route) => new Promise((done) => { const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: route, agent: false }, (res) => { res.resume(); res.on('end', done); }); req.on('error', done); req.end(); });
const runs = () => get('/version').then((r) => r.json(), () => null);
const until = async (what, test) => { for (let i = 0; i < 60; i++) { if (await test().catch(() => false)) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`Waited too long for ${what}`); };

function run(program, argv, { env = {}, stdin = '' } = {}) {
  return new Promise((done) => {
    const child = execFile(program === 'node' ? process.execPath : program, argv, { cwd: ROOT, env: { ...ENV, ...env } }, (err, stdout) => done({ code: err ? err.code ?? 1 : 0, stdout }));
    child.stdin.on('error', () => {}); // a hook that is done before it has read its input closes the pipe: that is fine
    child.stdin.end(stdin);
  });
}

// Runs what settings.json says for this event. Returns what Claude Code would show the user.
async function event(name, more, env) {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')), told = [];
  for (const { command, args } of (hooks[name] || []).flatMap((entry) => entry.hooks)) {
    const { code, stdout } = await run(command, args, { env, stdin: JSON.stringify({ hook_event_name: name, session_id: 'install-test', cwd: ROOT, ...more }) });
    assert.equal(code, 0, `the hook for ${name} has to end well, whatever happens`);
    if (stdout.trim()) told.push(JSON.parse(stdout).systemMessage);
  }
  return told;
}

async function check(name, work) {
  await work();
  console.log(`ok  ${name}`);
}

async function main() {
  console.log(`${process.platform} ${process.arch}, Node.js ${process.version}`);
  assert(!(await runs()), `Something already runs on port ${PORT}. Pick another one with --port.`);
  await check('setup adds the hooks', async () => assert.equal((await run('node', ['scripts/setup.js', '--yes'])).code, 0));
  await check('a server that breaks off says why', async () => {
    const [told] = await event('SessionStart', { source: 'startup' }, { TINYFOLK_HOST: '203.0.113.1' }); // an address this computer does not have
    assert.match(told, /could not start: .*EADDRNOTAVAIL.*server\.log/);
  });
  await check('a port that another program uses is named', async () => {
    const other = http.createServer((_, res) => res.writeHead(404).end());
    const port = await new Promise((yes) => { other.listen(0, '127.0.0.1', () => yes(other.address().port)); });
    const [told] = await event('SessionStart', { source: 'startup' }, { TINYFOLK_PORT: String(port) });
    other.close();
    assert.match(told, new RegExp(`another program uses port ${port}`));
  });
  await check('without a server the other hooks end quietly', async () => assert.deepEqual(await event('UserPromptSubmit', { prompt: 'hello' }), []));
  await check('the first session starts the server and says where the page is', async () => {
    const [told] = await event('SessionStart', { source: 'startup' });
    assert.match(told, new RegExp(`http://localhost:${PORT}`));
    assert.equal((await runs()).startedBy, 'session');
  });
  await check('the page and its art are there', async () => {
    assert.match(await (await get('/')).text(), /<title>/);
    for (const file of ['/client/world.js', '/sprites/parts/index.json', '/models/furniture.json']) assert((await get(file)).ok, file);
  });
  await check('a prompt and a tool make a character that works', async () => {
    await event('UserPromptSubmit', { prompt: 'hello' });
    await event('PreToolUse', { tool_name: 'Edit', tool_use_id: 't1', tool_input: { file_path: path.join(ROOT, 'server.js') } });
    await until('the character', async () => (await (await get('/state')).json()).some((m) => m.id === 'install-test' && m.activity === 'editing' && m.target?.file === 'server.js'));
  });
  await check('a second session uses the server that runs', async () => {
    assert.deepEqual(await event('SessionStart', { source: 'startup', session_id: 'second' }), []);
    assert.deepEqual(await event('SessionEnd', { reason: 'other', session_id: 'second' }), []);
  });
  await check('an older server that a session started makes room for this version', async () => {
    await post('/shutdown');
    await until('it to stop', async () => !(await runs()));
    let asked = false; // versions before 3 say 'plugin'
    const old = http.createServer((req, res) => {
      if (req.url === '/shutdown') { asked = true; res.writeHead(204).end(); old.close(); old.closeAllConnections(); return; }
      res.end(JSON.stringify({ name: 'tinyfolk', version: '1.3.2', startedBy: 'plugin', root: ROOT }));
    });
    await new Promise((yes) => { old.listen(Number(PORT), '127.0.0.1', yes); });
    try { assert.match((await event('SessionStart', { source: 'startup' }))[0], /updated to/); } finally { old.close(); }
    assert(asked);
    assert.equal((await runs()).startedBy, 'session');
  });
  await check('the uninstall takes the hooks out and stops the server', async () => {
    assert.equal((await run('node', ['scripts/setup.js', '--uninstall'])).code, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')).hooks, {});
    await until('it to stop', async () => !(await runs()));
  });
}

main().then(() => console.log('All good.'), (e) => { console.error(`FAILED  ${e.message}`); try { console.error(fs.readFileSync(path.join(data, 'tmp', 'logs', 'server.log'), 'utf8')); } catch {} process.exitCode = 1; })
  .finally(async () => { if ((await runs())?.root === ROOT) await post('/shutdown'); await new Promise((r) => setTimeout(r, 400)); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
