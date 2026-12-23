#!/usr/bin/env node
// Builds the website into dist/: the landing page, and /demo, which is the real page with made-up agents and no server behind it.
// Usage: node scripts/build-site.js [--serve 5990]   --serve also shows it on this computer, until Ctrl+C.
// SITE_URL=https://... is the address of the site. Search engines and the picture that chat apps show with a link need it.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createThemes } from '../server/themes.js';

const RELEASED = false; // true once anyone can install Tinyfolk: takes the "not out yet" line off the landing page

const SITE = (process.env.SITE_URL || '').replace(/\/+$/, '');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'dist');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

// Every .json in a folder as one object: { "parts/hair/short": {…} }. Hundreds of small files would each be a request.
const bundle = (dir) => Object.fromEntries(walk(dir).filter((f) => f.endsWith('.json')).map((f) => [f.slice(dir.length + 1, -5), json(f)]));

// The name in blocks, like the characters. Each row is one line of the letter.
const LETTERS = { t: ['.#.', '###', '.#.', '.#.', '.#.', '.##', '...'], i: ['#', '.', '#', '#', '#', '#', '.'], n: ['....', '....', '###.', '#..#', '#..#', '#..#', '....'], y: ['....', '....', '#..#', '#..#', '.###', '...#', '###.'], f: ['.##', '#..', '###', '#..', '#..', '#..', '...'], o: ['....', '....', '.##.', '#..#', '#..#', '.##.', '....'], l: ['#', '#', '#', '#', '#', '#', '.'], k: ['#...', '#...', '#..#', '#.#.', '##..', '#.##', '....'] };
function logo(word) {
  let x = 0, d = '';
  for (const letter of word) {
    LETTERS[letter].forEach((row, y) => [...row].forEach((on, i) => { if (on === '#') d += `M${x + i} ${y}h1v1h-1z`; }));
    x += LETTERS[letter][0].length + 1;
  }
  return `<svg viewBox="0 0 ${x - 1} 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}

function build() {
  const files = {}; // address -> what is in it
  const themes = createThemes({ dir: ROOT, own: path.join(ROOT, 'site', 'no-own-themes') }).load({}); // only ours, never the themes of whoever builds this
  const meta = json('server/meta.json');
  files['files/themes.json'] = JSON.stringify({ themes: Object.fromEntries(Object.entries(themes).map(([id, t]) => [id, { id, ...t }])), meta: { tools: meta.tools || {}, activities: meta.activities || [], describe: meta.describe || {} } });
  for (const dir of ['sprites', 'models']) files[`files/${dir}.json`] = JSON.stringify(bundle(dir));
  for (const f of ['server.js', 'folk.js', 'home.js']) files[`files/${f}`] = read(`site/${f}`);
  for (const f of ['world.jpg', 'world-space.jpg', 'world-islands.jpg']) files[`files/${f}`] = fs.readFileSync(path.join(ROOT, 'site', f));
  files['files/walk.js'] = read('extension/walk.js'); // the homepage shows the real extension at work
  files['look.js'] = read('extension/look.js');
  files['sprites/sprite.js'] = read('extension/sprite.js');
  for (const f of walk('client')) files[f] = read(f);
  for (const f of fs.readdirSync(path.join(ROOT, 'extension/icons'))) files[`icons/${f}`] = fs.readFileSync(path.join(ROOT, 'extension/icons', f));

  // Everything but the pages lives under a name made from its contents, so browsers can keep it for good and still get each new version.
  const hash = createHash('sha256');
  for (const [name, data] of Object.entries(files).sort()) hash.update(name).update(data);
  const version = `v-${hash.digest('hex').slice(0, 10)}`;
  const placed = (text) => text.replace(/(["'`(])\/(client|sprites|models|icons|files|look\.js)(?=[/"'`)])/g, `$1/${version}/$2`);
  const pages = {
    'index.html': read('site/index.html').replace('<!-- LOGO -->', () => logo('tinyfolk'))
      .replace('<!-- NOTE -->', RELEASED ? '' : '<p class="note">Not out yet. These will be the three steps.</p>')
      .replace('<!-- SHARE -->', SITE ? `<link rel="canonical" href="${SITE}/">\n<meta property="og:url" content="${SITE}/">\n<meta property="og:image" content="${SITE}/${version}/files/world.jpg">` : ''),
    'demo.html': read('client/index.html').replace('<title>Tinyfolk</title>', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Tinyfolk demo: a little world of Claude Code agents</title>\n<meta name="description" content="Watch made-up Claude Code agents work, rest and ask for help in a tiny 2D or 3D world. Nothing to install.">' + (SITE ? `\n<link rel="canonical" href="${SITE}/demo">` : ''))
      .replace('<script src="/look.js">', '<script src="/files/server.js"></script>\n$&'),
  };

  fs.rmSync(OUT, { recursive: true, force: true });
  const write = (name, data) => { const to = path.join(OUT, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); };
  for (const [name, data] of Object.entries(files)) write(`${version}/${name}`, typeof data === 'string' && /\.(js|css)$/.test(name) ? placed(data) : data);
  for (const [name, text] of Object.entries(pages)) write(name, placed(text));
  write('favicon.ico', files['icons/icon-32.png']);
  // For search engines. A sitemap needs full addresses, so it is only there when the address is known.
  write('robots.txt', `User-agent: *\nAllow: /\n${SITE ? `Sitemap: ${SITE}/sitemap.xml\n` : ''}`);
  if (SITE) write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/demo'].map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>\n`);
  write('_headers', '/v-*\n  Cache-Control: public, max-age=31536000, immutable\n');
  const size = Object.values(files).reduce((n, d) => n + d.length, 0);
  console.log(`dist/ is ready: ${Object.keys(files).length + 2} files, ${(size / 1e6).toFixed(1)} MB, version ${version}`);
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', ico: 'image/png', txt: 'text/plain', xml: 'application/xml' };
function serve(port) {
  http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x').pathname, name = url === '/' ? 'index.html' : url === '/demo' ? 'demo.html' : url.slice(1), file = path.join(OUT, name);
    if (!file.startsWith(OUT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[name.split('.').pop()] || 'text/plain' }).end(fs.readFileSync(file));
  }).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}

build();
const at = process.argv.indexOf('--serve');
if (at > 0) serve(Number(process.argv[at + 1]) || 5990);
