// What the server writes down when something goes wrong.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ROOT, freePort, until } from './server.js';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-log-'));
const run = (args, env) => new Promise((yes) => {
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: 'ignore', env: { ...process.env, ...env } });
  child.on('exit', yes);
});
const read = (data) => fs.readFileSync(path.join(data, 'tmp', 'logs', 'server.log'), 'utf8');

test('a server that cannot start writes down why, with the time and the place', async () => {
  const data = folder();
  const code = await run(['server/server.js'], { TINYFOLK_TEST: '1', TINYFOLK_DATA: data, TINYFOLK_HOST: '203.0.113.1' }); // an address this computer does not have
  assert.equal(code, 1);
  assert.match(read(data), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d ERROR tinyfolk stopped by an error\nError: listen EADDRNOTAVAIL.*\n +at /m);
  fs.rmSync(data, { recursive: true });
});

test('the same error is written once, and a full file starts over', async () => {
  const data = folder(), use = `import { startLog, logFileIn } from './server/log.js'; startLog(logFileIn(process.env.WHERE));`;
  await run(['--input-type=module', '-e', `${use} for (let i = 0; i < 50; i++) console.error('again'); console.log('x'.repeat(1100000)); console.log('new');`], { WHERE: data });
  assert.match(read(data), /^[^\n]+ new\n$/);
  assert.equal(fs.readFileSync(path.join(data, 'tmp', 'logs', 'server.log.old'), 'utf8').match(/ERROR again/g).length, 1);
  fs.rmSync(data, { recursive: true });
});

test('a stop is written down, so it does not look like a crash', { skip: process.platform === 'win32' }, async () => { // Windows ends a program without telling it
  const data = folder(), child = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, TINYFOLK_TEST: '1', TINYFOLK_DATA: data, TINYFOLK_PORT: String(await freePort()) } });
  const ended = new Promise((yes) => child.on('exit', yes));
  assert(await until(async () => { try { return read(data).includes(' on http://localhost:'); } catch { return false; } }));
  child.kill('SIGINT');
  assert.equal(await ended, 0);
  assert.match(read(data), /tinyfolk stopped: Ctrl\+C\n$/);
  fs.rmSync(data, { recursive: true });
});

test('a name in a message cannot change the terminal', async () => {
  const data = folder(), use = `import { startLog, logFileIn } from './server/log.js'; startLog(logFileIn(process.env.WHERE));`;
  await run(['--input-type=module', '-e', `${use} console.error('theme \\u001b]52;c;x\\u0007 is broken');`], { WHERE: data });
  assert.match(read(data), /ERROR theme  ?\]52;c;x  ?is broken/);
  fs.rmSync(data, { recursive: true });
});
