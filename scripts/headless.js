// A browser without a window, for taking pictures of the page. It talks to Chrome, Edge or Chromium over a pipe, so it needs no
// package. It draws without the graphics card, so 3D is slow but the same everywhere.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const has = (file) => { try { return fs.statSync(file).isFile(); } catch { return false; } };

// TINYFOLK_BROWSER, a browser that is installed, or one that Playwright downloaded.
export function findBrowser() {
  if (process.env.TINYFOLK_BROWSER) return process.env.TINYFOLK_BROWSER;
  const home = os.homedir(), env = process.env, found = [];
  const inPath = (name) => (env.PATH || '').split(path.delimiter).map((dir) => path.join(dir, name));
  if (process.platform === 'win32') for (const base of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)) found.push(path.join(base, 'Google/Chrome/Application/chrome.exe'), path.join(base, 'Microsoft/Edge/Application/msedge.exe'), path.join(base, 'Chromium/Application/chrome.exe'));
  else if (process.platform === 'darwin') for (const app of ['Google Chrome', 'Microsoft Edge', 'Chromium']) found.push(`/Applications/${app}.app/Contents/MacOS/${app}`);
  else for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) found.push(...inPath(name));
  const cache = env.PLAYWRIGHT_BROWSERS_PATH || { win32: path.join(env.LOCALAPPDATA || home, 'ms-playwright'), darwin: path.join(home, 'Library/Caches/ms-playwright') }[process.platform] || path.join(home, '.cache/ms-playwright');
  let kept = [];
  try { kept = fs.readdirSync(cache).filter((d) => d.startsWith('chromium')).sort((a, b) => b.includes('headless') - a.includes('headless') || b.localeCompare(a, 'en', { numeric: true })); } catch {}
  for (const dir of kept) for (const sub of fs.readdirSync(path.join(cache, dir))) for (const name of ['chrome-headless-shell', 'chrome-headless-shell.exe', 'chrome', 'chrome.exe', 'Chromium.app/Contents/MacOS/Chromium']) found.push(path.join(cache, dir, sub, name));
  return found.find(has) || '';
}

// Returns { page({ width, height, before, phone }), close() }. before: code that runs before the page's own. phone: a small screen with touch. card: draw with the graphics card.
export async function openBrowser(file, { card = false } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-browser-'));
  const args = ['--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', ...(card ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
  if (!/headless/.test(path.basename(file))) args.push('--headless=new');
  const child = spawn(file, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const [, , , out, back] = child.stdio, waiting = new Map(), listeners = new Map();
  let last = 0, text = '', gone = null;
  const fail = (why) => { gone = gone || new Error(why); for (const w of waiting.values()) w.no(gone); waiting.clear(); };
  child.on('error', (e) => fail(`The browser did not start: ${e.message}`));
  child.on('exit', (code, signal) => fail(`The browser stopped (${signal || code}).`));
  out.on('error', () => {});
  back.setEncoding('utf8');
  back.on('data', (chunk) => {
    text += chunk;
    for (let end = text.indexOf('\0'); end >= 0; end = text.indexOf('\0')) {
      const m = JSON.parse(text.slice(0, end)); text = text.slice(end + 1);
      const w = waiting.get(m.id);
      if (w) { waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.yes(m.result); } else if (m.method) listeners.get(m.sessionId)?.(m.method, m.params);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((yes, no) => {
    if (gone) { no(gone); return; }
    waiting.set(++last, { yes, no });
    out.write(`${JSON.stringify({ id: last, method, params, ...(sessionId && { sessionId }) })}\0`);
  });

  async function page({ width, height, before = '', phone = false }) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const errors = [], ask = (method, params) => send(method, params, sessionId);
    listeners.set(sessionId, (method, p) => { if (method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text); });
    const size = (w, h) => ask('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
    await ask('Page.enable'); await ask('Runtime.enable'); await size(width, height);
    if (phone) await ask('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    if (before) await ask('Page.addScriptToEvaluateOnNewDocument', { source: before });
    // Runs a function in the page and returns its answer, also when that takes a while.
    const run = async (fn, ...given) => {
      const { result, exceptionDetails: bad } = await ask('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(given)})`, awaitPromise: true, returnByValue: true });
      if (bad) throw new Error(bad.exception?.description || bad.text);
      return result.value;
    };
    const until = async (fn, seconds, what) => {
      const end = Date.now() + seconds * 1000;
      while (!(await run(fn).catch(() => false))) { if (Date.now() > end) throw new Error(`Waited ${seconds} seconds for ${what}. ${errors[0] || ''}`); await new Promise((r) => setTimeout(r, 150)); }
    };
    // Before its first frame, and when a busy computer takes the graphics away for a moment, a 3D world shows signs and names only.
    const drawn = () => { const painter = typeof world !== 'undefined' && world?.painter?.(); return !painter || (painter.ready() && !painter.gl.isContextLost()); };
    // A picture as PNG, or as JPEG of the given quality.
    const picture = async (clip, jpeg) => {
      if (!(await run(drawn))) { await until(drawn, 60, 'the 3D world to be drawn: too much runs at once'); await new Promise((r) => setTimeout(r, 2000)); }
      return shot(clip, jpeg);
    };
    const shot = async (clip, jpeg) => Buffer.from((await ask('Page.captureScreenshot', { ...(jpeg ? { format: 'jpeg', quality: jpeg } : { format: 'png' }), ...(clip && { clip: { ...clip, scale: 1 } }) })).data, 'base64');
    // Real input: a click at a place in the page, and a key by its name, such as 'Tab' or 'ArrowDown'.
    const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await ask('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    const press = async (key) => { const code = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key] || key.toUpperCase().charCodeAt(0); for (const type of ['keyDown', 'keyUp']) await ask('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, ...(type === 'keyDown' && (key.length === 1 || key === 'Enter') && { text: key === 'Enter' ? '\r' : key }) }); };
    // Fingers that go from one place to another together: [[[x, y], [x, y]], ...]. One that stays is a tap.
    const touch = async (moves, steps = 12) => {
      const at = (k) => moves.map(([a, b], id) => ({ x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, id })), still = moves.every(([a, b]) => a.join() === b.join());
      await ask('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      if (!still) for (let i = 1; i <= steps; i++) await ask('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / steps) });
      await ask('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const leave = () => { listeners.delete(sessionId); return send('Target.closeTarget', { targetId }).catch(() => {}); };
    return { leave, ask, go: (url) => ask('Page.navigate', { url }), run, until, picture, click, touch, press, size, errors };
  }

  async function close() {
    const ended = new Promise((r) => child.once('exit', r));
    if (child.exitCode === null && !gone) { send('Browser.close').catch(() => {}); await Promise.race([ended, new Promise((r) => setTimeout(r, 3000))]); }
    child.kill();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
  return { page, close };
}
