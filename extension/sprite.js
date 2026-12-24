// Pixel folk: composes a worker from text-grid parts and draws it on a canvas.
// Plain script with no dependencies, shared by the page and the extension: it sets globalThis.FolkSprite.
// Part format and art rules: .claude/skills/pixel-art/SKILL.md.
(function () {
  'use strict';

  const SIZE = 16;
  const PAD = 4; // room around the body for props and overlays that stick out
  const LAYERS = ['back', 'body', 'creature', 'hair', 'head', 'face'];
  const NECK = 10; // the row of a body below its head
  const RAMP_SLOTS = { S: ['skin', 0], s: ['skin', 1], H: ['hair', 0], h: ['hair', 1], C: ['cloth', 0], c: ['cloth', 1], A: ['accent', 0], a: ['accent', 1] };
  const TIMING = { idle: 500, walk: 150, work: 250, sleep: 800, alert: 200, done: 300, default: 400 };
  const FACE_COLORS = { t: '#8fd0ff', r: '#d9606a' }; // tears, and an open mouth
  const DEFAULT_ANCHOR = { head: [0, 0], body: [0, 0], hand: [11, 11] };
  const FALLBACK_PALETTES = { fixed: { O: '#1d1724', E: '#1d1724', W: '#fff7e6', M: '#c3cad6', m: '#7f8798' }, ramps: {}, overlay: {} };

  const store = { palettes: FALLBACK_PALETTES, index: {}, parts: {}, faces: {} };
  const cache = new Map();

  // ---------- loading ----------

  function fetchJson(url) {
    return fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error(url + ': ' + r.status))));
  }

  // Loads palettes.json, parts/index.json and every part it lists. A part that fails to load is skipped.
  async function load(base = 'sprites/', get = fetchJson) {
    try { setPalettes(await get(base + 'palettes.json')); } catch (err) { console.warn('[sprites] palettes:', err.message); }
    try { store.index = await get(base + 'parts/index.json'); } catch (err) { console.warn('[sprites] index:', err.message); }
    const jobs = [get(base + 'faces.json').then(faces => { store.faces = faces || {}; }).catch(() => {})]; // without them everyone keeps the face of the body
    for (const [layer, ids] of Object.entries(store.index)) {
      for (const id of ids || []) {
        jobs.push(get(`${base}parts/${layer}/${id}.json`)
          .then(part => add(`${layer}/${id}`, part))
          .catch(err => console.warn('[sprites] part', `${layer}/${id}:`, err.message)));
      }
    }
    await Promise.all(jobs);
    return api;
  }

  function setPalettes(p) {
    store.palettes = { ...FALLBACK_PALETTES, ...p, fixed: { ...FALLBACK_PALETTES.fixed, ...(p && p.fixed) } };
    cache.clear();
  }

  function add(id, part) {
    if (!part || !part.frames || !part.frames.default) { console.warn('[sprites] part has no default frame:', id); return; }
    store.parts[id] = part;
    const [layer, name] = id.split('/');
    store.index[layer] = store.index[layer] || [];
    if (!store.index[layer].includes(name)) store.index[layer].push(name);
    cache.clear();
  }

  function partsIn(layer) {
    return (store.index[layer] || []).map(name => `${layer}/${name}`).filter(id => store.parts[id]);
  }

  // ---------- composing ----------

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function pick(list, id, salt) {
    return list.length ? list[hash(id + '#' + salt) % list.length] : null;
  }

  // A robe or a coat is only what goes over a body: nothing is drawn where the head is. Named as the whole body, it gets one under it.
  const isClothing = (part) => !!part && part.frames.default[0].slice(2, 10).every(row => /^\.*$/.test(row));

  // A body with a head, so nothing shows of one under it. The ears of a horse someone rides are not a head.
  const isWhole = (part) => !!part && part.frames.default[0].slice(2, 10).join('').replace(/\./g, '').length > 30;

  // The head of an animal, a robot or a thing in place of a person's, picked per worker from the theme's list. Null for a person.
  function creatureOf(id, spec, listed) {
    const own = listed.find(p => p.startsWith('creature/') && store.parts[p]);
    const chosen = own || pick((Array.isArray(spec.creatures) ? spec.creatures : []).filter(p => p === 'person' || (typeof p === 'string' && p.startsWith('creature/') && store.parts[p])), id, 'creature');
    return chosen === 'person' ? null : chosen;
  }

  // spec: { parts: ["head/helmet", "back/cape"], colors: { C: "#7a8aa0" }, body: "body/base", hair: ["hair/short"] }.
  // Hair is picked per worker unless spec.parts names one or a head part hides it: from spec.hair, the theme's own
  // styles, or from every hair part when it has none. Slots without a colour get a ramp picked by id.
  function compose(id, spec = {}) {
    id = String(id);
    const named = (spec.parts || []).filter(p => typeof p === 'string'), creature = creatureOf(id, spec, named);
    const listed = creature ? [creature, ...named.filter(p => !/^(creature|hair)\//.test(p) && !store.parts[p]?.person)] : named; // no beard or freckles on an animal
    const body = store.parts[spec.body] ? spec.body : 'body/base';
    const chosen = [...(isClothing(store.parts[body]) ? ['body/base'] : []), body, ...listed];
    const hidden = new Set(listed.flatMap(p => (store.parts[p] && store.parts[p].hides) || []));
    if (!creature && !listed.some(p => p.startsWith('hair/')) && !hidden.has('hair')) {
      const pool = Array.isArray(spec.hair) ? spec.hair.filter(p => store.parts[p] && p.startsWith('hair/')) : partsIn('hair');
      const hair = pick(pool, id, 'hair style');
      if (hair) chosen.push(hair);
    }
    const whole = chosen.findLast(p => p.startsWith('body/') && isWhole(store.parts[p])), under = new Set(chosen.slice(0, chosen.lastIndexOf(whole)).filter(p => p.startsWith('body/'))); // a suit is a body of its own: nothing shows of the one under it
    const layers = [...new Set(chosen)]
      .filter(p => store.parts[p] && !under.has(p) && !hidden.has(p.split('/')[0]))
      .sort((a, b) => LAYERS.indexOf(a.split('/')[0]) - LAYERS.indexOf(b.split('/')[0]));
    const shades = shadesOf(spec.shades), own = slotColors(id, { ...(creature && pick(store.parts[creature].coats || [], id, 'coat')), ...spec.colors });
    const colors = shades ? Object.fromEntries(Object.entries(own).map(([slot, c]) => [slot, inShades(c, shades)])) : own;
    const { height = 1, build = 1 } = spec; // how tall and how broad, 1 is normal
    return { id, layers, colors, shades, height, build, longer: pixelsTaller(height, layers), key: [id, layers.join(','), JSON.stringify(colors), shades, height, build].join('|') };
  }

  // Pixel folk are whole pixels, so a height is one more, one less or none. Someone with a very high hat has no room to grow.
  function pixelsTaller(height, layers) {
    if (height <= 0.98) return -1;
    const top = Math.min(...layers.map(id => (store.parts[id].origin || [0, 0])[1] + framesOf(store.parts[id], 'idle')[0].findIndex(row => /[^.]/.test(row))));
    return height >= 1.02 && top - 2 >= -PAD ? 1 : 0;
  }

  function slotColors(id, given) {
    const { fixed, ramps } = store.palettes;
    const colors = { ...fixed };
    for (const [slot, [ramp, step]] of Object.entries(RAMP_SLOTS)) {
      const chosen = pick((ramps && ramps[ramp]) || [], id, ramp);
      if (chosen) colors[slot] = chosen[step] || chosen[0];
    }
    for (const [slot, value] of Object.entries(given)) {
      if (!/^#[0-9a-f]{6}$/i.test(value)) continue;
      colors[slot] = value;
      const shade = slot.toLowerCase();
      if (shade !== slot && RAMP_SLOTS[shade] && !given[shade]) colors[shade] = darken(value, 0.72);
    }
    return colors;
  }

  // Someone drawn in a few tones only, from dark to light: ink on paper, an old photo, a bronze statue.
  const shadesOf = (list) => { const good = (Array.isArray(list) ? list : []).filter(c => /^#[0-9a-f]{6}$/i.test(c)); return good.length > 1 ? good : null; };
  const channels = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  function inShades(hex, shades) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    const [r, g, b] = channels(hex), at = (r * 0.299 + g * 0.587 + b * 0.114) / 255 * (shades.length - 1), i = Math.min(shades.length - 2, Math.floor(at));
    const from = channels(shades[i]), to = channels(shades[i + 1]);
    return '#' + from.map((v, k) => Math.round(v + (to[k] - v) * (at - i)).toString(16).padStart(2, '0')).join('');
  }

  function darken(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * f));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  }

  // ---------- drawing ----------

  function framesOf(part, state) {
    return (part.frames[state] && part.frames[state].length ? part.frames[state] : part.frames.default) || [];
  }

  function frameCount(worker, state) {
    const body = store.parts[worker.layers.find(p => p.startsWith('body/'))];
    return body ? framesOf(body, state).length : 1;
  }

  function frameAt(state, ms) {
    return Math.floor(ms / (TIMING[state] || TIMING.default));
  }

  function makeCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function rgb(hex) {
    const n = parseInt(String(hex).slice(1), 16) || 0;
    return [n >> 16, (n >> 8) & 255, n & 255];
  }

  // from: the first row to draw.
  function paint(img, rows, dx, dy, colors, from = 0) {
    const w = img.width;
    rows.forEach((row, y) => {
      if (y < from) return;
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || !colors[ch]) continue;
        const px = x + dx, py = y + dy;
        if (px < 0 || py < 0 || px >= w || py >= img.height) continue;
        const [r, g, b] = rgb(colors[ch]);
        const i = (py * w + px) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    });
  }

  // Makes the legs a row longer or shorter: everything above them moves up or down. The feet stay where they are.
  const KNEE = PAD + 13;
  function stretch(img, by) {
    const row = img.width * 4;
    if (by > 0) img.data.copyWithin(0, row, (KNEE + 1) * row);
    if (by < 0) { img.data.copyWithin(row, 0, KNEE * row); img.data.fill(0, 0, row); }
  }

  // Hair under a hat: the hat's `brim` is the row, in its own grid, above which no hair shows.
  function brimOf(worker) {
    return Math.max(0, ...worker.layers.map(id => (Number.isInteger(store.parts[id].brim) ? store.parts[id].brim + (store.parts[id].origin || [0, 0])[1] : 0)));
  }

  function anchorFor(worker, state, frame) {
    const body = store.parts[worker.layers.find(p => p.startsWith('body/'))];
    const list = body && body.anchors && (body.anchors[state] || body.anchors.default);
    const a = list && list.length ? list[frame % list.length] : null;
    return { ...DEFAULT_ANCHOR, ...a };
  }

  // A face by name: the theme's own, or one from faces.json. Null when there is none.
  function face(theme, name) {
    const own = theme && theme.faces && theme.faces[name], def = own && typeof own === 'object' ? own : Object.hasOwn(store.faces, name) ? store.faces[name] : null;
    return def && typeof def === 'object' ? def : null;
  }
  // Its pixels for this moment, for `draw`.
  function facePixels(def, ms) {
    const p = def && def.pixels, frames = p && Array.isArray(p.frames) ? p.frames.filter(Array.isArray) : [];
    if (!frames.length) return null;
    const [x, y] = Array.isArray(p.at) ? p.at.map(Number) : [8, 4];
    return { rows: frames[Math.floor(ms / (p.every || 400)) % frames.length].map(String), at: [x || 0, y || 0] };
  }

  // One frame at 1x on a canvas of (16 + 2 * PAD) square, the body at (PAD, PAD).
  function render(worker, state, frame, prop, [sx, sy] = [0, 0], mien = null) {
    const full = SIZE + PAD * 2;
    const canvas = makeCanvas(full, full);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(full, full);
    const anchor = anchorFor(worker, state, frame), brim = brimOf(worker);
    const creature = worker.layers.find(p => p.startsWith('creature/'));
    const skin = creature || worker.layers.filter(p => p.startsWith('body/')).pop(); // the face goes on the body, under hair and hats
    for (const id of worker.layers) {
      const part = store.parts[id];
      const frames = framesOf(part, state);
      if (!frames.length) continue;
      const layer = id.split('/')[0];
      const [ox, oy] = layer === 'back' ? anchor.body : layer === 'body' ? [0, 0] : anchor.head;
      const [gx, gy] = part.origin || [0, 0];
      paint(img, frames[frame % frames.length], PAD + ox + gx, PAD + oy + gy, worker.colors, layer === 'hair' && brim ? brim - gy : layer === 'body' && creature ? NECK + anchor.head[1] : 0);
      if (mien && id === skin && part.face !== false) paint(img, mien.rows, PAD + anchor.head[0] + mien.at[0], PAD + anchor.head[1] + mien.at[1], { ...FACE_COLORS, ...worker.colors, S: worker.colors[part.face?.skin] || worker.colors.S, d: part.face?.mouth === false ? null : worker.colors[part.face?.mouth] || darken(worker.colors.s || '#8a5a40', 0.5), t: FACE_COLORS.t, r: part.face?.mouth === false ? null : FACE_COLORS.r }); // a beak or a snout keeps the mouth that is drawn
    }
    stretch(img, worker.longer);
    const tool = prop && store.parts[prop.includes('/') ? prop : 'prop/' + prop];
    if (tool) {
      const [gx, gy] = tool.grip || [0, 0];
      const frames = framesOf(tool, state);
      paint(img, frames[frame % frames.length], PAD + anchor.hand[0] - gx + sx, PAD + anchor.hand[1] - gy + sy - worker.longer, worker.colors);
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  function mirrored(source) {
    const canvas = makeCanvas(source.width, source.height);
    const ctx = canvas.getContext('2d');
    ctx.translate(source.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0);
    return canvas;
  }

  function frameCanvas(worker, state, frame, facing, prop, shift, mien) {
    const n = frameCount(worker, state);
    const f = ((frame % n) + n) % n;
    const key = `${worker.key}|${state}|${f}|${prop || ''}|${facing}|${shift || ''}|${mien ? mien.at + mien.rows.join('/') : ''}`;
    if (!cache.has(key)) {
      if (cache.size > 2000) cache.clear();
      const right = facing === 'left' ? frameCanvas(worker, state, f, 'right', prop, shift, mien) : null;
      cache.set(key, right ? mirrored(right) : render(worker, state, f, prop, shift, mien));
    }
    return cache.get(key);
  }

  // Draws one frame with the 16x16 body's top left at (x, y). Props may stick out by up to 4 px times scale.
  // opts: { state, frame, facing: "right" | "left", scale, x, y, prop: "hammer", shift: [right, down] } (shift moves the prop from the hand), face: facePixels(...)
  // scale is pixels per art pixel; a fractional one suits a canvas that is itself scaled (the world draws sessions at 1.5).
  function draw(ctx, worker, opts = {}) {
    const scale = scaleOf(opts);
    const canvas = frameCanvas(worker, opts.state || 'idle', opts.frame || 0, opts.facing === 'left' ? 'left' : 'right', opts.prop, opts.shift, opts.face);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, (opts.x || 0) - PAD * scale, (opts.y || 0) - PAD * scale, canvas.width * scale, canvas.height * scale);
  }

  // The same frame as a picture, for one that is drawn in pieces, and the rows in it where the head ends and where the feet stand.
  function still(worker, opts = {}) {
    const state = opts.state || 'idle', n = frameCount(worker, state), frame = (((opts.frame || 0) % n) + n) % n;
    return { picture: frameCanvas(worker, state, frame, opts.facing === 'left' ? 'left' : 'right', null, undefined, opts.face), neck: PAD + 10 + anchorFor(worker, state, frame).head[1] - worker.longer, floor: PAD + SIZE };
  }

  const scaleOf = (opts) => (Number.isFinite(+opts.scale) && +opts.scale > 0 ? +opts.scale : 1);

  // ---------- overlays ----------

  const BUBBLE = ['.OOO.', 'OWRWO', 'OWRWO', 'OWRWO', 'OWWWO', 'OWRWO', '.OOO.', '..O..'];
  const ZED = ['ZZZZ', '..Z.', '.Z..', 'ZZZZ'];
  const BIG_ZED = ['ZZZZZ', '...Z.', '..Z..', '.Z...', 'ZZZZZ'];
  const OVERLAY_DEFAULTS = { O: '#1d1724', W: '#fff7e6', R: '#e0453a', Z: '#9fc0ff', P: '#efeae0', p: '#b9b2a4' };

  function overlayColors() {
    return { ...OVERLAY_DEFAULTS, ...store.palettes.overlay };
  }

  function puff(frame) {
    const r = [2.5, 4.5, 6.5, 7.5][Math.min(frame, 3)];
    const rows = [];
    for (let y = 0; y < SIZE; y++) {
      let row = '';
      for (let x = 0; x < SIZE; x++) {
        const dx = x - 7.5, dy = y - 9.5, d = Math.sqrt(dx * dx + dy * dy);
        const inRing = d <= r && d > r - (frame < 3 ? 2.2 : 1.2);
        const speck = frame === 3 && (x + y * 3) % 4 !== 0;
        row += inRing && !speck ? (dx + dy > 2 ? 'p' : 'P') : '.';
      }
      rows.push(row);
    }
    return rows;
  }

  function overlayCanvas(kind, frame) {
    const key = `overlay|${kind}|${frame}`;
    if (cache.has(key)) return cache.get(key);
    const full = SIZE + PAD * 2;
    const canvas = makeCanvas(full, full);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(full, full);
    const colors = overlayColors();
    if (kind === 'alert') paint(img, BUBBLE, PAD + 12, PAD - 4 - (frame % 2), colors);
    if (kind === 'sleep') {
      const step = frame % 4;
      paint(img, BIG_ZED, PAD + 11 + (step >> 1), PAD + 4 - step, colors);
      if (step > 1) paint(img, ZED, PAD + 15, PAD + 1 - step, colors);
    }
    if (kind === 'spawn') paint(img, puff(frame), PAD, PAD, colors);
    ctx.putImageData(img, 0, 0);
    cache.set(key, canvas);
    return canvas;
  }

  // kind: "alert" (the ! bubble), "sleep" (floating z), "spawn" (a puff, frames 0 to 3). Same x, y and scale as draw().
  function overlay(ctx, kind, opts = {}) {
    const scale = scaleOf(opts);
    const canvas = overlayCanvas(kind, Math.max(0, opts.frame || 0) % (kind === 'spawn' ? 4 : 8));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, (opts.x || 0) - PAD * scale, (opts.y || 0) - PAD * scale, canvas.width * scale, canvas.height * scale);
  }

  const api = { face, facePixels, SIZE, PAD, TIMING, load, add, setPalettes, partsIn, compose, inShades, frameCount, frameAt, draw, still, overlay, hash };
  globalThis.FolkSprite = api;
})();
