#!/usr/bin/env node
// Checks on this computer what happens after installing the plugin: Node.js missing or old, the first start, the page, events and
// a new version taking over. Claude Code itself is played by a small stand-in, so it needs no login. Runs on Windows, macOS and Linux.
// Usage: node scripts/test-install.js [--port 5980]
import { execFile } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from '../hooks/plugin.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = process.argv.indexOf('--port'), PORT = String(at < 0 ? 5980 : process.argv[at + 1]);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-install-'));
const get = (route) => fetch(`http://127.0.0.1:${PORT}${route}`);
const until = async (what, test) => { for (let i = 0; i < 60; i++) { if (await test().catch(() => false)) return; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`Waited too long for ${what}.`); };

// What the plugin gets from Claude Code. node: what runs when it asks for Node.js, or null when there is none.
function claude({ node = process.execPath, version = null, extra = {} } = {}) {
  const hooks = {}, toasts = [], lines = []; // lines: what is pinned under the prompt, undefined when it is taken away
  const run = (argv, { env = {}, stdin = '' } = {}) => new Promise((yes, no) => {
    if (argv[0] !== 'node' || !node) { no(new Error('not found')); return; }
    if (argv[1] === '--version' && version) { yes({ exitCode: 0, stdout: `${version}\n` }); return; }
    const child = execFile(node, argv.slice(1), { env: { ...process.env, TINYFOLK_TEST: '1', TINYFOLK_PORT: PORT, ...env } }, (err, stdout, stderr) => yes({ exitCode: err ? 1 : 0, stdout, stderr }));
    child.stdin.on('error', () => {}); // a hook that is done before it has read its input closes the pipe: that is fine
    child.stdin.end(stdin);
  });
  const $ = {
    plugin: { name: 'tinyfolk', root: ROOT },
    env: { get: async () => PORT },
    http: { fetch: (url, init) => fetch(url, init) },
    process: { run, hookEnv: async () => ({ CLAUDE_PLUGIN_DATA: data, CLAUDE_CODE_SESSION_ATTENDED: '0', ...extra }) },
    session: { id: async () => 'install-test', cwd: async () => ROOT, info: async () => ({ transcriptPath: '' }) },
    ui: { toast: (text) => toasts.push(text), status: (text) => lines.push(text) },
  };
  register((name, hook) => { hooks[name] = hook; });
  const raise = async (name, e) => { const passed = await hooks[name]($, e, async (x) => x); assert.equal(passed, e, `${name} has to pass on unchanged`); };
  const event = (name, more) => raise(`classic.${name}`, { hook_event_name: name, session_id: 'install-test', cwd: ROOT, ...more });
  return { toasts, lines, event, tool: (e) => raise('tool.call', e) };
}

async function check(name, work) {
  await work();
  console.log(`ok  ${name}`);
}

async function main() {
  console.log(`${process.platform} ${process.arch}, Node.js ${process.version}`);
  assert(!(await get('/version').then(() => true, () => false)), `Something already runs on port ${PORT}. Pick another one with --port.`);
  await check('the plugin and the server have the same version, or an update would keep the old server', () => {
    const [a, b] = ['package.json', '.claude-plugin/plugin.json'].map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).version);
    assert.equal(a, b);
  });
  await check('without Node.js there is one clear message', async () => {
    const c = claude({ node: null });
    await c.event('SessionStart', { source: 'startup' });
    await until('the message', async () => c.toasts.length);
    assert.match(c.toasts[0], /needs Node\.js.*nodejs\.org/);
    assert.deepEqual(c.lines, c.toasts, 'it stays under the prompt');
    await c.event('UserPromptSubmit', { prompt: 'hello' });
    assert.equal(c.toasts.length, 1, 'it is told once');
  });
  await check('an old Node.js is named', async () => {
    const c = claude({ version: 'v18.1.0' });
    await c.event('SessionStart', { source: 'startup' });
    await until('the message', async () => c.toasts.length);
    assert.match(c.toasts[0], /24 or newer.*v18\.1\.0/);
  });
  await check('a server that breaks off says why', async () => {
    const c = claude({ extra: { TINYFOLK_HOST: '203.0.113.1' } }); // an address this computer does not have
    await c.event('SessionStart', { source: 'startup' });
    await until('the message', async () => c.toasts.length);
    assert.match(c.toasts[0], /could not start: .*EADDRNOTAVAIL.*server\.log/);
    assert.deepEqual(c.lines, c.toasts);
  });
  await check('a port that another program uses is named', async () => {
    const other = http.createServer((_, res) => res.writeHead(404).end());
    const port = await new Promise((yes) => { other.listen(0, '127.0.0.1', () => yes(other.address().port)); });
    const c = claude({ extra: { TINYFOLK_PORT: String(port) } });
    await c.event('SessionStart', { source: 'startup' });
    await until('the message', async () => c.toasts.length);
    assert.match(c.toasts[0], new RegExp(`another program uses port ${port}`));
    other.close();
  });
  const c = claude();
  await check('the first session starts the server and says where the page is', async () => {
    await c.event('SessionStart', { source: 'startup' });
    await until('the server', async () => (await get('/version')).ok);
    await until('the message', async () => c.toasts.length);
    assert.match(c.toasts[0], new RegExp(`http://localhost:${PORT}`));
    assert.deepEqual(c.lines, [undefined], 'the trouble from before is taken away');
  });
  await check('the page and its art are there', async () => {
    assert.match(await (await get('/')).text(), /<title>/);
    for (const file of ['/client/world.js', '/sprites/parts/index.json', '/models/furniture.json']) assert((await get(file)).ok, file);
  });
  await check('without Node.js a server that already runs, such as in Docker, is enough', async () => {
    const c = claude({ node: null });
    await c.event('SessionStart', { source: 'startup' });
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(c.toasts, []);
  });
  await check('a prompt and a tool make a character that works', async () => {
    await c.event('UserPromptSubmit', { prompt: 'hello' });
    await c.tool({ tool: 'Edit', tool_use_id: 't1', file_path: path.join(ROOT, 'server.js') });
    await until('the character', async () => (await (await get('/state')).json()).some((m) => m.id === 'install-test' && m.activity === 'editing' && m.target?.file === 'server.js'));
  });
  await check('a server that stopped halfway comes back with the next event', async () => {
    const later = Date.now;
    await stop();
    await until('it to stop', async () => !(await get('/version').then(() => true, () => false)));
    try { Date.now = () => later() + 61000; await c.event('UserPromptSubmit', { prompt: 'still there?' }); await until('the server', async () => (await get('/state').then((r) => r.json())).some((m) => m.id === 'install-test')); } finally { Date.now = later; }
    assert.equal(c.toasts.length, 1);
  });
  await check('a second session uses the server that runs', async () => {
    const second = claude();
    await second.event('SessionStart', { source: 'startup' });
    await second.event('SessionEnd', { reason: 'other' });
    assert.deepEqual(second.toasts, []);
  });
}

const stop = () => new Promise((done) => { const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/shutdown' }, (res) => { res.resume(); res.on('end', done); }); req.on('error', done); req.end(); });
main().then(() => console.log('All good.'), (e) => { console.error(`FAILED  ${e.message}`); try { console.error(fs.readFileSync(path.join(data, 'server.log'), 'utf8')); } catch {} process.exitCode = 1; })
  .finally(async () => { await stop(); await new Promise((r) => setTimeout(r, 400)); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
