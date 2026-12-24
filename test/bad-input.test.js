// Broken input must never stop the server, and what worked before keeps working.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { sleep, startServer, until } from './server.js';

let server;
before(async () => { server = await startServer(); });
after(() => server.stop());

const save = (id, text) => { fs.mkdirSync(path.join(server.themes, id), { recursive: true }); fs.writeFileSync(path.join(server.themes, id, 'theme.json'), text); };
const named = async (name) => (await server.get('/themes')).themes.find((t) => t.name === name);

const start = { hook_event_name: 'PreToolUse', session_id: 'bad' };
for (const [what, body] of [
  ['nothing', ''], ['half a message', '{"hook_event_name":'], ['null', 'null'], ['a list', '[]'], ['a number', '7'],
  ['an event without a name', { session_id: 'bad' }], ['a name that is a number', { ...start, hook_event_name: 5 }], ['a session that is an object', { ...start, session_id: {} }],
  ['an event nobody knows', { ...start, hook_event_name: 'Nonsense' }], ['a tool without input', { ...start, tool_name: 'Bash' }], ['input that is text', { ...start, tool_name: 'Bash', tool_input: 'x' }],
  ['fields of the wrong kind', { ...start, cwd: 5, tool_name: {}, tool_input: { command: 5, file_path: [], url: {}, description: 5 }, transcript_path: 5, agent_id: 5 }],
  ['a web address that is none', { ...start, tool_name: 'WebFetch', tool_input: { url: 'not an address' } }],
  ['a helper nobody started', { hook_event_name: 'SubagentStop', session_id: 'bad', agent_id: 'nobody', agent_type: 'x' }],
]) test(`survives ${what}`, async () => {
  await server.post('/event', body);
  const id = `after ${what}`;
  await server.event(id, 'UserPromptSubmit', { prompt: 'hello' });
  assert.equal((await server.worker(id))?.state, 'working');
});

test('refuses broken settings and unknown themes', async () => {
  const before = await server.get('/settings');
  for (const body of ['', '{', 'null', '[]']) assert.equal((await server.post('/settings', body)).status, 400);
  for (const body of ['', '{', 'null', { id: 'nope' }, { id: '__proto__' }]) assert.equal((await server.post('/theme', body)).status, 400);
  await server.post('/settings', { layout: 5, projects: 'x', order: {}, haiku: { on: 'yes', dailyLimit: -1 } });
  assert.deepEqual(await server.get('/settings'), before);
});

test('survives nonsense over the live connection', async () => {
  const page = await server.listen(server.at);
  for (const bytes of [[0x81], [0x81, 0xff, 1, 2], [0, 0, 0, 0, 0, 0, 0], [0x81, 0x85, 1, 2, 3, 4, 5]]) { page.send(Buffer.from(bytes)); await sleep(20); }
  page.close();
  assert(await server.alive());
});

test('a theme that was retired hands over to the one that took its place, and still works to build on', async () => {
  const names = (await server.get('/themes')).themes.map((t) => t.id);
  assert(!names.includes('islands') && names.includes('deepsea'));
  assert.equal((await server.post('/theme', { id: 'islands' })).status, 204);
  assert.equal((await server.get('/themes')).current, 'deepsea');
  await server.post('/settings', { projects: { '/work/shop': { theme: 'islands' } } });
  assert.equal((await server.get('/settings')).projects['/work/shop'].theme, 'deepsea');
  save('atoll', JSON.stringify({ name: 'Atoll', extends: 'islands' }));
  assert(await until(() => named('Atoll')), 'a theme that extends it is gone');
  await server.post('/theme', { id: 'atoll' });
  assert.equal((await server.get('/themes')).current, 'atoll');
  await server.post('/theme', { id: 'fantasy' });
});

test('a theme that is saved half keeps its last good version', async () => {
  save('mine', JSON.stringify({ name: 'Mine', extends: 'fantasy' }));
  assert(await until(() => named('Mine')), 'a good theme loads while the server runs');
  save('mine', '{ "name": "Mi');
  save('other', JSON.stringify({ name: 'Other', extends: 'fantasy' }));
  assert(await until(() => named('Other')));
  assert(await named('Mine'), 'the last good version is gone');
});

for (const [what, theme] of [['is a list', []], ['is only text', 'x'], ['has fields of the wrong kind', { name: 5, names: 'x', colors: 5, activities: [], world: 'x', classes: 5 }], ['extends itself', { name: 'Loop', extends: 'loop' }]]) {
  test(`survives a theme that ${what}`, async () => {
    save('loop', JSON.stringify(theme));
    await sleep(500);
    assert(await named('Fantasy'), 'the other themes are gone');
    await server.post('/theme', { id: 'loop' });
    assert(await server.alive());
  });
}
