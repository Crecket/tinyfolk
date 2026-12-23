// Writes the extension icons (extension/icons/icon-<size>.png) and the plugin's picture in Claude's directory (.claude-plugin/icon.png) from the pixel grid below.
// Run: node scripts/icons.js
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const PALETTE = {
  '.': null,
  O: [28, 24, 32], M: [178, 186, 198], m: [118, 126, 140], W: [236, 240, 246],
  S: [240, 196, 160], s: [204, 150, 118], E: [28, 24, 32], A: [212, 166, 74], C: [70, 110, 190], c: [48, 78, 140],
};

// A little knight: helmet with a gold plume, face, blue tunic.
const GRID = [
  '.......AA.......',
  '......AAA.......',
  '.....OOOOOO.....',
  '....OWMMMMMO....',
  '...OWMMMMMMmO...',
  '...OMMMMMMMmO...',
  '...OMOOOOOOmO...',
  '...OMSSSSSSmO...',
  '...OSESSSSESO...',
  '...OSSSSSSSsO...',
  '....OSSssSsO....',
  '.....OOOOOO.....',
  '....OCCCCCCO....',
  '...OCCcAAcCCO...',
  '...OCCcCCcCCO...',
  '....OOO..OOO....',
];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// The same knight on the homepage's grass, for a place that shows the icon large and on any background.
const SCENE = 22, TUFTS = '##.####..###.##.#####.';
function scene(x, y) {
  const knight = PALETTE[GRID[y - 2]?.[x - 3] || '.'];
  if (knight) return knight;
  if (y >= 20) return [95, 150, 67];
  if (y >= 18 || (y === 17 && TUFTS[x] === '#')) return [125, 179, 90];
  const down = Math.floor(y / 3) / 5; // the sky, in steps
  return [191, 227, 234].map((from, i) => Math.round(from + ([246, 241, 216][i] - from) * down));
}

function png(size, cells = GRID.length, at = (x, y) => PALETTE[GRID[y][x]]) {
  const scale = size / cells;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4); // filter byte 0, then RGBA
    for (let x = 0; x < size; x++) {
      const rgb = at(Math.floor(x / scale), Math.floor(y / scale));
      if (rgb) row.set([...rgb, 255], 1 + x * 4);
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = new URL('../extension/icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const size of [16, 32, 48, 128]) writeFileSync(new URL(`icon-${size}.png`, dir), png(size));
writeFileSync(new URL('../.claude-plugin/icon.png', import.meta.url), png(SCENE * 48, SCENE, scene));
console.log('Wrote extension/icons/icon-{16,32,48,128}.png and .claude-plugin/icon.png');
