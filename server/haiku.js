// Asks Claude Haiku for short texts (session summaries, helper names, recaps) and keeps track of what that costs.
// It runs the `claude` command that is already installed, with the login it already has: no key and no package. In Docker the login is TINYFOLK_CLAUDE_TOKEN.
// It never throws and nothing waits for it: when a call fails, the caller gets null and the page shows what it had.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { dayKey, readSaved, writeJson } from './tokens.js';

// Our own calls run in a folder with this name, so the session scan can tell them from the user's sessions.
export const CALL_DIR = '.haiku';

const MODEL = 'haiku';
const PARALLEL = 2;
const TIMEOUT_MS = 45e3;
const MAX_ANSWER = '1000'; // tokens; every answer we use is one line
const GUESS_USD = 0.01; // for a call that may have cost something but did not say what, so it counts for the daily limit
const MAX_WAITING = 40;
const FAILS_BEFORE_PAUSE = 3;
const PAUSE_MS = 10 * 60e3;
const HISTORY_KEEP = 1000;
const HISTORY_MAX = 4 * 1024 * 1024;
const KINDS = ['summary', 'name', 'recap'];

// Only what the command needs to start and find its login. An API key meant for another project is left out on purpose.
const ENV_KEEP = ['HOME', 'PATH', 'USER', 'LANG', 'TMPDIR', 'CLAUDE_CONFIG_DIR', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy',
  'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP', 'Path', 'PATHEXT', 'HOMEDRIVE', 'HOMEPATH'];
const callEnv = () => ({
  ...Object.fromEntries(ENV_KEEP.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]])),
  ...(process.env.TINYFOLK_CLAUDE_TOKEN && { CLAUDE_CODE_OAUTH_TOKEN: process.env.TINYFOLK_CLAUDE_TOKEN }),
  DISABLE_PROMPT_CACHING: '1', // every prompt is different, so writing it to the cache only doubles the price
  MAX_THINKING_TOKENS: '0',
  CLAUDE_CODE_MAX_OUTPUT_TOKENS: MAX_ANSWER,
});

const NOT_FOUND = process.env.TINYFOLK_SHOWN_FOLDER ? 'with Docker, Notes need a token first, see the README' : 'the claude command was not found';

const callArgs = (system) => ['-p', '--model', MODEL, '--output-format', 'json', '--no-session-persistence', '--tools', '', '--strict-mcp-config',
  '--setting-sources', '', '--settings', '{"disableAllHooks":true}', '--system-prompt', system];

// The command reads every file that a text names with an @, also without any tools. The full-width one looks the same and names no file.
const withoutFiles = (text) => text.replaceAll('@', '\uff20');

// One call. Resolves to { text, usd, input, output, error }; the prompt goes in on stdin, so it is not in the process list.
function call(cwd, system, prompt) {
  return new Promise((resolve) => {
    let out = '', done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve({ text: null, usd: 0, input: 0, output: 0, error: null, ...r }); } };
    let child = null;
    const timer = setTimeout(() => { child?.kill('SIGKILL'); finish({ usd: GUESS_USD, error: 'no answer in time' }); }, TIMEOUT_MS);
    try { child = spawn(process.env.TINYFOLK_CLAUDE || 'claude', callArgs(system), { cwd, env: callEnv(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); }
    catch (err) { finish({ error: err.message }); return; }
    child.on('error', (err) => finish({ error: err.code === 'ENOENT' ? NOT_FOUND : err.message }));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', () => {
      let r;
      try { r = JSON.parse(out); } catch { finish({ usd: GUESS_USD, error: 'the claude command gave no readable answer' }); return; }
      const u = r.usage || {};
      const cost = {
        usd: Number(r.total_cost_usd) || 0,
        input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
        output: u.output_tokens || 0,
      };
      if (r.is_error || typeof r.result !== 'string') finish({ ...cost, error: String(r.result || 'the call failed').slice(0, 160) });
      else finish({ ...cost, text: r.result.trim() });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(withoutFiles(prompt));
  });
}

// config(): { on, dailyLimit }. watched(): whether anyone has the page open; nothing is asked when nobody does. persist: false keeps spend and history in memory. onChange() runs after every call.
export function createHaiku({ dir, persist, config, watched, onChange = () => {} }) {
  const spendFile = path.join(dir, 'haiku-spend.json');
  const historyFile = path.join(dir, 'haiku-history.jsonl');
  const callDir = path.join(dir, CALL_DIR);
  const spend = (persist && readSaved(spendFile)?.days) || {}; // "<day>" -> kind -> { calls, failed, usd, input, output }
  const history = persist ? readHistory(historyFile) : [];
  const waiting = [];
  let running = 0, failsInRow = 0, pausedUntil = 0, lastError = null;

  const sum = (day) => Object.values(spend[day] || {}).reduce((n, k) => n + (Number(k?.usd) || 0), 0);
  const overLimit = () => sum(dayKey()) >= config().dailyLimit;
  const ready = () => config().on && watched() && !overLimit() && Date.now() >= pausedUntil;

  function record(kind, r, ok) {
    const day = (spend[dayKey()] ||= {});
    const k = (day[kind] ||= { calls: 0, failed: 0, usd: 0, input: 0, output: 0 });
    k.calls++;
    if (!ok) k.failed++;
    k.usd = (Number(k.usd) || 0) + r.usd; k.input += r.input; k.output += r.output;
    if (persist) writeJson(spendFile, { days: spend });
  }

  function note(entry) {
    history.push(entry);
    if (history.length > HISTORY_KEEP) history.shift();
    if (!persist) return;
    try {
      fs.appendFileSync(historyFile, JSON.stringify(entry) + '\n', { mode: 0o600 });
      if (fs.statSync(historyFile).size > HISTORY_MAX) {
        fs.writeFileSync(`${historyFile}.tmp`, history.map((h) => JSON.stringify(h) + '\n').join(''), { mode: 0o600 });
        fs.renameSync(`${historyFile}.tmp`, historyFile);
      }
    } catch (err) { console.error(`could not write ${historyFile}: ${err.message}`); }
  }

  async function run(job) {
    let text = null;
    try {
      fs.mkdirSync(callDir, { recursive: true });
      const r = await call(callDir, job.system, job.prompt);
      if (r.error) {
        lastError = r.error;
        if (++failsInRow >= FAILS_BEFORE_PAUSE) { pausedUntil = Date.now() + PAUSE_MS; console.error(`Haiku calls paused for 10 minutes: ${r.error}`); }
      } else { failsInRow = 0; lastError = null; text = job.accept(r.text); }
      record(job.kind, r, !r.error);
    } catch (err) { console.error(`Haiku call failed: ${err.message}`); }
    return text;
  }

  function next() {
    while (running < PARALLEL && waiting.length) {
      const job = waiting.shift();
      if (!ready()) { job.resolve(null); continue; }
      running++;
      run(job).then((text) => { running--; job.resolve(text); next(); onChange(); });
    }
  }

  // kind: summary, name or recap. accept(text) returns the text to use, or null to refuse it. Resolves to that text or null.
  function ask(kind, system, prompt, accept = (t) => t) {
    if (!ready() || waiting.length >= MAX_WAITING) return Promise.resolve(null);
    return new Promise((resolve) => {
      const job = { kind, system, prompt, accept, resolve };
      if (kind === 'name') waiting.unshift(job); else waiting.push(job); // a helper may be gone before a late name arrives
      next();
    });
  }

  function info() {
    const { on, dailyLimit } = config();
    const today = dayKey();
    const problem = !on ? null
      : overLimit() ? `Stopped for today: the daily limit of $${dailyLimit} is reached.`
      : Date.now() < pausedUntil ? `Paused for a few minutes: ${lastError}.`
      : lastError ? `The last call failed: ${lastError}.` : null;
    const total = Object.keys(spend).reduce((n, d) => n + sum(d), 0);
    return { on, dailyLimit, today: sum(today), total, problem };
  }

  const details = () => ({ ...info(), day: dayKey(), kinds: KINDS, days: spend, history: [...history].reverse() });
  return { ask, note, info, details, ready };
}

function readHistory(file) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split('\n').slice(-HISTORY_KEEP - 1); } catch { return []; }
  return lines.flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
}
