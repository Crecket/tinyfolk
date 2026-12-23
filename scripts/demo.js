#!/usr/bin/env node
// Sends fake hook events for a crowd of workers, to test how a scene copes with many agents and subagents.
// Usage: node scripts/demo.js [workers] [--port 4802] [--mains N] [--seed N] [--project NAME] [--live SECONDS] [--only TOOL] [--end]
//   workers  how many workers in all, main agents included (default 20)
//   --port   server port (default TINYFOLK_PORT, then 4747, the same as the hooks)
//   --mains  how many main agents; the rest are their subagents (default about one per 8 workers)
//   --seed   same seed, same crowd (default 1)
//   --project  folder name of the fake project (default project); runs with different names make different projects
//   --live   keep changing what workers do, every second, for this many seconds
//   --only   only this tool, such as Read, to crowd one room
//   --end    end every demo session instead, which removes the demo workers
// Events go straight to /event, as hooks/send.js would send them. Ids start with "demo-", so they never mix with real sessions.

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const total = Math.max(1, Number(args.find((a, i) => /^\d+$/.test(a) && !args[i - 1]?.startsWith('--'))) || 20);
const port = Number(flag('port', process.env.TINYFOLK_PORT || 4747));
const mainCount = Math.min(total, Math.max(1, Number(flag('mains', 0)) || Math.round(total / 8)));
const live = Number(flag('live', 0));
const url = `http://127.0.0.1:${port}/event`;
const project = String(flag('project', 'project')).replace(/[^\w.-]/g, '') || 'project';
const cwd = `/home/demo/${project}`;
const prefix = project === 'project' ? 'demo' : `demo-${project}`; // so runs for several projects never share ids

// Small seeded random generator (mulberry32), so a seed always gives the same crowd.
let seed = Number(flag('seed', 1)) >>> 0;
function rand() {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(rand() * list.length)];
function weighted(list) {
  let r = rand() * list.reduce((n, x) => n + x.weight, 0);
  return list.find((x) => (r -= x.weight) < 0) || list[0];
}

// Tool calls a worker might make, weighted roughly like a real session: lots of reading and searching.
const files = ['src/server.js', 'src/app.ts', 'test/app.test.js', 'README.md', 'package.json', 'styles/main.css', 'index.html', 'data/users.json', 'docs/logo.png'];
const tools = [
  { weight: 25, make: () => ({ tool_name: 'Read', tool_input: { file_path: `${cwd}/${pick(files)}` } }) },
  { weight: 12, make: () => ({ tool_name: 'Grep', tool_input: { pattern: pick(['TODO', 'handle(', 'export default']) } }) },
  { weight: 4, make: () => ({ tool_name: 'Glob', tool_input: { pattern: '**/*.js' } }) },
  { weight: 10, make: () => ({ tool_name: 'Edit', tool_input: { file_path: `${cwd}/${pick(files)}` } }) },
  { weight: 4, make: () => ({ tool_name: 'Write', tool_input: { file_path: `${cwd}/${pick(files)}` } }) },
  { weight: 8, make: () => ({ tool_name: 'Bash', tool_input: { command: pick(['node server.js', 'ls src', 'curl -s localhost']) } }) },
  { weight: 7, make: () => ({ tool_name: 'Bash', tool_input: { command: pick(['npm test', 'npx vitest run']) } }) },
  { weight: 3, make: () => ({ tool_name: 'Bash', tool_input: { command: 'npm run build' } }) },
  { weight: 2, make: () => ({ tool_name: 'Bash', tool_input: { command: 'npm install' } }) },
  { weight: 3, make: () => ({ tool_name: 'Bash', tool_input: { command: 'git status' } }) },
  { weight: 4, make: () => ({ tool_name: 'WebFetch', tool_input: { url: pick(['https://nodejs.org/api', 'https://developer.mozilla.org/']) } }) },
  { weight: 2, make: () => ({ tool_name: 'mcp__docs__search', tool_input: {} }) },
  { weight: 3, make: () => ({ tool_name: 'TodoWrite', tool_input: {} }) },
  { weight: 1, make: () => ({ tool_name: 'AskUserQuestion', tool_input: {} }) },
];
const only = flag('only', '');
if (only) tools.splice(0, tools.length, ...tools.filter((t) => t.make().tool_name === only));
if (!tools.length) { console.error(`no demo tool called ${only}`); process.exit(1); }
const types = ['Explore', 'Explore', 'general-purpose', 'general-purpose', 'Plan', 'code-reviewer'];

// Workers: mains first, then subagents spread over the mains.
const mains = Array.from({ length: mainCount }, (_, i) => ({ id: `${prefix}-main-${i + 1}`, main: true }));
const subs = Array.from({ length: total - mainCount }, (_, i) => ({ id: `${prefix}-agent-${i + 1}`, parent: mains[i % mainCount].id, type: pick(types) }));

async function send(e) {
  const event = { cwd, ...e };
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event) });
  } catch (err) {
    console.error(`could not reach ${url}: ${err.cause?.code || err.message}`);
    process.exit(1);
  }
}

// The fields that say who fired an event: a main agent is its session; a subagent has agent_id inside its parent's session.
const who = (w) => (w.main ? { session_id: w.id } : { session_id: w.parent, agent_id: w.id, agent_type: w.type });

// One step for a worker: mostly a tool call, sometimes resting, needing the user, or finishing.
async function act(w) {
  const r = rand();
  if (r < 0.1) {
    if (w.main) await send({ ...who(w), hook_event_name: 'Stop' });
    else await send({ ...who(w), hook_event_name: 'Notification', message: 'Claude is waiting for your input' });
  } else if (r < 0.18) {
    await send({ ...who(w), hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'rm -rf build' } });
  } else if (r < 0.2 && !w.main && !live) {
    await send({ ...who(w), hook_event_name: 'SubagentStop' }); // done: waves, then leaves after a few seconds
  } else {
    await send({ ...who(w), hook_event_name: 'PreToolUse', ...weighted(tools).make() });
  }
}

async function main() {
  if (args.includes('--end')) {
    for (const m of mains) await send({ session_id: m.id, hook_event_name: 'SessionEnd' });
    console.log(`ended ${mains.length} demo sessions on port ${port}`);
    return;
  }
  for (const m of mains) {
    await send({ session_id: m.id, hook_event_name: 'SessionStart' });
    await send({ session_id: m.id, hook_event_name: 'UserPromptSubmit' });
  }
  for (const s of subs) await send({ ...who(s), hook_event_name: 'SubagentStart' });
  for (const w of [...mains, ...subs]) await act(w);
  console.log(`sent ${mains.length} main agents and ${subs.length} subagents to port ${port}`);
  const everyone = [...mains, ...subs];
  for (let t = 0; t < live; t++) {
    await new Promise((r) => setTimeout(r, 1000));
    for (let i = 0; i < Math.max(1, Math.round(everyone.length / 5)); i++) await act(pick(everyone));
  }
}

main();
