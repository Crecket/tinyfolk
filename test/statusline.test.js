// The status line of Claude Code: who gets a room and for how long, what it prints, and turning it on and off.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { TIMES, arrange, restText } from '../statusline/places.js';
import { cut, pad, widthOf, wrap } from '../statusline/text.js';
import { ROOT, startServer, until } from './server.js';

const ME = { id: 'me', role: 'main', state: 'working', activity: 'delegating' };
const helper = (id, activity = 'reading', more = {}) => ({ id, parent: 'me', state: 'working', activity, ...more });
const roomOf = (m) => (m.state === 'sleepy' ? 'rest' : m.activity);
const ids = (kept) => kept.places.map((p) => p.id);
// Runs it again and again like Claude Code does. people(t) is who is there at that moment.
function play(people, { slots = 3, from = 0, to, step = 500, before = null, each = () => {} }) {
  let kept = before;
  for (let t = from; t <= to; t += step) { const was = kept; kept = arrange(kept, ME, people(t), 1e6 + t, slots, roomOf); each(kept, was, t); }
  return kept;
}

test('a busy session: nobody changes place while they work, and a place changes hands at most once every ten seconds', () => {
  let n = 7; // the same made-up session every time
  const dice = () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
  const acts = ['reading', 'searching', 'editing', 'testing', 'running'], crowd = Array.from({ length: 30 }, (_, i) => { const start = dice() * 240e3; return { id: `h${i}`, start, end: start + 3e3 + dice() * 60e3 }; });
  const now = (t) => crowd.filter((h) => t >= h.start && t < h.end).map((h) => helper(h.id, acts[Math.floor(dice() * acts.length)], { born: h.start }));
  const given = {}, moved = {};
  let handed = 0;
  play(now, { to: 300e3, each: (kept, was, t) => {
    for (const [i, p] of kept.places.entries()) {
      const old = was?.places[i];
      if (p.id && p.id !== old?.id) { assert(!(i in given) || t - given[i] >= TIMES.hold, `place ${i} changed hands after ${t - given[i]} ms`); given[i] = t; handed++; }
      if (old?.id && p.id !== old.id) { const h = crowd.find((c) => c.id === old.id); assert(t >= h.end, `${old.id} lost its place while at work`); }
      if (p.id && p.id === old?.id && roomOf(p.shown) !== roomOf(old.shown)) { assert(!(p.id in moved) || t - moved[p.id] >= TIMES.settle, `${p.id} moved twice in a moment`); moved[p.id] = t; }
    }
    assert.equal(new Set(ids(kept).filter(Boolean)).size, ids(kept).filter(Boolean).length, 'nobody is there twice');
  } });
  assert(handed > 8, 'the test has to be busy');
});

test('real work comes first when not everyone fits, and the rest is counted', () => {
  const kept = arrange(null, ME, [helper('a'), helper('b', 'testing'), helper('c'), helper('d', 'editing'), helper('e', 'reading', { state: 'sleepy' })], 1e6, 2, roomOf);
  assert.deepEqual(ids(kept), ['b', 'd']);
  assert.equal(restText(kept.rest), '2 more: 2 reading');
  assert.equal(restText([]), '');
});

test('someone stays a few seconds after the work ends, and the others do not move up', () => {
  const people = (t) => [...(t < 2000 ? [helper('a')] : []), helper('b')];
  assert.deepEqual(ids(play(people, { to: 6000 })), ['a', 'b', null]);
  assert.deepEqual(ids(play(people, { to: 9000 })), [null, 'b', null]);
});

test('who needs an answer gets a place right away, also from another session', () => {
  const full = play(() => [helper('a', 'editing'), helper('b'), helper('c', 'testing')], { to: 1000 });
  const call = { id: 'other', role: 'main', state: 'alert', activity: 'asking' };
  const kept = arrange(full, ME, [helper('a', 'editing'), helper('b'), helper('c', 'testing'), call], 1e6 + 1500, 3, roomOf);
  assert.deepEqual(ids(kept), ['a', 'c', 'other'], 'in place of the one who only reads');
  assert.deepEqual(kept.rest.map((m) => m.id), ['b']);
});

test('a quick look in another room does not move anyone, and longer work does', () => {
  const at = (t) => [helper('a', t > 2000 && t < 4000 ? 'reading' : t > 10000 ? 'testing' : 'editing')], rooms = new Map();
  play(at, { to: 15000, each: (kept, _, t) => rooms.set(t, kept.places[0].shown.activity) });
  assert.equal(rooms.get(3500), 'editing');
  assert.equal(rooms.get(12000), 'editing');
  assert.equal(rooms.get(14000), 'testing');
});

test('text fits its place, whatever is in it', () => {
  assert.equal(cut('a long name', 6), 'a lon…');
  assert.equal(widthOf(pad('日本語の名前', 7)), 7);
  assert.equal(cut('x\x1b[2J\ny', 10), 'x [2J y');
  assert.deepEqual(wrap('one two three four', 8, 2), ['one two', 'three f…']);
});

const run = (args, { input = '', env = {} }) => new Promise((done) => {
  const child = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, WSL_DISTRO_NAME: '', ...env } });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
  child.on('close', (code) => done({ code, out }));
  child.stdin.on('error', () => {}).end(input);
});
const folder = (t) => { const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tinyfolk-line-')); t.after(() => fs.rmSync(home, { recursive: true, force: true })); return home; };
const bare = (out) => out.replace(new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, 'g'), '');
const show = (env, input = { session_id: 'me', cwd: '/work/shop' }) => run(['statusline/line.js'], { input: typeof input === 'string' ? input : JSON.stringify(input), env: { COLUMNS: '150', LINES: '50', ...env } });

test('it shows you and your helpers, in every theme and at every width', async (t) => {
  const s = await startServer(), data = folder(t);
  t.after(s.stop);
  await s.event('me', 'UserPromptSubmit', { prompt: 'hello' });
  await s.event('me', 'PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/work/shop/cart.js' } });
  await s.event('me', 'SubagentStart', { agent_id: 'kid', agent_type: 'Explore' });
  await until(() => s.worker('kid'));
  const env = { TINYFOLK_PORT: String(s.port), TINYFOLK_DATA: data };
  for (const { id } of (await s.get('/themes')).themes) {
    await s.post('/theme', { id });
    const kid = await s.worker('kid'), { code, out } = await show(env), lines = bare(out).trimEnd().split('\n');
    assert.equal(code, 0);
    assert.equal(lines.length, 10, `${id}: nine rows of picture and one of names`);
    assert(lines[9].includes(kid.name) && out.includes('cart.js'), id);
  }
  for (const width of [12, 40, 60, 80, 100, 220]) for (const line of bare((await show({ ...env, COLUMNS: String(width) })).out).split('\n')) assert(widthOf(line) <= width - 4, `${widthOf(line)} in ${width}`);
  assert.equal(bare((await show({ ...env, COLUMNS: '40' })).out).trim().split('\n').length, 1, 'a narrow window has one line of text');
  assert.equal(bare((await show({ ...env, LINES: '15' })).out).trim().split('\n').length, 1, 'and so has a low one');
});

test('without a server, and with input that makes no sense, it still ends well', async (t) => {
  const env = { TINYFOLK_PORT: '9', TINYFOLK_DATA: folder(t) };
  const { code, out } = await show(env);
  assert.equal(code, 0);
  assert.match(bare(out), /shop/);
  for (const input of ['', 'nonsense', '[]', 'null', '{"session_id":{}}']) assert.equal((await show(env, input)).code, 0, input);
});

test('setup turns it on below the one that was there, and puts that back', async (t) => {
  const home = folder(t), file = path.join(home, 'settings.json'), env = { CLAUDE_CONFIG_DIR: home, TINYFOLK_DATA: path.join(home, 'data'), TINYFOLK_PORT: '9' }, before = { statusLine: { type: 'command', command: 'echo mine', padding: 1 } };
  const settings = () => JSON.parse(fs.readFileSync(file, 'utf8')), setup = (...args) => run(['scripts/setup.js', ...args], { env });
  fs.writeFileSync(file, JSON.stringify(before));
  await setup();
  assert.deepEqual(settings().statusLine, before.statusLine, 'it is not on by itself');
  await setup('--statusline');
  const on = settings().statusLine;
  assert.match(on.command, /statusline\/line\.js/);
  assert.equal(on.padding, 1);
  await setup('--statusline');
  assert.deepEqual(settings().statusLine, on, 'a second time changes nothing');
  assert.equal(bare((await show(env)).out).split('\n')[0], 'mine');
  await setup('--no-statusline');
  assert.deepEqual(settings().statusLine, before.statusLine);
  assert(settings().hooks.Stop, 'the hooks stay');
  await setup('--statusline');
  await setup('--uninstall');
  assert.deepEqual(settings(), { ...before, hooks: {} });
  fs.writeFileSync(file, '{}');
  await setup('--statusline');
  await setup('--no-statusline');
  assert(!('statusLine' in settings()));
});
