// Large things that go around by themselves, from the theme: `traffic` follows a route (a plane, a train, a baggage belt), and
// `world.passing` is ground and scenery that slides past, so a world that stands still seems to travel.
// This decides where everything is, for 2D and 3D alike.
(() => {
  const TURN_MS = 350, FADE = 1.5, SLOWEST = 0.15, MOST = 12, MOST_PASSING = 400, MOST_KINDS = 100, MOST_BEHIND = 40; // FADE: tiles in which something comes into being at the end of its way
  const { isObject, list, num } = globalThis.FolkCommon;
  const range = (v, or, min, max) => { const [a = or[0], b = a] = list(v ?? or).map((n) => num(n, or[0], min, max)); return [Math.min(a, b), Math.max(a, b)]; };
  const within = ([a, b], k = Math.random()) => a + (b - a) * k;
  const names = (v) => list(v).filter((p) => typeof p === 'string');
  const chance = (key) => (globalThis.FolkSprite.hash(key) % 10007) / 10007;

  // A number, or somewhere between the two of a [from, to].
  const isSpan = (v) => Number.isFinite(v) || (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite));
  const pick = (v, dice) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * dice() : v);
  const pointOf = (p, dice = Math.random) => { const at = Array.isArray(p) ? p : p?.at; return Array.isArray(at) && isSpan(at[0]) && isSpan(at[1]) ? { x: pick(at[0], dice), y: pick(at[1], dice), up: isSpan(at[2]) ? num(pick(at[2], dice), 0, 0, 60) : 0, wait: isSpan(p.wait) ? num(pick(p.wait, dice), 0, 0, 600) : 0, speed: num(p.speed, null, 0, 60) } : null; };
  const isRoute = (r) => Array.isArray(r) && r.length > 1 && r.length <= MOST_KINDS && r.every((p) => pointOf(p));
  // The ways it can take: its `route`, or one of its `routes`, each with what is different on that one.
  const choicesOf = (k) => list(Array.isArray(k.routes) ? k.routes.slice(0, MOST_KINDS).map((r) => (Array.isArray(r) ? { route: r } : r)) : { route: k.route }).filter((r) => isObject(r) && isRoute(r.route));
  const routesOf = (theme) => Object.entries(isObject(theme?.traffic) ? theme.traffic : {}).filter(([, k]) => isObject(k) && names(k.piece).length && choicesOf(k).length).slice(0, MOST_KINDS);
  const behindOf = (k) => list(k.behind).slice(0, MOST_BEHIND);
  const linesOf = (theme) => (isObject(theme?.world?.passing) ? list(theme.world.passing.lines).filter((l) => isObject(l) && names(l.pieces).length) : []);
  const sidesOf = (k) => (isObject(k.views) ? names([k.views.up, k.views.down]) : []);
  // Every piece of art it takes, and which of it `traffic` shows one by one.
  const loose = (theme) => routesOf(theme).flatMap(([, k]) => [...names(k.piece), ...names(k.poses), ...sidesOf(k), ...behindOf(k).flatMap((b) => [...names(b?.piece), ...names(b?.poses), ...sidesOf(b || {})])]);
  const pieces = (theme) => [...new Set([...loose(theme), ...linesOf(theme).flatMap((l) => names(l.pieces))])];

  // ---------- a route ----------

  // One journey, with everything that is a matter of chance decided: which route, where its places are, which way round, how fast, how large and what.
  function journeyOf(k, dice = Math.random) {
    const all = choicesOf(k), weight = (r) => num(r.chance, 1, 0, 1000), sum = all.reduce((n, r) => n + weight(r), 0);
    let left = dice() * sum;
    const own = { ...k, ...(all.find((r) => (left -= weight(r)) < 0) || all[0]) }, art = names(k.piece), speed = within(range(own.speed, [4, 4], 0.1, 60), dice());
    const points = own.route.map((p) => pointOf(p, dice));
    if (dice() < num(own.back, 0, 0, 1)) points.reverse();
    return { way: wayOf({ ...own, speed, points }, dice), size: within(range(own.size, [1, 1], 0.2, 6), dice()), art: own.mix === true ? art[Math.floor(dice() * art.length)] : null, ...companyOf(k, dice) };
  }
  // Who comes along this time, as places in `behind`, and a number that makes the way they stray differ each time.
  const companyOf = (k, dice) => ({ along: new Set(behindOf(k).flatMap((b, i) => (isObject(b) && names(b.piece).length && dice() < num(b.chance, 1, 0, 1) ? [i] : []))), luck: Math.floor(dice() * 1e6) });
  // One that follows moves like the first when it is the same piece, unless it has poses of its own.
  const posesOf = (part, first) => names(part.poses ?? (names(part.piece).join() === names(first.piece).join() ? first.poses : null));
  // How far one that follows is from its place in the line: to the side, along the way and in height. They take turns left and right, and drift slowly.
  function strayOf(part, first, key, i, now) {
    const most = num(part.stray ?? first.stray, 0, 0, 20);
    if (!most) return { side: 0, on: 0, up: 1 };
    const drift = (n) => Math.sin(now / (1700 + 900 * chance(`${key}${n}t`)) + 7 * chance(`${key}${n}`));
    return { side: most * (i % 2 ? 1 : -1) * (0.35 + 0.45 * chance(`${key}s`) + 0.2 * drift('a')), on: most * (0.35 * (chance(`${key}o`) - 0.5) + 0.15 * drift('b')), up: 1 + 0.12 * drift('c') };
  }
  // A line through all its places without corners, as many short parts. `wander` pulls it aside on the way, by up to so many tiles.
  function curved(points, loop, wander, speedAt, dice) {
    const strayed = [], ends = loop ? points.length : points.length - 1;
    for (let i = 0; i < ends; i++) {
      const a = points[i], b = points[(i + 1) % points.length], long = Math.hypot(b.x - a.x, b.y - a.y), more = wander ? Math.min(6, Math.floor(long / Math.max(6, wander * 3))) : 0;
      strayed.push(a);
      for (let j = 1; j <= more; j++) { const t = j / (more + 1), off = (dice() * 2 - 1) * wander; strayed.push({ x: a.x + (b.x - a.x) * t - ((b.y - a.y) / long) * off, y: a.y + (b.y - a.y) * t + ((b.x - a.x) / long) * off, up: a.up + (b.up - a.up) * t, wait: 0, speed: Math.sqrt(speedAt(a) ** 2 + (speedAt(b) ** 2 - speedAt(a) ** 2) * t) }); }
    }
    if (!loop) strayed.push(points.at(-1));
    const n = strayed.length, at = (i) => strayed[loop ? (i + n) % n : Math.min(n - 1, Math.max(0, i))], out = [];
    for (let i = 0; i < (loop ? n : n - 1); i++) {
      const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)], steps = Math.min(24, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.5)));
      out.push(a);
      for (let j = 1; j < steps; j++) {
        const t = j / steps, bend = (key) => 0.5 * (2 * a[key] + (b[key] - p[key]) * t + (2 * p[key] - 5 * a[key] + 4 * b[key] - q[key]) * t * t + (3 * a[key] - p[key] - 3 * b[key] + q[key]) * t ** 3);
        out.push({ x: bend('x'), y: bend('y'), up: Math.max(0, bend('up')), wait: 0, speed: Math.sqrt(speedAt(a) ** 2 + (speedAt(b) ** 2 - speedAt(a) ** 2) * t) });
      }
    }
    if (!loop) out.push(at(n - 1));
    return out;
  }

  // The way as straight parts, each with how long it is, how fast it starts and ends, and how long the wait before it is.
  function wayOf(k, dice = Math.random) {
    const usual = num(k.speed, 4, 0.1, 60), speedAt = (p) => (p.wait ? 0 : p.speed ?? usual), wander = num(k.wander, 0, 0, 40), places = k.points || k.route.map((p) => pointOf(p, dice));
    const points = k.smooth === true || wander ? curved(places, k.loop === true, wander, speedAt, dice) : places, stops = k.loop === true ? [...points, points[0]] : points, parts = [];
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
        const { way, ...rest } = journeyOf(k), every = range(k.every, [20, 60], 0.5, 3600), count = Math.round(num(k.count, 1, 1, MOST));
        return { id, k, way, ...rest, every, count, begun: now, runs: [], next: now + within(range(k.first, [0, every[1]], 0, 3600)) * 1000 };
      }).filter((r) => r.way.parts.length);
    }

    // Who is on their way now, as { slot, seconds }. A loop is always full; the others leave one after another.
    function running(r, now) {
      if (r.way.loop) return Array.from({ length: r.count }, (_, slot) => ({ slot, seconds: ((now - r.begun) / 1000 + (r.way.time * slot) / r.count) % r.way.time, turns: r.runs[slot] ||= {}, way: r.way, size: r.size, art: null, along: r.along, luck: r.luck }));
      const longest = Math.max(0, ...list(r.k.behind).map((b) => num(b?.by, 0, 0, 100) + num(b?.stray ?? r.k.stray, 0, 0, 20) / 2)), ends = (way) => way.time + longest / way.parts.at(-1).to; // until its last wagon is there
      r.runs = r.runs.filter((run) => (now - run.at) / 1000 < ends(run.way || r.way));
      if (now >= r.next) {
        const free = Array.from({ length: r.count }, (_, i) => i).find((i) => !r.runs.some((run) => run.slot === i));
        if (free !== undefined && now - r.next < 5000) { const journey = journeyOf(r.k); if (journey.way.parts.length) r.runs.push({ slot: free, at: now, turns: {}, ...journey }); }
        r.next = now + within(r.every) * 1000;
      }
      return r.runs.map((run) => ({ slot: run.slot, seconds: (now - run.at) / 1000, turns: run.turns, way: run.way || r.way, size: run.size ?? r.size, art: run.art ?? r.art, along: run.along ?? r.along, luck: run.luck ?? r.luck }));
    }

    // Where they are now, as pieces for the painters.
    function shapes(theme, now) {
      if (!routes.length || !FolkShow.on('traffic') || globalThis.FolkEffects.calm()) return [];
      const out = [], passed = Math.min(1, (now - (drawnAt || now)) / TURN_MS);
      drawnAt = now;
      for (const r of routes) for (const { slot, seconds, turns, way, size: large, art: chosen, along, luck } of running(r, now)) {
        const late = way.loop ? 0 : Math.max(0, seconds - way.time) * way.parts.at(-1).to, far = farAt(way, Math.min(seconds, way.time)) + late;
        [{ ...r.k, by: 0 }, ...behindOf(r.k)].forEach((part, i) => {
          if (i && !along.has(i - 1)) return;
          const who = `${r.id}|${slot}|${i}|${luck}`, stray = i ? strayOf(part, r.k, who, i, now) : { side: 0, on: 0, up: 1 }, mine = far - num(part.by, 0, 0, 100) + stray.on;
          if (!way.loop && (mine < 0 || mine > way.long)) return;
          const at = spotAt(way, mine), want = Math.atan2(at.dir[0], at.dir[1]), was = turns[i] ?? want;
          const turn = turns[i] = was + Math.atan2(Math.sin(want - was), Math.cos(want - was)) * passed, steep = Math.abs(at.dir[1]) > Math.abs(at.dir[0]);
          const poses = i ? posesOf(part, r.k) : names(part.poses), begin = i ? chance(who) * poses.length : 0; // nobody beats their wings in step with the first
          const frame = Math.floor(now / num(part.beat ?? r.k.beat, 220, 50, 5000) + begin) + slot, pose = poses[frame % poses.length];
          const view = steep && isObject(part.views) ? part.views[at.dir[1] < 0 ? 'up' : 'down'] : null, art = i === 0 && chosen ? [chosen] : names(part.piece);
          const size = i ? num(part.size, large, 0.2, 6) : large, ends = way.loop ? 1 : Math.min(1, mine / FADE, (way.long - mine) / FADE);
          out.push({ key: `traffic-${r.id}-${slot}-${i}`, id: pose || art[slot % art.length], flat: view || pose || art[slot % art.length], x: at.x + Math.cos(turn) * stray.side, y: at.y - Math.sin(turn) * stray.side, up: at.up * stray.up + num(part.bob ?? r.k.bob, 0, 0, 2) * (1 + Math.sin(now / 700 + slot + i * 0.7)),
            turn, flip: !view && at.dir[0] < 0, spin: 0, size, alpha: Math.max(0, ends), low: num(part.low ?? r.k.low, 0, 0, 6), still: at.up < 1.5, land: true, shade: at.up > 0.3 && r.k.shadow !== false, frame });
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
        out.push({ id: all[Math.floor(chance(`${key}p`) * all.length)], x: across ? q : s, y: across ? s : q, up: within(up, chance(`${key}u`)), size: within(size, chance(`${key}z`)), turn: l.turns === true ? chance(`${key}t`) * Math.PI * 2 : 0, flip: l.turns === true && chance(`${key}t`) > 0.5, alpha: Math.min(1, (line - start) / FADE, (end - line) / FADE), low: num(l.low, 0, 0, 12), layer: l.layer === 'floor' ? 'floor' : 'stand' });
      }
    });
    return out;
  }

  globalThis.FolkTraffic = { create, pieces, loose, routesOf, passingOf, passing, slid, journeyOf, wayOf, farAt, spotAt };
})();
