// The theme on tinyfolk.dev and the one in Tinyfolk itself stay the same: site/sync.js, extension/site.js and extension/background.js together, with a real server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import vm from 'node:vm';
import { ROOT, sleep, startServer, until } from './server.js';

const code = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const event = () => { const all = []; return { addListener: (f) => all.push(f), fire: (...a) => all.forEach((f) => f(...a)) }; };
let server, chrome;
before(async () => { server = await startServer(); chrome = extension(); });
after(async () => { chrome.stop(); await server.stop(); });

// The background of the extension, and what a browser gives it and its scripts in pages.
function extension() {
  const onConnect = event(), sockets = [];
  const browser = {
    runtime: { onConnect, onMessage: event(), connect({ name }) {
      const ends = [0, 1].map(() => ({ name, onMessage: event(), onDisconnect: event() }));
      ends.forEach((end, i) => { end.postMessage = (msg) => setTimeout(() => ends[1 - i].onMessage.fire(structuredClone(msg))); });
      onConnect.fire(ends[1]);
      return ends[0];
    } },
    commands: { onCommand: event() },
  };
  class Socket extends WebSocket { constructor(url) { super(url); sockets.push(this); } }
  vm.runInNewContext(code('extension/background.js').replaceAll('127.0.0.1:4747', `127.0.0.1:${server.port}`), { chrome: browser, WebSocket: Socket, fetch, setTimeout: (f, ms) => setTimeout(f, ms).unref(), clearTimeout, console, URL });
  return { browser, stop: () => sockets.forEach((s) => s.close()) };
}

// A tab with the website. here: with the extension, which starts later than the page.
async function tab(themes, { here = true, first = null } = {}) {
  const origin = 'https://tinyfolk.dev', heard = [], messages = event(), store = new Map();
  const window = { postMessage: (data) => setTimeout(() => messages.fire({ source: window, origin, data: structuredClone(data) })) };
  window.top = window;
  const world = { window, location: { origin }, setTimeout, console, Date, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, addEventListener: (name, f) => { if (name === 'message') messages.addListener(f); } };
  const page = vm.createContext({ ...world });
  vm.runInContext(code('site/sync.js'), page);
  if (first) page.FolkSync.choose(first);
  page.FolkSync.follow(themes, (id) => heard.push(id));
  await sleep(20);
  if (here) vm.runInNewContext(code('extension/site.js'), { ...world, chrome: chrome.browser });
  return { heard, choose: page.FolkSync.choose, kept: page.FolkSync.kept };
}
const current = async () => (await server.get('/themes')).current;

test('the website takes over the theme of Tinyfolk, and later changes to it', async () => {
  await server.post('/theme', { id: 'space' });
  const site = await tab(['space', 'neon']);
  assert(await until(() => site.heard.at(-1) === 'space'));
  await server.post('/theme', { id: 'neon' });
  assert(await until(() => site.heard.at(-1) === 'neon'));
  assert.equal(site.kept(), 'neon');
});

test('a choice on the website changes Tinyfolk, and every other tab', async () => {
  const [one, other] = [await tab(['space', 'desk']), await tab(['space', 'desk'])];
  one.choose('desk');
  assert(await until(async () => (await current()) === 'desk'));
  assert(await until(() => other.heard.at(-1) === 'desk'));
  assert(!one.heard.includes('space'), 'it does not go back and forth');
});

test('a choice from before the extension was there still counts', async () => {
  const site = await tab(['space', 'desk'], { first: 'space' });
  assert(await until(async () => (await current()) === 'space'));
  await sleep(100);
  assert.deepEqual(site.heard, []);
});

test('the website does not hear of a theme it does not have', async () => {
  const site = await tab(['neon']);
  await sleep(300);
  assert.deepEqual(site.heard, []);
});

test('without the extension nothing leaves the website', async () => {
  const site = await tab(['space', 'fridge'], { here: false });
  site.choose('fridge');
  await sleep(200);
  assert.equal(await current(), 'space');
  assert.equal(site.kept(), 'fridge');
});
