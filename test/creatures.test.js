// The heads of animals, robots and things that take the place of a person's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const box = vm.createContext({ console });
vm.runInContext(read('extension/sprite.js'), box);
const S = box.FolkSprite;
for (const id of ['body/base', 'body/robe', 'body/suit', 'body/hunt-horse', 'hair/short', 'face/freckles', 'face/glasses', 'head/helmet', 'creature/fox']) S.add(id, JSON.parse(read(`sprites/parts/${id}.json`)));
const layers = (spec) => [...S.compose('someone', { hair: ['hair/short'], ...spec }).layers];

test('a creature has no hair or freckles, but keeps its clothes and glasses', () => {
  assert.deepEqual(layers({ creatures: ['creature/fox'], parts: ['body/robe', 'face/freckles', 'face/glasses'] }), ['body/base', 'body/robe', 'creature/fox', 'face/glasses']);
});

test('a hat that hides hair leaves the creature its head', () => {
  assert.ok(layers({ creatures: ['creature/fox'], parts: ['head/helmet'] }).includes('creature/fox'));
});

test('"person", an unknown creature or no list gives an ordinary person', () => {
  for (const creatures of [['person'], ['creature/nobody'], [], undefined]) assert.deepEqual(layers({ creatures }), ['body/base', 'hair/short']);
});

test('a suit takes the place of the body under it, and a horse does not', () => {
  assert.deepEqual(layers({ parts: ['body/suit'] }), ['body/suit', 'hair/short']);
  assert.deepEqual(layers({ parts: ['body/robe', 'body/hunt-horse'] }), ['body/base', 'body/robe', 'body/hunt-horse', 'hair/short']);
});
