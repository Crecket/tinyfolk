// Hook of every Claude Code event except SessionStart: forwards the event (JSON on stdin) to the tinyfolk server.
// Runs the same with any Node on Windows, macOS and Linux, needs no shell, prints nothing (Claude Code reads the
// stdout of some hooks) and always exits 0 within about a second, so Claude never waits on it.
const PORT = Number(process.env.MATES_PORT || 4747);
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

async function main() {
  const event = await readStdin();
  if (!event.trim()) return;
  await fetch(`http://127.0.0.1:${PORT}/event`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: event,
    signal: AbortSignal.timeout(LIMIT),
  });
}

main().catch(() => {}).finally(() => process.exit(0));
