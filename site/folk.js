// The little people on the landing page: the same pixel characters as in Tinyfolk, taking a walk. Point at one and it stops to wave.
(() => {
  const canvas = document.getElementById('folk'), ctx = canvas.getContext('2d');
  const S = MatesSprite, L = MatesLook, still = matchMedia('(prefers-reduced-motion: reduce)');
  const JOBS = ['editing', 'reading', 'testing', 'searching', 'running'];
  const between = (a, b) => a + Math.random() * (b - a), pick = (list) => list[Math.floor(Math.random() * list.length)];
  let folk = [], width = 0, height = 0, scale = 3, mouse = null, seen = true;

  function person(theme, i, count) {
    const types = Object.keys(theme.classes || {}).filter((k) => k !== 'default');
    const m = { id: `folk-${Math.random()}`, role: i % 3 ? 'sub' : 'main', parent: i % 3 ? 'x' : null, type: pick(types), state: 'working', activity: pick(JOBS) };
    const spec = L.sprite(theme, m);
    return { look: S.compose(m.id, spec), tool: spec.prop, x: ((i + between(0.2, 0.8)) / count) * width, way: Math.random() < 0.5 ? -1 : 1, speed: between(14, 26), does: 'walk', until: between(2, 9), at: Math.random() * 1000 };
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

  function draw(now) {
    ctx.clearRect(0, 0, width, height);
    for (const p of folk) {
      const state = p.near ? 'alert' : still.matches ? 'idle' : p.does, size = S.SIZE * scale;
      S.draw(ctx, p.look, { state, frame: S.frameAt(state, now + p.at), facing: p.way < 0 ? 'left' : 'right', scale, x: Math.round(p.x - size / 2), y: height - size, prop: state === 'work' ? p.tool : null });
    }
  }

  let last = 0;
  function tick(now) {
    if (seen && now - last > 33) { const seconds = Math.min(0.1, (now - last) / 1000); last = now; if (!still.matches) for (const p of folk) step(p, seconds); draw(now); }
    requestAnimationFrame(tick);
  }

  async function start() {
    const [art, { themes }] = await Promise.all(['sprites', 'themes'].map((f) => fetch(`/files/${f}.json`).then((r) => r.json())));
    await S.load('', async (file) => art[file.replace(/\.json$/, '')] || Promise.reject(new Error(file)));
    fit();
    const count = Math.max(4, Math.min(11, Math.round(width / 120)));
    folk = Array.from({ length: count }, (_, i) => person(themes.fantasy, i, count));
    addEventListener('resize', fit);
    canvas.addEventListener('pointermove', (e) => { mouse = e.offsetX; });
    canvas.addEventListener('pointerleave', () => { mouse = null; });
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas);
    requestAnimationFrame(tick);
  }
  start();
})();
