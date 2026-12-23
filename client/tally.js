// Things in the world that change for finished work, from the theme's `tally`: with every task that is done the nearest pumpkin
// lights up, a flag goes up, a flower opens. After a while it goes back. This file decides which piece looks how; the painters draw it.
(() => {
  const MINUTES = 30, MISSED_MS = 1500; // what happened longer ago was before this page looked
  const TURNS = ['done', 'failed', 'stopped'], OUTCOMES = ['works', 'fails'];
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (v === undefined || v === null ? [] : [v].flat());

  const rulesOf = (theme) => list(theme?.tally).filter((r) => isObject(r) && isObject(r.turns)).map((r) => ({ ...r, turns: Object.fromEntries(Object.entries(r.turns).filter(([, to]) => typeof to === 'string')) }));
  // Every piece of art it may show, and whether this one may change.
  const pieces = (theme) => rulesOf(theme).flatMap((r) => Object.values(r.turns));
  const changes = (theme, id) => rulesOf(theme).some((r) => Object.hasOwn(r.turns, id));
  const label = (theme) => list(theme?.tally).find((r) => typeof r?.label === 'string')?.label || '';

  function create({ effects }) {
    let changed = new Map(), key = '', rules = [], fresh = true; // changed: place -> { to, until }
    const seen = new Map(); // worker -> the last turn and outcome that counted
    const placeOf = (f) => `${f.id}|${f.x},${f.y}`;

    function change(theme, rule, map, w, since, now, quiet) {
      const all = map.furniture.filter((f) => Object.hasOwn(rule.turns, f.id)), middle = (f) => [f.x + f.w / 32, f.y + f.h / 32];
      const far = (f) => (w.at ? Math.hypot(middle(f)[0] - w.at[0], middle(f)[1] - w.at[1]) : 0), free = all.filter((f) => !changed.has(placeOf(f)));
      // The nearest one that still can; when all have changed, the one that would go back first stays longer.
      const f = free.sort((a, b) => far(a) - far(b))[0] || all.sort((a, b) => changed.get(placeOf(a)).until - changed.get(placeOf(b)).until)[0];
      if (!f) return;
      changed.set(placeOf(f), { to: rule.turns[f.id], until: since + (Number.isFinite(rule.minutes) ? Math.min(1440, Math.max(0.1, rule.minutes)) : MINUTES) * 60e3 });
      if (!quiet && rule.effect !== undefined && effects.allowed(theme, rule.effect)) effects.start(theme, rule.effect, { from: { x: middle(f)[0], y: middle(f)[1], up: 0.4 }, piece: f, now });
    }

    // drawn: [{ m, w }] of everyone on the map.
    function update(theme, map, drawn, now) {
      const wanted = JSON.stringify(theme.tally ?? null);
      if (wanted !== key) { key = wanted; rules = rulesOf(theme); changed = new Map(); fresh = true; seen.clear(); }
      if (!rules.length) return;
      for (const [place, c] of changed) if (now >= c.until) changed.delete(place);
      for (const { m, w } of drawn) {
        const last = seen.get(m.id) || {}, news = [];
        if (m.turn && last.turn !== m.turn.at) news.push([TURNS.includes(m.turn.result) && m.turn.result, m.turn.at]);
        if (m.outcome && last.outcome !== m.outcome.at) news.push([OUTCOMES[m.outcome.ok ? 0 : 1], m.outcome.at]);
        if (!news.length) continue;
        seen.set(m.id, { turn: m.turn?.at, outcome: m.outcome?.at });
        for (const [what, at] of news) for (const rule of rules) {
          const old = now - at > MISSED_MS;
          if (what && list(rule.when ?? 'done').includes(what) && (!old || (fresh && TURNS.includes(what)))) change(theme, rule, map, w, old ? at : now, now, old); // what was done before the page opened shows too
        }
      }
      if (drawn.length) fresh = false;
      if (seen.size > 500) seen.clear();
    }

    // The art this piece has now: another one's, or its own.
    const looks = (f) => (changed.size && MatesShow.on('tally') && changed.get(placeOf(f))?.to) || f.id;
    return { update, looks, count: () => changed.size };
  }

  globalThis.MatesTally = { create, pieces, changes, label, rulesOf };
})();
