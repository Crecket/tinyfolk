// Everyone the page can show, and what has just left. A change goes to the pages at once.
import { hash } from './env.js';
import { META } from './config.js';
import { nameFor } from './names.js';
import { describe, IDLE } from './describe.js';
import { transcripts, context, tokens } from './usage.js';
import { journals, textsOf } from './texts.js';
import { broadcast } from './pages.js';

const folk = new Map();   // id -> person
const gone = new Map();    // agent id -> when it stopped, for agents already removed; late events for them are ignored
const stopped = new Map(); // agent id -> when it sent SubagentStop; a SubagentStart arriving just after it is ignored
const hooked = new Set();  // person ids that got a hook event: hooks win over the session scan for these
const ended = new Map();   // session id -> when it sent SessionEnd; the scan ignores it until it sends events again

function ensure(id, init = {}) {
  let m = folk.get(id);
  if (!m) {
    m = { id, parent: null, role: init.parent ? 'sub' : 'main', tag: null, name: null, title: null, type: null, background: false, projectId: null, project: null, color: null, cwd: null, host: null, state: 'sleepy', ...IDLE, hue: hash(id) % 360, born: Date.now(), last: Date.now(), ...(init.parent ? {} : textsOf(id)), ...init };
    m.name = nameFor(m);
    folk.set(id, m);
  }
  return m;
}

// How a tool call ended, for themes that react to it: only what kind of work it was and whether it went well.
const outcomeOf = (e, ok) => ({ activity: describe(e).activity, ok, at: Date.now() });

// turn: how the last piece of work ended, { result: 'done' | 'failed' | 'stopped', at }, until new work starts.
const turnOf = (m, result) => (m.turn?.result === result ? m.turn : { result, at: Date.now() }); // an end can be reported twice
function set(m, patch) {
  if (patch.state === 'working') m.turn = null;
  if (patch.state && (patch.state === 'alert') !== (m.state === 'alert')) m.asked = patch.state === 'alert' ? Date.now() : null; // since when it waits for you
  Object.assign(m, patch, { last: Date.now() });
  broadcast({ type: 'person', person: m });
}

// Remove a finished person after a short wave, unless it became active again (SubagentStop can fire more than once).
// final: the agent will never come back, so late events for it are ignored. A helper that only handed back
// its result can be messaged again, so it is not final and reappears with its next event.
function remove(id, delay = 4000, final = true) {
  setTimeout(() => {
    const m = folk.get(id);
    if (!m || m.state !== 'done' || Date.now() - m.last < delay - 100) return;
    const stoppedAt = stopped.get(id) || m.last;
    forget(id);
    if (m.parent && final) gone.set(id, stoppedAt);
  }, delay);
}

// Tools that end an agent's work without a SubagentStop, such as handing a result back (meta.json endTools).
const endsWork = (tool) => (META.endTools || []).includes(tool);

function forget(id) {
  folk.delete(id);
  journals.delete(id);
  transcripts.delete(id);
  tokens.forget(id);
  context.forget(id);
  hooked.delete(id);
  stopped.delete(id);
  broadcast({ type: 'remove', id });
}

// Change what a page shows about a person without counting it as activity, so timers based on m.last are not disturbed.
function show(m, patch) {
  Object.assign(m, patch);
  if (folk.get(m.id) === m) broadcast({ type: 'person', person: m });
}

// Set only the fields that changed, so an unchanged scan sends nothing.
function update(m, patch) {
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => JSON.stringify(m[k]) !== JSON.stringify(v)));
  if (Object.keys(changed).length) set(m, changed);
}

function retire(m) {
  if (m.state === 'done') return;
  set(m, { state: 'done' });
  remove(m.id);
}

export { folk, gone, stopped, hooked, ended, ensure, outcomeOf, turnOf, set, remove, endsWork, show, forget, update, retire };
