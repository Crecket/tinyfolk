// The small pictures in the window where someone chooses a theme.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { lookOfTheme } from '../scripts/theme-look.js';
import { ROOT, startServer, until } from './server.js';

let server;
before(async () => { server = await startServer(); });
after(() => server.stop());
const ask = (id) => fetch(`${server.at}/previews/${id}.jpg`);

test('each of our themes has a picture', async () => {
  for (const file of fs.readdirSync(path.join(ROOT, 'themes')).filter((f) => f.endsWith('.json'))) {
    const answer = await ask(path.basename(file, '.json'));
    assert.equal(answer.status, 200, `${file} has none: run node scripts/site-picture.js`);
    assert.equal(answer.headers.get('content-type'), 'image/jpeg');
  }
});

test('the pictures show our themes as they are now', () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8'), made = JSON.parse(read('themes/previews/made.json'));
  const old = fs.readdirSync(path.join(ROOT, 'themes')).filter((f) => f.endsWith('.json')).map((f) => path.basename(f, '.json')).filter((id) => made[id]?.look !== lookOfTheme(id, read));
  assert.deepEqual(old, [], `these look different from their pictures. Take them again, and look at them: ${old.map((id) => `node scripts/site-picture.js ${id}`).join(' && ')}`);
});

test("someone's own theme uses the picture in its own folder, and may have none", async () => {
  const home = path.join(server.themes, 'pirates');
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, 'theme.json'), JSON.stringify({ name: 'Pirates', extends: 'fantasy' }));
  assert(await until(async () => (await server.get('/themes')).themes.some((t) => t.id === 'pirates')), 'the theme did not load');
  assert.equal((await ask('pirates')).status, 404);
  fs.writeFileSync(path.join(home, 'preview.jpg'), 'a picture');
  assert.equal(await (await ask('pirates')).text(), 'a picture');
});

test('nothing else can be read that way', async () => {
  for (const id of ['nobody', '..%2F..%2Fpackage', '%2e%2e/fantasy']) assert.equal((await ask(id)).status, 404);
});

test('themes are listed by name', async () => {
  const names = (await server.get('/themes')).themes.map((t) => t.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })));
});
