// Hook for people who run a copy of the repo (scripts/setup.js), one for every Claude Code event: forwards the event (JSON on stdin) to the tinyfolk server.
// Runs the same with any Node on Windows, macOS and Linux, needs no shell, prints nothing (Claude Code reads the
// stdout of some hooks) and always exits 0 within about a second, so Claude never waits on it.
import http from 'node:http';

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
function send(event) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: '/event', timeout: LIMIT, agent: false, headers: { 'Content-Type': 'application/json' } }, (res) => {
      res.resume();
      res.on('end', resolve);
      res.on('error', resolve);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', resolve);
    req.end(event);
  });
}

async function main() {
  const event = await readStdin();
  if (event.trim()) await send(event);
}

main().catch(() => {}).finally(() => process.exit(0));
