// Stunts with someone's own body, from the `act` of a feeling in the theme: falling to pieces and getting back together, losing his
// head, melting to a puddle, spinning round. This file decides where every piece is at a moment, the same for 2D and 3D; world.js
// and world3d.js only draw it. client/life.js starts them.
(() => {
  const MOVES = ['apart', 'pop', 'melt', 'spin']; // the first is what an unknown name falls back to
  const SECONDS = { apart: 3.4, pop: 1.8, melt: 3, spin: 1.2 }, LONGEST = 6;

  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smooth = (v) => { const k = clamp(v); return k * k * (3 - 2 * k); };
  const chance = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const usable = () => !globalThis.MatesEffects.calm() && MatesShow.on('acts');

  // Begins one: "apart", or { move, seconds }. Whoever does it stands still for as long as it takes.
  function start(w, act, now) {
    const def = isObject(act) ? act : { move: act };
    if (!usable() || typeof def.move !== 'string' || (w.act && now < w.act.at + w.act.ms) || w.give || w.exit) return false;
    const move = MOVES.includes(def.move) ? def.move : MOVES[0], ms = clamp(Number.isFinite(def.seconds) ? def.seconds : SECONDS[move], 0.4, LONGEST) * 1000;
    w.act = { move, at: now, ms, seed: Math.random() * 1000 };
    w.pausedUntil = Math.max(w.pausedUntil || 0, now + ms);
    return true;
  }

  // What someone is in the middle of: { move, k (0 to 1), seed }, or null.
  function of(w, now) {
    const a = w.act, k = a ? (now - a.at) / a.ms : -1;
    return a && k >= 0 && k < 1 && usable() ? { move: a.move, k, seed: a.seed } : null;
  }

  // One piece of a body that falls apart. order: 0 for the legs up to 1 for the head, which comes back last. All of it is 0 while
  // the body is whole: down (1 is on the floor), away (1 is where it rolled to), up (tiles, for a bounce and the hop back on).
  function piece({ k, seed }, order, i) {
    const falls = 0.07 + 0.07 * order + 0.03 * chance(seed, i), back = 0.6 + 0.26 * order, fall = clamp((k - falls) / 0.14), since = k - falls - 0.14;
    const home = smooth((k - back) / 0.12), bounce = since > 0 ? Math.abs(Math.sin(since * 42)) * Math.max(0, 0.13 - since * 1.1) : 0;
    return { down: fall * fall * (1 - home), away: Math.sqrt(fall) * (1 - home), up: bounce * (1 - home) + Math.sin(home * Math.PI) * 0.28 };
  }
  // It trembles just before it falls, and once more when it is whole.
  const shiver = ({ k }) => (k < 0.08 ? Math.sin(k * 700) : k > 0.95 ? Math.sin(k * 500) * 0.5 : 0);

  // A head that jumps off: how high it is in tiles, and how far it has turned.
  const headOff = ({ k }) => { const at = clamp((k - 0.08) / 0.8), high = Math.sin(at * Math.PI); return { up: high * 0.95 + (at >= 1 ? Math.abs(Math.sin((k - 0.88) * 26)) * 0.06 : 0), turn: smooth(at) * Math.PI * 2 }; };
  // How flat and how wide a body is that melts.
  const puddle = ({ k }) => { const flat = smooth(k / 0.3) * (1 - smooth((k - 0.62) / 0.3)), wobble = k > 0.9 ? Math.sin((k - 0.9) * 90) * 0.06 : 0; return { tall: 1 - flat * 0.86 + wobble, wide: 1 + flat * 0.45 - wobble }; };
  const spun = ({ k }) => smooth(k) * Math.PI * 4;

  // ---------- 2D: the picture of one frame, cut in pieces ----------

  // [part of the height from, to, part of the width from, to, order]: head, both halves of the body, both legs. neck: the row where the head ends.
  const cuts = (neck, size) => [[neck + 3, size, 0, 0.5, 0], [neck + 3, size, 0.5, 1, 0.1], [neck, neck + 3, 0, 0.5, 0.4], [neck, neck + 3, 0.5, 1, 0.55], [0, neck, 0, 1, 1]];

  // Draws picture (its feet on row `floor`) with its top left at 0, 0, `f` pixels for each of its own. ctx is moved there already.
  function flat(ctx, picture, act, { neck, floor, f }) {
    const size = picture.width, put = (x0, y0, w, h, cx, cy, turn) => { ctx.save(); ctx.translate(cx * f, cy * f); ctx.rotate(turn); ctx.drawImage(picture, x0, y0, w, h, (-w / 2) * f, (-h / 2) * f, w * f, h * f); ctx.restore(); };
    if (act.move === 'melt') { const { tall, wide } = puddle(act), w = size * wide; ctx.drawImage(picture, 0, 0, size, floor, ((size - w) / 2) * f, floor * (1 - tall) * f, w * f, floor * tall * f); return; }
    if (act.move === 'pop') {
      const { up, turn } = headOff(act), quarter = Math.round(turn / (Math.PI / 4)) * (Math.PI / 4); // whole steps keep the pixels crisp
      ctx.drawImage(picture, 0, neck, size, size - neck, 0, neck * f, size * f, (size - neck) * f);
      put(0, 0, size, neck, size / 2, neck / 2 + 2 - up * 16, quarter); // it turns around the middle of the head, which is not that of the picture
      return;
    }
    const shake = shiver(act) * 0.6;
    cuts(neck, size).forEach(([top, bottom, left, right, order], i) => {
      const { down, away, up } = piece(act, order, i), w = (right - left) * size, h = bottom - top, cx = left * size + w / 2, cy = top + h / 2;
      const side = order === 1 ? (chance(act.seed, 9) < 0.5 ? -1 : 1) : left ? 1 : -1, far = (order === 1 ? 7 : 2 + 4 * chance(act.seed, i + 20)) * away * side;
      const low = floor - (order === 1 ? 5.5 : h / 2), turn = order === 1 ? Math.round(away * 2) * side * (Math.PI / 4) * (chance(act.seed, 3) < 0.6 ? 0 : 1) : side * down * (order < 0.2 ? Math.PI / 2 : 0.5);
      put(left * size, top, w, h, cx + far + shake, cy + (low - cy) * down - up * 16, turn);
    });
  }

  // Whether the theme has any, so its switch shows.
  const rulesOf = (theme) => [theme?.life?.feelings, ...Object.values(isObject(theme?.classes) ? theme.classes : {}).flat().map((c) => c?.feelings)].flatMap((l) => (Array.isArray(l) ? l : []));
  const has = (theme) => rulesOf(theme).some((r) => r?.act);

  globalThis.MatesActs = { start, of, piece, shiver, headOff, puddle, spun, flat, has, MOVES };
})();
