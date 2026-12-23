// The hooks in WSL: they find a Tinyfolk on Windows, or start one of their own. A small program stands in for Windows' curl.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { windowsPath, forWindows } from '../hooks/windows.js';
import { ROOT, freePort, until } from './server.js';

const skip = process.platform === 'win32' && 'only for Linux';

function hook(name, event, env) {
  return new Promise((yes) => {
    const child = spawn(process.execPath, [`hooks/${name}.js`], { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, CLAUDE_PLUGIN_DATA: '', ...env } });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.on('close', (code) => yes({ code, out }));
    child.stdin.end(JSON.stringify(event));
  });
}

// answer: what Windows says; without it nothing runs there.
async function windows(answer) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-wsl-')), curl = path.join(folder, 'curl.cjs'), heard = path.join(folder, 'heard');
  fs.writeFileSync(curl, `#!${process.execPath}
const fs = require('fs'), text = fs.readFileSync(0, 'utf8');
if (text) fs.appendFileSync(${JSON.stringify(heard)}, text + '\\n');
process.stdout.write(${JSON.stringify(answer ? `${answer}\n200` : '\n000')});`, { mode: 0o755 });
  const port = await freePort();
  return { port, folder, heard: () => (fs.existsSync(heard) ? fs.readFileSync(heard, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []), env: { WSL_DISTRO_NAME: 'Ubuntu', TINYFOLK_WINDOWS_CURL: curl, TINYFOLK_PORT: String(port) } };
}

test('paths are written the way Windows knows them', () => {
  assert.equal(windowsPath('/home/me/shop', 'Ubuntu'), '\\\\wsl.localhost\\Ubuntu\\home\\me\\shop');
  assert.equal(windowsPath('/mnt/d/games/a.txt', 'Ubuntu'), 'D:\\games\\a.txt');
  assert.equal(windowsPath('/mnt/d', 'Ubuntu'), 'D:\\');
  assert.equal(windowsPath('src/a.js', 'Ubuntu'), 'src/a.js');
  assert.equal(forWindows('no json'), 'no json');
});

test('events go to Windows when nothing listens in WSL', { skip }, async () => {
  const w = await windows('{"name":"tinyfolk"}'), event = { hook_event_name: 'UserPromptSubmit', session_id: 's', cwd: '/home/me/shop' };
  assert.equal((await hook('start', { ...event, hook_event_name: 'SessionStart' }, w.env)).code, 0);
  assert.equal((await hook('send', event, w.env)).code, 0);
  assert.deepEqual(w.heard().map((e) => [e.hook_event_name, e.cwd]), ['SessionStart', 'UserPromptSubmit'].map((name) => [name, '\\\\wsl.localhost\\Ubuntu\\home\\me\\shop']));
  fs.rmSync(w.folder, { recursive: true });
});

test('a session starts the server when there is none on either side, and one started by hand takes over', { skip }, async () => {
  const w = await windows(), at = `http://127.0.0.1:${w.port}`, env = { ...w.env, TINYFOLK_TEST: '1', TINYFOLK_DATA: w.folder };
  const version = () => fetch(`${at}/version`).then((r) => r.json(), () => null);
  const { out } = await hook('start', { hook_event_name: 'SessionStart', session_id: 's', cwd: '/home/me/shop' }, env);
  assert.match(JSON.parse(out).systemMessage, /Tinyfolk is running/);
  assert.equal((await version()).startedBy, 'plugin');
  await hook('send', { hook_event_name: 'UserPromptSubmit', session_id: 's', cwd: '/home/me/shop' }, env);
  assert.equal((await fetch(`${at}/state`).then((r) => r.json()))[0].project, 'shop');
  const child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, ...env } });
  try { assert.ok(await until(async () => (await version())?.startedBy === 'manual')); } finally {
    child.kill();
    await fetch(`${at}/shutdown`, { method: 'POST' }).catch(() => {}); // whichever still runs
  }
  fs.rmSync(w.folder, { recursive: true, force: true });
});
