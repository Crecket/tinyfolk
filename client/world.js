// One world: the rooms of a theme with a character for every worker, who walk between them. It draws into one container for any list of
// workers, so a page can show several (one per project).
// Plain script that sets globalThis.FolkWorld. It needs FolkSprite and FolkLook (extension/), and the files in client/world/ do the work:
//   art.js        the art of tiles and furniture        layout.js   where the rooms, doors and furniture are
//   paths.js      the way from one tile to another      moving.js   where everyone stands and walks
//   camera.js     zooming and following                 pointer.js  the mouse, fingers and keys
//   people.js     what someone looks like right now     flat.js, flat-sky.js  the world, light and weather in 2D
//   cards.js      the boxes over the world              ahead.js    makes the next world while this one goes on
// Each of them gets `world`: what they share, such as the theme, the map and the zoom. It draws flat by itself; a theme's 3D mode puts the
// painter of client/world3d.js under the same labels (client/labels.js), bubbles and cards.
(() => {
  const L = globalThis.FolkLook;
  const { T, art, early, get, want } = globalThis.FolkArt;
  const { askArt, scatterOf, settings, layout, spotTile, sameTile, crowdLevel } = globalThis.FolkLayout;
  const NEXT_ENTRANCE_MS = 450; // several at once come in one after another
  const SHRINK_MS = 20000; // a crowded room keeps its extra furniture and size this long after the crowd thins

  // Fetches another theme's art while this one still shows. It does not count as new art, so nothing on the screen is built again.
  function preload(theme, base = '/sprites/') {
    if (!theme?.world) return Promise.resolve();
    askArt(theme, settings(theme), (kind, id) => {
      const key = kind + '/' + id;
      if (!/^[\w-]+$/.test(id) || art.asked.has(key) || early.has(key)) return;
      early.set(key, get(base, key).then((a) => { if (a?.frames?.default?.length && early.delete(key)) { art.asked.add(key); art[kind][id] = a; } return a; }));
    });
    return Promise.allSettled(early.values());
  }

  // opts: { onZoom(zoom), onAllLeft() once the last leaving worker is out, byId(id), zoom: number | "fit", base: "/sprites/" }
  function create(container, opts = {}) {
    const { canvas, card, info, box, closeUp, about, letGo } = elements();
    container.append(canvas, card, info, box);
    const ctx = canvas.getContext('2d');
    const walkers = new Map(); // worker id -> where it is and what it is in the middle of
    const world = {
      container, opts, canvas, card, info, box, closeUp, about, walkers, base: opts.base || '/sprites/',
      theme: {}, meta: {}, cfg: settings({}), map: null, mapKey: '', bg: null,
      looks: new Map(), coasts: {}, scattered: {}, beyond: {}, // what is made once for a theme and its map
      levels: {}, // room id -> { level, lowSince }: how far past its spots a crowded room has gone
      workers: [],
      first: true, // nobody was here yet, so the first ones are placed instead of walking in
      nextEntrance: 0, // when there is room for the next one to come in
      marks: false, // project flags on folk, for a world that holds more than one project
      zoom: opts.zoom === 'fit' || !Number.isFinite(+opts.zoom) ? 'fit' : +opts.zoom, scale: 1, panX: 0, panY: 0,
      movedAt: -1e9, // when someone last dragged or zoomed
      following: null, followZoom: null, // the person the view stays with
      hovered: null, lingering: null, openRoom: null,
      infoLeftAt: 0, // when the mouse left the open room sign and its box
      mouse: null, // where the mouse is on the world, or null
      clicked: null, // a person that was clicked shows no card until the mouse has left it
      drag: null, touched: false,
      coming: false, // the 3D code is still loading, so nothing is drawn yet
      painter: null, painterFailed: false, // draws the rooms and folk in 3D; null draws them flat
    };
    let alive = true;
    const groundAt = (x, y) => (world.painter ? world.painter.heightAt(x, y) : 0); // only 3D has raised places
    const effects = world.effects = globalThis.FolkEffects.create(groundAt);
    const life = globalThis.FolkLife.create({ effects });
    const pets = globalThis.FolkPets.create({ findPath: globalThis.FolkPaths.findPath, life });
    const traffic = globalThis.FolkTraffic.create();
    const tally = globalThis.FolkTally.create({ effects });
    const camera = world.camera = globalThis.FolkCamera.create(world);
    const labels = world.labels = globalThis.FolkLabels.create({ toScreen: camera.toScreen, headUp: camera.headUp });
    const moving = world.moving = globalThis.FolkMoving.create(world);
    const people = world.people = globalThis.FolkPeople.create(world);
    const flat = world.flat = globalThis.FolkFlat.create(world);
    const sky = world.sky = globalThis.FolkFlatSky.create(world);
    const cards = world.cards = globalThis.FolkCards.create(world);
    const pointer = world.pointer = globalThis.FolkPointer.create(world);
    const ahead = world.ahead = globalThis.FolkAhead.create(world);
    letGo.onclick = () => camera.follow(null);

    const artNow = (f) => effects.looks(f) || tally.looks(f); // the art this piece has now
    // Everything loose in the world: what the work sets off, the pets, and what comes or slides past.
    function shapesNow(now) {
      const fx = effects.shapes(now);
      fx.pieces.push(...pets.shapes(now).map((p) => ({ ...p, up: p.up + groundAt(p.x, p.y) })), ...traffic.shapes(world.theme, now));
      fx.passing = globalThis.FolkTraffic.passing(world.theme, world.map, now); fx.slid = globalThis.FolkTraffic.slid(world.theme, now);
      return fx;
    }

    const byId = (id) => world.workers.find((m) => m.id === id) || (opts.byId && opts.byId(id)) || walkers.get(id)?.m || null;

    // extra: { marks } shows each person's project colour as a small flag and on its name tag. { solid } draws in 3D; { coming } waits for that, instead of drawing it flat first.
    function update(list, t, m, extra = {}) {
      world.workers = list || [];
      world.marks = !!extra.marks;
      ahead.takeNext(t, extra.solid);
      setSolid(!!extra.solid);
      if (world.coming !== !!extra.coming) { world.coming = !world.coming; world.mapKey = ''; }
      world.meta = m || {};
      if (t !== world.theme) {
        const other = (!!world.theme.id && t?.id !== world.theme.id) || [...walkers.values()].some((w) => w.exit); // not when a file of the same theme was edited
        world.theme = t || {};
        world.cfg = settings(world.theme);
        world.mapKey = '';
        world.levels = {};
        if (other) moving.enterAgain();
      }
      const known = world.first; world.first = false;
      const ids = new Set(world.workers.map((w) => w.id));
      // A worker that is gone walks out through the gate when the world has one; otherwise it vanishes at once.
      for (const [id, w] of walkers) {
        if (ids.has(id) || w.leaving) continue;
        effects.forget(id);
        const handing = world.map && w.x !== undefined && w.m && moving.canHand(w, w.m);
        if (handing || (world.map && world.map.gate && w.x !== undefined && w.m)) Object.assign(w, { leaving: true }, w.give ? {} : { room: null, spot: null, path: null });
        else walkers.delete(id);
      }
      for (const id of world.looks.keys()) if (!ids.has(id) && !walkers.has(id)) world.looks.delete(id);
      for (const m of world.workers) {
        const w = walkers.get(m.id);
        if (!w) {
          const now = Date.now(), turn = known ? now : Math.min(now + 5000, Math.max(now, world.nextEntrance));
          walkers.set(m.id, { fresh: !known, enter: !known, ...(turn > now && { wait: turn - now }) });
          if (!known) world.nextEntrance = turn + NEXT_ENTRANCE_MS;
        } else if (w.leaving) Object.assign(w, { leaving: false, goneAt: 0, path: null, room: null, give: null, gave: false }); // came back before it was out
      }
    }

    // Forgets everyone at once, without walking out. The next workers are placed where they are, as on a first load.
    function clear() {
      camera.follow(null); world.hovered = world.lingering = null;
      walkers.clear(); effects.clear();
      world.workers = [];
      world.first = true;
    }
    const worldReady = () => !world.coming && !art.pending && (!world.painter || world.painter.upToDate());

    // Switches between flat and 3D. Without WebGL the world stays flat.
    function setSolid(on) {
      if (on === !!world.painter || (on && world.painterFailed)) return;
      if (world.painter) { world.painter.destroy(); world.painter = null; }
      if (on) {
        world.painter = newPainter();
        if (!world.painter) return;
      }
      world.mapKey = '';
      camera.setZoom('fit');
    }
    function newPainter() {
      try { return globalThis.FolkWorld3D.create(container, canvas, { tileArt: flat.tileArt, tileColors: flat.tileColors, palette: () => world.cfg?.palette || {}, picture: flat.pieceStill, settled: () => !art.pending }); }
      catch (err) { world.painterFailed = true; console.warn('[world] 3D is not available, drawing flat:', err.message); return null; }
    }

    // How many workers each room should hold, and from that each room's crowd level. A level goes up at once and
    // down only after SHRINK_MS, so furniture and walls do not flicker while workers come and go.
    function updateLevels(now, anew = false) {
      const demand = {};
      for (const m of world.workers) {
        const w = anew ? null : walkers.get(m.id);
        const id = L.station(world.theme, m, w && w.room);
        demand[id] = (demand[id] || 0) + 1;
      }
      for (const id of Object.keys(world.theme.stations || {})) {
        const want = crowdLevel(world.theme, world.cfg, id, demand[id] || 0);
        const cur = world.levels[id] || (world.levels[id] = { level: 0, lowSince: 0 });
        if (want > cur.level) { cur.level = want; cur.lowSince = 0; }
        else if (want === cur.level) cur.lowSince = 0;
        else if (!cur.lowSince) cur.lowSince = now;
        else if (now - cur.lowSince >= SHRINK_MS) { cur.level = want; cur.lowSince = 0; }
      }
    }

    const crowds = () => Object.fromEntries(Object.entries(world.levels).map(([id, l]) => [id, l.level]));
    const texts = new WeakMap(); // theme -> its rooms as text; a theme that changes comes in as a new object
    function roomsText(theme) {
      if (!texts.has(theme)) texts.set(theme, JSON.stringify([theme.world, theme.stations]));
      return texts.get(theme);
    }
    const keyOf = (lv) => `${art.version}|${JSON.stringify([lv, FolkShow.on('clouds')])}|${roomsText(world.theme)}`;

    // Rebuilds the rooms and the drawn background when the theme, the loaded art or a room's crowd level changes.
    function ensureMap(now) {
      if (world.map) updateLevels(now);
      const lv = crowds(), key = keyOf(lv);
      if (key === world.mapKey && world.map) return;
      world.mapKey = key;
      askArt(world.theme, world.cfg, (kind, id) => want(kind, id, world.base));
      const old = world.map;
      world.map = layout(world.theme, world.cfg, lv);
      if (world.painter) world.painter.build(world.map, world.theme); else if (!world.coming) world.bg = flat.drawBackground(world.map);
      if (old) keepPlaces(old);
      if (world.zoom === 'fit') camera.fit();
    }

    // After a rebuild, workers move along with their room. Those on their way somewhere, or whose place in a changed
    // room is now under furniture, pick a spot again from where they stand.
    function keepPlaces(old) {
      for (const w of walkers.values()) {
        if (w.x === undefined) continue;
        const t = old.at(Math.floor(w.x / T), Math.floor(w.y / T));
        const was = t && t.room && old.rooms[t.room], is = was && world.map.rooms[was.id];
        if (is) {
          const dx = (is.x0 - was.x0) * T, dy = (is.y0 - was.y0) * T;
          w.x += dx; w.y += dy;
          if (w.spot) w.spot = [w.spot[0] + dx / T, w.spot[1] + dy / T];
        }
        // A stool stands on a blocked tile, so the room's own spots count too.
        const kept = is && w.spot && (world.map.walkable(w.spot[0], w.spot[1]) || is.spots.some((p) => sameTile(spotTile(is, p), w.spot)));
        const settled = kept && w.room === was.id && !(w.path && w.path.length);
        if (!settled) { w.room = null; w.path = null; }
      }
    }

    // ---------- every frame: everyone moves, then all of it is drawn ----------

    function frame(nowPerf) {
      if (!alive) return;
      requestAnimationFrame(frame);
      const least = FolkShow.frameMs(globalThis.FolkPointer.moving() || nowPerf - world.movedAt < 300);
      if (least && nowPerf - (frame.last || 0) < least - 4) return;
      const dt = Math.min(0.25, (nowPerf - (frame.last || nowPerf)) / 1000);
      frame.last = nowPerf;
      if (world.painter) FolkShow.drew(nowPerf, !world.painter.upToDate());
      const cw = container.clientWidth, chh = container.clientHeight;
      if (!cw || !chh) return;
      const now = Date.now();
      ensureMap(now);
      const dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(chh * dpr)) {
        canvas.width = Math.round(cw * dpr); canvas.height = Math.round(chh * dpr);
        if (world.zoom === 'fit') camera.fit();
      }
      const started = FolkDebug.begin(world.painter?.gl);
      pointer.moveByKeys(dt);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;

      const { drawn, allLeft } = moveEveryone(now, dt);
      life.update(world.theme, drawn, now);
      pets.update(world.theme, world.map, drawn, now, dt);
      traffic.update(world.theme, now);
      tally.update(world.theme, world.map, drawn, now);
      if (world.following) camera.followStep(dt);
      pointer.pointAt(now);
      if (world.painter) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); people.drawSolid(ctx, drawn, now, dt); }
      else if (!world.coming) { ctx.setTransform(dpr * world.scale, 0, 0, dpr * world.scale, dpr * world.panX, dpr * world.panY); const fx = flat.drawFlat(ctx, drawn, now); sky.drawSky(ctx, now, dt); flat.drawShine(ctx, fx); }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      labels.draw(ctx, { theme: world.theme, bubble: world.cfg.bubble, drawn: drawn.filter((d) => !d.w.exit?.begun), rooms: Object.values(world.map.rooms), wallUp: world.painter ? world.painter.wall * T : 0, openRoom: world.openRoom, following: world.following, marks: world.marks, hasCard: (id, w) => world.hovered === id || (world.lingering === id && now < w.lingerUntil), view: { w: cw, h: chh, scale: camera.scaleNow() }, now });
      cards.showCard(drawn, now);
      cards.showFollowed(drawn, now);
      cards.placeInfo();
      FolkDebug.end(started, container, world.painter?.gl, () => ({ name: `${world.theme.name || world.theme.id} in ${world.painter ? '3D' : '2D'}`, size: world.painter ? [world.painter.gl.drawingBufferWidth, world.painter.gl.drawingBufferHeight] : [canvas.width, canvas.height],
        cost: world.painter?.cost(), kept: world.painter?.memory(), people: drawn.length, walking: drawn.filter(({ w }) => w.path?.length).length, effects: Object.values(effects.shapes(now)).reduce((n, list) => n + (list?.length || 0), 0), zoom: camera.scaleNow() }));
      if (allLeft && opts.onAllLeft) opts.onAllLeft();
    }

    // Lets everyone take their next step. Returns who there is to draw, and whether the last one who was leaving is now out.
    function moveEveryone(now, dt) {
      const drawn = [];
      for (const m of world.workers) {
        const w = walkers.get(m.id);
        if (!w) continue;
        w.m = m;
        const standing = w.x !== undefined && !w.exit && !w.path?.length && !moving.arriving(w, now) && !w.give;
        if (w.x !== undefined) w.at = [w.x / T + (w.hop?.x || 0), w.y / T - 5 / T + (w.hop?.y || 0)];
        if (w.at) effects.turn(world.theme, world.map, m, w, !!world.painter, now);
        if (w.at) effects.outcome(world.theme, world.map, m, w, standing, !!world.painter, now); // before the next work sends it elsewhere
        moving.advance(w, m, m.id, now, dt);
        moving.changeOutfit(w, now);
        if (w.x === undefined) continue;
        if (standing && (m.state === 'working' || m.state === 'alert') && !w.path.length && !w.take) effects.work(world.theme, world.map, m, w, L.sprite(world.theme, m).prop, !!world.painter, now);
        if (w.key !== bubbleKey(m)) { const seen = w.key !== undefined || w.fresh; if (seen) w.bubbleAt = now; w.key = bubbleKey(m); w.since = seen ? now : m.last || now; }
        drawn.push({ m, w });
      }
      const wereLeaving = moving.anyLeaving();
      for (const [id, w] of walkers) {
        if (!w.leaving) continue;
        if (w.exit) moving.exitStep(w, now); else moving.leave(w, id, now, dt);
        if (walkers.has(id)) drawn.push({ m: w.m, w });
      }
      return { drawn, allLeft: wereLeaving && !moving.anyLeaving() };
    }

    // What someone's bubble is about: another one starts a new bubble.
    function bubbleKey(m) {
      return [m.state, m.activity, m.target && m.target.file, m.detail].join('|');
    }

    Object.assign(world, { byId, artNow, shapesNow, worldReady, updateLevels, crowds, keyOf, newPainter });
    requestAnimationFrame(frame);

    return {
      update,
      clear,
      follow: camera.follow,
      setZoom: camera.setZoom,
      zoomBy: (f) => camera.setZoom(camera.scaleNow() * f),
      zoom: camera.scaleNow,
      depart: moving.depart,
      prepare: ahead.prepare,
      ahead: ahead.partMade,
      ready: () => !world.painter || world.painter.ready(),
      settled: () => !!world.mapKey && worldReady(), // everything of the theme it was last given is on the screen
      progress: () => (world.painter ? world.painter.progress() : 1),
      painter: () => world.painter,
      pets: () => pets.all(), // for tests: may be changed
      traffic: () => traffic.all(), // the same
      anyLeaving: moving.anyLeaving,
      destroy() { alive = false; ahead.forgetNext(); if (world.painter) world.painter.destroy(); pointer.stop(); box.remove(); canvas.remove(); card.remove(); info.remove(); },
      // For tests: the hovered worker id, and every worker's position in container pixels.
      debug: () => ({ hovered: world.hovered, following: world.following, arrows: labels.arrows(), labels: labels.debug(), weather: FolkSky.weather(world.theme, Date.now()).map((w) => [w.id, w.amount]), cost: world.painter && world.painter.cost(), levels: Object.fromEntries(Object.entries(world.levels).map(([id, l]) => [id, l.level])), positions: world.workers.map((m) => { const w = walkers.get(m.id); return w && w.x !== undefined ? { id: m.id, name: m.name, room: w.room, at: camera.toScreen(w.x, w.y, T / 2), walking: !!(w.path && w.path.length), tile: [w.x / T, w.y / T] } : null; }).filter(Boolean),
        effects: effects.shapes(Date.now()), signs: [...walkers.values()].filter((w) => w.sign && Date.now() >= w.sign.at && Date.now() < w.sign.until).map((w) => w.sign.text),
        pets: pets.all().map((q) => ({ id: q.id, at: q.x === undefined ? null : camera.toScreen(q.x * T, q.y * T, 4), tile: [q.x, q.y], asleep: q.asleep, walking: !!q.path?.length, visits: q.visit })),
        giving: [...walkers].filter(([, w]) => w.give?.at).map(([id]) => id),
        leaving: [...walkers].filter(([, w]) => w.leaving).map(([id, w]) => ({ id, at: camera.toScreen(w.x, w.y, T / 2) })),
        gate: world.map && world.map.gate, rooms: world.map && Object.values(world.map.rooms).map((r) => ({ id: r.id, x0: r.x0, y0: r.y0, w: r.w, h: r.h, at: camera.toScreen(r.x0 * T, r.y0 * T) })) }),
    };
  }

  // The canvas of a world and the boxes over it.
  function elements() {
    const make = (tag, className) => Object.assign(document.createElement(tag), { className });
    const card = make('div', 'world-card sheet'), info = make('div', 'world-info sheet'), box = make('section', 'world-card world-followed sheet');
    const closeUp = make('canvas', 'close-up'), about = document.createElement('div'), letGo = make('button', 'icon');
    card.hidden = info.hidden = box.hidden = true;
    box.setAttribute('aria-label', 'The character you follow');
    closeUp.setAttribute('aria-hidden', 'true');
    letGo.textContent = '\u00d7'; letGo.title = 'Stop following (Esc)'; letGo.setAttribute('aria-label', 'Stop following');
    box.append(closeUp, about, letGo);
    return { canvas: make('canvas', 'world-canvas'), card, info, box, closeUp, about, letGo };
  }

  globalThis.FolkWorld = { preload, create, settings, scatterOf, T };
})();
