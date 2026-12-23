// What the README promises: only names get out, and other websites get nothing.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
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
