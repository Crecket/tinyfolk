// What the server says, with the time in front, on the screen and in tmp/logs/server.log in the data folder. Errors come with where they happened.
import fs from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';

const MAX = 1024 * 1024; // then the file starts over, and the one before stays as server.log.old
const REPEAT_MS = 60000; // the same error again within this time is left out, so one that comes with every event does not fill the file

export const logFileIn = (folder) => path.join(folder, 'tmp', 'logs', 'server.log');
const clean = (text) => text.replace(/[\p{Cc}\p{Bidi_Control}]/gu, (c) => (c === '\n' || c === '\t' ? c : ' ')); // a name in it could hold codes that change the terminal
const two = (n) => String(n).padStart(2, '0');
const clock = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;

// An error with its stack, for the ones nobody expected.
export const full = (err) => (err instanceof Error ? err.stack || String(err) : format('%s', err));

// file: also written there, or null for the screen alone, such as when hooks/start.js already sends the screen to that file.
// Everything that uses console.log and console.error goes through here from now on.
export function startLog(file) {
  const said = new Map(), screen = { log: console.log, error: console.error };
  let size = 0;
  const trouble = (err) => { file = null; screen.error(`${clock()} not writing a log file: ${err.message}`); };
  if (file) try { fs.mkdirSync(path.dirname(file), { recursive: true }); size = fs.statSync(file, { throwIfNoEntry: false })?.size || 0; } catch (err) { trouble(err); }
  function write(line) {
    if (!file) return;
    try {
      if (size > MAX) { fs.renameSync(file, `${file}.old`); size = 0; }
      fs.appendFileSync(file, `${line}\n`); // at once, so the last words before a crash are in it too
      size += Buffer.byteLength(line) + 1;
    } catch (err) { trouble(err); }
  }
  console.log = (...words) => { const line = `${clock()} ${clean(format(...words))}`; screen.log(line); write(line); };
  console.error = (...words) => {
    const text = clean(format(...words)), now = Date.now();
    if (now - (said.get(text) ?? -Infinity) < REPEAT_MS) return;
    if (said.size > 200) said.clear();
    said.set(text, now);
    const line = `${clock()} ERROR ${text}`;
    screen.error(line); write(line);
  };
}
