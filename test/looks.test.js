// How a character's looks are put together from the theme: the code the page and the extension share.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/sprite.js';

const { inShades } = globalThis.FolkSprite;

test('shades keep dark dark and light light', () => {
  const ink = ['#101010', '#808080', '#f0f0f0'];
  assert.equal(inShades('#000000', ink), '#101010');
  assert.equal(inShades('#ffffff', ink), '#f0f0f0');
  const [red, yellow] = ['#a01010', '#ffe060'].map((c) => parseInt(inShades(c, ink).slice(1, 3), 16));
  assert(red < yellow);
});

test('shades leave alone what is no colour', () => assert.equal(inShades('skin', ['#000000', '#ffffff']), 'skin'));
