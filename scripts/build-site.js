#!/usr/bin/env node
// Builds the website into dist/: the landing page, and /demo, which is the real page with made-up agents and no server behind it.
// Usage: node scripts/build-site.js [--serve 5990]   --serve also shows it on this computer, until Ctrl+C.
// SITE_URL=https://... builds it for another address than tinyfolk.dev. Search engines and the picture that chat apps show with a link need the full one.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createThemes, DEFAULT_THEME as FIRST } from '../server/themes.js';

const RELEASED = true; // true once anyone can install Tinyfolk: takes the "not out yet" line off the landing page

const SITE = (process.env.SITE_URL || 'https://tinyfolk.dev').replace(/\/+$/, '');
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

// ---------- the worlds on the homepage: every theme, made from its own data ----------

const PAGE = 'fantasy'; // the one whose colours are written in the page itself
const escaped = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// The first sentences of what a theme says about itself, as many as fit under a picture.
function caption(about) {
  let text = '';
  for (const sentence of String(about || '').match(/[^.!?]+[.!?]+/g) || []) { if (text && (text + sentence).length > 170) break; text += sentence; }
  return text.trim();
}

function worldsOf(themes) {
  return Object.keys(themes).map((id) => {
    const picture = fs.existsSync(path.join(ROOT, 'site', `world-${id}.jpg`));
    if (!picture) console.warn(`The homepage shows ${id} without a picture: run node scripts/site-picture.js ${id}.`);
    return { id, theme: themes[id], name: escaped(themes[id].name || id), about: escaped(caption(themes[id].about)), picture, preview: fs.existsSync(path.join(ROOT, 'themes', 'previews', `${id}.jpg`)) };
  });
}

const light = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
const mix = (a, part, b) => `color-mix(in srgb, ${a} ${part}%, ${b})`;

// The page in the colours of a theme: its background behind characters is the sky, and the first colour of its gradient the ground.
function look({ id, theme }) {
  const c = theme.colors, dark = light(c.bg) < 0.5, ground = theme.swap?.gradient?.[0] || c.station, at = `:root[data-world="${id}"]`;
  return `${at} { color-scheme: ${dark ? 'dark' : 'light'}; --sky: ${theme.ui?.closeUp || c.station}; --haze: ${c.bg}; --ink: ${c.text}; --soft: ${mix(c.muted, 65, c.text)}; --grass: ${ground}; --blade: ${mix(ground, 72, dark ? '#fff' : '#000')}; --soil: ${c.bg}; --card: ${c.card}; --line: ${mix(c.muted, 35, c.card)}; --go: ${c.accent}; --on-go: ${light(c.accent) > 0.55 ? '#1a1410' : '#fff'}; --star: ${dark ? '#fff6d6' : 'transparent'}; }
${at} .grass { background: linear-gradient(var(--blade) 0 4px, var(--grass) 4px); }`;
}

function withWorlds(html, worlds) {
  const picture = (w, more = '') => `<img${more} src="/files/world-${w.id}.jpg" width="1280" height="650" alt="The world of ${w.name} seen from above, with characters at work">`;
  const parts = {
    '/* WORLDS */[]': JSON.stringify([...new Set([FIRST, ...worlds.map((w) => w.id)])]), // the first one is where a new visitor starts
    '/* LOOKS */': [...worlds.filter((w) => w.id !== PAGE).map(look), ...worlds.map(({ id }) => `:root:not([data-world="${id}"]) .in-${id}, :root[data-world="${id}"] .not-${id} { display: none; }`)].join('\n'),
    '<!-- SWITCH -->': worlds.map((w) => `${w.preview ? `<img class="in-${w.id}" src="/previews/${w.id}.jpg" alt="" width="480" height="244"${w.id === FIRST ? '' : ' loading="lazy"'}>` : ''}<span class="in-${w.id}" data-id="${w.id}">${w.name}</span>`).join(''),
    '<!-- PICTURES -->': worlds.filter((w) => w.picture).map((w) => picture(w, ` class="in-${w.id}"${w.id === FIRST ? '' : ' loading="lazy"'}`)).join('\n      '),
    '<!-- CAPTIONS -->': worlds.map((w) => `<span class="in-${w.id}">${w.about}</span>`).join(''),
    '<!-- CARDS -->': worlds.filter((w) => w.picture).map((w) => `<figure class="not-${w.id}"><a class="world" href="/demo?theme=${w.id}" aria-label="Open the demo in ${w.name}">${picture(w, ' loading="lazy"')}</a><figcaption><b>${w.name}<span class="about">.</span></b> <span class="about">${w.about}</span></figcaption></figure>`).join('\n      '),
  };
  for (const [place, text] of Object.entries(parts)) {
    if (!html.includes(place)) throw new Error(`site/index.html has no place for ${place}`);
    html = html.replace(place, () => text);
  }
  return html;
}

function build() {
  const files = {}; // address -> what is in it
  const themes = createThemes({ dir: ROOT, own: path.join(ROOT, 'site', 'no-own-themes') }).load({}); // only ours, never the themes of whoever builds this
  const meta = json('server/meta.json');
  files['files/themes.json'] = JSON.stringify({ themes: Object.fromEntries(Object.entries(themes).map(([id, t]) => [id, { id, ...t }])), meta: { tools: meta.tools || {}, activities: meta.activities || [], describe: meta.describe || {} } });
  for (const dir of ['sprites', 'models']) files[`files/${dir}.json`] = JSON.stringify(bundle(dir));
  for (const f of ['server.js', 'folk.js', 'home.js']) files[`files/${f}`] = read(`site/${f}`);
  for (const f of fs.readdirSync(path.join(ROOT, 'site')).filter((f) => f.endsWith('.jpg'))) files[`files/${f}`] = fs.readFileSync(path.join(ROOT, 'site', f));
  for (const f of fs.readdirSync(path.join(ROOT, 'themes/previews')).filter((f) => f.endsWith('.jpg'))) files[`previews/${f}`] = fs.readFileSync(path.join(ROOT, 'themes/previews', f));
  const worlds = worldsOf(themes);
  files['files/walk.js'] = read('extension/walk.js'); // the homepage shows the real extension at work
  files['look.js'] = read('extension/look.js');
  files['sprites/sprite.js'] = read('extension/sprite.js');
  for (const f of walk('client')) files[f] = read(f);
  for (const f of fs.readdirSync(path.join(ROOT, 'extension/icons'))) files[`icons/${f}`] = fs.readFileSync(path.join(ROOT, 'extension/icons', f));

  // Everything but the pages lives under a name made from its contents, so browsers can keep it for good and still get each new version.
  const hash = createHash('sha256');
  for (const [name, data] of Object.entries(files).sort()) hash.update(name).update(data);
  const version = `v-${hash.digest('hex').slice(0, 10)}`;
  const placed = (text) => text.replace(/(["'`(])\/(client|sprites|models|icons|files|previews|look\.js)(?=[/"'`)])/g, `$1/${version}/$2`);
  const pages = {
    'index.html': withWorlds(read('site/index.html'), worlds).replace('<!-- LOGO -->', () => logo('tinyfolk'))
      .replace('<!-- NOTE -->', RELEASED ? '' : '<p class="note">Not out yet. These will be the three steps.</p>')
      .replace('<!-- SHARE -->', `<link rel="canonical" href="${SITE}/">\n<meta property="og:url" content="${SITE}/">\n<meta property="og:image" content="${SITE}/${version}/files/world-${FIRST}.jpg">`),
    'demo.html': read('client/index.html').replace('<title>Tinyfolk</title>', '<title>Tinyfolk demo: a little world of Claude Code agents</title>\n<meta name="description" content="Watch made-up Claude Code agents work, rest and ask for help in a tiny 2D or 3D world. Nothing to install.">' + `\n<link rel="canonical" href="${SITE}/demo">`)
      .replace('<script src="/sprites/sprite.js">', '<script src="/files/server.js"></script>\n$&'),
  };

  fs.rmSync(OUT, { recursive: true, force: true });
  const write = (name, data) => { const to = path.join(OUT, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); };
  for (const [name, data] of Object.entries(files)) write(`${version}/${name}`, typeof data === 'string' && /\.(js|css)$/.test(name) ? placed(data) : data);
  for (const [name, text] of Object.entries(pages)) write(name, placed(text));
  write('favicon.ico', files['icons/icon-32.png']);
  // For search engines.
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/demo'].map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>\n`);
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
