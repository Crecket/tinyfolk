// The debug window: the / key shows numbers for finding what is slow. While it is closed nothing is counted.
// The worlds report every frame here, page/connection.js every message from the server.
(() => {
  const SHOW_MS = 250, KEEP_MS = 5000, GRAPH = { w: 260, h: 44, top: 50 }; // top: milliseconds at the top edge of the graph
  let box = null, text = null, graph = null, open = false, last = 0, shownAt = 0;
  let frames = [], cpu = [], gpu = [], net = []; // [when, how much]
  let worlds = new Map(); // what every world on the page drew last: a page can show several
  const timers = new WeakMap(); // WebGL context -> { ext, waiting, query }

  const num = (v, digits = 0) => v.toFixed(digits);
  const kilo = (v) => (v >= 1e6 ? `${num(v / 1e6, 2)}M` : v >= 1e4 ? `${num(v / 1e3)}k` : v >= 1e3 ? `${num(v / 1e3, 1)}k` : num(v));
  const since = (list, from) => list.filter(([at]) => at >= from);
  const sum = (list) => list.reduce((n, [, v]) => n + v, 0);
  const worst = (list) => list.reduce((most, [, v]) => Math.max(most, v), 0);
  const both = (name, list) => `${name} ${num(sum(list) / list.length, 1)} ms, ${num(worst(list), 1)} worst`;

  // ---------- how long the graphics card works, where the browser tells ----------

  function timerOf(gl) {
    if (!timers.has(gl)) timers.set(gl, { ext: gl.getExtension('EXT_disjoint_timer_query_webgl2'), waiting: [], query: null });
    return timers.get(gl);
  }
  function startCard(gl) {
    const t = timerOf(gl);
    if (!t.ext || t.query || t.waiting.length > 8) return;
    t.query = gl.createQuery();
    gl.beginQuery(t.ext.TIME_ELAPSED_EXT, t.query);
  }
  function endCard(gl, now) {
    const t = timerOf(gl);
    if (!t.ext) return;
    if (t.query) { gl.endQuery(t.ext.TIME_ELAPSED_EXT); t.waiting.push(t.query); t.query = null; }
    while (t.waiting.length && gl.getQueryParameter(t.waiting[0], gl.QUERY_RESULT_AVAILABLE)) { // the answers come a few frames later
      const q = t.waiting.shift();
      if (!gl.getParameter(t.ext.GPU_DISJOINT_EXT)) gpu.push([now, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6]);
      gl.deleteQuery(q);
    }
  }
  function cardName(gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \((?:[^,]*, )?([^,(]*).*$/, '$1').trim();
  }

  // ---------- what the page reports ----------

  // Before and after a world draws a frame. gl: its WebGL context in 3D.
  function begin(gl) {
    if (!open) return 0;
    if (gl) startCard(gl);
    return performance.now();
  }
  function end(started, world, gl, about) {
    if (!open || !started) return;
    const now = performance.now();
    cpu.push([now, now - started]);
    if (gl) endCard(gl, now);
    worlds.set(world, { ...about(), gl, at: now });
  }
  const received = (bytes) => { if (open) net.push([performance.now(), bytes]); };

  // ---------- the window ----------

  function lines(now) {
    const second = now - 1000, f = since(frames, second), ms = f.length ? sum(f) / f.length : 0, c = since(cpu, second), g = since(gpu, second), n = since(net, second);
    const out = [f.length ? `${num(1000 / ms)} fps   ${num(ms, 1)} ms a frame, ${num(worst(f), 1)} worst` : '...'];
    const seen = [...worlds.values()].filter((w) => now - w.at < 1000), solid = seen.find((w) => w.gl);
    if (c.length) out.push(both('processor', c));
    if (solid) out.push(g.length ? both('graphics card', g) : timerOf(solid.gl).ext ? 'graphics card ...' : 'graphics card: this browser does not tell', cardName(solid.gl));
    for (const w of seen) {
      out.push('', `${w.name}   ${w.size.join('x')} pixels`);
      if (w.cost) out.push(`${kilo(w.cost.triangles)} triangles   ${kilo(w.cost.calls)} draw calls`);
      if (w.kept) out.push(`${w.kept.geometries} shapes, ${w.kept.textures} pictures, ${w.kept.programs} shaders in memory`);
      out.push(`${w.people} people, ${w.walking} walking   ${w.effects} effects   zoom ${num(w.zoom, 2)}`);
    }
    out.push('', `server: ${n.length} messages, ${kilo(sum(n))} B a second`);
    if (performance.memory) out.push(`memory: ${num(performance.memory.usedJSHeapSize / 1048576)} MB`);
    return out.join('\n');
  }

  // One line per frame: how long it took. The lines across are 60 and 30 frames a second.
  function plot(now) {
    const c = graph.getContext('2d'), style = getComputedStyle(box), y = (ms) => GRAPH.h - (Math.min(ms, GRAPH.top) / GRAPH.top) * GRAPH.h;
    c.clearRect(0, 0, GRAPH.w, GRAPH.h);
    c.fillStyle = style.getPropertyValue('--muted'); c.globalAlpha = 0.4;
    for (const fps of [60, 30]) c.fillRect(0, y(1000 / fps), GRAPH.w, 1);
    c.globalAlpha = 1;
    for (const [at, ms] of frames) {
      c.fillStyle = style.getPropertyValue(ms > 34 ? '--accent' : '--text');
      c.fillRect(GRAPH.w * (1 - (now - at) / KEEP_MS), y(ms), 1.5, GRAPH.h - y(ms));
    }
  }

  function tick(now) {
    if (!open) return;
    requestAnimationFrame(tick);
    if (last) frames.push([now, now - last]);
    last = now;
    if (now - shownAt < SHOW_MS) return;
    shownAt = now;
    [frames, cpu, gpu, net] = [frames, cpu, gpu, net].map((list) => since(list, now - KEEP_MS));
    text.textContent = lines(now);
    plot(now);
  }

  function toggle(show = !open) {
    if (show === open) return;
    open = show;
    if (!box) {
      box = document.createElement('aside'); box.id = 'debug'; box.className = 'sheet'; box.setAttribute('aria-label', 'Debug numbers');
      graph = document.createElement('canvas'); graph.width = GRAPH.w; graph.height = GRAPH.h; graph.setAttribute('aria-hidden', 'true');
      text = document.createElement('pre');
      box.append(graph, text);
      document.body.append(box);
    }
    box.hidden = !open;
    frames = []; cpu = []; gpu = []; net = []; worlds = new Map(); last = shownAt = 0;
    if (open) { text.textContent = '...'; requestAnimationFrame(tick); }
  }

  document.addEventListener('visibilitychange', () => { last = 0; }); // a hidden tab has no frames: that is not a slow one
  document.addEventListener('keydown', (e) => {
    if ((e.key !== '/' && e.code !== 'Slash') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]')) return;
    e.preventDefault(); // Firefox would open its search
    toggle();
  });
  if (new URLSearchParams(location.search).has('debug')) addEventListener('DOMContentLoaded', () => toggle(true));

  globalThis.FolkDebug = { toggle, begin, end, received, isOpen: () => open };
})();
