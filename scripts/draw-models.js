#!/usr/bin/env node
// Draws the 2D pictures of furniture from its 3D models, so both modes show the same thing and nobody draws it twice.
// It writes sprites/furniture/<piece>.json in the game's view: from the front and above, light from the top left, a dark outline.
// Usage: node scripts/draw-models.js [--folder <the folder of your own theme>] [--theme <id>] [--preview <file.png>] <piece>=<width>x<height> ...
// The size is in tiles. As in 3D the model's zero is the middle of that size, so a tall piece has its foot low in the picture and in the model.
// For something that drives, `plane=8x4@90` draws the model from its side, driving to the right.
// More frames: lamp=1x1+lamp-dim takes the second one from another model. Letters in a model get their colour from the theme's palette.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from '../client/vendor/three/three.module.js';
import { join, CLOSE, GROUPS } from '../client/shapes3d.js';
import { readJsonIn, short } from '../server/safe.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TILE = 16, FINE = 4; // pixels a tile, and how many times finer it looks before it picks each pixel's colour
const RISE = 0.78, DEPTH = 0.86; // how much of a height and of a depth shows
const LIGHT = new THREE.Vector3(-0.45, 0.8, 0.5).normalize();
const STEPS = [[0.34, 0.62], [0.6, 0.8], [0.86, 1], [Infinity, 1.16]]; // up to this much light: how bright the colour is
const EDGE = '#1d1724', FIRST = 0x100; // colour keys from a part of the alphabet that no palette uses

const args = process.argv.slice(2), option = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const folder = path.resolve(option('--folder') || ROOT), themeId = option('--theme'), preview = option('--preview');
const readIf = (file) => (fs.existsSync(file) ? readJsonIn(file.startsWith(folder + path.sep) ? folder : ROOT, file) : {});
const models = { ...readIf(path.join(ROOT, 'models/furniture.json')), ...readIf(path.join(folder, 'models/furniture.json')) };
const theme = folder === ROOT ? readIf(path.join(ROOT, 'themes', `${themeId}.json`)) : readIf(path.join(folder, 'theme.json'));
const palette = theme.world?.palette || {};
const paint = (key) => ({ color: /^#[0-9a-f]{6}$/i.test(key || '') ? key : palette[key] || '#9a8f80', grain: 'plain' });

function modelOf(id) {
  const m = models[id];
  if (!m) throw new Error(`there is no model "${id}"`);
  return m.like ? { ...modelOf(m.like), ...m, flip: !!m.flip } : m;
}

const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const step = (v) => Math.min(255, Math.round(v / 6) * 6); // close colours become one
const hex = (rgb) => '#' + rgb.map((v) => step(byte(v)).toString(16).padStart(2, '0')).join('');

// One picture: rows of colours, null where nothing is.
function draw(id, wide, high, turn = 0) {
  const W = wide * TILE * FINE, H = high * TILE * FINE, scale = TILE * FINE, model = modelOf(id);
  const near = new Float32Array(W * H).fill(-Infinity), color = Array.from({ length: W * H }).fill(null);
  const made = join(model.shapes, paint, { detail: CLOSE, flip: model.flip === true }), a = new THREE.Vector3(), rgb = new THREE.Color();
  if (turn) for (const g of Object.values(made)) g?.rotateY((turn * Math.PI) / 180);
  // A piece that would lose its top moves down as far as there is room for its foot and its outline.
  let top = Infinity, foot = -Infinity;
  for (const g of Object.values(made)) for (let i = 0; i < (g?.attributes.position.count || 0); i++) { const y = H / 2 + (g.attributes.position.getZ(i) * DEPTH - g.attributes.position.getY(i) * RISE) * scale; top = Math.min(top, y); foot = Math.max(foot, y); }
  const down = Math.round(Math.max(0, Math.min(FINE - top, H - FINE - foot)));
  for (const kind of GROUPS) {
    const g = made[kind];
    if (!g) continue;
    const { position, normal, color: tint } = g.attributes, index = g.index.array;
    for (let t = 0; t < index.length; t += 3) {
      const p = [0, 1, 2].map((k) => { const i = index[t + k], y = position.getY(i), z = position.getZ(i); return [W / 2 + position.getX(i) * scale, down + H / 2 + (z * DEPTH - y * RISE) * scale, y * DEPTH + z * RISE]; });
      const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
      if (area >= 0) continue; // seen from behind, or on its side
      a.set(0, 0, 0); for (let k = 0; k < 3; k++) a.add(new THREE.Vector3().fromBufferAttribute(normal, index[t + k]));
      const light = a.normalize().dot(LIGHT), bright = kind === 'glow' ? 1.05 : STEPS.find(([to]) => light < to)[1] * (kind === 'metal' && light > 0.86 ? 1.15 : 1);
      rgb.setRGB(tint.getX(index[t]), tint.getY(index[t]), tint.getZ(index[t])).convertLinearToSRGB();
      const own = [rgb.r, rgb.g, rgb.b].map((v) => v * 255 * bright);
      const box = [0, 1].map((k) => [Math.max(0, Math.floor(Math.min(...p.map((q) => q[k])))), Math.min(k ? H : W, Math.ceil(Math.max(...p.map((q) => q[k]))))]);
      for (let y = box[1][0]; y < box[1][1]; y++) for (let x = box[0][0]; x < box[0][1]; x++) {
        const px = x + 0.5, py = y + 0.5, side = (m, n) => (n[0] - m[0]) * (py - m[1]) - (px - m[0]) * (n[1] - m[1]);
        const w = [side(p[1], p[2]) / area, side(p[2], p[0]) / area, side(p[0], p[1]) / area];
        if (w.some((v) => v < 0)) continue;
        const depth = w[0] * p[0][2] + w[1] * p[1][2] + w[2] * p[2][2], at = y * W + x;
        if (depth <= near[at]) continue;
        if (kind === 'glass') { const under = color[at]; color[at] = under ? under.map((v, i) => v * 0.6 + own[i] * 0.4) : own; continue; } // what is behind it shows through
        near[at] = depth; color[at] = own;
      }
    }
  }
  return outlined(shrink(color, near, W, wide * TILE, high * TILE));
}

// Each pixel takes the colour most of it has, so edges stay sharp.
function shrink(color, near, W, wide, high) {
  return Array.from({ length: high }, (_, y) => Array.from({ length: wide }, (_, x) => {
    const count = new Map(); let filled = 0, depth = 0;
    for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) { const at = (y * FINE + j) * W + x * FINE + i, c = color[at]; if (!c) continue; filled++; if (near[at] > -1e9) depth += near[at]; const k = hex(c); count.set(k, (count.get(k) || 0) + 1); }
    return filled * 2 < FINE * FINE ? null : { c: [...count].sort((p, q) => q[1] - p[1])[0][0], depth: depth / filled };
  }));
}

const darker = (c, by) => hex([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) * by));
// A dark line around it, and a darker colour where one part stands well in front of another.
function outlined(rows) {
  const at = (x, y) => rows[y]?.[x] || null, sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  return rows.map((row, y) => row.map((p, x) => {
    if (!p) return sides.some(([i, j]) => at(x + i, y + j)) ? EDGE : null;
    return sides.some(([i, j]) => { const q = at(x + i, y + j); return q && q.depth - p.depth > 0.32; }) ? darker(p.c, 0.62) : p.c;
  }));
}

// A file as the page reads it. What the file said besides its picture, such as `light` or `layer`, stays.
function save(id, frames) {
  const file = path.join(folder, 'sprites/furniture', `${id}.json`), { size, colors, frames: before, ...rest } = readIf(file), keys = new Map();
  const keyOf = (c) => { if (!c) return '.'; if (!keys.has(c)) keys.set(c, String.fromCharCode(FIRST + keys.size)); return keys.get(c); };
  const rows = frames.map((f) => f.map((row) => row.map(keyOf).join('')));
  const text = `{\n  "size": [${rows[0][0].length}, ${rows[0].length}],\n${Object.entries(rest).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')}  "colors": ${JSON.stringify(Object.fromEntries([...keys].map(([c, k]) => [k, c])))},\n`
    + `  "frames": { "default": [\n${rows.map((f) => `    [\n${f.map((r) => `      ${JSON.stringify(r)}`).join(',\n')}\n    ]`).join(',\n')}\n  ] }\n}\n`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.realpathSync(path.dirname(file)).startsWith(fs.realpathSync(folder) + path.sep)) throw new Error('the furniture folder is a link to a place outside the theme');
  fs.writeFileSync(`${file}.new`, text, { flag: 'wx' });
  fs.renameSync(`${file}.new`, file); // takes the place of a link, so it never writes to where that points
}

// All of them next to each other, three times as large, to look at.
function savePreview(file, pictures) {
  const ZOOM = 3, GAP = 6, most = 420, spots = [];
  let x = GAP, y = GAP, tall = 0, wide = 0;
  for (const p of pictures) { if (x + p[0].length > most && x > GAP) { x = GAP; y += tall + GAP; tall = 0; } spots.push([p, x, y]); x += p[0].length + GAP; tall = Math.max(tall, p.length); wide = Math.max(wide, x); }
  const W = wide * ZOOM, H = (y + tall + GAP) * ZOOM, raw = Buffer.alloc((W * 3 + 1) * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) raw.set([112, 140, 148], j * (W * 3 + 1) + 1 + i * 3);
  for (const [p, left, top] of spots) p.forEach((row, j) => row.forEach((c, i) => { if (c) for (let b = 0; b < ZOOM; b++) for (let a = 0; a < ZOOM; a++) raw.set([1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), ((top + j) * ZOOM + b) * (W * 3 + 1) + 1 + ((left + i) * ZOOM + a) * 3); }));
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head.set([8, 2, 0, 0, 0], 8);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

const pictures = [];
for (const arg of args) {
  const [, id, w, h, turn, more] = /^([\w-]+)=(\d+)x(\d+)(?:@(-?\d+))?((?:\+[\w-]+)*)$/.exec(arg) || [];
  if (!id) { console.error(`"${arg}" should look like anvil=1x1`); process.exitCode = 1; continue; }
  try { const frames = [id, ...more.split('+').filter(Boolean)].map((m) => draw(m, +w, +h, +turn || 0)); save(id, frames); pictures.push(...frames); } catch (err) { console.error(`${id}: ${short(err.message)}`); process.exitCode = 1; }
}
if (preview && pictures.length) savePreview(path.resolve(preview), pictures);
console.log(`${pictures.length} picture(s) drawn${preview ? `, to look at in ${preview}` : ''}.`);
