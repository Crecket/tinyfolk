// From WSL to a Tinyfolk that runs on Windows, such as the one of the plugin. WSL usually has a network of its own, in which 127.0.0.1 is
// not that of Windows, so Windows' own curl passes the message on. WSL can start it like any other program.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const DISTRO = process.env.WSL_DISTRO_NAME; // WSL sets it; nowhere else
const CURL = process.env.TINYFOLK_WINDOWS_CURL || '/mnt/c/Windows/System32/curl.exe';
const PORT = Number(process.env.TINYFOLK_PORT || 4747);
const QUIET_MS = 15000; // after no answer, do not try again for this long: it would hold up every tool Claude uses
const MARK = path.join(os.tmpdir(), `tinyfolk-no-windows-${PORT}-${os.userInfo().uid}`);

export const canAskWindows = () => !!DISTRO && fs.existsSync(CURL);

// A path as Windows knows it: a drive for what is under /mnt, and the rest under the name of this Linux.
export function windowsPath(p, distro = DISTRO) {
  if (typeof p !== 'string' || !p.startsWith('/')) return p;
  const [, drive, rest] = /^\/mnt\/([a-z])(\/.*)?$/.exec(p) || [];
  return (drive ? `${drive.toUpperCase()}:${rest || '/'}` : `//wsl.localhost/${distro}${p}`).replaceAll('/', '\\');
}

export function forWindows(text, distro = DISTRO) {
  let event;
  try { event = JSON.parse(text); } catch { return text; }
  if (!event || typeof event !== 'object') return text;
  for (const [from, fields] of [[event, ['cwd', 'transcript_path', 'agent_transcript_path']], [event.tool_input, ['file_path', 'notebook_path', 'path']]]) {
    if (from && typeof from === 'object') for (const f of fields) if (f in from) from[f] = windowsPath(from[f], distro);
  }
  return JSON.stringify(event);
}

const triedJustNow = () => { try { return Date.now() - fs.statSync(MARK).mtimeMs < QUIET_MS; } catch { return false; } };

// Resolves to { status, text }, or null without an answer. again: also when there was none a moment ago.
export function askWindows(method, route, body, { again = false } = {}) {
  if (!canAskWindows() || (!again && triedJustNow())) return Promise.resolve(null);
  return new Promise((resolve) => {
    const args = ['-s', '--noproxy', '*', '--connect-timeout', '0.5', '-m', '0.9', '-X', method, '-w', '\n%{http_code}', `http://127.0.0.1:${PORT}${route}`];
    if (body) args.push('-H', 'Content-Type: application/json', '-H', 'Expect:', '--data-binary', '@-');
    const child = spawn(CURL, args, { cwd: path.dirname(CURL), stdio: ['pipe', 'pipe', 'ignore'] }); // Windows programs do not like a Linux folder
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (c) => { out += c; });
    child.stdin.on('error', () => {});
    const done = () => {
      const at = out.lastIndexOf('\n'), status = Number(out.slice(at + 1));
      try { if (status) fs.rmSync(MARK, { force: true }); else fs.writeFileSync(MARK, ''); } catch {}
      resolve(status ? { status, text: out.slice(0, at) } : null);
    };
    child.on('error', done);
    child.on('close', done);
    child.stdin.end(body || '');
  });
}
