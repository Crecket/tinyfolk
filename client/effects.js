// What happens in the world because of the work: sparks at an anvil, a bird that leaves, books that pile up, a portal for
// someone new. The theme says what, when and how often. This file decides where every part of it is at a moment, the same
// for 2D and 3D; world.js and world3d.js only draw it. Places are in tiles: x and y on the floor, up above it.
(() => {
  const PARTICLES = { shape: 'dot', count: 10, size: 0.06, length: 0.2, speed: [0.8, 1.8], spread: 60, life: [0.4, 0.8], gravity: 4, area: 0, over: 0, swirl: 0, opacity: 1 };
  const EVERY = [1.2, 2.4]; // seconds between two times an effect plays, when the theme does not say
  const NEAR = 3.5; // tiles: a worker further than this from the furniture has the effect at its own hands
  const STRIKE = 0.74; // where in one swing the tool lands, 0 to 1
  const MAX_PLAYS = 60, MAX_DOTS = 700, MAX_COUNT = 80, OUTCOME_MS = 8000;
  // How a tool is used. rate: times a second.
  const MOVES = { swing: 1.25, hold: 1, look: 1, write: 1, talk: 1, drill: 0.5, cast: 0.5, jump: 0.8 };

  const num = (v, or, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
  const chance = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const range = (v, or, lo, hi) => { const [a, b] = Array.isArray(v) ? v : [v, v], from = num(a, or[0], lo, hi); return [from, Math.max(from, num(b, num(a, or[1], lo, hi), lo, hi))]; };
  const within = ([a, b], k) => a + (b - a) * k;
  const color = (v, or = '#ffffff') => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : or);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hash = (text) => globalThis.FolkSprite.hash(text);

  const defOf = (theme, id) => (isObject(id) ? id : isObject(theme.effects?.[id]) ? theme.effects[id] : null);

  // Every furniture piece the theme's effects may show, so its picture or model is there in time.
  const pieces = (theme) => [...new Set([...Object.values(isObject(theme.effects) ? theme.effects : {}).flatMap((e) => [...list(e?.show?.piece), ...list(e?.pile?.piece)]), ...turns(theme).map(([, to]) => to)].filter((p) => typeof p === 'string'))];
  // [from, to] for the furniture that looks like another piece while an effect lasts: a mouth that shuts, a lamp that goes red.
  const turns = (theme) => Object.values(isObject(theme.effects) ? theme.effects : {}).flatMap((e) => (isObject(e?.turns) ? Object.entries(e.turns) : [])).filter(([, to]) => typeof to === 'string');

  // How a worker uses the tool it holds: { move, rate, effect, every } from the theme's `tools`, or null for what the tool's own art says.
  // An activity can have a `move` of its own, for work that is done the same way with any tool or with none.
  function tool(theme, prop, activity) {
    const held = prop && isObject(theme.tools?.[prop]) ? theme.tools[prop] : null, act = isObject(theme.activities?.[activity]) ? theme.activities[activity] : {}, own = Object.hasOwn(MOVES, act.move || '');
    if (!held && !own) return null;
    const t = own ? { ...held, move: act.move, rate: act.rate, reach: act.reach } : held, move = Object.hasOwn(MOVES, t.move || '') ? t.move : null;
    return { move, rate: num(t.rate, MOVES[move] || 1, 0.1, 6), reach: num(t.reach, 0, 0, 3), effect: t.effect, every: t.every };
  }
  // How many turns of the tool this worker has made, as a number with a fraction. Every worker has its own beat.
  const beats = (id, rate, now) => ((now / 1000 + (hash(id) % 100)) % 1e5) * rate;

  // Where someone who jumps is, in tiles from its place: { x, y, up }. It lands at STRIKE, each time within `reach` of its place.
  function jump(id, { rate, reach }, now) {
    const n = beats(id, rate, now), k = n % 1, from = Math.floor(n + 1 - STRIKE) - (k < STRIKE ? 0 : 1), air = Math.min(1, Math.max(0, (k - 0.24) / (STRIKE - 0.24)));
    const place = (i) => [chance(hash(id) % 997 + i, 1), chance(hash(id) % 997 + i, 2)].map((v) => (v - 0.5) * 2 * reach), a = place(from), b = place(from + 1);
    return { x: a[0] + (b[0] - a[0]) * air, y: a[1] + (b[1] - a[1]) * air, up: Math.sin(air * Math.PI) * 0.55, dir: air > 0 && air < 1 && reach ? [b[0] - a[0], b[1] - a[1]] : null };
  }

  // groundAt(x, y): how high the floor is there, for a world in 3D with raised places.
  function create(groundAt = () => 0) {
    let plays = [], count = 0;
    const next = new Map(); // worker and reaction -> when it plays again, or the last strike it played on
    const piles = new Map(); // where -> { def, at, count, grewAt, seenAt }

    const allowed = (theme, id) => !calm() && FolkShow.on('effects') && (typeof id !== 'string' || FolkShow.effectOn(theme, id));

    // from, to: { x, y, up }. piece: the furniture it happens to. what: an id in the theme's `effects`, or an effect itself.
    function start(theme, what, { from, to = null, piece = null, room = null, now = Date.now() }) {
      const def = defOf(theme, what);
      if (!def || plays.length >= MAX_PLAYS) return;
      const life = isObject(def.particles) ? range(def.particles.life, PARTICLES.life, 0.05, 20)[1] + num(def.particles.over, 0, 0, 20) : 0;
      plays.push({ def, from, to, piece, room, base: groundAt(from.x, from.y), at: now, ms: num(def.seconds, Math.max(life, 0.6), 0.05, 30) * 1000, seed: ++count % 9973 });
    }

    // ---------- what the work sets off ----------

    const handsOf = (w, solid) => {
      const [dx, dy] = solid ? [Math.sin(w.turn || 0), Math.cos(w.turn || 0)] : [(w.face === 'left' ? -1 : 1), 0], size = w.size || 1;
      return { x: w.at[0] + dx * 0.4 * size, y: w.at[1] + dy * 0.4 * size, up: 0.5 * size, ahead: [dx, dy] };
    };

    // The nearest of the furniture a reaction names, in the worker's room.
    function pieceNear(map, w, names) {
      const room = map.rooms[w.room];
      let best = null, least = NEAR;
      if (!room || !names.length) return null;
      for (const f of map.furniture) {
        if (!names.includes(f.id) || f.x < room.x0 || f.x > room.x1 || f.y < room.y0 || f.y > room.y1) continue;
        const [x, y] = middle(f), far = Math.hypot(x - w.at[0], y - w.at[1]);
        if (far < least) { best = f; least = far; }
      }
      return best;
    }
    const REACH = 9; // tiles: how far outside its room a piece on a wall may start
    const inRoom = (f, room) => f.x + f.w / 16 > room.x0 && f.x <= room.x1 && f.y + f.h / 16 > room.y0 - 1 && f.y <= room.y1 + 1 && f.x >= room.x0 - REACH && f.y >= room.y0 - REACH;
    const middle = (f) => [f.x + Math.ceil(f.w / 16) / 2, f.y + Math.ceil(f.h / 16) / 2];

    function play(theme, map, w, r, solid, now) {
      if (!allowed(theme, r.effect)) return;
      const def = defOf(theme, r.effect), piece = pieceNear(map, w, list(r.on)), hands = handsOf(w, solid);
      if (!def) return;
      const [right, down, up] = Array.isArray(r.offset) ? r.offset.map((v) => num(v, 0, -20, 20)) : [0, 0, piece ? 0.6 : 0];
      const at = piece ? { x: middle(piece)[0] + (right || 0), y: middle(piece)[1] + (down || 0), up: num(up, 0.6) } : { x: hands.x + hands.ahead[0] * (right || 0) - hands.ahead[1] * (down || 0), y: hands.y + hands.ahead[1] * (right || 0) + Math.abs(hands.ahead[0]) * (down || 0), up: hands.up + (up || 0) }; // ahead of the worker, not to the right
      if (isObject(def.pile)) { grow(def.pile, piece ? `${piece.id}|${piece.x},${piece.y}` : `${w.room}|${w.spot}`, piece ? at : { ...at, up: 0 }, now); if (!def.particles && !def.show && !def.shake) return; }
      start(theme, r.effect, { from: at, to: hands, piece, room: map.rooms[w.room], now });
    }

    // A reaction that goes on while the work does: each time its moment comes, it plays.
    function repeat(theme, map, w, m, r, key, held, solid, now) {
      const def = defOf(theme, r.effect), every = r.every ?? def?.every;
      if (!def) return;
      if (isObject(def.pile) && every === undefined) { play(theme, map, w, r, solid, now); return; }
      if (every === 'strike') {
        const n = Math.floor(beats(m.id, held?.rate || MOVES.swing, now) + 1 - STRIKE), last = next.get(key);
        next.set(key, n);
        if (last !== undefined && n !== last && Math.random() < num(r.chance, 1, 0, 1)) play(theme, map, w, r, solid, now);
        return;
      }
      const pause = within(range(every, EVERY, 0.1, 3600), Math.random()) * 1000, due = next.get(key);
      if (due === undefined) { next.set(key, now + pause * Math.random()); return; }
      if (now < due) return;
      next.set(key, now + pause);
      if (Math.random() < num(r.chance, 1, 0, 1)) play(theme, map, w, r, solid, now);
    }

    const fits = (r, activity) => isObject(r) && (r.when === undefined || list(r.when).includes(activity));
    const reactionsAt = (theme, room) => [...list(theme.stations?.[room]?.reacts), ...list(theme.reacts)];

    // One worker that stands at its place. prop: the tool in its hands. One that waits for the user is asking, whatever it was doing.
    function work(theme, map, m, w, prop, solid, now) {
      const held = tool(theme, prop, m.activity), waits = m.state === 'alert', doing = waits ? 'asking' : m.activity;
      if (held?.effect && !waits) repeat(theme, map, w, m, { effect: held.effect, every: held.every ?? defOf(theme, held.effect)?.every ?? 'strike' }, `${m.id}|tool`, held, solid, now);
      const step = waits && FolkShow.on('urgent') && globalThis.FolkLook.urgency(theme, m, now);
      if (step && step.effect !== undefined) repeat(theme, map, w, m, { effect: step.effect, every: step.every }, `${m.id}|urgent`, null, solid, now);
      reactionsAt(theme, w.room).forEach((r, i) => {
        if (fits(r, doing) && r.result === undefined && (!waits || r.when !== undefined)) repeat(theme, map, w, m, r, `${m.id}|${w.room}|${i}`, held, solid, now);
      });
    }

    // How the last tool call ended, once: m.outcome is { activity, ok, at }. Waits a moment for one that is still on its way there.
    function outcome(theme, map, m, w, standing, solid, now) {
      const o = m.outcome;
      if (!o || w.outcomeAt === o.at) return;
      if (now - o.at > OUTCOME_MS || w.outcomeAt === undefined && now - o.at > 1500) { w.outcomeAt = o.at; return; } // from before this page was open
      if (!standing) return;
      w.outcomeAt = o.at;
      for (const r of reactionsAt(theme, w.room)) if (fits(r, o.activity) && r.result === (o.ok ? 'ok' : 'failed') && Math.random() < num(r.chance, 1, 0, 1)) play(theme, map, w, r, solid, now);
    }

    // How its turn ended, once, right where it is: m.turn is { result, at }, and the theme's `moods` names the effect.
    function turn(theme, map, m, w, solid, now) {
      const t = m.turn;
      if (!t || w.turnAt === t.at) return;
      const missed = now - t.at > 1500;
      w.turnAt = t.at;
      const effect = theme.moods?.[t.result]?.effect;
      if (!missed && effect !== undefined && FolkShow.on('moods')) play(theme, map, w, { effect }, solid, now);
    }

    // The other piece that a piece of furniture looks like now, or nothing: `turns` counts for the whole room its effect plays in.
    function looks(f, now = Date.now()) {
      const p = plays.findLast((p) => p.room && isObject(p.def.turns) && Object.hasOwn(p.def.turns, f.id) && now - p.at < p.ms && inRoom(f, p.room));
      return p ? p.def.turns[f.id] : null;
    }

    function forget(id) { for (const key of next.keys()) if (key.startsWith(`${id}|`)) next.delete(key); }

    // ---------- piles: they grow while the work goes on and shrink again after it ----------

    function grow(def, key, at, now) {
      const p = piles.get(key) || { def, at, count: 0, grewAt: now, seenAt: now };
      const wait = num(def.grow, 15, 0.5, 3600) * 1000;
      if (now - p.seenAt > 2000) p.grewAt = now; // work began again
      p.def = def; p.at = at; p.seenAt = now;
      if (now - p.grewAt >= wait && p.count < num(def.max, 5, 1, 12)) { p.count++; p.grewAt = now; }
      piles.set(key, p);
    }
    function pilesAt(now, out) {
      for (const [key, p] of piles) {
        const keep = num(p.def.keep, 20, 0, 3600) * 1000;
        if (now - p.seenAt > keep && now - p.grewAt > Math.max(1000, keep / 5)) { p.count--; p.grewAt = now; }
        if (p.count < 0 || (!p.count && now - p.seenAt > keep)) { piles.delete(key); continue; }
        const [id] = list(p.def.piece), high = num(p.def.high, 0.12, 0.01, 3);
        for (let i = 0; i < p.count; i++) out.pieces.push({ key: `${key}|${i}`, id, x: p.at.x + (chance(i, 3) - 0.5) * 0.08, y: p.at.y, up: p.at.up + i * high, turn: (chance(i, 5) - 0.5) * 0.7, flip: false, spin: 0, size: num(p.def.size, 1, 0.1, 5), alpha: 1, still: true });
      }
    }

    // ---------- where everything is now ----------

    function shapes(now) {
      const out = { dots: [], pieces: [], rings: [], beams: [], lights: [], shakes: new Map() };
      plays = plays.filter((p) => now - p.at < p.ms);
      const lift = (all, from, base) => { if (base) for (let i = from; i < all.length; i++) all[i].up += base; };
      for (const p of plays) {
        const first = { dots: out.dots.length, pieces: out.pieces.length, rings: out.rings.length, lights: out.lights.length };
        const { def, from } = p, age = Math.max(0, (now - p.at) / 1000), k = Math.min(1, (now - p.at) / p.ms), swell = Math.max(0, Math.min(1, k * 6, (1 - k) * 3));
        if (isObject(def.particles)) dotsOf(p, age, out.dots);
        if (isObject(def.show)) showOf(p, k, age, out.pieces);
        if (isObject(def.ring)) { const r = def.ring, wide = num(r.size, 1, 0.05, 20); out.rings.push({ x: from.x, y: from.y, up: r.upright ? wide / 2 + 0.05 : num(r.up, from.up, 0, 20), size: r.grow ? wide * k : wide * Math.min(1, k * 6), width: num(r.width, 0.06, 0.01, 1), color: color(r.color), alpha: r.grow ? 1 - k : swell, upright: r.upright === true, fill: r.fill ? color(r.fill) : null }); }
        if (isObject(def.beam)) out.beams.push({ x: from.x, y: from.y, base: p.base, width: num(def.beam.width, 0.8, 0.05, 10) * (0.5 + 0.5 * swell), height: num(def.beam.height, 3, 0.2, 30), color: color(def.beam.color), alpha: swell * num(def.beam.opacity, 0.5, 0, 1) });
        if (isObject(def.light) && FolkShow.on('lamps')) out.lights.push({ ...from, color: color(def.light.color, '#ffc070'), reach: num(def.light.reach, 2.5, 0.2, 20), strength: num(def.light.strength, 1, 0, 5) * swell });
        if (def.shake && p.piece) { const s = isObject(def.shake) ? def.shake : {}; out.shakes.set(p.piece, Math.sin(age * num(s.speed, 40, 1, 200)) * num(s.amount, 0.06, 0, 1) * (1 - k) ** 2); }
        for (const [kind, n] of Object.entries(first)) lift(out[kind], n, p.base);
      }
      const n = out.pieces.length;
      pilesAt(now, out);
      for (let i = n; i < out.pieces.length; i++) out.pieces[i].up += groundAt(out.pieces[i].x, out.pieces[i].y);
      return out;
    }

    function dotsOf(p, age, out) {
      const d = { ...PARTICLES, ...p.def.particles }, colors = list(d.colors ?? d.color), speed = range(d.speed, PARTICLES.speed, 0, 40), life = range(d.life, PARTICLES.life, 0.05, 20);
      const gravity = num(d.gravity, 4, -40, 40), spread = (num(d.spread, 60, 0, 180) * Math.PI) / 180, over = num(d.over, 0, 0, 20), area = num(d.area, 0, 0, 10), swirl = num(d.swirl, 0, -20, 20), size = num(d.size, 0.06, 0.005, 2);
      for (let i = 0, n = Math.round(num(d.count, 10, 0, MAX_COUNT)); i < n && out.length < MAX_DOTS; i++) {
        const r = (k) => chance(p.seed + i * 0.37, k), a = age - r(1) * over, lasts = within(life, r(2));
        if (a < 0 || a > lasts) continue;
        const round = r(3) * Math.PI * 2, tilt = spread * Math.sqrt(r(4)), fast = within(speed, r(5)), side = Math.sin(tilt) * fast, rise = Math.cos(tilt) * fast;
        const far = area * Math.sqrt(r(6)) + side * a, angle = round + swirl * a, up = p.from.up + rise * a - (gravity * a * a) / 2;
        if (up < 0 && gravity > 0) continue; // it hit the floor
        out.push({ x: p.from.x + Math.cos(angle) * far, y: p.from.y + Math.sin(angle) * far, up, vx: Math.cos(angle) * side, vy: Math.sin(angle) * side, vup: rise - gravity * a,
          size, length: num(d.length, 0.2, 0.01, 5), streak: d.shape === 'streak', color: color(colors[Math.floor(r(7) * colors.length)]), alpha: num(d.opacity, 1, 0, 1) * Math.min(1, (lasts - a) / (lasts * 0.5)), glow: d.glow === true });
      }
    }

    // Something that moves: a bird that leaves, an arrow on its way.
    function showOf(p, k, age, out) {
      const s = p.def.show, frames = list(s.piece), ends = { worker: p.to || p.from, target: p.from };
      const from = ends[s.from] || p.from, side = chance(p.seed, 9) < 0.5 && s.mirror ? -1 : 1;
      const to = ends[s.to] || (Array.isArray(s.to) ? { x: from.x + num(s.to[0], 0, -60, 60) * side, y: from.y + num(s.to[1], 0, -60, 60), up: from.up + num(s.to[2], 0, -60, 60) } : from);
      const id = frames[(s.one ? Math.floor(chance(p.seed, 11) * frames.length) : Math.floor((age * 1000) / num(s.ms, 150, 30, 60000))) % (frames.length || 1)]; // `one`: each time another of them
      if (typeof id !== 'string') return;
      const at = (a, b) => a + (b - a) * k, dx = to.x - from.x, dy = to.y - from.y;
      out.push({ key: `play${p.seed}`, id, x: at(from.x, to.x), y: at(from.y, to.y), up: at(from.up, to.up) + Math.sin(k * Math.PI) * num(s.arc, 0, -20, 20), turn: dx || dy ? Math.atan2(dx, dy) : 0, flip: dx < 0, spin: num(s.spin, 0, -3600, 3600) * age, size: num(s.size, 1, 0.1, 5), alpha: Math.min(1, k * 12, (1 - k) * (s.fade === false ? 1e3 : 4)), still: false });
    }

    return { looks, start, allowed, work, outcome, turn, forget, shapes, clear() { plays = []; next.clear(); piles.clear(); } };
  }

  globalThis.FolkEffects = { create, tool, beats, turns, changes: (theme, id) => turns(theme).some(([from]) => from === id), jump, pieces, calm, STRIKE, MOVES, MAX_DOTS };
})();
