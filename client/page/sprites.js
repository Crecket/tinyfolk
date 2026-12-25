// The characters on the cards: one canvas over the page draws every person at its slot, and walks it there when it moves.

const SPRITE_SCALE = { full: 3, compact: 2, mini: 2, dot: 2 };
const SPAWN_MS = 600; // the spawn puff: 4 frames
const WALK_SPEED = 200; // view pixels a second, varied per person
const MAX_WALK_MS = 1800; // long walks speed up so nobody is on the road for ages
let spritesReady = false;
const looks = new Map(); // worker id -> composed sprite, cleared when the theme changes
const walkers = new Map(); // worker id -> { x, y, station, walking, facing, spawnAt }
const known = new Set(); // workers already there when the page connected: they don't spawn with a puff

const usingSprites = () => spritesReady && L.scene(theme).renderer === 'sprites';

function lookOf(m) {
  const spec = L.sprite(theme, m);
  const key = JSON.stringify([spec.parts, spec.colors, spec.hair, spec.body, spec.height, spec.build]);
  let l = looks.get(m.id);
  if (!l || l.key !== key) { l = { key, look: FolkSprite.compose(m.id, spec) }; looks.set(m.id, l); }
  return l.look;
}

// Where each visible person should be, in unzoomed view pixels: its slot, or for a person behind a +N chip, the chip.
function targets(viewRect, z) {
  const out = new Map();
  const place = (id, el, scale, hidden) => {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const size = FolkSprite.SIZE * scale;
    out.set(id, { x: (r.left - viewRect.left) / z + (r.width / z - size) / 2, y: (r.top - viewRect.top) / z + (r.height / z - size) / 2, scale, hidden });
  };
  for (const el of document.querySelectorAll('.slot[data-person]')) place(el.dataset.person, el, Number(el.dataset.scale) || 2, false);
  if (view === 'scene') {
    for (const el of document.querySelectorAll('#scene .more[data-stack]:not(.less)')) {
      for (const [id, st] of lastStation) if (st === el.dataset.stack && !out.has(id) && folk.has(id)) place(id, el, 2, true);
    }
  }
  return out;
}

// Moves a walker one step towards its target. Returns true while it is still on the way.
function step(w, m, t, dt, motion) {
  const station = lastStation.get(m.id);
  if (!w.walking && station === w.station) { w.x = t.x; w.y = t.y; return false; } // a reflow, not a move: snap
  w.station = station;
  const dx = t.x - w.x, dy = t.y - w.y, dist = Math.hypot(dx, dy);
  if (!motion || view !== 'scene' || dist < 1) { w.x = t.x; w.y = t.y; w.walking = false; return false; }
  if (!w.walking) {
    const pace = 0.85 + (FolkSprite.hash(m.id) % 30) / 100; // each person walks at its own speed
    w.speed = Math.max(WALK_SPEED * pace * (m.state === 'sleepy' ? 0.6 : 1), dist / (MAX_WALK_MS / 1000));
    w.walking = true;
  }
  const move = Math.min(dist, w.speed * dt);
  w.x += (dx / dist) * move; w.y += (dy / dist) * move;
  if (Math.abs(dx) > 0.5) w.facing = dx < 0 ? 'left' : 'right';
  if (move >= dist) { w.walking = false; w.facing = 'right'; movedAt.set(m.id, Date.now()); } // the least stay counts from arrival
  return w.walking;
}

// A working person in a moving theme now and then strolls a few pixels and back, so a busy station looks alive.
function stroll(m, now) {
  const period = 7000 + (FolkSprite.hash(m.id + 'stroll') % 6000);
  const phase = (now + FolkSprite.hash(m.id)) % period;
  if (phase > 1600) return null;
  const dir = FolkSprite.hash(m.id + 'dir') % 2 ? 1 : -1;
  return { dx: Math.sin((Math.PI * phase) / 1600) * 4 * dir, facing: phase < 800 === (dir > 0) ? 'right' : 'left' };
}

function drawLabel(ctx, text, x, y) {
  ctx.font = '600 11px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 8;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(x - w / 2, y, w, 15);
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text') || '#ddd';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(text, x, y + 2);
}

let lastTick = performance.now();
function tick(nowPerf) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.25, (nowPerf - lastTick) / 1000); // slow frames still move at full speed, up to a point
  lastTick = nowPerf;
  const canvas = document.getElementById('sprites');
  const dpr = devicePixelRatio || 1;
  if (canvas.width !== Math.round(innerWidth * dpr) || canvas.height !== Math.round(innerHeight * dpr)) {
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!usingSprites()) { walkers.clear(); return; }

  const viewEl = document.getElementById('view');
  const vr = viewEl.getBoundingClientRect();
  const z = Number(viewEl.style.zoom) || 1;
  const { motion } = L.scene(theme);
  const now = Date.now();
  const spots = targets(vr, z);
  for (const id of walkers.keys()) if (!folk.has(id)) walkers.delete(id);
  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * vr.left, dpr * vr.top);

  for (const [id, t] of spots) {
    const m = folk.get(id);
    if (!m) continue;
    let w = walkers.get(id);
    if (!w) {
      w = { x: t.x, y: t.y, station: lastStation.get(id), walking: false, facing: 'right', spawnAt: known.has(id) ? 0 : now };
      walkers.set(id, w);
    }
    const walking = step(w, m, t, dt, motion);
    if (t.hidden && !walking) continue; // arrived at the +N chip: it stays in the stack
    const scale = t.scale;
    const ms = now + (FolkSprite.hash(id) % 1000);
    let state = L.spriteState(m, walking);
    let facing = w.facing, x = w.x;
    const s = !walking && motion && m.state === 'working' && view === 'scene' ? stroll(m, now) : null;
    if (s) { state = 'walk'; x += s.dx; facing = s.facing; }
    const sinceSpawn = now - w.spawnAt;
    const spawnFrame = Math.floor(sinceSpawn / (SPAWN_MS / 4));
    ctx.globalAlpha = m.state === 'done' ? 0.45 : 1;
    if (spawnFrame >= 2 || sinceSpawn >= SPAWN_MS) {
      FolkSprite.draw(ctx, lookOf(m), { state, frame: FolkSprite.frameAt(state, ms), facing, scale, x, y: w.y, prop: state === 'work' ? L.sprite(theme, m).prop : null });
      if (state === 'alert') FolkSprite.overlay(ctx, 'alert', { frame: FolkSprite.frameAt('alert', ms), scale, x, y: w.y });
      if (state === 'sleep') FolkSprite.overlay(ctx, 'sleep', { frame: FolkSprite.frameAt('walk', ms) >> 2, scale, x, y: w.y });
    }
    if (sinceSpawn < SPAWN_MS) FolkSprite.overlay(ctx, 'spawn', { frame: spawnFrame, scale, x, y: w.y });
    ctx.globalAlpha = 1;
    if (walking) drawLabel(ctx, m.name, x + (FolkSprite.SIZE * scale) / 2, w.y + FolkSprite.SIZE * scale + 2);
  }
}
