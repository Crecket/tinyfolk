// The little people on the landing page: the same pixel characters as in Tinyfolk, taking a walk. Point at one and it stops to wave.
(() => {
  const canvas = document.getElementById('folk'), ctx = canvas.getContext('2d');
  const S = FolkSprite, L = FolkLook, still = matchMedia('(prefers-reduced-motion: reduce)');
  const JOBS = ['editing', 'reading', 'testing', 'searching', 'running'];
  const between = (a, b) => a + Math.random() * (b - a), pick = (list) => list[Math.floor(Math.random() * list.length)];
  let theme = {}, leaving = 0, folk = [], width = 0, height = 0, scale = 3, mouse = null, seen = true;

  function person(theme, i, count) {
    const types = Object.keys(theme.classes || {}).filter((k) => k !== 'default');
    const m = { id: `folk-${Math.random()}`, role: i % 3 ? 'sub' : 'main', parent: i % 3 ? 'x' : null, type: pick(types), state: 'working', activity: pick(JOBS) };
    const spec = L.sprite(theme, m);
    return { look: S.compose(m.id, spec), tool: spec.prop, x: ((i + between(0.2, 0.8)) / count) * width, way: Math.random() < 0.5 ? -1 : 1, speed: between(14, 26), does: 'walk', until: between(2, 9), at: Math.random() * 1000, born: performance.now() + between(0, 700) };
  }

  function fit() {
    const box = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const before = width; width = box.width; height = box.height;
    scale = width < 600 ? 2 : 3;
    canvas.width = width * dpr; canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (before) for (const p of folk) p.x *= width / before;
  }

  // Walks a bit, works a bit, looks around a bit.
  function step(p, seconds) {
    const size = S.SIZE * scale;
    p.near = mouse !== null && Math.abs(mouse - p.x) < size * 0.6;
    if (p.near) return;
    if ((p.until -= seconds) <= 0) { p.does = p.does === 'walk' ? pick(['idle', 'work', 'work']) : 'walk'; p.until = p.does === 'walk' ? between(4, 10) : between(2, 5); if (p.does === 'walk' && Math.random() < 0.4) p.way *= -1; }
    if (p.does !== 'walk') return;
    p.x += p.way * p.speed * seconds * (scale / 2);
    if (p.x < -size) p.x = width + size; else if (p.x > width + size) p.x = -size;
  }

  // How far someone is on the way out, 0 to 1, in the way the theme says: see `depart` in the theme guide.
  const gone = (now) => (leaving ? Math.min(1, (now - leaving) / leavingMs()) : 0);
  const leavingMs = () => (still.matches ? 1 : (theme.depart?.seconds || 1) * 1000);

  function draw(now) {
    ctx.clearRect(0, 0, width, height);
    const out = gone(now);
    if (out === 1) return;
    for (const p of folk) {
      const age = now - p.born;
      if (age < 0) continue;
      if (out) { drawLeaving(p, now, out); continue; }
      if (age < 480 && !still.matches) S.overlay(ctx, 'spawn', { frame: Math.floor(age / 120), scale, x: Math.round(p.x - S.SIZE * scale / 2), y: height - S.SIZE * scale });
      if (age < 160 && !still.matches) continue;
      const state = p.near ? 'alert' : still.matches ? 'idle' : p.does, size = S.SIZE * scale;
      S.draw(ctx, p.look, { state, frame: S.frameAt(state, now + p.at), facing: p.way < 0 ? 'left' : 'right', scale, x: Math.round(p.x - size / 2), y: height - size, prop: state === 'work' ? p.tool : null });
    }
  }

  function drawLeaving(p, now, out) {
    const size = S.SIZE * scale, move = theme.depart?.move, grown = move === 'spin' ? 1 - out : 1;
    ctx.save();
    ctx.globalAlpha = 1 - out ** 3;
    ctx.translate(p.x, height - size / 2 - (move === 'rise' ? out * out * height : move === 'jump' ? Math.sin(out * Math.PI) * size : 0));
    if (move === 'spin') ctx.rotate(out * out * Math.PI * 4 * p.way);
    ctx.scale(grown, grown);
    S.draw(ctx, p.look, { state: 'idle', frame: 0, facing: p.way < 0 ? 'left' : 'right', scale, x: -size / 2, y: -size / 2 });
    ctx.restore();
    if (move === 'spin' && out > 0.55) S.overlay(ctx, 'spawn', { frame: Math.floor((out - 0.55) / 0.12), scale, x: p.x - size / 2, y: height - size });
  }

  // The three below the picture: at work, resting and waiting for you, each in a canvas of its own.
  const acts = [...document.querySelectorAll('canvas[data-state]')].map((box) => ({ box, state: box.dataset.state }));
  function cast() {
    const types = Object.keys(theme.classes || {}).filter((k) => k !== 'default');
    acts.forEach((a, i) => {
      const m = { id: `act-${Math.random()}`, role: i ? 'sub' : 'main', parent: i ? 'x' : null, type: pick(types), state: 'working', activity: 'editing' }, spec = L.sprite(theme, m);
      Object.assign(a, { look: S.compose(m.id, spec), tool: spec.prop });
    });
  }
  function drawActs(now) {
    for (const { box, state, look, tool } of acts) {
      const paper = box.getContext('2d'), size = 6, at = { scale: size, x: (box.width - S.SIZE * size) / 2, y: box.height - S.SIZE * size }, frame = still.matches ? 0 : S.frameAt(state, now);
      paper.clearRect(0, 0, box.width, box.height);
      S.draw(paper, look, { ...at, state, frame, facing: 'right', prop: state === 'work' ? tool : null });
      if (state !== 'work') S.overlay(paper, state, { ...at, frame: still.matches ? 0 : Math.floor(now / 500) });
    }
  }

  let last = 0, drawn = 0, actsSeen = false;
  function tick(now) {
    if (seen && now - last > 33) { const seconds = Math.min(0.1, (now - last) / 1000); last = now; if (!still.matches && !leaving) for (const p of folk) step(p, seconds); draw(now); }
    if (actsSeen && now - drawn > 100) { drawn = now; drawActs(now); }
    requestAnimationFrame(tick);
  }

  function fill(next) {
    theme = next; leaving = 0;
    const count = Math.max(4, Math.min(11, Math.round(width / 120)));
    folk = Array.from({ length: count }, (_, i) => person(theme, i, count));
    cast();
  }

  async function start() {
    const [art, data] = await Promise.all(['sprites', 'themes'].map((f) => fetch(`/files/${f}.json`).then((r) => r.json())));
    await S.load('', async (file) => art[file.replace(/\.json$/, '')] || Promise.reject(new Error(file)));
    fit();
    fill(data.themes[document.documentElement.dataset.world]);
    addEventListener('resize', fit);
    canvas.addEventListener('pointermove', (e) => { mouse = e.offsetX; });
    canvas.addEventListener('pointerleave', () => { mouse = null; });
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas);
    if (acts.length) new IntersectionObserver(([e]) => { actsSeen = e.isIntersecting; }).observe(acts[0].box.closest('section'));
    requestAnimationFrame(tick);
    return data;
  }

  // For home.js. leave(): sends everyone off, and is done when they are gone. fill(theme): the people of another world.
  globalThis.Folk = { ready: start(), fill, leave: () => { leaving = performance.now(); return new Promise((r) => setTimeout(r, leavingMs())); } };
})();
