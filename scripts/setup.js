#!/usr/bin/env node
// Connects Claude Code to this copy of the repo: adds the hooks, picks a theme and links the naming skill.
//   node scripts/setup.js              ask each step (Enter accepts the default)
//   node scripts/setup.js --yes        accept every default
//   node scripts/setup.js --uninstall  remove the hooks and the skill link again, and stop the server they started
//   node scripts/setup.js --docker     only the hooks, which send events without Node.js; compose.yaml runs this in the container
//   node scripts/setup.js --print-hooks  print a settings block with the hooks, for claude --settings <file>
//   node scripts/setup.js --force-hooks  add the hooks even when an old install as a plugin sends the events too
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { createThemes, DEFAULT_THEME, OWN_FOLDER } from '../server/themes.js';
import { ROOT, DATA_FOLDER, bringOldFiles } from '../server/folders.js';

// Each event goes through send.js with an absolute path: exec form runs node with no shell.
// A session that starts goes through start.js, which also starts the server when it does not run yet.
const SEND = path.join(ROOT, 'hooks', 'send.js'), START = path.join(ROOT, 'hooks', 'start.js');
const TINYFOLK_SETTINGS = path.resolve(process.env.TINYFOLK_SETTINGS || path.join(DATA_FOLDER, 'settings.json'));
const CONFIG = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const SETTINGS = path.join(CONFIG, 'settings.json');
// The naming skill is linked (not copied) into the user's skills, so every project can use it.
const SKILL = path.join(ROOT, '.claude', 'skills', 'folk-naming');
const SKILL_LINK = path.join(CONFIG, 'skills', 'folk-naming');
const EVENTS = ['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied', 'Notification', 'Stop', 'StopFailure', 'Interrupt', 'SubagentStart', 'SubagentStop', 'PreCompact'];
const TOOL_EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied'];
const args = process.argv.slice(2);
const docker = args.includes('--docker'), yes = args.includes('--yes') || docker;
const PORT = process.env.TINYFOLK_PORT || 4747;

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.log(`tinyfolk needs Node.js 24 or newer (found ${process.version}).`);
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
async function ask(question, fallback) {
  if (yes) return fallback;
  let answer;
  try { answer = (await rl.question(`${question} `)).trim(); }
  catch (err) {
    if (err.name !== 'AbortError') throw err;
    console.log('\nSetup cancelled.');
    process.exit(130);
  }
  return answer || fallback;
}
const yesNo = async (question) => /^y/i.test(await ask(`${question} [Y/n]`, 'y'));

// ---------- settings.json ----------

function loadSettings() {
  if (!fs.existsSync(SETTINGS)) return {};
  try { return JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); }
  catch (err) {
    console.log(`${SETTINGS} is not valid JSON (${err.message}). Fix it first; setup will not overwrite it.`);
    process.exit(1);
  }
}

function saveSettings(settings) {
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  const backup = `${SETTINGS}.tinyfolk-backup`;
  const exists = fs.existsSync(SETTINGS);
  if (!exists && fs.lstatSync(SETTINGS, { throwIfNoEntry: false })) { // writing here would replace the link itself
    console.log(`${SETTINGS} is a link to a file that cannot be reached from here${docker ? ', because only the .claude folder is in the container' : ''}. Nothing was changed.`);
    process.exit(1);
  }
  if (exists && !fs.existsSync(backup)) { fs.copyFileSync(SETTINGS, backup); giveBack(backup, SETTINGS); }
  // Write to the real file when settings.json is a link, and keep its permissions: it can hold keys.
  writeWhole(exists ? fs.realpathSync(SETTINGS) : SETTINGS, settings);
}

// In a container setup runs as root, so it can write whoever the files belong to. Whatever it makes then goes to the owner of `like`.
function giveBack(file, like) {
  if (process.getuid?.() !== 0) return;
  try { const { uid, gid } = fs.statSync(like); fs.chownSync(file, uid, gid); } catch (err) { console.log(`  Could not set the owner of ${file}: ${err.message}`); }
}

// Through a temporary file, so a crash never leaves half a file.
function writeWhole(file, value) {
  let mode = 0o600;
  try { mode = fs.statSync(file).mode & 0o777; } catch {}
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(tmp, mode);
  giveBack(tmp, fs.existsSync(file) ? file : path.dirname(file));
  fs.renameSync(tmp, file);
}

// Claude Code itself posts these to the server, so the computer needs no Node.js. The header is how we know them again.
const POSTED = { type: 'http', url: `http://127.0.0.1:${PORT}/event`, headers: { 'X-Sent-By': 'tinyfolk' }, timeout: 3 };
const hookEntry = (event, starts = true) => {
  const hook = docker ? POSTED : starts && event === 'SessionStart' ? { type: 'command', command: 'node', args: [START], timeout: 10 } : { type: 'command', command: 'node', args: [SEND], timeout: 3 };
  return TOOL_EVENTS.includes(event) ? { matcher: '*', hooks: [hook] } : { hooks: [hook] };
};

// Our hooks, also older ones: hook.sh from any copy named tinyfolk, and send.js and start.js from any such copy.
const mine = (text) => typeof text === 'string' && text.includes('tinyfolk');
const oursHook = (h) => {
  if (h?.type === 'http' && h.headers?.['X-Sent-By'] === 'tinyfolk') return true;
  const command = h?.command, script = h?.args?.[0];
  if (script === SEND || script === START) return true;
  if (mine(command) && command.endsWith('hook.sh')) return true;
  return mine(script) && /[\\/]hooks[\\/](send|start)\.js$/.test(script);
};
// Takes our hooks out of settings.hooks and returns how many there were. Other hooks in the same entry stay.
function removeOurs(settings) {
  let removed = 0;
  for (const [event, list] of Object.entries(settings.hooks || {})) {
    if (!Array.isArray(list)) continue;
    const kept = list.flatMap((entry) => {
      if (!Array.isArray(entry?.hooks)) return [entry];
      const others = entry.hooks.filter((h) => !oursHook(h));
      if (others.length === entry.hooks.length) return [entry];
      removed += entry.hooks.length - others.length;
      return others.length ? [{ ...entry, hooks: others }] : [];
    });
    if (kept.length) settings.hooks[event] = kept; else delete settings.hooks[event];
  }
  return removed;
}

// Replaces whatever tinyfolk hooks there are with the current ones, so running setup twice changes nothing.
function installHooks() {
  const settings = loadSettings();
  const before = JSON.stringify(settings.hooks || {});
  const removed = removeOurs(settings);
  settings.hooks ||= {};
  const events = docker ? EVENTS.filter((event) => event !== 'SessionStart') : EVENTS; // Claude Code cannot post that one; a session shows up at its first prompt anyway
  for (const event of events) (settings.hooks[event] ||= []).push(hookEntry(event));
  if (JSON.stringify(settings.hooks) === before) { console.log('  Hooks already installed.'); return; }
  saveSettings(settings);
  console.log(removed ? `  Replaced the tinyfolk hooks in ${SETTINGS}` : `  Added hooks for ${events.length} events to ${SETTINGS}`);
}

function uninstallHooks() {
  const settings = loadSettings();
  const removed = removeOurs(settings);
  if (removed) saveSettings(settings);
  console.log(removed ? `Removed tinyfolk hooks from ${SETTINGS}` : 'No tinyfolk hooks found.');
}

// ---------- naming skill ----------

const samePath = (a, b) => path.resolve(a) === path.resolve(b);

function linkSkill() {
  let current = null;
  try { current = fs.readlinkSync(SKILL_LINK); } catch (err) {
    if (err.code === 'EINVAL') { console.log(`  ${SKILL_LINK} exists and is not a link; left it alone.`); return; }
  }
  if (current && samePath(current, SKILL)) { console.log('  Naming skill already linked.'); return; }
  try {
    if (current) fs.unlinkSync(SKILL_LINK);
    fs.mkdirSync(path.dirname(SKILL_LINK), { recursive: true });
    fs.symlinkSync(SKILL, SKILL_LINK, process.platform === 'win32' ? 'junction' : 'dir'); // a junction needs no admin rights
  } catch (err) { console.log(`  Could not link the naming skill: ${err.message}`); return; }
  console.log(`  Linked the folk-naming skill into ${path.dirname(SKILL_LINK)}`);
}

function unlinkSkill() {
  try { if (samePath(fs.readlinkSync(SKILL_LINK), SKILL)) { fs.unlinkSync(SKILL_LINK); console.log('Removed the folk-naming skill link.'); } } catch {}
}

// ---------- an old install as a plugin, which was possible before version 3 ----------

// The tinyfolk plugin ids that are installed, and not turned off in user settings. Both that and
// these hooks would send every event, so the server would see it twice. installed_plugins.json is
// Claude Code's own file and undocumented in detail; when it cannot be read we assume no plugin.
function installedPlugin() {
  let installed = {};
  try { installed = JSON.parse(fs.readFileSync(path.join(CONFIG, 'plugins', 'installed_plugins.json'), 'utf8')).plugins || {}; } catch { return []; }
  const enabled = loadSettings().enabledPlugins || {};
  return Object.keys(installed).filter((id) => id.startsWith('tinyfolk@') && enabled[id] !== false);
}

// ---------- helpers ----------

// On WSL, show the extension folder as the path Windows browsers use to open it.
const distro = process.env.WSL_DISTRO_NAME;
const shown = (p) => (distro ? `\\\\wsl.localhost\\${distro}${p.replaceAll('/', '\\')}` : p);

// The server's settings file (see server/server.js). null when there is none yet, undefined when it is broken.
function readSettings() {
  let text;
  try { text = fs.readFileSync(TINYFOLK_SETTINGS, 'utf8'); } catch { return null; }
  try { const s = JSON.parse(text); return s && typeof s === 'object' && !Array.isArray(s) ? s : undefined; } catch { return undefined; }
}

function themes() {
  const own = process.env.TINYFOLK_THEMES || path.join(path.dirname(TINYFOLK_SETTINGS), OWN_FOLDER);
  return Object.entries(createThemes({ dir: ROOT, own }).load()).map(([id, t]) => ({ id, name: t.name || id }));
}

// ---------- main ----------

// Prints a settings block with the hooks, for testing one session with a server that already runs: claude --settings <file>
if (args.includes('--print-hooks')) {
  const hooks = Object.fromEntries(EVENTS.map((event) => [event, [hookEntry(event, false)]]));
  console.log(JSON.stringify({ hooks }, null, 2));
  rl.close();
  process.exit(0);
}

// Stops the server when our own hooks started it. One that was started by hand stays.
async function stopServer() {
  const ask = (method, route) => new Promise((done) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: route, timeout: 1000, agent: false }, (res) => { let text = ''; res.on('data', (c) => { text += c; }).on('end', () => done(text)); });
    req.on('timeout', () => req.destroy()).on('error', () => done('')).end();
  });
  let info = {};
  try { info = JSON.parse(await ask('GET', '/version')); } catch {}
  if (info.name !== 'tinyfolk' || info.root !== ROOT || !['session', 'plugin'].includes(info.startedBy)) return; // 'plugin' is what versions before 3 say
  await ask('POST', '/shutdown');
  console.log('Stopped the server.');
}

if (args.includes('--uninstall')) {
  uninstallHooks();
  if (!docker) { unlinkSkill(); await stopServer(); }
  rl.close();
  process.exit(0);
}

if (docker) {
  if (installedPlugin().length && !args.includes('--force-hooks')) {
    console.log('Tinyfolk is also installed as a plugin, the old way, and every event would arrive twice. Take that out first with: claude plugin uninstall tinyfolk   Then run this again.');
    process.exit(1);
  }
  installHooks();
  console.log(`Done. Start a new Claude Code session and send a message, then look at http://localhost:${PORT}`);
  rl.close();
  process.exit(0);
}

if (!yes && !process.stdin.isTTY) {
  console.log('Setup asks questions and needs a terminal for that. Run node scripts/setup.js --yes to accept the defaults.');
  process.exit(1);
}

console.log('tinyfolk setup\n');
const plugin = installedPlugin();
if (plugin.length) {
  console.log(`Tinyfolk is also installed as a plugin (${plugin.join(', ')}), the old way. With these hooks as well, every event would arrive twice.`);
  console.log('Take that out first with: claude plugin uninstall tinyfolk   Then run this setup again.');
  const kept = path.join(CONFIG, 'plugins', 'data', 'tinyfolk-tinyfolk', OWN_FOLDER);
  if (fs.existsSync(kept) && fs.readdirSync(kept).length) console.log(`Themes you made yourself are in ${kept}. Copy them to ${path.join(DATA_FOLDER, OWN_FOLDER)} before you take it out.`);
  console.log('');
}

// 1. Hooks
if (plugin.length && !args.includes('--force-hooks')) console.log('1. Hooks: skipped because of the old install. Run with --force-hooks to add them anyway.');
else if (await yesNo(`1. Show folk for all your Claude Code sessions? (adds hooks to ${SETTINGS})`)) installHooks();
else console.log('  Skipped. Run setup again any time.');

// 2. Theme
bringOldFiles();
const list = themes();
const saved = readSettings();
const current = saved?.theme || (() => { try { return fs.readFileSync(path.join(DATA_FOLDER, '.theme'), 'utf8').trim(); } catch { return null; } })();
let chosen = list.find((t) => t.id === current) || list.find((t) => t.id === DEFAULT_THEME) || list[0];
if (list.length > 1) {
  console.log('\n2. Theme:');
  list.forEach((t, i) => console.log(`   ${i + 1}. ${t.name}${t.id === current ? ' (current)' : ''}`));
  const pick = await ask(`   Pick a number [${list.indexOf(chosen) + 1}]:`, '');
  chosen = list[Number(pick) - 1] || chosen;
  console.log(`  Theme: ${chosen.name} (switch any time on the page or in the extension)`);
} else {
  console.log(`\n2. Theme: ${chosen.name}`);
}
// A broken settings file is left alone: the server keeps its last good settings and the theme can be switched on the page.
if (saved === undefined) console.log(`  ${TINYFOLK_SETTINGS} is not valid JSON, theme not saved.`);
else writeWhole(TINYFOLK_SETTINGS, { layout: 'together', projects: {}, ...saved, theme: chosen.id });

// 3. Naming skill
if (plugin.length) console.log('\n3. Naming skill: skipped, the old install brings it.');
else if (await yesNo('\n3. Let your agents name their subagents? (links the folk-naming skill into your Claude skills)')) linkSkill();
else console.log('  Skipped.');

rl.close();

const ext = path.join(ROOT, 'extension');
console.log(`
Done. Next:
  The server starts with your next Claude Code session. To start it now: npm start
  Open:               http://localhost:${PORT}
  Chrome extension:   chrome://extensions > Developer mode > Load unpacked > ${shown(ext)}
  Firefox extension:  about:debugging#/runtime/this-firefox > Load Temporary Add-on > ${shown(path.join(ext, 'manifest.json'))}
New Claude Code sessions will show up as folk.`);
