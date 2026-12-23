// What every event from Claude Code does to a character.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startServer } from './server.js';

let server, count = 0;
before(async () => { server = await startServer(); });
after(() => server.stop());

// A new session that got its first prompt.
async function working() {
  const id = `session-${++count}`;
  await server.event(id, 'UserPromptSubmit', { prompt: 'hello' });
  return id;
}
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const file = (tool_name, file_path) => ({ tool_name, tool_input: { file_path } });

test('a new chat stays hidden until its first prompt', async () => {
  await server.event('new', 'SessionStart');
  assert.equal(await server.worker('new'), undefined);
  await server.event('new', 'UserPromptSubmit', { prompt: 'hello' });
  const { state, activity, role, project } = await server.worker('new');
  assert.deepEqual({ state, activity, role, project }, { state: 'working', activity: 'thinking', role: 'main', project: 'shop' });
});

for (const [what, event, activity, detail = null] of [
  ['Read', file('Read', '/work/shop/a.js'), 'reading'],
  ['Grep', { tool_name: 'Grep', tool_input: { pattern: 'TODO' } }, 'searching', 'TODO'],
  ['Write', file('Write', '/work/shop/a.js'), 'writing'],
  ['Edit', file('Edit', '/work/shop/a.js'), 'editing'],
  ['WebFetch', { tool_name: 'WebFetch', tool_input: { url: 'https://nodejs.org/en/docs?key=1' } }, 'web', 'nodejs.org'],
  ['TodoWrite', { tool_name: 'TodoWrite', tool_input: {} }, 'planning'],
  ['AskUserQuestion', { tool_name: 'AskUserQuestion', tool_input: {} }, 'asking'],
  ['Agent', { tool_name: 'Agent', tool_input: { description: '[Pip] look around' } }, 'delegating', 'Pip'],
  ['an unknown tool', { tool_name: 'mcp__shop__order', tool_input: {} }, 'tool'],
  ['a test command', bash('npm test'), 'testing', 'npm test'],
  ['a build', bash('npm run build'), 'building', 'npm run'],
  ['an install', bash('npm install left-pad'), 'installing', 'npm install'],
  ['git', bash('git status'), 'git', 'git status'],
  ['a command after cd', bash('cd /work/shop && git log'), 'git', 'git log'],
  ['another command', bash('node app.js'), 'running', 'node app.js'],
]) test(`${what} shows as ${activity}`, async () => {
  const id = await working();
  await server.event(id, 'PreToolUse', event);
  const m = await server.worker(id);
  assert.deepEqual([m.state, m.activity, m.detail], ['working', activity, detail]);
});

test('a file shows by its name, its folder in the project and its kind', async () => {
  const id = await working();
  await server.event(id, 'PreToolUse', file('Edit', '/work/shop/src/cart.test.js'));
  assert.deepEqual((await server.worker(id)).target, { file: 'cart.test.js', ext: 'js', dir: 'src', kind: 'test' });
});

for (const [what, name, more, state, turn] of [
  ['a finished turn', 'Stop', {}, 'sleepy', 'done'],
  ['a turn that broke off', 'StopFailure', {}, 'sleepy', 'failed'],
  ['Esc', 'Interrupt', {}, 'sleepy', 'stopped'],
  ['a question for permission', 'PermissionRequest', bash('npm test'), 'alert'],
  ['a permission notice', 'Notification', { notification_type: 'permission_prompt' }, 'alert'],
  ['an idle notice', 'Notification', { notification_type: 'idle_prompt' }, 'sleepy'],
  ['another notice', 'Notification', { notification_type: 'auth_success' }, 'working'],
  ['tidying up the memory', 'PreCompact', {}, 'working'],
]) test(`${what} makes someone ${state}${turn ? ` (${turn})` : ''}`, async () => {
  const id = await working();
  await server.event(id, name, more);
  const m = await server.worker(id);
  assert.deepEqual([m.state, m.turn?.result], [state, turn]);
});

test('a tool that worked and one that failed are told apart', async () => {
  const id = await working();
  await server.event(id, 'PostToolUse', bash('npm test'));
  assert.equal((await server.worker(id)).outcome.ok, true);
  await server.event(id, 'PostToolUseFailure', bash('npm test'));
  assert.equal((await server.worker(id)).outcome.ok, false);
});

test('a helper gets its [Name], belongs to its session and ends', async () => {
  const id = await working(), helper = { agent_id: `${id}-helper`, agent_type: 'Explore' };
  await server.event(id, 'PreToolUse', { tool_name: 'Agent', tool_use_id: 'call', tool_input: { description: '[Pip] look around', subagent_type: 'Explore' } });
  await server.event(id, 'SubagentStart', helper);
  const { name, parent, role, state } = await server.worker(helper.agent_id);
  assert.deepEqual({ name, parent, role, state }, { name: 'Pip', parent: id, role: 'sub', state: 'working' });
  await server.event(id, 'Stop');
  assert.equal((await server.worker(id)).turn, null, 'a session that waits for a helper is not done');
  await server.event(id, 'SubagentStop', helper);
  assert.equal((await server.worker(helper.agent_id)).state, 'done');
});

test('a session that ends leaves', async () => {
  const id = await working();
  await server.event(id, 'SessionEnd');
  const m = await server.worker(id);
  assert(!m || m.state === 'done');
});
