// Small signs of life in a world: people who greet each other in passing, chat where they rest, show how they feel about their
// work, and get tired when their context fills up. The theme's `life` says what they show and how often; without it nobody does.
// This file decides who feels what and when, the same for the flat and the 3D world. client/labels.js draws the signs over the heads.
(function () {
  'use strict';

  const T = 16; // tile size in pixels, as in world.js
  const LOOK_MS = 200; // how often it looks who is near whom
  const MISSED_MS = 1500; // what happened longer ago was before this page looked
  const REPLY_MS = [500, 1100];

  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (v === undefined || v === null ? [] : [v].flat());
  const num = (v, or, min = 0, max = 1e9) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
  const range = (v, or) => { const [a, b = a] = list(v).map((n) => num(n, or[0], 0.2, 36000)); return a === undefined ? or : [Math.min(a, b), Math.max(a, b)]; };
  const within = ([a, b]) => a + (b - a) * Math.random();
  const pick = (v) => { const all = list(v).filter((s) => typeof s === 'string' && s); return all[Math.floor(Math.random() * all.length)]; };
  const happens = (rule) => Math.random() < num(rule.chance, 1, 0, 1);

  function create({ effects }) {
    const met = new Map(), due = new Map(); // two workers -> when they last met; worker and rule -> when it comes again
    let lookedAt = 0, nextChat = 0, lastTheme = null;

    // Shows one of the rule's signs over a worker's head, `wait` ms from now, with its little jump and effect.
    function express(theme, w, rule, now, wait = 0) {
      if (rule.face !== undefined && pick(rule.face)) w.feel = { face: pick(rule.face), until: now + num(rule.hold, 4, 0.5, 120) * 1000 };
      const text = pick(rule.show), ms = num(rule.seconds, 1.8, 0.3, 20) * 1000;
      if (text) w.sign = { text, at: now + wait, until: now + wait + ms };
      if (rule.act) globalThis.MatesActs.start(w, rule.act, now);
      if (num(rule.hop, 0)) w.joy = { at: now + wait, high: num(rule.hop, 0, 0, 3) };
      if (rule.effect !== undefined && w.at && effects.allowed(theme, rule.effect)) effects.start(theme, rule.effect, { from: { x: w.at[0], y: w.at[1], up: 0.8 * (w.size || 1) }, now });
    }

    // For a pet's visit: `toward` is where it sits.
    function cheer(theme, w, rule, now, toward) {
      express(theme, w, MatesShow.on('feelings') ? rule : { face: rule.face, hold: rule.hold }, now);
      w.glance = { until: now + 2500, to: toward };
    }

    const lookAt = (w, other, until) => { w.glance = { until, to: [other.x - w.x, other.y - w.y] }; };

    // Two who come close, at least one of them on the way somewhere, greet and look at each other. Whoever walks stops for a moment.
    function meet(theme, rule, people, now) {
      const near = num(rule.near, 1.8, 0.5, 8) * T, again = num(rule.again, 90, 1) * 1000, stop = num(rule.stop, 0.7, 0, 5) * 1000;
      for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
        const [a, b] = [people[i], people[j]];
        if ((!a.walks && !b.walks) || a.rests || b.rests || Math.hypot(a.w.x - b.w.x, a.w.y - b.w.y) > near) continue;
        const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
        if (now - (met.get(key) || -1e12) < again) continue;
        met.set(key, now);
        if (!happens(rule)) continue;
        const [first, second] = a.walks ? [a, b] : [b, a];
        express(theme, first.w, rule, now);
        express(theme, second.w, { ...rule, show: rule.reply || rule.show }, now, 300);
        for (const [one, other] of [[a, b], [b, a]]) { lookAt(one.w, other.w, now + Math.max(stop, 900)); if (one.walks) one.w.pausedUntil = now + stop; }
      }
      if (met.size > 500) for (const [key, at] of met) if (now - at > again) met.delete(key);
    }

    // Neighbours at the same table: one says something, the other answers.
    function chat(theme, rule, people, now) {
      if (now < nextChat) return;
      const first = !nextChat;
      nextChat = now + within(range(rule.every, [8, 20])) * 1000;
      if (first) return;
      const near = num(rule.near, 3, 0.5, 12) * T, sitting = people.filter((p) => p.rests && !p.lies), pairs = [];
      for (const a of sitting) for (const b of sitting) if (a !== b && a.w.room === b.w.room && Math.hypot(a.w.x - b.w.x, a.w.y - b.w.y) <= near) pairs.push([a, b]);
      const pair = pairs[Math.floor(Math.random() * pairs.length)];
      if (!pair || !happens(rule)) return;
      const [a, b] = pair, wait = within(REPLY_MS);
      express(theme, a.w, rule, now); express(theme, b.w, { ...rule, show: rule.reply || rule.show }, now, wait);
      lookAt(a.w, b.w, now + 2500); lookAt(b.w, a.w, now + 2500);
    }

    // What just happened to a worker, by the names a feeling can wait for. Each counts once.
    function newsOf({ m, w }, now) {
      const news = [], once = (key, at, name) => { if (!at || w[key] === at) return; w[key] = at; if (now - at < MISSED_MS) news.push(name); };
      once('feltOutcome', m.outcome?.at, m.outcome?.ok ? 'works' : 'fails');
      once('feltTurn', m.turn?.at, m.turn?.result);
      const share = m.context?.share;
      if (w.share !== undefined && share < w.share - 0.25) news.push('refreshed'); // it compacted: a clear head
      if (share !== undefined) w.share = share;
      return news;
    }

    // Without the signs, only the face is left.
    const seen = (rule) => (MatesShow.on('feelings') ? rule : { face: rule.face, hold: rule.hold, act: rule.act });
    const goesOn = { working: (p) => p.m.state === 'working' && !p.walks, resting: (p) => p.rests, waiting: (p) => p.m.state === 'alert' };
    // A class can have feelings of its own; for what they are about, they come in place of everyone's.
    function feel(theme, rules, p, now) {
      const news = newsOf(p, now), own = list(globalThis.MatesLook.cls(theme, p.m).feelings).filter(isObject), handled = new Set(own.flatMap((r) => list(r.when)));
      [...own, ...rules].forEach((rule, i) => {
        if (i >= own.length && list(rule?.when).some((name) => handled.has(name) && !goesOn[name])) return;
        if (!isObject(rule) || (rule.activity !== undefined && !list(rule.activity).includes(p.m.activity)) || (rule.pose !== undefined && rule.pose !== p.w.pose)) return;
        if (list(rule.when).some((name) => news.includes(name))) { if (happens(rule)) express(theme, p.w, seen(rule), now); return; }
        if (list(rule.when).some((name) => goesOn[name]?.(p))) fromTimeToTime(theme, p, seen(rule), `${p.id}|${i}`, now, rule.every);
      });
    }
    function fromTimeToTime(theme, p, rule, key, now, every = rule.every) {
      const wait = () => now + within(range(every, [30, 90])) * 1000;
      if (!due.has(key)) { due.set(key, wait()); return; }
      if (now < due.get(key)) return;
      due.set(key, wait());
      if (happens(rule)) express(theme, p.w, rule, now);
    }

    // drawn: [{ m, w }] of everyone on the map.
    function update(theme, drawn, now) {
      const life = theme.life;
      if (theme !== lastTheme) { lastTheme = theme; met.clear(); due.clear(); nextChat = 0; }
      if (!isObject(life) || now - lookedAt < LOOK_MS) return;
      lookedAt = now;
      const people = drawn.filter(({ w }) => !w.leaving && !w.goneAt && w.x !== undefined && w.wait === undefined)
        .map(({ m, w }) => { const walks = !!w.path?.length; return { id: m.id, m, w, walks, rests: m.state === 'sleepy' && !walks, lies: w.pose === 'lie' }; });
      if (MatesShow.on('greetings')) {
        if (isObject(life.meet)) meet(theme, life.meet, people.filter((p) => p.m.state !== 'alert' && p.m.state !== 'done'), now);
        if (isObject(life.chat)) chat(theme, life.chat, people, now);
      }
      for (const p of people) {
        if (['feelings', 'faces', 'acts'].some((key) => MatesShow.on(key))) feel(theme, list(life.feelings), p, now);
        const step = MatesShow.on('tired') && globalThis.MatesLook.tiredness(theme, p.m);
        if (step && p.m.state !== 'alert') fromTimeToTime(theme, p, { every: [15, 30], ...step }, `${p.id}|tired`, now);
      }
      if (due.size > 500) for (const [key, at] of due) if (now - at > 60e3) due.delete(key);
    }

    return { update, cheer };
  }

  // How high a jump for joy is right now, in tiles.
  const JOY_MS = 700;
  function joy(w, now) {
    const j = w.joy, k = j ? (now - j.at) / JOY_MS : -1;
    return k < 0 || k > 1 || globalThis.MatesEffects.calm() ? 0 : j.high * Math.abs(Math.sin(k * 2 * Math.PI)) * (k < 0.5 ? 1 : 0.6);
  }

  // The name of the face someone has now: what it just felt, then how tired it is, then what the theme's `life.faces` says for what it does.
  function face(theme, m, w, now) {
    if (!isObject(theme.life) || !MatesShow.on('faces')) return null;
    if (w.feel && now < w.feel.until) return w.feel.face;
    const tired = MatesShow.on('tired') && m.state !== 'alert' && globalThis.MatesLook.tiredness(theme, m)?.face;
    if (typeof tired === 'string') return tired;
    const faces = theme.life.faces, doing = { alert: 'waiting', sleepy: 'resting', done: 'done' }[m.state];
    const name = isObject(faces) ? (doing ? faces[doing] : faces[m.activity] ?? faces.working) : null;
    return typeof name === 'string' ? name : null;
  }

  globalThis.MatesLife = { create, joy, face };
})();
