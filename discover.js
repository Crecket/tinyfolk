// Finds running Claude Code sessions and subagents from the files Claude Code writes, so mates show up
// right after the server starts instead of waiting for the next hook event.
// All of these files are undocumented. Every read has a fallback: a file that is missing or looks different
// is skipped, and hooks stay the source of truth.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CALL_DIR } from './haiku.js';

const CONFIG = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const SESSIONS = path.join(CONFIG, 'sessions');
const PROJECTS = path.join(CONFIG, 'projects');
const TAIL_BYTES = 128 * 1024;
const STALE_MS = 30 * 60e3; // a subagent transcript untouched this long counts as not running

const readJson = async (file) => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return null; } };

// Our own PID namespace. Claude Code records one per session ("pidDomain"); a PID from another namespace means
// nothing here, so such a session can be neither confirmed alive nor dead.
let ownNs = null;
async function pidNamespace() {
  if (ownNs === null) { try { ownNs = await fs.readlink('/proc/self/ns/pid'); } catch { ownNs = ''; } }
  return ownNs;
}

// 'alive', 'dead' or 'unknown'. Alive means the PID exists and started at the recorded time (guards against PID reuse).
async function liveness(s) {
  const ns = await pidNamespace();
  if (!ns || !Number.isInteger(s.pid)) return 'unknown';
  if (s.pidDomain && !String(s.pidDomain).endsWith(ns)) return 'unknown';
  let stat;
  try { stat = await fs.readFile(`/proc/${s.pid}/stat`, 'utf8'); } catch { return 'dead'; }
  // Field 22 is the start time. The process name (field 2) may contain spaces, so count from the closing paren.
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  if (s.procStart == null) return 'unknown';
  return fields[19] === String(s.procStart) ? 'alive' : 'dead';
}

// ~/.claude/sessions/<pid>.json, one per Claude Code process. A resumed session gets a new file with the same
// sessionId, so each session is judged by its newest file.
async function readSessions() {
  let files = [];
  try { files = (await fs.readdir(SESSIONS)).filter((f) => /^\d+\.json$/.test(f)); } catch { return []; }
  const newest = new Map();
  for (const f of files) {
    const s = await readJson(path.join(SESSIONS, f));
    if (!s?.sessionId || !/^[\w-]+$/.test(s.sessionId)) continue;
    const prev = newest.get(s.sessionId);
    if (!prev || (s.startedAt || 0) > (prev.startedAt || 0)) newest.set(s.sessionId, s);
  }
  const out = [];
  for (const s of newest.values()) out.push({ ...s, liveness: await liveness(s) });
  return out;
}

// Claude Code stores transcripts under the cwd with every non-alphanumeric character turned into '-'.
const projectDir = (cwd) => path.join(PROJECTS, cwd.replace(/[^a-zA-Z0-9]/g, '-'));

// The last lines of a transcript. The first one is usually cut off.
async function tailLines(file) {
  let fh;
  try {
    fh = await fs.open(file, 'r');
    const { size } = await fh.stat();
    const len = Math.min(size, TAIL_BYTES);
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, size - len);
    return buf.toString('utf8').split('\n');
  } catch { return []; } finally { await fh?.close(); }
}

const parseLine = (line) => { try { return JSON.parse(line); } catch { return null; } };

// The latest tool call in a transcript, as { tool_name, tool_input }, or null. Reads only the end of the file.
async function lastToolUse(file) {
  const lines = await tailLines(file);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"tool_use"')) continue;
    const entry = parseLine(lines[i]);
    const content = entry?.type === 'assistant' && entry.message?.content;
    const use = Array.isArray(content) && content.findLast((c) => c?.type === 'tool_use');
    if (use) return { tool_name: use.name, tool_input: use.input || {} };
  }
  return null;
}

// The last things the user and the agent said in a session, for its summary: { request, said }, each null when not found.
export async function recentWords(file) {
  let request = null, said = null;
  const lines = await tailLines(file);
  for (let i = lines.length - 1; i >= 0 && !(request && said); i--) {
    const entry = parseLine(lines[i]);
    const content = entry?.message?.content;
    if (!content || entry.isMeta || entry.isSidechain) continue;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n') : '';
    if (!text.trim()) continue;
    if (entry.type === 'assistant') said ||= text;
    else if (entry.type === 'user' && !text.startsWith('<')) request ||= text; // text in <tags> comes from Claude Code itself
  }
  return { request, said };
}

// Whether anything was ever asked or answered in a session. A new or cleared chat has no file yet, or only notes of Claude Code itself.
export async function hasHistory(file) {
  try { if ((await fs.stat(file)).size > TAIL_BYTES) return true; } catch { return false; }
  return (await tailLines(file)).some((line) => {
    const entry = parseLine(line);
    if (!entry || entry.isMeta || entry.isSidechain) return false;
    if (entry.type === 'assistant') return true;
    const content = entry.type === 'user' && entry.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.find((c) => c?.type === 'text')?.text : '';
    return !!text?.trim() && !text.startsWith('<');
  });
}

// <session>/subagents/agent-<id>.meta.json without "finished": true, with a transcript written to recently.
async function runningSubagents(sessionDir) {
  const dir = path.join(sessionDir, 'subagents');
  let files = [];
  try { files = await fs.readdir(dir); } catch { return []; }
  const out = [];
  for (const f of files) {
    const id = /^agent-([\w-]+)\.meta\.json$/.exec(f)?.[1];
    if (!id) continue;
    const meta = await readJson(path.join(dir, f));
    if (!meta || meta.finished) continue;
    const transcript = path.join(dir, `agent-${id}.jsonl`);
    let mtime = 0;
    try { mtime = (await fs.stat(transcript)).mtimeMs; } catch {}
    if (Date.now() - mtime > STALE_MS) continue;
    out.push({
      agentId: id,
      type: meta.agentType || null,
      description: typeof meta.description === 'string' ? meta.description : null,
      background: meta.requestShape === 'background',
      transcript,
      lastTool: await lastToolUse(transcript),
    });
  }
  return out;
}

// A link that opens this chat in the Claude desktop app, or null. Not documented: the app itself reads these links (seen in version
// 19 on Windows), so it may stop working. A session of the app has an id there; one with Remote Control on has another.
function chatLink(s) {
  if (/^local_[\w-]{1,64}$/.test(s.hostSessionId || '')) return `claude://code/continue?session=${s.hostSessionId}`;
  if (/^session_\w{1,64}$/.test(s.bridgeSessionId || '')) return `claude://code/${s.bridgeSessionId}`;
  return null;
}

// Everything the server needs: live sessions with their subagents, and the ids of sessions known to be dead.
export async function discover() {
  const live = [];
  const dead = new Set();
  for (const s of await readSessions()) {
    if (s.liveness === 'dead') { dead.add(s.sessionId); continue; }
    if (s.liveness !== 'alive' || typeof s.cwd !== 'string') continue;
    if (path.basename(s.cwd) === CALL_DIR) continue; // our own Haiku calls
    const sessionDir = path.join(projectDir(s.cwd), s.sessionId);
    live.push({
      sessionId: s.sessionId,
      cwd: s.cwd,
      title: typeof s.name === 'string' ? s.name : null,
      // Seen: entrypoint "claude-desktop" for sessions the desktop app started; other values are taken as a terminal.
      host: s.entrypoint === 'claude-desktop' ? 'desktop' : typeof s.entrypoint === 'string' ? 'terminal' : null,
      chat: chatLink(s),
      status: s.status || null, // seen: busy, idle, waiting
      transcript: `${sessionDir}.jsonl`,
      used: s.status === 'busy' || s.status === 'waiting' || await hasHistory(`${sessionDir}.jsonl`),
      statusAt: Number(s.statusUpdatedAt || s.updatedAt) || 0,
      lastTool: s.status === 'busy' ? await lastToolUse(`${sessionDir}.jsonl`) : null,
      subagents: await runningSubagents(sessionDir),
    });
  }
  return { live, dead };
}
