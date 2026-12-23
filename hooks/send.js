// Hook for people who run a copy of the repo (scripts/setup.js), one for every Claude Code event: forwards the event (JSON on stdin) to the tinyfolk server.
// In WSL, when nothing listens there, it goes to the server on Windows.
// Runs the same with any Node on Windows, macOS and Linux, needs no shell, prints nothing (Claude Code reads the
// stdout of some hooks) and always exits 0 within about a second, so Claude never waits on it.
import http from 'node:http';
import { askWindows, forWindows } from './windows.js';

const PORT = Number(process.env.TINYFOLK_PORT || 4747);
const LIMIT = 1000;

// Hard stop: whatever hangs (stdin that never closes, a server that does not answer), exit 0 in time.
setTimeout(() => process.exit(0), LIMIT + 200).unref();

function readStdin() {
  return new Promise((resolve) => {
    let text = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { text += chunk; });
    process.stdin.on('end', () => resolve(text));
    process.stdin.on('error', () => resolve(text));
  });
}

// http.request with its own agent, not fetch: fetch can send the event to a proxy set in the environment, and
// process.exit right after a fetch crashes some Node versions on Windows.
// Resolves to whether somebody took it.
function send(event) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/event', timeout: LIMIT, agent: false, headers: { 'Content-Type': 'application/json' } }, (res) => {
      res.resume();
      res.on('end', () => resolve(true));
      res.on('error', () => resolve(true));
    });
    let connected = false;
    req.on('socket', (s) => s.on('connect', () => { connected = true; }));
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(connected)); // a slow server has the event: sending it again could count it twice
    req.end(event);
  });
}

async function main() {
  const event = await readStdin();
  if (event.trim() && !(await send(event))) await askWindows('POST', '/event', forWindows(event));
}

main().catch(() => {}).finally(() => process.exit(0));
