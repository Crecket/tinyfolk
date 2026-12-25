// Draws the rooms, the land and the effects in 2D. client/world3d.js does the same in 3D.
(() => {
  const { T, PLAIN, art, picture, rgbOf, css } = globalThis.FolkArt;
  const { SCATTER_BEYOND, scatterOf } = globalThis.FolkLayout;

  function create(world) {
    const { container } = world;

    const changes = (id) => globalThis.FolkTally.changes(world.theme, id) || globalThis.FolkEffects.changes(world.theme, id);

    function tileArt(t) {
      const room = t.room && world.map.rooms[t.room];
      if (t.art) return t.art;
      if (t.type === 'floor') return room ? room.floor : world.cfg.floor;
      if (t.type === 'wall') return room ? (t.top ? room.wallTop : room.wall) : world.cfg.wall;
      return world.cfg[t.type];
    }

    // The colours a tile's art is made of, most used first, so 3D tiles match the flat ones. Outlines are left out. part: [column, row, columns, rows], to look at one piece of it only.
    function tileColors(id, type, shared = world.cfg.palette, part = null) {
      const a = art.tiles[id];
      if (!a) return [PLAIN[type] || PLAIN.floor];
      const palette = { ...a.colors, ...shared }; // as in 2D: the palette comes before the file's own colours
      const count = {};
      const rows = a.frames.default[0], [i, j, nx, ny] = part || [0, 0, 1, 1], cut = (list, k, n) => list.slice(Math.floor((k * list.length) / n), Math.max(Math.floor(((k + 1) * list.length) / n), Math.floor((k * list.length) / n) + 1));
      for (const ch of cut(rows, j, ny).map((row) => cut(row, i, nx)).join('')) if (ch !== 'O' && palette[ch]) count[ch] = (count[ch] || 0) + 1;
      const list = Object.keys(count).sort((p, q) => count[q] - count[p]).slice(0, 3).map((ch) => palette[ch]);
      return list.length ? list : [PLAIN[type] || PLAIN.floor];
    }

    // A furniture piece as a still picture: what 3D shows for a piece that has no model.
    function pieceStill(id) {
      const a = art.furniture[id];
      return a ? picture(a, 0, world.cfg.palette, 'f/' + id) : null;
    }

    const slides = () => world.cfg.endless && !!globalThis.FolkTraffic.passingOf(world.theme)?.ground; // the ground moves, so it is drawn under the map every time
    function drawBackground(mp) {
      const c = document.createElement('canvas');
      c.width = mp.W * T; c.height = mp.H * T;
      const ctx = c.getContext('2d'), sea = coast(mp);
      if (sea) { drawSea(ctx, mp); ctx.drawImage(sea.still, -sea.far, -sea.far); }
      for (let y = 0; y < mp.H; y++) for (let x = 0; x < mp.W; x++) {
        const t = mp.tiles[y][x];
        if ((sea || slides()) && t.type === 'outside') continue;
        const id = tileArt(t), a = art.tiles[id];
        const r = t.room && mp.rooms[t.room];
        if (r?.plan && t.type === 'wall' && !t.edge) { drawHull(ctx, mp, r, t, x, y, a, id); continue; }
        if (a) ctx.drawImage(picture(a, 0, r ? r.palette : world.cfg.palette, 't/' + id + (r ? r.paletteKey : '')), x * T, y * T);
        else { ctx.fillStyle = PLAIN[t.type]; ctx.fillRect(x * T, y * T, T, T); }
        if (t.type === 'outside') addClouds(ctx, x, y, 1);
      }
      for (const e of mp.edges) {
        const a = art.furniture[e.id];
        if (!a) continue;
        const [x, y, w, h] = !e.half ? [0, 0, T, T] : e.down ? [0, e.half > 0 ? T / 2 : 0, T, T / 2] : [e.half > 0 ? T / 2 : 0, 0, T / 2, T];
        ctx.drawImage(picture(a, 0, world.cfg.palette, 'f/' + e.id), x, y, w, h, e.x * T + x, e.y * T + y, w, h);
      }
      // Rugs and wall pieces that do not move are part of the background; standing pieces are drawn with the folk.
      for (const layer of ['floor', 'wall']) for (const f of mp.furniture) {
        const a = art.furniture[f.id];
        if (a && f.layer === layer && !f.animated && !changes(f.id)) ctx.drawImage(picture(a, 0, world.cfg.palette, 'f/' + f.id), f.x * T, f.y * T);
      }
      return c;
    }

    // The coast of `world.shore` as pictures, made once for every map: { still, foam, far }, far in pixels. Null without one.
    function coast(mp) {
      const steps = coastSteps(mp);
      for (;;) { const { done, value } = steps.next(); if (done) return value; }
    }
    function* coastSteps(mp) {
      if (!mp.shore) return null;
      const ground = art.tiles[mp.shore.tile], path = art.tiles[mp.shore.paths?.tile];
      if ((!ground || (mp.shore.paths && !path)) && art.pending) return null; // it is slow to make, so not before its tiles are here
      if (world.coasts.from !== mp.shore || world.coasts.ground !== ground || world.coasts.path !== path) {
        const made = yield* globalThis.FolkShore.pictureSteps(mp.shore, mp, T, ground && picture(ground, 0, world.cfg.palette, 't/' + mp.shore.tile), path && picture(path, 0, world.cfg.palette, 't/' + mp.shore.paths.tile));
        world.coasts = { from: mp.shore, ground, path, made: { ...made, far: globalThis.FolkShore.FAR * T } };
      }
      return world.coasts.made;
    }
    // The outside tiles under the whole map, also under rooms, for a coast to lie on.
    function drawSea(ctx, mp) {
      for (let y = 0; y < mp.H; y++) for (let x = 0; x < mp.W; x++) { const id = mp.outsideArt(x, y) || world.cfg.outside, a = art.tiles[id]; if (a) ctx.drawImage(picture(a, 0, world.cfg.palette, 't/' + id), x * T, y * T); }
      addClouds(ctx, 0, 0, Math.max(mp.W, mp.H));
    }
    // What of the coast lies past the edge of the map, and the foam, which moves.
    function drawCoast(ctx, now) {
      const sea = coast(world.map);
      if (!sea) return;
      if (world.cfg.endless) {
        ctx.save(); ctx.beginPath();
        onScreen(ctx, null, (x, y, w, h) => ctx.rect(x, y, w, h));
        ctx.clip(); ctx.drawImage(sea.still, -sea.far, -sea.far); ctx.restore();
      }
      if (!sea.foam.length) return;
      ctx.drawImage(sea.foam[globalThis.FolkShore.foamFrame(world.map.shore, now)], -sea.far, -sea.far);
      for (const f of world.map.furniture) if (f.layer !== 'stand' && !f.animated && (world.map.at(f.x, f.y)?.type || 'outside') === 'outside') drawPiece(ctx, f, now); // bridges and roofs go over it
    }

    // The theme's clouds of colour over `n` by `n` outside tiles, counted from the top left of the world.
    function addClouds(ctx, x, y, n) {
      const clouds = globalThis.FolkSky.clouds(world.theme, true, 80 * T / 2);
      if (!clouds) return;
      const of = clouds.canvas.width / clouds.tiles, at = (v) => (((v % clouds.tiles) + clouds.tiles) % clouds.tiles) * of;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(clouds.canvas, at(x), at(y), n * of, n * of, x * T, y * T, n * T, n * T);
      ctx.restore();
    }

    // A wall of a drawn outline: corners towards the outside are cut off slantwise, and the outer edge gets a line.
    function drawHull(ctx, mp, r, t, x, y, a, id) {
      const free = (dx, dy) => { const n = mp.at(x + dx, y + dy); return !n || n.room !== r.id; };
      const [up, right, down, left] = [free(0, -1), free(1, 0), free(0, 1), free(-1, 0)];
      const px = x * T, py = y * T, tl = [px, py], tr = [px + T, py], br = [px + T, py + T], bl = [px, py + T];
      const shape = r.square ? null : up && left && !down && !right ? [tr, br, bl] : up && right && !down && !left ? [tl, br, bl] : down && left && !up && !right ? [tl, tr, br] : down && right && !up && !left ? [tl, tr, bl] : null;
      const back = !mp.shore && art.tiles[mp.outsideArt?.(x, y) || world.cfg.outside]; // a coast is already there
      if (back) ctx.drawImage(picture(back, 0, world.cfg.palette, 't/' + (mp.outsideArt?.(x, y) || world.cfg.outside)), px, py);
      if (shape && !mp.shore) addClouds(ctx, x, y, 1);
      ctx.save();
      if (shape) { ctx.beginPath(); shape.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.clip(); }
      if (a) ctx.drawImage(picture(a, 0, r.palette, 't/' + id + r.paletteKey), px, py); else { ctx.fillStyle = PLAIN.wall; ctx.fillRect(px, py, T, T); }
      ctx.restore();
      ctx.strokeStyle = r.palette.O; ctx.lineWidth = 1.5; ctx.beginPath();
      if (shape) { const slant = up && left ? [bl, tr] : up && right ? [tl, br] : down && left ? [tl, br] : [bl, tr]; ctx.moveTo(...slant[0]); ctx.lineTo(...slant[1]); }
      else for (const [on, p, q] of [[up, tl, tr], [right, tr, br], [down, bl, br], [left, tl, bl]]) if (on) { ctx.moveTo(...p); ctx.lineTo(...q); }
      ctx.stroke(); ctx.lineWidth = 1;
    }

    function drawPiece(ctx, f, now, shake = 0) {
      const id = world.artNow(f), a = art.furniture[id], n = a?.frames.default.length;
      if (!a) return;
      const frame = n > 1 ? Math.floor((now + f.phase) / f.ms) % n : 0;
      ctx.drawImage(picture(a, frame, world.cfg.palette, 'f/' + id), (f.x + shake) * T, f.y * T);
    }

    // The part of the world in view, in pixels of the art. Without `world.endless` it stops at the edge of the map.
    function inView() {
      const x0 = -world.panX / world.scale, y0 = -world.panY / world.scale, x1 = x0 + container.clientWidth / world.scale, y1 = y0 + container.clientHeight / world.scale;
      if (world.cfg.endless) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      const x = Math.max(0, x0), y = Math.max(0, y0);
      return { x, y, w: Math.max(0, Math.min(world.map.W * T, x1) - x), h: Math.max(0, Math.min(world.map.H * T, y1) - y) };
    }

    // The map's place on whole pixels of the screen, so two shades that meet at its edge leave no line. Calls draw(x, y, w, h), and
    // around(x, y, w, h) for each strip past the edge of the map, in pixels of the screen.
    function onScreen(ctx, draw, around) {
      const dpr = devicePixelRatio || 1, at = (v, pan) => Math.round((v * world.scale + pan) * dpr), W = ctx.canvas.width, H = ctx.canvas.height;
      const x0 = at(0, world.panX), y0 = at(0, world.panY), x1 = at(world.map.W * T, world.panX), y1 = at(world.map.H * T, world.panY), top = Math.max(0, y0), low = Math.min(H, y1);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      draw?.(x0, y0, x1 - x0, y1 - y0);
      if (world.cfg.endless) for (const [x, y, w, h] of [[0, 0, W, y0], [0, y1, W, H - y1], [0, top, x0, low - top], [x1, top, W - x1, low - top]]) if (w > 0 && h > 0) around?.(x, y, w, h);
      ctx.restore();
    }

    // Trees, stones and flowers that the theme scatters outside (`world.scatter`), as one picture that goes on past the edge of the map.
    // Nobody walks behind them, so they are drawn once.
    function makeScatter() {
      const far = world.cfg.endless ? SCATTER_BEYOND : 0;
      if (world.cfg.scatter.length && world.scattered.key !== world.mapKey) {
        const c = world.scattered.canvas = document.createElement('canvas'), g = c.getContext('2d'); c.width = (world.map.W + far * 2) * T; c.height = (world.map.H + far * 2) * T;
        for (const s of scatterOf(world.map, world.cfg.scatter, far).sort((a, b) => a.y - b.y)) {
          const a = art.furniture[s.id];
          if (!a?.frames) continue;
          const pic = picture(a, 0, world.cfg.palette, 'f/' + s.id);
          const sunk = Math.min(pic.height - 4, Math.round(-(world.map.shore?.height(world.map.shore.at(s.x, s.y)) || 0) * T * 0.7)), h = pic.height - sunk; // below a cliff they stand in the water or the mist
          g.drawImage(pic, 0, 0, pic.width, h, Math.round((s.x + far) * T - pic.width / 2), Math.round((s.y + far) * T - h) + 2, pic.width, h);
        }
        world.scattered.key = world.mapKey;
      }
      return far;
    }
    function drawScatter(ctx) {
      if (!world.cfg.scatter.length) return;
      const far = makeScatter();
      ctx.drawImage(world.scattered.canvas, -far * T, -far * T);
    }

    // The outside tiles going on past the edge of the map.
    function makeBeyond() {
      if (world.cfg.endless && world.beyond.key !== world.mapKey) {
        const N = globalThis.FolkSky.clouds(world.theme, true, 80 * T / 2)?.tiles || 24; // as many as it takes for the clouds to go on
        const c = world.beyond.canvas = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = N * T;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const id = world.cfg.beyond || world.map.outsideArt(x, y) || world.cfg.outside, a = art.tiles[id]; if (a) g.drawImage(picture(a, 0, world.cfg.palette, 't/' + id), x * T, y * T); }
        if (N > 24) addClouds(g, 0, 0, N);
        world.beyond.key = world.mapKey; world.beyond.pattern = g.createPattern(c, 'repeat');
      }
    }
    function drawBeyond(ctx, slid) {
      if (!world.cfg.endless) return;
      makeBeyond();
      const v = inView(), size = world.beyond.canvas.width, by = slid?.ground ? slid.by * T % size : 0, x = by * (slid?.way[0] || 0), y = by * (slid?.way[1] || 0);
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = world.beyond.pattern; ctx.fillRect(v.x - x, v.y - y, v.w, v.h);
      ctx.restore();
    }

    function drawFlat(ctx, drawn, now) {
      const fx = world.shapesNow(now);
      drawBeyond(ctx, fx.slid);
      const v = inView(), past = fx.passing.filter((p) => { const w = 12 * T * p.size; return p.x * T > v.x - w && p.x * T < v.x + v.w + w && p.y * T > v.y - w && p.y * T < v.y + v.h + w * 2; });
      for (const p of past) if (p.layer === 'floor') drawShown(ctx, p); // rails lie under the rooms
      ctx.drawImage(world.bg, 0, 0);
      drawCoast(ctx, now);
      drawScatter(ctx);
      for (const f of world.map.furniture) if (f.layer !== 'stand' && (f.animated || changes(f.id))) drawPiece(ctx, f, now);
      for (const r of fx.rings) if (!r.upright) drawRing(ctx, r);
      // Back to front by where things touch the floor, so a table hides the legs of a person behind it. A piece sorts
      // a few pixels above its bottom edge, so a person on a stool (feet 3 px above the tile's bottom) sits on top.
      const depth = drawn.map((d) => ({ y: d.w.y + (d.w.pose === 'lie' && !d.w.path?.length ? T * 2 : 0), person: d })); // whoever lies in bed is on top of it
      for (const f of world.map.furniture) if (f.layer === 'stand') depth.push({ y: f.y * T + f.h - 4, piece: f });
      for (const p of fx.pieces) depth.push({ y: p.still ? (p.y + (p.low || 0)) * T + 6 : 1e6, show: p }); // what flies is in front of all
      for (const p of past) if (p.layer !== 'floor') depth.push({ y: p.up > 3 ? 1e6 : (p.y + p.low) * T + 6, show: p });
      for (const r of fx.rings) if (r.upright) depth.push({ y: r.y * T, ring: r }); // behind the one that steps out of it
      depth.sort((a, b) => a.y - b.y);
      for (const d of depth) {
        if (d.person) world.people.drawPerson(ctx, d.person.m, d.person.w, now);
        else if (d.show) drawShown(ctx, d.show);
        else if (d.ring) drawRing(ctx, d.ring);
        else drawPiece(ctx, d.piece, now, fx.shakes.get(d.piece));
      }
      drawDots(ctx, fx.dots.filter((d) => !d.glow));
      return fx;
    }

    // ---------- effects in 2D: FolkEffects says where everything is, this draws it ----------

    const flatY = (o) => (o.y + 5 / T - o.up) * T;
    function drawDots(ctx, dots) {
      for (const d of dots) {
        const x = d.x * T, y = flatY(d), size = Math.max(0.7, d.size * T);
        ctx.globalAlpha = d.alpha; ctx.fillStyle = ctx.strokeStyle = d.color;
        if (!d.streak) { ctx.fillRect(x - size / 2, y - size / 2, size, size); continue; }
        const vy = d.vy - d.vup, k = (d.length * T) / (Math.hypot(d.vx, vy) || 1);
        ctx.lineWidth = size; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - d.vx * k, y - vy * k); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function drawRing(ctx, r) {
      const x = r.x * T, y = flatY(r), half = (r.size / 2) * T;
      ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, half * (r.upright ? 0.7 : 1)), Math.max(0.1, half * (r.upright ? 1 : 0.5)), 0, 0, Math.PI * 2);
      if (r.fill) { ctx.globalAlpha = r.alpha * 0.55; ctx.fillStyle = r.fill; ctx.fill(); }
      ctx.globalAlpha = r.alpha; ctx.strokeStyle = r.color; ctx.lineWidth = Math.max(1, r.width * T); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = 1;
    }
    function drawShown(ctx, p) {
      const id = p.flat || p.id, a = art.furniture[id];
      if (!a) return;
      const pic = picture(a, p.frame || 0, world.cfg.palette, 'f/' + id), w = pic.width * p.size, h = pic.height * p.size, low = (p.low || 0) * T;
      ctx.save();
      if (p.shade) { ctx.globalAlpha = p.alpha * Math.max(0.08, 0.3 - p.up * 0.015); ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(p.x * T, (p.y + 5 / T) * T, w * 0.38, Math.max(3, h * 0.16), 0, 0, Math.PI * 2); ctx.fill(); } // where it is above the ground
      ctx.globalAlpha = p.alpha; ctx.translate(p.x * T, flatY(p) + low - h / 2);
      if (p.spin) ctx.rotate((p.spin * Math.PI) / 180);
      if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(pic, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    // What shines, over the shade of the night.
    function drawShine(ctx, fx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const l of fx.lights) {
        const x = l.x * T, y = flatY(l), r = l.reach * T, g = ctx.createRadialGradient(x, y, 0, x, y, r), c = rgbOf(l.color), a = Math.min(0.6, l.strength * 0.35);
        g.addColorStop(0, css(c, a)); g.addColorStop(0.4, css(c, a * 0.4)); g.addColorStop(1, css(c, 0));
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (const b of fx.beams) {
        const w = b.width * T, y = (b.y + 5 / T) * T, h = b.height * T, g = ctx.createLinearGradient(0, y - h, 0, y), c = rgbOf(b.color);
        g.addColorStop(0, css(c, 0)); g.addColorStop(1, css(c, b.alpha));
        ctx.fillStyle = g; ctx.fillRect(b.x * T - w / 2, y - h, w, h);
      }
      ctx.restore();
      drawDots(ctx, fx.dots.filter((d) => d.glow));
    }

    return { tileArt, tileColors, pieceStill, drawBackground, coastSteps, inView, onScreen, makeScatter, makeBeyond, drawFlat, drawShine };
  }

  globalThis.FolkFlat = { create };
})();
