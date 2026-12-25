// Makes the world of another theme, or the one in 3D, while the one on the screen goes on, so that a change of theme is smooth.
(() => {
  const L = globalThis.FolkLook;
  const { settings, layRooms } = globalThis.FolkLayout;

  function create(world) {
    const { base, walkers } = world;

    // It is made by the same functions as always, which then work on another theme and map for a moment: `own` holds those.
    const SLICE_MS = 7, SLOW_SLICE_MS = 100; // work at a time, so every frame of the world on the screen is in time. Where frames take long anyway it gets as much time as they do.
    let next = null; // { theme, text, solid, own, painter, made, part, off }
    const isFor = (job, t, solid) => !!t && job.solid === (!!solid && !world.painterFailed) && (t === job.theme || (t.id === job.theme.id && JSON.stringify(t) === job.text));
    const OWN = ['theme', 'cfg', 'map', 'mapKey', 'bg', 'looks', 'coasts', 'scattered', 'beyond', 'levels'];
    const mine = () => Object.fromEntries(OWN.map((name) => [name, world[name]]));
    const putMine = (own) => Object.assign(world, own);
    function inside(job, work) {
      const kept = mine();
      putMine(job.own);
      try { return work(); } finally { job.own = mine(); putMine(kept); }
    }

    // Makes the world of a theme, so that update() can show it at once. Resolves to whether that worked out.
    async function prepare(t, { solid = false } = {}) {
      if (next && !next.off && isFor(next, t, solid)) { next.theme = t; return next.promise; }
      forgetNext();
      const job = next = { theme: t, text: JSON.stringify(t), solid: solid && !world.painterFailed, own: { theme: t, cfg: settings(t), map: null, mapKey: '', bg: null, looks: new Map(), coasts: {}, scattered: {}, beyond: {}, levels: {} }, painter: null, made: null, part: 0, off: false };
      job.promise = work(job).catch((err) => { console.error('could not make the next world ahead', err); if (next === job) forgetNext(); return false; });
      return job.promise;
    }
    async function work(job) {
      await globalThis.FolkWorld.preload(job.theme, base);
      job.steps = steps(job);
      let rested = performance.now();
      while (!job.off) {
        const now = performance.now(), until = now + Math.min(SLOW_SLICE_MS, Math.max(SLICE_MS, now - rested));
        let step;
        do { step = inside(job, () => job.steps.next()); } while (!step.done && performance.now() < until);
        if (step.done) { job.part = 1; job.made = step.value; return true; }
        job.part = Math.max(job.part, step.value || 0);
        rested = performance.now();
        await new Promise((r) => setTimeout(r, 0));
      }
      return false;
    }
    function* steps(job) {
      world.updateLevels(Date.now(), true);
      world.mapKey = world.keyOf(world.crowds());
      world.map = layRooms(world.theme, world.cfg, world.crowds());
      yield 0.02;
      const coastline = globalThis.FolkShore.fieldSteps(world.theme, world.map);
      let it; while (!(it = coastline.next()).done) yield 0.05;
      world.map.shore = it.value;
      if (!job.solid) {
        const picturing = world.flat.coastSteps(world.map);
        while (!picturing.next().done) yield 0.4;
        world.bg = world.flat.drawBackground(world.map); yield 0.7;
        world.flat.makeScatter(); yield 0.85;
        world.flat.makeBeyond(); yield 0.95;
        for (const m of world.workers) { world.people.lookOf(m); yield 0.98; }
        return {};
      }
      const brush = world.painter || (job.painter = world.newPainter());
      if (!brush) throw new Error('no 3D here');
      if (job.painter) brush.canvas.style.visibility = 'hidden';
      const people = [];
      for (const m of world.workers) { const look = world.people.lookOf(m); people.push({ id: m.id, look, prop: null, size: L.sprite(world.theme, m).size || 1 }); yield 0.1; }
      const making = brush.ahead(world.map, world.theme, people);
      job.stop = () => inside(job, () => making.return());
      let part; while (!(part = making.next()).done) yield 0.1 + part.value * 0.9;
      job.stop = null;
      return part.value;
    }
    function forgetNext() {
      const job = next;
      next = null;
      if (!job) return;
      job.off = true;
      if (job.stop) job.stop(); else job.made?.drop?.();
      job.painter?.destroy();
    }
    // The page asks for this theme now: the world that was made for it takes over, and one made for another theme goes.
    function takeNext(t, solid) { if (next?.made && isFor(next, t, solid)) enterNext(t); else if (next && t !== world.theme) forgetNext(); }
    const partMade = () => next?.part || 0; // how far prepare() is, 0 to 1
    // Puts the world that is ready in place of this one.
    function enterNext(t) {
      const job = next, other = !!world.theme.id && t.id !== world.theme.id;
      next = null;
      if (world.painter && !job.solid) { world.painter.destroy(); world.painter = null; }
      if (job.painter) { world.painter = job.painter; world.painter.canvas.style.visibility = ''; }
      putMine({ ...job.own, theme: t });
      world.painter?.show(job.made);
      world.coming = false;
      if (other || [...walkers.values()].some((w) => w.exit)) world.moving.enterAgain(); else world.camera.setZoom('fit');
    }

    return { prepare, forgetNext, takeNext, partMade };
  }

  globalThis.FolkAhead = { create };
})();
