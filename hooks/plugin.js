// The plugin's part inside Claude Code: starts the server when a session starts and sends it every event.
// Claude Code runs this file itself, without Node.js, so it can also say so when Node.js is missing. Only what it offers on $
// works here: no imports from Node, no process, no fs. Nothing here may slow Claude down: events are sent on the side, in order.
// scripts/setup.js installs start.js and send.js as normal hooks instead, for people who run a copy of the repo.
const OLDEST_NODE = 20;
// After 'node' itself: where its installer and Homebrew put it. Apps on a Mac do not always see what a terminal sees.
const NODE_PLACES = ['node', '/usr/local/bin/node', '/opt/homebrew/bin/node', 'C:\\Program Files\\nodejs\\node.exe'];
const GET_NODE = 'Install it from https://nodejs.org, then restart Claude.';
const RESTART_MS = 60000; // a server that stopped halfway a session is started again, at most this often
let lastStart = 0;
let last = Promise.resolve(); // the event sent last: the next one waits for it, so they arrive in order

export function register(on) {
  on('classic.SessionStart', ($, e, next) => {
    inOrder(() => start($, e));
    return next(e);
  });
  // Claude Code reads these names from the file, so each one is written out.
  on('classic.UserPromptSubmit', pass);
  on('classic.PostToolUse', pass);
  on('classic.PostToolUseFailure', pass);
  on('classic.PermissionRequest', pass);
  on('classic.PermissionDenied', pass);
  on('classic.Notification', pass);
  on('classic.Stop', pass);
  on('classic.StopFailure', pass);
  on('classic.Interrupt', pass);
  on('classic.SubagentStart', pass);
  on('classic.SubagentStop', pass);
  on('classic.PreCompact', pass);
  on('classic.SessionEnd', async ($, e, next) => {
    await inOrder(() => send($, e)); // nothing runs after it
    return next(e);
  });
  // The one event that comes in another shape here: the tool's input lies next to its name.
  on('tool.call', async ($, e, next) => {
    const { tool, tool_use_id, consent, agentId, ...input } = e;
    inOrder(async () => send($, { ...(await session($)), hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id, agent_id: agentId }));
    return next(e);
  });
}

function pass($, e, next) {
  inOrder(() => send($, e));
  return next(e);
}

function inOrder(work) {
  last = last.then(work).catch(() => {}); // Tinyfolk being off is never Claude's problem
  return last;
}

const port = async ($) => (await $.env.get('TINYFOLK_PORT')) || 4747;

async function send($, event) {
  try { await post($, event); } catch {
    if (event.hook_event_name === 'SessionEnd' || Date.now() - lastStart < RESTART_MS) return;
    await start($, event, () => {}); // looks first: a server that is only slow is left alone
  }
}

async function post($, event) {
  await $.http.fetch(`http://127.0.0.1:${await port($)}/event`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event), timeoutMs: 1000 });
}

async function session($) {
  const [id, cwd, info] = await Promise.all([$.session.id(), $.session.cwd(), $.session.info()]);
  return { session_id: id, cwd, transcript_path: info.transcriptPath };
}

// start.js makes sure the server runs and passes this event on to it. It prints what there is to tell, if anything.
async function start($, event, say = (text, options) => $.ui.toast(text, options)) {
  lastStart = Date.now();
  const { node, problem } = await findNode($);
  if (problem && await post($, event).then(() => true, () => false)) return; // someone else started the server, such as Docker
  if (problem) { say(`${problem} ${GET_NODE}`, { timeoutMs: 30000 }); return; }
  const { stdout } = await $.process.run([node, `${$.plugin.root}/hooks/start.js`], { env: await $.process.hookEnv(), stdin: JSON.stringify(event), timeoutMs: 8000 });
  const text = stdout.trim() && JSON.parse(stdout).systemMessage;
  if (text) say(text, { timeoutMs: 10000 });
}

async function findNode($) {
  let old = null;
  for (const node of NODE_PLACES) {
    const found = await $.process.run([node, '--version'], { timeoutMs: 5000 }).then((r) => r.stdout.trim(), () => '');
    const [, major] = /^v(\d+)\./.exec(found) || [];
    if (Number(major) >= OLDEST_NODE) return { node };
    if (major) old ||= found;
  }
  return { problem: old ? `Tinyfolk needs Node.js ${OLDEST_NODE} or newer, and this computer has ${old}.` : 'Tinyfolk needs Node.js, and this computer does not have it yet.' };
}
