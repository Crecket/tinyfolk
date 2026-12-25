#!/usr/bin/env node
// Checks the sprite files: palettes, the part index and every part's grid. Prints problems and exits 1 if there are any.
// Usage: node sprites/check.js [the sprites folder of someone's own theme]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonIn, short } from '../server/safe.js';

const OURS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : OURS;
const SLOTS = new Set('.OSsHhCcAaMmEW');
const LAYERS = ['back', 'body', 'creature', 'hair', 'head', 'face', 'prop'];
const BODY_STATES = { idle: 2, walk: 4, work: 2, sleep: 2, alert: 2, done: 2 };
const HEX = /^#[0-9a-fA-F]{6}$/;
const problems = [];
const problem = (where, what) => problems.push(short(`${where}: ${what}`, 400)); // a theme may come from a stranger, and Claude reads this

function readJson(file) {
  try { return readJsonIn(ROOT, file); } catch (err) { problem(path.relative(ROOT, file), err.message); return null; }
}

const isPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger);

function checkPalettes() {
  const p = readJson(path.join(ROOT, 'palettes.json'));
  if (!p) return;
  for (const slot of ['O', 'E', 'W', 'M', 'm']) if (!HEX.test((p.fixed || {})[slot])) problem('palettes.json', `fixed.${slot} is not a #rrggbb colour`);
  for (const ramp of ['skin', 'hair', 'cloth', 'accent']) {
    const list = (p.ramps || {})[ramp];
    if (!Array.isArray(list) || !list.length) { problem('palettes.json', `ramps.${ramp} is missing or empty`); continue; }
    list.forEach((pair, i) => {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(c => HEX.test(c))) problem('palettes.json', `ramps.${ramp}[${i}] should be two #rrggbb colours`);
    });
  }
}

function checkFrame(where, rows, [w, h]) {
  if (!Array.isArray(rows) || rows.length !== h) return problem(where, `has ${rows && rows.length} rows, expected ${h}`);
  rows.forEach((row, y) => {
    if (typeof row !== 'string' || row.length !== w) return problem(where, `row ${y} has ${row && row.length} characters, expected ${w}`);
    const bad = [...row].filter(ch => !SLOTS.has(ch));
    if (bad.length) problem(where, `row ${y} uses unknown slot characters: ${[...new Set(bad)].join(' ')}`);
  });
}

function checkPart(layer, id, part) {
  const where = `parts/${layer}/${id}.json`;
  const size = part.size;
  if (!isPoint(size)) return problem(where, 'size should be [width, height]');
  const expected = layer === 'prop' ? [8, 8] : [16, 16];
  if (size[0] !== expected[0] || size[1] !== expected[1]) problem(where, `size is ${size.join('x')}, expected ${expected.join('x')}`);
  if (!part.frames || typeof part.frames !== 'object') return problem(where, 'has no frames');
  if (!part.frames.default) problem(where, 'has no default frames');
  for (const [state, list] of Object.entries(part.frames)) {
    if (!Array.isArray(list) || !list.length) { problem(where, `${state} has no frames`); continue; }
    list.forEach((rows, i) => checkFrame(`${where} ${state}[${i}]`, rows, size));
  }
  if (part.origin !== undefined && !isPoint(part.origin)) problem(where, 'origin should be [x, y]');
  if (part.brim !== undefined && !(Number.isInteger(part.brim) && part.brim >= 0 && part.brim < size[1])) problem(where, 'brim should be a row number inside the part');
  if (part.hides !== undefined && !(Array.isArray(part.hides) && part.hides.every(l => LAYERS.includes(l)))) problem(where, 'hides should list layer names');
  if (part.coats !== undefined && !(Array.isArray(part.coats) && part.coats.every(c => c && Object.entries(c).every(([slot, v]) => SLOTS.has(slot) && HEX.test(v))))) problem(where, 'coats should be a list such as [{ "S": "#d8763a", "H": "#f4ead8" }]');
  if (layer === 'creature' && !part.frames.sleep) problem(where, 'has no sleep frames, so it sleeps with its eyes open');
  if (layer === 'prop') {
    if (!isPoint(part.grip) || part.grip[0] >= size[0] || part.grip[1] >= size[1] || part.grip.some(v => v < 0)) problem(where, 'grip should be [x, y] inside the prop');
  }
  if (layer === 'body') checkBody(where, part);
}

function checkBody(where, part) {
  for (const [state, count] of Object.entries(BODY_STATES)) {
    const frames = part.frames[state];
    if (!frames) { problem(where, `missing state ${state}`); continue; }
    if (frames.length !== count) problem(where, `${state} has ${frames.length} frames, expected ${count}`);
    const anchors = (part.anchors || {})[state];
    if (!Array.isArray(anchors) || anchors.length !== frames.length) { problem(where, `anchors.${state} should have one entry per frame`); continue; }
    anchors.forEach((a, i) => {
      for (const key of ['head', 'hand']) if (!isPoint(a[key])) problem(where, `anchors.${state}[${i}].${key} should be [x, y]`);
      if (a.body !== undefined && !isPoint(a.body)) problem(where, `anchors.${state}[${i}].body should be [x, y]`);
    });
  }
}

// A theme of someone's own has no list of parts: every file in its folder counts.
function checkOwnParts() {
  for (const layer of LAYERS) {
    const dir = path.join(ROOT, 'parts', layer);
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : []) {
      const part = readJson(path.join(dir, f));
      if (part) checkPart(layer, f.slice(0, -5), part);
    }
  }
}

// Tiles and furniture: every row as wide as the size says. Their colours belong to the theme.
function checkPictures() {
  for (const kind of ['tiles', 'furniture']) {
    const dir = path.join(ROOT, kind);
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : []) {
      const a = readJson(path.join(dir, f)), where = `${kind}/${f}`;
      if (!a) continue;
      if (!isPoint(a.size) || a.size.some((v) => v < 1)) { problem(where, 'size should be [width, height]'); continue; }
      const frames = a.frames?.default;
      if (!Array.isArray(frames) || !frames.length) { problem(where, 'has no default frames'); continue; }
      frames.forEach((rows, i) => {
        if (!Array.isArray(rows) || rows.length !== a.size[1]) problem(where, `frame ${i} has ${rows?.length} rows, expected ${a.size[1]}`);
        else rows.forEach((row, y) => { if (row?.length !== a.size[0]) problem(where, `frame ${i} row ${y} has ${row?.length} characters, expected ${a.size[0]}`); });
      });
    }
  }
}

function checkParts() {
  const index = readJson(path.join(ROOT, 'parts', 'index.json'));
  if (!index) return;
  for (const layer of Object.keys(index)) if (!LAYERS.includes(layer)) problem('parts/index.json', `unknown layer ${layer}`);
  if (!(index.body || []).includes('base')) problem('parts/index.json', 'body/base is required');
  for (const layer of LAYERS) {
    const listed = index[layer] || [];
    const dir = path.join(ROOT, 'parts', layer);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)) : [];
    for (const id of files) if (!listed.includes(id)) problem('parts/index.json', `${layer}/${id} has a file but is not listed`);
    for (const id of listed) {
      if (!files.includes(id)) { problem('parts/index.json', `${layer}/${id} is listed but has no file`); continue; }
      const part = readJson(path.join(dir, id + '.json'));
      if (part) checkPart(layer, id, part);
    }
  }
}

if (ROOT === OURS) { checkPalettes(); checkParts(); } else checkOwnParts();
checkPictures();
if (problems.length) {
  console.log(problems.join('\n'));
  console.log(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log('Sprites look fine.');
