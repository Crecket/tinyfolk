// Large things that go around by themselves, from the theme: `traffic` follows a route (a plane, a train, a baggage belt), and
// `world.passing` is ground and scenery that slides past, so a world that stands still seems to travel.
// This decides where everything is, for 2D and 3D alike.
(() => {
  const TURN_MS = 350, FADE = 1.5, SLOWEST = 0.15, MOST = 12, MOST_PASSING = 400; // FADE: tiles in which something comes into being at the end of its way
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (v === undefined || v === null ? [] : [v].flat());
  const num = (v, or, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
  const range = (v, or, min, max) => { const [a = or[0], b = a] = list(v ?? or).map((n) => num(n, or[0], min, max)); return [Math.min(a, b), Math.max(a, b)]; };
  const within = ([a, b], k = Math.random()) => a + (b - a) * k;
  const names = (v) => list(v).filter((p) => typeof p === 'string');
  const chance = (key) => (globalThis.FolkSprite.hash(key) % 10007) / 10007;

  const pointOf = (p) => { const at = Array.isArray(p) ? p : p?.at; return Array.isArray(at) && Number.isFinite(at[0]) && Number.isFinite(at[1]) ? { x: at[0], y: at[1], up: num(at[2], 0, 0, 60), wait: num(p.wait, 0, 0, 600), speed: num(p.speed, null, 0, 60) } : null; };
  const routesOf = (theme) => Object.entries(isObject(theme?.traffic) ? theme.traffic : {}).filter(([, k]) => isObject(k) && names(k.piece).length && list(k.route).length > 1 && k.route.every(pointOf));
  const linesOf = (theme) => (isObject(theme?.world?.passing) ? list(theme.world.passing.lines).filter((l) => isObject(l) && names(l.pieces).length) : []);
  const sidesOf = (k) => (isObject(k.views) ? names([k.views.up, k.views.down]) : []);
  // Every piece of art it takes, and which of it `traffic` shows one by one.
  const loose = (theme) => routesOf(theme).flatMap(([, k]) => [...names(k.piece), ...sidesOf(k), ...list(k.behind).flatMap((b) => [...names(b?.piece), ...sidesOf(b || {})])]);
  const pieces = (theme) => [...new Set([...loose(theme), ...linesOf(theme).flatMap((l) => names(l.pieces))])];

  // ---------- a route ----------

  // The way as straight parts, each with how long it is, how fast it starts and ends, and how long the wait before it is.
  function wayOf(k) {
    const usual = num(k.speed, 4, 0.1, 60), points = k.route.map(pointOf), stops = k.loop === true ? [...points, points[0]] : points, parts = [];
    const speedAt = (p) => (p.wait ? 0 : p.speed ?? usual);
    let far = 0, time = 0;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i], long = Math.hypot(b.x - a.x, b.y - a.y, b.up - a.up);
      if (!long) continue;
      const from = Math.max(SLOWEST, speedAt(a)), to = Math.max(SLOWEST, speedAt(b)), takes = (2 * long) / (from + to);
      parts.push({ a, b, long, from, to, takes, wait: a.wait, far, time });
      far += long; time += a.wait + takes;
    }
    return { parts, long: far, time, loop: k.loop === true };
  }
  // How far along it is after so many seconds, and where that is.
  function farAt(way, seconds) {
    const p = way.parts.findLast((q) => q.time <= seconds) || way.parts[0], t = Math.min(p.takes, Math.max(0, seconds - p.time - p.wait));
    return p.far + p.from * t + ((p.to - p.from) / p.takes) * t * t / 2;
  }
  function spotAt(way, far) {
    const at = way.loop ? ((far % way.long) + way.long) % way.long : far, p = way.parts.findLast((q) => q.far <= at) || way.parts[0], k = (at - p.far) / p.long;
    const mix = (key) => p.a[key] + (p.b[key] - p.a[key]) * k; // before its start it is on the same line, further back
    return { x: mix('x'), y: mix('y'), up: Math.max(0, mix('up')), dir: [p.b.x - p.a.x, p.b.y - p.a.y] };
  }

  function create() {
    let routes = [], key = '', drawnAt = 0;

    function update(theme, now) {
      const wanted = JSON.stringify(theme.traffic ?? null);
      if (wanted === key) return;
      key = wanted;
      routes = routesOf(theme).map(([id, k]) => {
        const way = wayOf(k), every = range(k.every, [20, 60], 0.5, 3600), count = Math.round(num(k.count, 1, 1, MOST));
        return { id, k, way, every, count, begun: now, runs: [], next: now + within(range(k.first, [0, every[1]], 0, 3600)) * 1000 };
      }).filter((r) => r.way.parts.length);
    }

    // Who is on their way now, as { slot, seconds }. A loop is always full; the others leave one after another.
    function running(r, now) {
      if (r.way.loop) return Array.from({ length: r.count }, (_, slot) => ({ slot, seconds: ((now - r.begun) / 1000 + (r.way.time * slot) / r.count) % r.way.time, turns: r.runs[slot] ||= {} }));
      const longest = Math.max(0, ...list(r.k.behind).map((b) => num(b?.by, 0, 0, 100))), last = r.way.parts.at(-1), over = longest / last.to; // until its last wagon is there
      r.runs = r.runs.filter((run) => (now - run.at) / 1000 < r.way.time + over);
      if (now >= r.next) {
        const free = Array.from({ length: r.count }, (_, i) => i).find((i) => !r.runs.some((run) => run.slot === i));
        if (free !== undefined && now - r.next < 5000) r.runs.push({ slot: free, at: now, turns: {} });
        r.next = now + within(r.every) * 1000;
      }
      return r.runs.map((run) => ({ slot: run.slot, seconds: (now - run.at) / 1000, turns: run.turns }));
    }

    // Where they are now, as pieces for the painters.
    function shapes(theme, now) {
      if (!routes.length || !FolkShow.on('traffic') || globalThis.FolkEffects.calm()) return [];
      const out = [], passed = Math.min(1, (now - (drawnAt || now)) / TURN_MS);
      drawnAt = now;
      for (const r of routes) for (const { slot, seconds, turns } of running(r, now)) {
        const late = r.way.loop ? 0 : Math.max(0, seconds - r.way.time) * r.way.parts.at(-1).to, far = farAt(r.way, Math.min(seconds, r.way.time)) + late;
        [{ ...r.k, by: 0 }, ...list(r.k.behind).filter((b) => isObject(b) && names(b.piece).length)].forEach((part, i) => {
          const mine = far - num(part.by, 0, 0, 100);
          if (!r.way.loop && (mine < 0 || mine > r.way.long)) return;
          const at = spotAt(r.way, mine), want = Math.atan2(at.dir[0], at.dir[1]), was = turns[i] ?? want;
          const turn = turns[i] = was + Math.atan2(Math.sin(want - was), Math.cos(want - was)) * passed, steep = Math.abs(at.dir[1]) > Math.abs(at.dir[0]);
          const view = steep && isObject(part.views) ? part.views[at.dir[1] < 0 ? 'up' : 'down'] : null, art = names(part.piece);
          const size = num(part.size ?? r.k.size, 1, 0.2, 6), ends = r.way.loop ? 1 : Math.min(1, mine / FADE, (r.way.long - mine) / FADE);
          out.push({ key: `traffic-${r.id}-${slot}-${i}`, id: art[slot % art.length], flat: view || art[slot % art.length], x: at.x, y: at.y, up: at.up + num(part.bob ?? r.k.bob, 0, 0, 2) * (1 + Math.sin(now / 700 + slot + i * 0.7)),
            turn, flip: !view && at.dir[0] < 0, spin: 0, size, alpha: Math.max(0, ends), low: num(part.low ?? r.k.low, 0, 0, 6), still: at.up < 1.5, land: true, shade: at.up > 0.3 && r.k.shadow !== false, frame: Math.floor(now / num(part.beat ?? r.k.beat, 220, 50, 5000)) });
        });
      }
      return out;
    }

    return { update, shapes, clear() { key = ''; routes = []; }, all: () => routes };
  }

  // ---------- what slides past ----------

  const WAYS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const passingOf = (theme) => (isObject(theme?.world?.passing) ? theme.world.passing : null);
  const moves = () => FolkShow.on('passing') && !globalThis.FolkEffects.calm();
  // How far the ground has slid since the clock began, in tiles, and the way it goes.
  function slid(theme, now) {
    const p = passingOf(theme);
    return p ? { by: moves() ? num(p.speed, 5, 0, 60) * (now / 1000) : 0, way: WAYS[p.toward] || WAYS.left, ground: p.ground === true } : null;
  }

  // What stands along the way now. Nothing is remembered: every line is an endless row of places, and a place always holds the same thing.
  // A line that is `far` moves slower. With `scenes` the land changes every `stretch` tiles, for all the lines at the same moment.
  function passing(theme, map, now) {
    const p = passingOf(theme);
    if (!p) return [];
    const { by, way } = slid(theme, now), across = way[0] !== 0, sign = across ? way[0] : way[1], long = across ? map.W : map.H, reach = num(p.reach, 40, 0, 150);
    const scenes = names(p.scenes), stretch = num(p.stretch, 300, 20, 1e5), out = [];
    linesOf(theme).forEach((l, n) => {
      const pace = num(l.pace, 1, 0.01, 4), gap = num(l.gap, 6, 0.25, 200), loosely = num(l.loose, 0.8, 0, 1), side = range(l.at, [-6, -6], -200, 400), up = range(l.up, [0, 0], 0, 60), size = range(l.size, [1, 1], 0.2, 8), all = names(l.pieces), own = names(l.scene);
      const gone = by * pace, start = -reach, end = long + reach, ahead = (v) => (sign < 0 ? v : long - v); // counted along the way it comes from
      for (let k = Math.ceil((start + gone) / gap - 1); k * gap - gone < end && out.length < MOST_PASSING; k++) {
        const key = `${n}|${k}`, line = (k + 0.5 + (chance(key) - 0.5) * loosely) * gap - gone;
        if (line < start || line > end) continue;
        if (own.length && scenes.length && !own.includes(scenes[Math.floor(k * gap / pace / stretch) % scenes.length])) continue;
        if (chance(`${key}?`) > num(l.chance, 1, 0, 1)) continue;
        const s = within(side, chance(`${key}s`)), q = ahead(line);
        out.push({ id: all[Math.floor(chance(`${key}p`) * all.length)], x: across ? q : s, y: across ? s : q, up: within(up, chance(`${key}u`)), size: within(size, chance(`${key}z`)), turn: l.turns === true ? chance(`${key}t`) * Math.PI * 2 : 0, flip: l.turns === true && chance(`${key}t`) > 0.5, alpha: Math.min(1, (line - start) / FADE, (end - line) / FADE), low: num(l.low, 0, 0, 6), layer: l.layer === 'floor' ? 'floor' : 'stand' });
      }
    });
    return out;
  }

  globalThis.FolkTraffic = { create, pieces, loose, routesOf, linesOf, passingOf, passing, slid, wayOf, farAt, spotAt, WAYS: Object.keys(WAYS) };
})();
