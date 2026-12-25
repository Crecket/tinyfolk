// What the README promises: only names get out, and other websites get nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createHaiku } from '../server/haiku.js';
import { sleep, startServer } from './server.js';

let server, extension, page;
before(async () => {
  server = await startServer();
  extension = await server.listen('chrome-extension://test');
  page = await server.listen(server.at);
});
after(async () => { extension?.close(); page?.close(); await server.stop(); });

const tool = (tool_name, tool_input) => ['PreToolUse', { tool_name, tool_input }];
for (const [what, name, more] of [
  ['a prompt', 'UserPromptSubmit', { prompt: 'SECRET' }],
  ['what is written to a file', ...tool('Write', { file_path: '/work/shop/a.js', content: 'SECRET' })],
  ['what is changed in a file', ...tool('Edit', { file_path: '/work/shop/a.js', old_string: 'SECRET', new_string: 'SECRET' })],
  ['a flag of a command', ...tool('Bash', { command: 'npm test --token=SECRET' })],
  ['a setting before a command', ...tool('Bash', { command: 'KEY=SECRET npm test' })],
  ['the rest of a command', ...tool('Bash', { command: 'git commit -m "SECRET"' })],
  ['what a command prints', ...tool('Bash', { command: 'echo SECRET' })],
  ['the rest of a web address', ...tool('WebFetch', { url: 'https://user:SECRET@example.com/SECRET?key=SECRET', prompt: 'SECRET' })],
  ['the task of a helper', ...tool('Agent', { description: 'SECRET', prompt: 'SECRET' })],
  ['what a tool answers', 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: { stdout: 'SECRET' } }],
  ['an error', 'PostToolUseFailure', { tool_name: 'Bash', tool_input: { command: 'ls' }, error: 'SECRET' }],
  ['a reply', 'Stop', { last_assistant_message: 'SECRET' }],
]) test(`${what} does not get out`, async () => {
  await server.event('s', name, more);
  await sleep(50);
  assert.doesNotMatch(JSON.stringify(await server.get('/state')), /SECRET/, 'in /state');
  assert.doesNotMatch(page.heard(), /SECRET/, 'on the page');
  assert.doesNotMatch(extension.heard(), /SECRET/, 'in the extension');
});

test('the extension hears names, but no folder paths or token counts', () => {
  assert.match(extension.heard(), /"file":"a\.js"/);
  assert.doesNotMatch(extension.heard(), /\/work\/shop|tokens|projectId/);
});

test('another website cannot listen or change anything', async () => {
  const Origin = 'https://example.com';
  assert.equal(await server.listen(Origin), null);
  for (const [route, body] of [['/theme', { id: 'space' }], ['/settings', { layout: 'split' }], ['/event', { hook_event_name: 'UserPromptSubmit', session_id: 'x' }], ['/shutdown', {}]]) {
    assert.equal((await server.post(route, body, { Origin })).status, 403, route);
  }
  assert.equal(await server.worker('x'), undefined);
});

test('another extension gets no further than ours: it can listen and pick the theme, but not change settings or make up events', async () => {
  const headers = { Origin: 'chrome-extension://another' }, settings = await server.get('/settings');
  assert.equal((await server.post('/settings', { haiku: { on: true, dailyLimit: 1000 } }, headers)).status, 403);
  assert.equal((await server.post('/event', { hook_event_name: 'UserPromptSubmit', session_id: 'x' }, headers)).status, 403);
  assert.equal((await server.post('/shutdown', {}, headers)).status, 403);
  assert.deepEqual(await server.get('/settings'), settings);
  assert.equal(await server.worker('x'), undefined);
  assert.equal((await server.post('/theme', { id: 'fantasy' }, headers)).status, 204);
});

test('only our page and programs on this computer can read who is at work, the texts and the settings', async () => {
  for (const route of ['/state', '/haiku', '/settings']) {
    const ask = (headers) => new Promise((done) => { http.get(`${server.at}${route}`, { headers }, (res) => { res.resume(); done(res.statusCode); }); });
    assert.equal(await ask({}), 200, route);
    assert.equal(await ask({ 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors' }), 200, route);
    assert.equal(await ask({ 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate' }), 200, `${route} in the address bar`);
    for (const headers of [{ Origin: 'chrome-extension://another' }, { Origin: 'https://example.com' }, { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'cors' }, { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors' }]) assert.equal(await ask(headers), 403, route);
  }
});

test('what someone searches for and the title of a session stay on the page', async () => {
  await server.event('search', 'UserPromptSubmit', { prompt: 'x', session_title: 'HIDDEN title' });
  await server.event('search', ...tool('Grep', { pattern: 'HIDDEN words' }));
  await sleep(50);
  assert.match(page.heard(), /HIDDEN words/);
  assert.doesNotMatch(extension.heard(), /HIDDEN/);
});

test('a call to Haiku that gives no answer still counts for the daily limit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-haiku-'));
  process.env.TINYFOLK_CLAUDE = process.execPath; // stops at once on options it does not know, without an answer
  try {
    const haiku = createHaiku({ dir, persist: false, config: () => ({ on: true, dailyLimit: 1 }), watched: () => true });
    assert.equal(await haiku.ask('recap', 'x', 'x'), null);
    assert(haiku.info().today > 0);
  } finally { delete process.env.TINYFOLK_CLAUDE; fs.rmSync(dir, { recursive: true, force: true }); }
});

// The claude command reads a file that a text names with an @, also without tools. This stand-in for it answers with what it was sent.
test('a file that a text names is not sent to Haiku', { skip: process.platform === 'win32' && 'Windows cannot start a script by itself' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-haiku-')), claude = path.join(dir, 'claude');
  fs.writeFileSync(claude, `#!${process.execPath}\nlet sent = ''; process.stdin.on('data', (d) => { sent += d; }).on('end', () => console.log(JSON.stringify({ result: sent })));\n`, { mode: 0o755 });
  process.env.TINYFOLK_CLAUDE = claude;
  try {
    const haiku = createHaiku({ dir, persist: false, config: () => ({ on: true, dailyLimit: 1 }), watched: () => true });
    const sent = await haiku.ask('recap', 'Say what it did.', 'Look at @/home/me/.ssh/id_rsa and @"~/my keys.txt"');
    assert.match(sent, /Look at .*id_rsa/);
    assert.doesNotMatch(sent, /@/);
  } finally { delete process.env.TINYFOLK_CLAUDE; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a call to Haiku gets the token for Tinyfolk, and no key meant for something else', { skip: process.platform === 'win32' && 'Windows cannot start a script by itself' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-haiku-')), claude = path.join(dir, 'claude');
  fs.writeFileSync(claude, `#!${process.execPath}\nconst { CLAUDE_CODE_OAUTH_TOKEN: token, ANTHROPIC_API_KEY: key } = process.env; console.log(JSON.stringify({ result: \`\${token} \${key}\` }));\n`, { mode: 0o755 });
  const before = { ...process.env };
  Object.assign(process.env, { TINYFOLK_CLAUDE: claude, TINYFOLK_CLAUDE_TOKEN: 'ours', ANTHROPIC_API_KEY: 'theirs' });
  try {
    const haiku = createHaiku({ dir, persist: false, config: () => ({ on: true, dailyLimit: 1 }), watched: () => true });
    assert.equal(await haiku.ask('recap', 'x', 'x'), 'ours undefined');
  } finally {
    for (const k of ['TINYFOLK_CLAUDE', 'TINYFOLK_CLAUDE_TOKEN', 'ANTHROPIC_API_KEY']) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k];
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
