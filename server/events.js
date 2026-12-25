// Turns the hook events of Claude Code into who is there and what they do.
import fs from 'node:fs';
import path from 'node:path';
import { hasHistory } from './discover.js';
import { str } from './env.js';
import { projectInfo, nameFor, tagName } from './names.js';
import { describe, IDLE } from './describe.js';
import { folk, gone, stopped, hooked, ended, ensure, outcomeOf, turnOf, set, remove, endsWork, show } from './folk.js';
import { context, countLater, countUnseen } from './usage.js';
import { finishedAt, keepJournal, nameByTask, waveMs, longestText, helperFinished } from './texts.js';

const pending = new Map(); // session_id -> [{ toolUseId, name, type }] Agent tool calls waiting for their subagent

// Name, type and background flag from a subagent's meta file (see readMeta), when they add something.
function applyMeta(m, meta, fallbackName = null) {
  if (!meta || !folk.has(m.id)) return;
  const patch = {};
  const name = tagName(meta.description) || fallbackName;
  if (name && m.name !== name) Object.assign(patch, { tag: name, name });
  if (!m.type && meta.agentType) patch.type = meta.agentType;
  if (meta.requestShape === 'background' && !m.background) patch.background = true;
  if (Object.keys(patch).length) set(m, patch);
}

// Claude Code writes <session>/subagents/agent-<id>.meta.json with the Agent call's description and tool_use_id.
// Undocumented, so it is only a better first guess; PostToolUse(Agent) confirms the name later.
function readMeta(transcriptPath, agentId, tries = 10) {
  return new Promise((resolve) => {
    if (typeof transcriptPath !== 'string' || !transcriptPath.endsWith('.jsonl') || !/^[\w-]+$/.test(agentId)) return resolve(null);
    const file = path.join(transcriptPath.slice(0, -6), 'subagents', `agent-${agentId}.meta.json`);
    const attempt = (n) => fs.readFile(file, 'utf8', (err, txt) => {
      if (!err) { try { return resolve(JSON.parse(txt)); } catch {} }
      if (n <= 1) return resolve(null);
      setTimeout(() => attempt(n - 1), 200);
    });
    attempt(tries);
  });
}

const metaFailed = (err) => console.error(`could not use a helper's meta file: ${err.message}`);

// Every hook is its own process, so events can arrive out of order: a start this soon after a stop is the late start
// of the same run, a later one means the helper was given more work.
const LATE_START_MS = 5e3;
// Events of an ended session that arrive within this time were already on their way. Later ones mean it runs again.
const LATE_EVENT_MS = 30e3;

// Takes the Agent call of this event out of the calls that wait for their helper.
function takePending(e) {
  const list = pending.get(e.session_id) || [];
  const i = list.findIndex((p) => p.toolUseId === e.tool_use_id);
  return i >= 0 ? list.splice(i, 1)[0] : null;
}

// Events that say nothing about work: a chat that was never used stays out of sight when only these come in.
const EMPTY_EVENTS = ['SessionStart', 'SessionEnd', 'Notification'];

function handle(e, used = false) {
  const ev = e.hook_event_name;
  const sid = e.session_id;
  if (!ev || !sid) return;
  if (ev === 'SubagentStart') {
    const stoppedAt = stopped.get(e.agent_id) || gone.get(e.agent_id);
    if (stoppedAt && Date.now() - stoppedAt > LATE_START_MS) for (const list of [stopped, gone, finishedAt]) list.delete(e.agent_id);
  }
  if (e.agent_id && gone.has(e.agent_id)) return;
  if (Date.now() - (ended.get(sid) || 0) < LATE_EVENT_MS && !['SessionStart', 'UserPromptSubmit'].includes(ev)) {
    if (ev === 'SubagentStop' && e.agent_id) countUnseen(e);
    return;
  }
  // Claude Code's own helpers have no type and only report that they stopped: count their tokens, show nothing.
  if (ev === 'SubagentStop' && e.agent_id && !e.agent_type && !folk.has(e.agent_id)) {
    gone.set(e.agent_id, Date.now());
    countUnseen(e);
    return;
  }
  // A new or cleared chat shows from its first prompt on. One that is opened again has a history, and shows at once.
  if (!used && !e.agent_id && !folk.has(sid) && EMPTY_EVENTS.includes(ev)) {
    if (ev === 'SessionEnd') { ended.set(sid, Date.now()); return; }
    ended.delete(sid);
    if (typeof e.transcript_path === 'string') hasHistory(e.transcript_path).then((yes) => { if (yes && !folk.has(sid) && !ended.has(sid)) handle(e, true); }).catch(() => {});
    return;
  }
  ended.delete(sid);
  const isNewMain = !folk.has(sid);
  const main = ensure(sid, projectInfo(e.cwd));
  // Events fired inside a subagent carry agent_id. SubagentStart is missed when the server starts after it,
  // so the first event of a subagent may be a tool call: read its meta file then to get its name.
  const isNew = e.agent_id && !folk.has(e.agent_id);
  // A subagent belongs to its session's project, even when it works in another folder.
  const actor = e.agent_id ? ensure(e.agent_id, { parent: sid, type: e.agent_type || null, ...projectInfo(main.projectId || e.cwd) }) : main;
  hooked.add(sid);
  if (e.agent_id) hooked.add(e.agent_id);
  const newTitle = typeof e.session_title === 'string' && e.session_title && main.title !== e.session_title;
  if (newTitle) main.title = e.session_title;
  // The folder the session runs in, for the resume command on the page. The session scan has the folder the session
  // started in, which is what `claude --resume` needs, so it wins; this is only the first guess.
  if (!main.cwd && typeof e.cwd === 'string' && path.isAbsolute(e.cwd)) main.cwd = e.cwd;
  if (isNew && ev !== 'SubagentStart') readMeta(e.transcript_path, e.agent_id).then((meta) => { applyMeta(actor, meta); nameByTask(actor, meta?.description); }).catch(metaFailed);
  if (e.agent_id && (isNewMain || newTitle)) show(main, {}); // the event itself only sends the helper
  context.seen(actor.id, e);
  countLater(e);
  keepJournal(e);

  switch (ev) {
    case 'SessionStart':
      set(main, { state: 'sleepy' });
      break;
    case 'UserPromptSubmit':
      set(main, { state: 'working', ...IDLE });
      break;
    case 'PreToolUse': {
      if (endsWork(e.tool_name)) {
        set(actor, { state: 'done', turn: turnOf(actor, 'done'), ...describe(e) });
        remove(actor.id, waveMs(), false);
        if (actor.parent) helperFinished(actor, e, longestText(e.tool_input)); // the report is in the input, under a field we do not know
        break;
      }
      if (e.tool_name === 'Agent' || e.tool_name === 'Task') {
        const input = e.tool_input || {};
        const list = pending.get(sid) || [];
        list.push({ toolUseId: e.tool_use_id, name: tagName(input.description) || tagName(input.prompt), type: input.subagent_type || null, task: input.description });
        pending.set(sid, list);
      }
      set(actor, { state: 'working', ...describe(e) });
      break;
    }
    case 'PostToolUse': {
      if (endsWork(e.tool_name)) { set(actor, { state: 'done', turn: turnOf(actor, 'done') }); remove(actor.id, waveMs(), false); break; }
      if (e.tool_name === 'Agent' || e.tool_name === 'Task') {
        // The response names the subagent that ran this call: fix the name if the first guess was wrong.
        const p = takePending(e);
        const kid = folk.get(e.tool_response?.agentId);
        const name = p?.name || tagName(e.tool_input?.description) || tagName(e.tool_input?.prompt);
        if (kid && name && kid.name !== name) set(kid, { tag: name, name });
        // A background subagent's Agent call returns at once with isAsync (seen in real runs, undocumented).
        if (kid && e.tool_response?.isAsync && !kid.background) set(kid, { background: true });
      }
      // Keep showing the last activity until the next one starts, so workers don't flicker between tools.
      set(actor, { state: 'working', outcome: outcomeOf(e, true) });
      break;
    }
    case 'PostToolUseFailure':
    case 'PermissionDenied': // auto mode refused the call; a refusal by the user ends the turn with an Interrupt
      takePending(e);
      set(actor, { state: e.is_interrupt ? 'sleepy' : 'working', ...(ev === 'PostToolUseFailure' && !e.is_interrupt && { outcome: outcomeOf(e, false) }) });
      break;
    case 'PermissionRequest':
      set(actor, { state: 'alert', ...describe(e) });
      break;
    case 'Notification': {
      // Seen in a real interactive run: notification_type "permission_prompt", message "Claude needs your permission".
      // "idle_prompt" and "elicitation_dialog" come from the hook docs; other types (such as auth_success) change nothing.
      const text = `${e.notification_type || ''} ${e.message || ''}`;
      if (/idle|waiting for your input/i.test(text)) set(actor, { state: 'sleepy' });
      else if (/permission|elicitation|needs your/i.test(text)) set(actor, { state: 'alert' });
      break;
    }
    case 'PreCompact':
      set(main, { state: 'working', ...IDLE, activity: 'compacting' });
      break;
    case 'SubagentStart': {
      // Start and stop hooks run as separate processes, so a short helper's stop can arrive first.
      if (stopped.has(e.agent_id)) break;
      // First guess: the oldest pending Agent call of the same type. Wrong when subagents start in parallel.
      const list = pending.get(sid) || [];
      const guess = list.find((p) => !p.claimed && (!p.type || p.type === e.agent_type)) || list.find((p) => !p.claimed);
      if (guess) { guess.claimed = true; if (guess.name) { actor.tag = guess.name; actor.name = guess.name; } }
      set(actor, { state: 'working', ...IDLE, type: e.agent_type || guess?.type || null });
      // Better: the meta file says exactly which Agent call this is.
      readMeta(e.transcript_path, e.agent_id).then((meta) => {
        if (!folk.has(actor.id)) return;
        const exact = meta && list.find((p) => p.toolUseId === meta.toolUseId);
        if (exact && guess && exact !== guess) {
          guess.claimed = false;
          exact.claimed = true;
          // The guess gave it another helper's [Name], and its own call has none to replace it.
          if (guess.name && actor.tag === guess.name && !exact.name) { actor.tag = null; show(actor, { name: nameFor(actor, null) }); }
        }
        applyMeta(actor, meta, exact?.name);
        nameByTask(actor, meta?.description || exact?.task || guess?.task);
      }).catch(metaFailed);
      break;
    }
    case 'SubagentStop':
      stopped.set(e.agent_id, Date.now());
      set(actor, { state: 'done', turn: turnOf(actor, 'done') });
      remove(actor.id, waveMs());
      if (actor.parent) helperFinished(actor, e, str(e.last_assistant_message, 100000));
      break;
    case 'Stop': {
      // With helpers still at work it only waits for them.
      const waits = [...folk.values()].some((m) => m.parent === sid && m.state !== 'done');
      set(main, { state: 'sleepy', turn: waits ? null : turnOf(main, 'done') });
      break;
    }
    case 'StopFailure': // the turn ended on an API error, such as a rate limit
      set(actor, { state: 'sleepy', turn: turnOf(actor, 'failed') });
      break;
    case 'Interrupt': // Esc: no Stop follows. Helpers it waited for end too; one that goes on shows again with its next event.
      set(main, { state: 'sleepy', turn: turnOf(main, 'stopped') });
      for (const m of folk.values()) {
        if (m.parent !== sid || m.background || m.state === 'done') continue;
        set(m, { state: 'done', turn: turnOf(m, 'stopped') });
        remove(m.id, 4000, false);
      }
      pending.delete(sid);
      break;
    case 'SessionEnd':
      ended.set(sid, Date.now());
      for (const m of folk.values()) {
        if (m.id === sid || m.parent === sid) { set(m, { state: 'done' }); remove(m.id); }
      }
      pending.delete(sid);
      break;
  }
}

export { handle };
