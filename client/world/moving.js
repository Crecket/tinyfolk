// Where every worker stands and walks: it picks a spot in its room, goes there, hands its result over, and comes in and leaves the way the
// theme says. The same for 2D and 3D.
(() => {
  const L = globalThis.FolkLook;
  const { hash } = globalThis.FolkSprite;
  const { T } = globalThis.FolkArt;
  const { spotTile, sameTile } = globalThis.FolkLayout;
  const { findPath, straighten, feet } = globalThis.FolkPaths;

  const WALK_SPEED = 3; // tiles a second, varied per person
  const MAX_WALK_MS = 7000; // long walks speed up
  const ENTRANCE = { seconds: 1.4, move: 'grow', helpers: 'gate', effect: { seconds: 1.4, ring: { color: '#ffe9b0', size: 2.2, grow: true, up: 0.05 }, light: { color: '#ffe9b0', reach: 2.5 }, particles: { colors: ['#ffffff', '#ffe9b0'], count: 14, speed: [0.6, 1.6], spread: 80, life: [0.5, 1], gravity: 1, size: 0.07, glow: true } } }; // for a theme without its own
  const EXIT = { seconds: 0.9, move: 'shrink', effect: { seconds: 1, particles: { colors: ['#ffffff', '#ffe9b0', '#d8d0f0'], count: 20, speed: [0.7, 1.5], spread: 95, life: [0.4, 0.9], gravity: -0.2, size: 0.12, opacity: 0.9 } } }; // how everyone leaves for another theme, unless the theme says so
  const EXIT_SPREAD_MS = 500; // not all in the same moment
  const HANDOVER = { seconds: 1.6, keep: 2, maxMs: 25000 };
  const GATE_FADE_MS = 400; // workers fade in and out at the gate's end of the path

  function create(world) {
    const { walkers, effects } = world;

    // Before another theme takes over everyone disappears, each in the way the theme's `depart` says. Returns how long that takes, in ms.
    function depart() {
      if (!walkers.size || globalThis.FolkEffects.calm()) return 0;
      const now = Date.now(), all = [...walkers.values()].filter((w) => w.x !== undefined && w.m);
      let longest = 0;
      world.hovered = world.lingering = null; world.camera.follow(null);
      for (const w of all) {
        const how = howFor('depart', EXIT, w.m), at = now + Math.random() * EXIT_SPREAD_MS;
        w.path = []; w.give = w.take = null;
        w.exit = { at, ms: how.ms, move: how.move, effect: how.effect, face: w.face || 'right' };
        longest = Math.max(longest, at + how.ms - now);
      }
      return longest;
    }
    // Its effect starts at the moment it goes, which is not the same for everyone.
    function exitStep(w, now) {
      if (now < w.exit.at || w.exit.begun) return;
      w.exit.begun = true;
      if (effects.allowed(world.theme, w.exit.effect)) effects.start(world.theme, w.exit.effect, { from: { ...placeOf(w), up: 0 }, now });
    }

    // In another theme the old places mean nothing: everyone comes in through its gate, one after another. Without a gate
    // they stand in their rooms at once.
    function enterAgain() {
      world.camera.setZoom('fit'); effects.clear();
      const step = Math.min(150, 2500 / (walkers.size || 1));
      let i = 0;
      for (const [id, w] of [...walkers]) {
        if (w.leaving) walkers.delete(id);
        else walkers.set(id, { enter: true, wait: step * i++ });
      }
    }

    // A free spot for the worker's activity, then any free spot. Past the spots, workers stand around on free floor,
    // every other tile first so they do not touch, and away from the doors. Past that they share the least used tiles.
    // A subagent picks what is nearest its parent when the parent is in the same room.
    // A person drawn bigger than a tile (a session) also takes the tiles left and right of its own, so nobody stands
    // inside it, and it keeps clear of folk on those tiles itself.
    function pickSpot(room, m, id) {
      const taken = new Map(), wideAt = new Set();
      for (const [other, w] of walkers) {
        if (other === id || !w.spot || w.room !== room.id) continue;
        const k = w.spot.join(',');
        taken.set(k, (taken.get(k) || 0) + 1);
        if (w.m && L.role(world.theme, w.m).size > 1) wideAt.add(k);
      }
      const wide = L.role(world.theme, m).size > 1;
      const side = (t) => [[t[0] - 1, t[1]], [t[0] + 1, t[1]]].map((q) => q.join(','));
      const used = (t) => (taken.get(t.join(',')) || 0)
        + side(t).filter((k) => wideAt.has(k) || (wide && taken.get(k))).length;
      const parent = m.parent && walkers.get(m.parent);
      const near = parent && parent.room === room.id && parent.spot;
      const dist = (t) => (near ? Math.abs(t[0] - near[0]) + Math.abs(t[1] - near[1]) : 0);
      const byNear = (list) => (near ? [...list].sort((p, q) => dist(p.tile) - dist(q.tile)) : list);
      const spots = room.spots.map((p) => ({ tile: spotTile(room, p), face: p.face, for: Array.isArray(p.for) ? p.for : null, pose: p.pose, prop: p.prop, wear: p.wear }));
      const free = (s) => !used(s.tile);
      // Resting places come in kinds, such as a chair and a bed: take any that is free, so a room fills up mixed.
      if (m.state === 'sleepy') {
        const rest = spots.filter((s) => s.pose && free(s));
        if (rest.length) return rest[Math.floor(Math.random() * rest.length)];
      }
      const mine = spots.filter((s) => s.for && s.for.includes(m.activity));
      const general = spots.filter((s) => !s.for);
      const chosen = byNear(mine).find(free) || byNear(general).find(free) || byNear(spots).find(free);
      if (chosen) return chosen;
      const isSpot = new Set(spots.map((s) => s.tile.join(',')));
      const byDoor = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([a, b]) => (world.map.at(a, b) || {}).type === 'door');
      const floor = [];
      for (let y = room.y0 + 1; y < room.y1; y++) for (let x = room.x0 + 1; x < room.x1; x++) {
        if (world.map.at(x, y)?.type === 'floor' && world.map.reachable(x, y) && !isSpot.has(x + ',' + y)) floor.push({ t: [x, y], rank: (byDoor(x, y) ? 2 : 0) + ((x + y) % 2) });
      }
      if (!floor.length) return { tile: spots.length ? spots[0].tile : [room.x0 + 1, room.y0 + 1], crowded: true };
      floor.sort((p, q) => p.rank - q.rank || dist(p.t) - dist(q.t) || hash(id + p.t) - hash(id + q.t));
      const open = floor.find((f) => !used(f.t));
      if (open) return { tile: open.t, face: open.t[0] > room.x0 + room.w / 2 ? 'left' : 'right' };
      const least = floor.reduce((best, f) => (used(f.t) < used(best.t) ? f : best), floor[0]);
      return { tile: least.t, crowded: true };
    }

    function moveTo(w, m, id, roomId, now) {
      const room = world.map.rooms[roomId];
      if (!room) return;
      const spot = pickSpot(room, m, id);
      w.room = roomId; w.spot = spot.tile; w.pose = spot.pose || null; w.prop = spot.prop || null; w.wear = spot.wear || null; w.face = spot.face === 'left' ? 'left' : 'right'; w.activity = m.activity;
      w.jitter = spot.crowded ? [(hash(id + 'x') % 9) - 4, (hash(id + 'y') % 5) - 2] : [0, 0];
      if (w.x === undefined) {
        const viaGate = w.enter && world.map.gate, shown = w.fresh ? entranceOf(m) : null;
        const beside = shown?.helpers === 'parent' && m.parent ? placeBeside(walkers.get(m.parent), id) : null;
        const from = beside || (viaGate ? world.map.gate.edge : spot.tile);
        w.enter = false; w.path = [];
        Object.assign(w, feet(from)); w.arrivedAt = now;
        if (shown) comeIn(w, m, shown, now); else if (viaGate) w.enteredAt = now; // fades in
        if (from === spot.tile) return;
      }
      walkTo(w, m, id, spot.tile);
    }

    // How someone new comes in: the theme's `arrive`, with its own values for sessions and helpers. null: only a short fade.
    function entranceOf(m) {
      if (!FolkShow.on('entrance') || globalThis.FolkEffects.calm()) return null;
      return howFor('arrive', ENTRANCE, m);
    }
    // `arrive` or `depart` of the theme for this worker, over the defaults.
    function howFor(field, normal, m) {
      const own = world.theme[field] && typeof world.theme[field] === 'object' ? world.theme[field] : {}, role = own[m.parent ? 'helper' : 'session'];
      const a = { ...normal, ...own, ...(role && typeof role === 'object' ? role : {}) };
      return { ...a, ms: Math.min(field === 'depart' ? 3 : 8, Math.max(0.2, +a.seconds || normal.seconds)) * 1000 };
    }
    function comeIn(w, m, how, now) {
      w.arrive = { at: now, ms: how.ms, move: how.move };
      if (effects.allowed(world.theme, how.effect)) effects.start(world.theme, how.effect, { from: { ...placeOf(w), up: 0 }, now });
    }
    // Where a worker is in tiles, from the middle of its tile.
    const placeOf = (w) => ({ x: w.x / T, y: w.y / T - 5 / T });
    const arriving = (w, now) => !!w.arrive && now < w.arrive.at + w.arrive.ms;

    // A free tile next to someone, the nearest first and beside it rather than behind.
    function placeBeside(p, id) {
      if (!p || p.leaving || p.x === undefined || !p.spot) return null;
      const taken = new Set([...walkers].filter(([other, w]) => other !== id && w.spot).map(([, w]) => w.spot.join(',')));
      const [x, y] = p.spot, near = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const t = world.map.at(x + dx, y + dy);
        if ((dx || dy) && t?.type === 'floor' && t.room === p.room && world.map.reachable(x + dx, y + dy) && !taken.has(`${x + dx},${y + dy}`)) near.push({ t: [x + dx, y + dy], far: Math.hypot(dx, dy * 1.3) + (dx ? 0 : 0.8) });
      }
      return near.sort((a, b) => a.far - b.far)[0]?.t || null;
    }

    // ---------- handing over ----------

    // A finished helper brings something to its session's character before it goes. The theme's `handover` says what.
    const canHand = (w, m) => !!(world.cfg.handover && !w.gave && m.parent && FolkShow.on('handover') && !arriving(w, Date.now()) && placeBeside(walkers.get(m.parent), m.id));
    function handOver(w, m, id, now, dt) {
      const p = m.parent && walkers.get(m.parent), over = () => { w.gave = true; w.give = null; w.arrivedAt = now; return false; };
      if (w.gave || (!w.give && !canHand(w, m))) return false;
      if (!p || p.leaving || !p.spot || (w.give && now - w.give.since > HANDOVER.maxMs)) return over();
      const place = p.spot.join(',');
      if (!w.give || (w.give.place !== place && !w.give.at)) { // on its way, also when the other one moves on
        const goal = placeBeside(p, id);
        if (!goal) return over();
        w.give = { since: w.give?.since || now, place, prop: L.handed(world.theme, m) };
        Object.assign(w, { room: p.room, spot: goal, pose: null, wear: null, jitter: [0, 0] });
        walkTo(w, m, id, goal);
        return true;
      }
      if (w.path.length) { step(w, dt); return true; }
      if (p.path?.length || arriving(p, now)) return true; // waits for the other one to stand still
      if (!w.give.at) {
        const ms = Math.min(10, Math.max(0.4, +world.cfg.handover.seconds || HANDOVER.seconds)) * 1000, keep = Math.min(30, Math.max(0, +(world.cfg.handover.keep ?? HANDOVER.keep))) * 1000;
        Object.assign(w.give, { at: now, ms });
        p.take = { at: now, half: now + ms / 2, until: now + ms + keep, busy: now + ms, prop: w.give.prop, back: p.face };
        w.toward = [p.x - w.x, p.y - w.y]; p.toward = [w.x - p.x, w.y - p.y];
        w.face = p.x < w.x ? 'left' : 'right'; if (!p.pose) p.face = p.x < w.x ? 'right' : 'left';
        if (effects.allowed(world.theme, world.cfg.handover.effect)) { const a = placeOf(w), b = placeOf(p); effects.start(world.theme, world.cfg.handover.effect, { from: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, up: 0.6 }, now }); }
      }
      return now - w.give.at < w.give.ms || over();
    }

    function walkTo(w, m, id, tile) {
      const from = [Math.floor(w.x / T), Math.floor(w.y / T)];
      w.path = findPath(world.map, from, tile);
      if (world.cfg.travel?.free) w.path = straighten(world.map, from, w.path);
      const pace = 0.85 + (hash(id) % 30) / 100;
      const len = w.path.reduce((sum, p, i) => sum + Math.hypot(p[0] - (w.path[i - 1] || from)[0], p[1] - (w.path[i - 1] || from)[1]), 1);
      w.speed = Math.max(WALK_SPEED * T * pace * (m.state === 'sleepy' ? 0.6 : 1), (len * T) / (MAX_WALK_MS / 1000));
    }

    const anyLeaving = () => [...walkers.values()].some((w) => w.leaving);

    // A worker that is gone walks to the gate's end of the path, fades out there, and is forgotten.
    function leave(w, id, now, dt) {
      if (w.x === undefined) { walkers.delete(id); return; }
      if (frozen(id, w, now)) { w.goneAt = 0; return; } // fully visible while it is read, also halfway its fade
      if (handOver(w, w.m, id, now, dt)) return;
      if (!world.map.gate) { walkers.delete(id); return; }
      if (w.goneAt) { if (now - w.goneAt >= GATE_FADE_MS) walkers.delete(id); return; }
      if (!w.path || !w.path.length) {
        const [ex, ey] = world.map.gate.edge;
        if (Math.floor(w.x / T) === ex && Math.floor(w.y / T) === ey) { w.goneAt = now; return; }
        walkTo(w, w.m, id, world.map.gate.edge);
      }
      step(w, dt);
    }

    // Out of doors, or in a doorway on the way there: where the theme's `world.travel` clothes and moves count.
    const isOut = (w) => { const t = world.map.at(Math.floor(w.x / T), Math.floor(w.y / T)); return !t || t.type === 'outside' || t.type === 'corridor' || (t.type === 'door' && !!world.cfg.travel?.free); };

    // Tired people walk slower.
    const tiredness = (m) => (FolkShow.on('tired') ? L.tiredness(world.theme, m) : null);
    const tempo = (w) => Math.min(2, Math.max(0.3, +tiredness(w.m)?.pace || 1));

    // Moves a worker along its path at its speed.
    function step(w, dt) {
      let left = w.speed * dt * tempo(w) * (isOut(w) ? Math.min(5, Math.max(0.2, +world.cfg.travel?.speed || 1)) : 1);
      while (left > 0 && w.path.length) {
        const p = feet(w.path[0]);
        const dx = p.x - w.x, dy = p.y - w.y, d = Math.hypot(dx, dy);
        if (d > 0.5) w.heading = [dx / d, dy / d];
        if (Math.abs(dx) > 0.5) w.facing = dx < 0 ? 'left' : 'right';
        if (d <= left) { w.x = p.x; w.y = p.y; w.path.shift(); left -= d; }
        else { w.x += (dx / d) * left; w.y += (dy / d) * left; left = 0; }
      }
    }

    const frozen = (id, w, now) => id !== world.following && (world.hovered === id || (world.lingering === id && now < w.lingerUntil));

    function advance(w, m, id, now, dt) {
      const dwell = L.scene(world.theme).dwell;
      const walking = w.path && w.path.length > 0;
      if (w.exit) { exitStep(w, now); return; }
      if (frozen(id, w, now)) return;
      if (w.wait !== undefined) { // its new world comes first, then its turn
        if (!world.worldReady() || (w.wait -= dt * 1000) > 0) return;
        delete w.wait;
      }
      if (arriving(w, now)) return;
      if (w.take) { if (now < w.take.busy) return; if (!w.take.done) { w.take.done = true; if (!w.pose) w.face = w.take.back; } if (now >= w.take.until) w.take = null; }
      if (m.state === 'done') { if (handOver(w, m, id, now, dt)) return; }
      else if (w.give || w.gave) { Object.assign(w, { give: null, gave: false, room: null, path: [] }); return; } // works again
      if (!walking) {
        const next = L.station(world.theme, m, w.room);
        const spotWrong = w.room === next && w.activity !== m.activity && m.state === 'working' && !spotFits(w, m);
        if (!w.room || ((next !== w.room || spotWrong) && now - w.arrivedAt >= dwell)) moveTo(w, m, id, next, now);
        if (w.room === next && !spotWrong) w.activity = m.activity; // a wrong spot stays noted until it may move
        return;
      }
      if (now < (w.pausedUntil || 0)) return; // stops to greet someone
      step(w, dt);
      if (!w.path.length) w.arrivedAt = now; // the least stay counts from arrival
    }

    // The theme's `world.travel.effect` plays where someone gets into or out of the travel clothes.
    function changeOutfit(w, now) {
      const effect = world.cfg.travel?.effect;
      if (effect === undefined || w.x === undefined) return;
      const out = isOut(w), before = w.out;
      w.out = out;
      if (before !== undefined && before !== out && w.path?.length && !w.exit && effects.allowed(world.theme, effect)) effects.start(world.theme, effect, { from: { ...placeOf(w), up: 0.45 }, now });
    }

    // Whether the spot the worker stands at still suits its activity (spots without a `for` suit everything).
    function spotFits(w, m) {
      const room = world.map.rooms[w.room];
      const s = room && room.spots.find((p) => sameTile(spotTile(room, p), w.spot));
      return !s || !Array.isArray(s.for) || s.for.includes(m.activity);
    }

    return { depart, exitStep, enterAgain, arriving, canHand, anyLeaving, leave, isOut, tiredness, frozen, advance, changeOutfit };
  }

  globalThis.FolkMoving = { create, GATE_FADE_MS };
})();
