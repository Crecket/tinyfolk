// The texts Haiku writes: session summaries, helper names and recaps. Off unless settings.haiku.on.
import path from 'node:path';
import { recentWords } from './discover.js';
import { createHaiku } from './haiku.js';
import { createCache } from './haiku-cache.js';
import { askSummary, askRecap, askName } from './notes.js';
import { DATA, KEEP_FILES, hash, str } from './env.js';
import { THEMES } from './config.js';
import { settings } from './settings.js';
import { nameThemeOf, namesOf, nameFor, TAG } from './names.js';
import { describe } from './describe.js';
import { folk, show } from './folk.js';
import { tokens, subagentFile, sendTotals } from './usage.js';
import { clients } from './pages.js';

const SUMMARY_MS = 60e3;
const MAX_STEPS = 25;
const FINISHED_SHOWN = 5;
// The extension does not count: it stays connected all day and never shows these texts.
// Neither does a page in a hidden tab or a minimised window: nobody reads them there. What happened meanwhile is summed up on return.
const someoneLooks = () => [...clients].some((s) => !s.isExtension && !s.isHidden);
const haiku = createHaiku({ dir: DATA, persist: KEEP_FILES, config: () => settings.haiku, watched: someoneLooks, onChange: sendTotals });
const journals = new Map(); // session id -> what happened since its last summary
// What Haiku wrote, kept over a restart. sessions: id -> { askedAt, summary, finished }. names: helper id -> { theme, name }.
const written = createCache(KEEP_FILES ? path.join(DATA, 'haiku-cache.json') : null);
const tasks = new Map();    // helper id -> what it was asked to do
const finishedAt = new Map(); // helper id -> when it last finished, because a finish can be reported twice

// The texts a session had before a restart.
function textsOf(id) {
  const { summary, finished } = written.get('sessions', id) || {};
  return { ...(typeof summary?.text === 'string' ? { summary } : {}), ...(Array.isArray(finished) ? { finished } : {}) };
}

const taskText = (description) => (typeof description === 'string' ? description.replace(TAG, '').trim() : '') || null;

function stepText(e) {
  const d = describe(e);
  const what = str(e.tool_input?.description, 160) || [d.target?.dir, d.target?.file].filter(Boolean).join('/') || d.detail || e.tool_name;
  return `${d.activity}: ${what}`;
}

// Notes what a session did, for its next summary. Helpers' own steps are left out: they get a recap when they finish.
function keepJournal(e) {
  if (e.agent_id) return;
  const j = journals.get(e.session_id) || { request: null, steps: [], said: null, transcript: null, dirty: false, at: written.get('sessions', e.session_id)?.askedAt || 0, busy: false };
  journals.set(e.session_id, j);
  if (typeof e.transcript_path === 'string' && e.transcript_path.endsWith('.jsonl')) j.transcript = e.transcript_path;
  const ev = e.hook_event_name;
  if (ev === 'UserPromptSubmit' && typeof e.prompt === 'string' && !e.prompt.startsWith('<')) j.request = e.prompt; // <tags> are Claude Code's own messages
  if (ev === 'PreToolUse') j.steps = [...j.steps, stepText(e)].slice(-MAX_STEPS);
  j.said = ev === 'Stop' ? str(e.last_assistant_message, 20000) : null;
  if (['UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'Stop'].includes(ev)) j.dirty = true;
}

async function summarise(main, j) {
  j.busy = true; j.dirty = false; j.at = Date.now();
  written.put('sessions', main.id, { askedAt: j.at });
  const steps = j.steps;
  j.steps = [];
  try {
    const words = j.transcript ? await recentWords(j.transcript) : {};
    const text = await askSummary(haiku, { request: j.request || words.request, previous: main.summary?.text, steps, said: j.said || words.said, state: main.state });
    if (!text) { j.steps = [...steps, ...j.steps].slice(-MAX_STEPS); return; }
    if (text === main.summary?.text) return;
    show(main, { summary: { text, at: Date.now() } });
    written.put('sessions', main.id, { summary: main.summary });
    haiku.note({ t: Date.now(), kind: 'summary', id: main.id, name: main.name, session: main.title, project: main.project, text });
  } finally { j.busy = false; }
}

setInterval(() => {
  if (!haiku.ready()) return;
  for (const [id, j] of journals) {
    const main = folk.get(id);
    if (!main || main.state === 'done' || !j.dirty || j.busy || Date.now() - j.at < SUMMARY_MS) continue;
    summarise(main, j).catch((err) => console.error(`summary failed: ${err.message}`));
  }
}, 5e3);

// Remember a helper's task and, unless it has a [Name] tag, swap its list name for one that fits the task.
const nameByTask = (kid, description) => giveTaskName(kid, description).catch((err) => console.error(`could not name ${kid.name}: ${err.message}`));
async function giveTaskName(kid, description) {
  const task = taskText(description);
  if (!task || tasks.has(kid.id)) return;
  tasks.set(kid.id, task);
  if (kid.tag || written.get('names', kid.id)) return; // it has a name, maybe from before a restart
  const themeOfName = nameThemeOf(kid);
  const themeName = THEMES[themeOfName]?.name;
  const names = namesOf(themeOfName);
  const taken = () => [...folk.values()].filter((m) => m !== kid).map((m) => m.name);
  const start = hash(kid.id) % Math.max(1, names.length - 8); // other examples per helper, so names don't all sound alike
  const name = await askName(haiku, { task, themeName: themeName || themeOfName, examples: names.slice(start, start + 8), taken: taken() });
  if (!name || kid.tag || taken().some((n) => n.toLowerCase() === name.toLowerCase())) return;
  written.put('names', kid.id, { theme: themeOfName, name });
  show(kid, { name: nameFor(kid) });
}

// A helper is done: count its tokens, list it on its session's card and ask for a recap of its report.
async function finishHelper(kid, report, file) {
  if (Date.now() - (finishedAt.get(kid.id) || 0) < 60e3) return;
  finishedAt.set(kid.id, Date.now());
  const parent = folk.get(kid.parent);
  const entry = { id: kid.id, name: kid.name, at: Date.now(), tokens: null, text: null };
  const showEntry = () => {
    if (!parent) return;
    show(parent, { finished: [entry, ...(parent.finished || []).filter((f) => f.id !== kid.id)].sort((a, b) => b.at - a.at).slice(0, FINISHED_SHOWN) });
    written.put('sessions', parent.id, { finished: parent.finished });
  };
  const count = async () => { await tokens.refresh(kid.id, file, false); entry.tokens = tokens.of(kid.id); showEntry(); };
  await count();
  const recap = report ? askRecap(haiku, { task: tasks.get(kid.id), report }) : null;
  entry.text = await recap;
  entry.name = kid.name;
  if (entry.text) show(kid, { said: entry.text }); // the helper says its result while it waves and walks out
  showEntry();
  // The last reply can reach the transcript seconds after the hook, so count again before writing it down.
  for (const wait of [1500, 5000]) { await new Promise((r) => setTimeout(r, wait)); await count(); }
  if (!folk.has(kid.id)) tokens.forget(kid.id); // counting again opened its transcript again
  haiku.note({ t: entry.at, kind: 'recap', id: kid.id, name: kid.name, session: parent?.title || parent?.name || null, project: kid.project, text: entry.text, tokens: entry.tokens });
}

// A finished helper stays a little longer when it has a result to say.
const waveMs = () => (haiku.ready() ? 9000 : 4000);

const longestText = (input) => Object.values(input || {}).filter((v) => typeof v === 'string').sort((a, b) => b.length - a.length)[0] || null;

function helperFinished(kid, e, report) {
  const file = e.agent_transcript_path || subagentFile(e.transcript_path, kid.id);
  finishHelper(kid, report, file).catch((err) => console.error(`could not finish ${kid.name}: ${err.message}`));
}

export { haiku, finishedAt, keepJournal, nameByTask, waveMs, longestText, helperFinished, written, journals, textsOf };
