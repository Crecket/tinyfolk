// The raw event log, only on this computer, for checking what Claude sends. Off unless TINYFOLK_LOG=1.
// It shows the shape of each event, not its text: prompts, commands, file contents
// and any other long string become "[N chars]". The file is cut to its newest half when it passes LOG_MAX.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './env.js';

const LOG = path.join(DATA, 'events.log');

const LOG_ON = /^(1|true|yes|on)$/i.test(process.env.TINYFOLK_LOG || '');
const LOG_MAX = 2 * 1024 * 1024;
let logQueue = Promise.resolve(); // writes and trims run one after another, so a trim never drops a new line

function logEvent(e) {
  if (!LOG_ON) return;
  const line = JSON.stringify({ t: new Date().toISOString(), ...clip(e) }) + '\n';
  logQueue = logQueue
    .then(() => fs.promises.appendFile(LOG, line, { mode: 0o600 }))
    .then(trimLog)
    .catch((err) => console.error(`could not write events.log: ${err.message}`));
}

// Past LOG_MAX, keep the newest half of the log, starting at a whole line.
async function trimLog() {
  const { size } = await fs.promises.stat(LOG);
  if (size <= LOG_MAX) return;
  const buf = await fs.promises.readFile(LOG);
  const start = buf.indexOf(10, buf.length - LOG_MAX / 2) + 1;
  await fs.promises.writeFile(LOG, buf.subarray(start));
}

// Paths stay readable; any other long text is replaced by its length.
const looksLikePath = (s) => /^[/~][^\s]*$/.test(s) && s.length < 400;

// Always replaced, however short: a short prompt or command can hold a password too.
const PRIVATE_FIELDS = new Set(['prompt', 'command', 'content', 'old_string', 'new_string', 'last_assistant_message', 'stdout', 'stderr', 'text', 'result', 'query', 'pattern']);

function clip(v, depth = 0, key = '') {
  if (typeof v === 'string' && PRIVATE_FIELDS.has(key)) return `[${v.length} chars]`;
  if (typeof v === 'string') return v.length > 80 && !looksLikePath(v) ? `[${v.length} chars]` : v;
  if (Array.isArray(v)) return depth > 3 ? '[…]' : v.slice(0, 20).map((x) => clip(x, depth + 1, key));
  if (v && typeof v === 'object') {
    if (depth > 3) return '{…}';
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clip(x, depth + 1, k)]));
  }
  return v;
}

export { logEvent, LOG_ON };
