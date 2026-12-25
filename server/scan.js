// Looks at the running sessions now and then, to fill the gaps hooks leave, such as after a server restart. Lets go of whoever went quiet.
import { discover } from './discover.js';
import { projectInfo, nameFor, tagName } from './names.js';
import { describe, IDLE } from './describe.js';
import { folk, gone, hooked, ended, ensure, set, endsWork, forget, update, retire } from './folk.js';
import { transcripts } from './usage.js';
import { nameByTask } from './texts.js';

let scannedLive = new Set(); // session and subagent ids the last scan saw running; they never time out
let scannedBusy = new Set(); // those of them that were at work; they do not doze off during a long tool call

// Folk that go quiet doze off, then leave.
const DONE_MAX_MS = 30e3;
setInterval(() => {
  const now = Date.now();
  for (const m of folk.values()) {
    const quiet = now - m.last;
    // Finished folk normally leave after their wave (see remove); this catches any that missed it.
    if (m.state === 'done') { if (quiet > DONE_MAX_MS) forget(m.id); continue; }
    if (quiet > 30 * 60e3 && !scannedLive.has(m.id)) forget(m.id);
    else if (m.state === 'working' && quiet > 10 * 60e3 && !scannedBusy.has(m.id)) set(m, { state: 'sleepy' });
  }
}, 15e3);

const SCAN_MS = 20e3;
const STATUS = { busy: 'working', waiting: 'alert', idle: 'sleepy' };

function applySession(s) {
  if (!s.used && !folk.has(s.sessionId)) return new Set(); // nobody asked it anything yet
  const project = projectInfo(s.cwd);
  const main = ensure(s.sessionId, project);
  if (s.title) update(main, { title: s.title });
  transcripts.set(main.id, { file: s.transcript, main: true });
  // The folder the session started in is a better project id than the first hook's cwd.
  update(main, { cwd: s.cwd, ...project, ...(s.host ? { host: s.host } : {}) });
  update(main, { name: nameFor(main) }); // the project may have changed, and with it the theme names come from
  if (!hooked.has(main.id)) {
    const doing = s.lastTool ? describe({ ...s.lastTool, cwd: s.cwd }) : IDLE;
    update(main, { state: STATUS[s.status] || 'sleepy', ...(s.status === 'busy' ? doing : IDLE) });
  } else if (STATUS[s.status] && s.statusAt > main.last + 2000) {
    // No hook fires when a permission prompt is denied, so the person would wait for you forever.
    // The session file's status is newer than the last hook here: follow it.
    update(main, { state: STATUS[s.status] });
  }
  const running = new Set();
  for (const a of s.subagents) {
    if (gone.has(a.agentId)) continue;
    if (a.lastTool && endsWork(a.lastTool.tool_name)) continue; // handed its result back: idle until messaged again
    running.add(a.agentId);
    const kid = ensure(a.agentId, { parent: s.sessionId, type: a.type, ...project });
    update(kid, project);
    transcripts.set(kid.id, { file: a.transcript, main: false });
    if (tagName(a.description) === null) nameByTask(kid, a.description);
    if (a.background) update(kid, { background: true });
    if (hooked.has(kid.id)) continue;
    const name = tagName(a.description);
    update(kid, { state: 'working', ...(a.lastTool ? describe({ ...a.lastTool, cwd: s.cwd }) : IDLE), ...(name ? { tag: name, name } : {}) });
  }
  // A subagent only the scan knew about has finished once the scan stops listing it. Hooks handle the rest.
  for (const m of folk.values()) {
    if (m.parent === s.sessionId && !running.has(m.id) && !hooked.has(m.id)) retire(m);
  }
  return running;
}

let scanning = false;
async function rescan() {
  if (scanning) return;
  scanning = true;
  try {
    const { live, dead } = await discover();
    const seen = new Set(), busy = new Set();
    for (const s of live) {
      if (ended.has(s.sessionId)) continue;
      seen.add(s.sessionId);
      if (s.status === 'busy') busy.add(s.sessionId);
      for (const id of applySession(s)) { seen.add(id); busy.add(id); }
    }
    scannedLive = seen;
    scannedBusy = busy;
    // Sessions whose process is gone without a SessionEnd (closed window, crash): their folk leave.
    for (const m of folk.values()) {
      if (dead.has(m.id) || dead.has(m.parent)) retire(m);
    }
  } catch (err) {
    console.error(`session scan failed: ${err.message}`);
  } finally {
    scanning = false;
  }
}

export { SCAN_MS, rescan };
