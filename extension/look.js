// Turns a worker's metadata plus the current theme into what to show. Shared by the page and the extension.
// Every lookup falls back, so a theme can leave out anything it doesn't care about.
(() => {
  const BASE = { working: '🔨', sleepy: '💤', alert: '❗', done: '👋' };

  // Class (knight, ranger, …): main agents use "main", subagents their agent type, then "default".
  // A theme may give a list of classes; the worker id picks one, so a worker keeps its look.
  function cls(theme, m) {
    const c = theme.classes || {};
    return oneOf(m.role === 'main' ? c.main : c[m.type], m.id) || oneOf(c.default, m.id) || {};
  }

  function oneOf(entry, id) {
    if (!Array.isArray(entry)) return entry && typeof entry === 'object' ? entry : null;
    const list = entry.filter((e) => e && typeof e === 'object');
    return list.length ? list[hashId(String(id ?? '')) % list.length] : null;
  }

  function hashId(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function activity(theme, m) {
    const a = theme.activities || {};
    return a[m.activity] || a.default || {};
  }

  // While working a worker shows its class icon; otherwise the state's emoji.
  function face(theme, m) {
    if (m.state === 'working') return cls(theme, m).icon || BASE.working;
    return theme.states?.[m.state] || BASE[m.state] || '•';
  }

  function kindIcon(theme, kind) {
    const k = theme.kinds || {};
    return k[kind] || k.default || '';
  }

  // One line: "⚒️ forging · npm test", "🪶 scribing ⚔️ server.js".
  function doing(theme, m) {
    if (m.state === 'alert') { const min = m.asked ? Math.floor((Date.now() - m.asked) / 60e3) : 0; return `needs you${m.tool ? ` · ${m.tool}` : ''}${min ? ` · ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`}` : ''}`; }
    if (m.state === 'sleepy') return 'resting';
    if (m.state === 'done') return 'done';
    const a = activity(theme, m);
    // A theme can set showTool to add the raw tool name.
    const text = `${a.emoji ? a.emoji + ' ' : ''}${a.verb || m.activity}${theme.showTool && m.tool ? ` (${m.tool})` : ''}`;
    if (m.target) return `${text} ${kindIcon(theme, m.target.kind)} ${m.target.file}`.replace(/\s+/g, ' ');
    if (m.detail) return `${text} · ${m.detail}`;
    return text;
  }

  // Which station a worker stands at. Sleepy workers rest; alert and done ones stay where they were.
  function station(theme, m, last) {
    const stations = theme.stations || {};
    let id;
    if (m.state === 'sleepy') id = theme.rest;
    else if (m.state === 'working') id = activity(theme, m).station;
    else id = last || activity(theme, m).station;
    return stations[id] ? id : theme.rest && stations[theme.rest] ? theme.rest : Object.keys(stations)[0];
  }

  // A class title may use {type}, which becomes the subagent type.
  function title(theme, m) {
    const t = cls(theme, m).title || (m.role === 'main' ? 'agent' : 'subagent');
    return t.replace('{type}', m.type || (m.role === 'main' ? 'main' : 'subagent'));
  }

  // What sends workers to a station: [{ activity, verb, tools }], plus whether sleepy workers rest there.
  // meta comes from the server (meta.json's tool map and activity list).
  function stationInfo(theme, meta, id) {
    const acts = theme.activities || {};
    const names = [...new Set([...(meta?.activities || []), ...Object.keys(acts).filter((a) => a !== 'default')])];
    const list = names
      .filter((a) => (acts[a] || acts.default || {}).station === id)
      .map((a) => ({
        activity: a,
        verb: (acts[a] || acts.default || {}).verb || a,
        tools: Object.entries(meta?.tools || {}).filter(([, act]) => act === a).map(([tool]) => tool),
      }));
    return { list, rest: theme.rest === id };
  }

  // ---------- crowds: how a station copes with more workers than fit ----------

  // Theme-wide `crowd`, then the station's own `crowd`, then these defaults.
  // overflow: "shrink" (smaller cards), "stack" (first cards plus a +N chip), "copies" (extra copies of the station).
  const CROWD = { capacity: 4, overflow: 'shrink', compact: 8, mini: 20, copies: 3, copyLabel: '{label} {n}', groupFamilies: true };
  const OVERFLOWS = ['shrink', 'stack', 'copies'];
  const PRIORITY = { alert: 0, working: 1, sleepy: 2, done: 3 };

  const count = (v, fallback) => (Number.isFinite(+v) && +v >= 1 ? Math.floor(+v) : fallback);

  function crowd(theme, id) {
    const c = { ...CROWD, ...theme.crowd, ...theme.stations?.[id]?.crowd };
    const capacity = count(c.capacity, CROWD.capacity);
    const compact = Math.max(capacity, count(c.compact, CROWD.compact));
    return {
      capacity,
      compact,
      mini: Math.max(compact, count(c.mini, CROWD.mini)),
      copies: count(c.copies, CROWD.copies),
      overflow: OVERFLOWS.includes(c.overflow) ? c.overflow : CROWD.overflow,
      copyLabel: typeof c.copyLabel === 'string' ? c.copyLabel : CROWD.copyLabel,
      groupFamilies: c.groupFamilies !== false,
    };
  }

  // Card size for a group of n workers: full cards up to capacity, then one-line, then name chips, then faces only.
  function size(c, n) {
    if (n <= c.capacity) return 'full';
    if (n <= c.compact) return 'compact';
    if (n <= c.mini) return 'mini';
    return 'dot';
  }

  // Workers grouped by family: a main agent with its subagents, or subagents of the same parent.
  // byId looks up any worker, so subagents whose parent stands elsewhere still group together.
  function families(workers, byId, group) {
    if (!group) return workers.map((m) => ({ parent: null, members: [m] }));
    const fams = new Map();
    for (const m of workers) {
      const key = m.parent && byId(m.parent) ? m.parent : m.id;
      if (!fams.has(key)) fams.set(key, { parent: byId(key) || m, members: [] });
      fams.get(key).members.push(m);
    }
    for (const f of fams.values()) f.members.sort((a, b) => (a.id === f.parent.id ? -1 : b.id === f.parent.id ? 1 : a.born - b.born));
    return [...fams.values()].sort((a, b) => a.parent.born - b.parent.born);
  }

  // Splits families over at most `max` copies of `capacity` workers; the last copy takes whatever is left.
  // A family that fits in one copy moves to the next copy whole, unless that would leave this one less than half full.
  function chunk(fams, capacity, max) {
    const out = [[]];
    let used = 0;
    for (const f of fams) {
      let rest = f.members;
      while (rest.length) {
        const room = capacity - used;
        const last = out.length >= max;
        const moveWhole = rest.length > room && rest.length <= capacity && used >= capacity / 2;
        if (!last && (room <= 0 || moveWhole)) { out.push([]); used = 0; continue; }
        const take = last ? rest.length : Math.min(room, rest.length);
        out[out.length - 1].push({ ...f, members: rest.slice(0, take) });
        used += take;
        rest = rest.slice(take);
      }
    }
    return out;
  }

  const total = (fams) => fams.reduce((n, f) => n + f.members.length, 0);

  // How to draw one station: a list of copies, each { label, size, families, hidden }.
  // hidden is the workers behind a +N chip (stack overflow); open shows them all instead.
  function arrange(theme, id, workers, byId, open = false) {
    const c = crowd(theme, id);
    const s = theme.stations?.[id] || {};
    const label = s.label || id;
    const fams = families(workers, byId, c.groupFamilies);
    const n = workers.length;
    if (c.overflow === 'copies' && n > c.capacity) {
      return chunk(fams, c.capacity, c.copies).map((part, i) => ({
        label: i ? c.copyLabel.replace('{label}', label).replace('{n}', i + 1) : label,
        size: size(c, total(part)),
        families: part,
        hidden: [],
      }));
    }
    if (c.overflow === 'stack' && n > c.capacity && !open) {
      // Keep the first capacity-1 slots, preferring workers that need the user, and stack the rest.
      const shown = new Set([...workers].sort((a, b) => (PRIORITY[a.state] ?? 9) - (PRIORITY[b.state] ?? 9)).slice(0, c.capacity - 1));
      return [{
        label,
        size: 'full',
        families: fams.map((f) => ({ ...f, members: f.members.filter((m) => shown.has(m)) })).filter((f) => f.members.length),
        hidden: workers.filter((m) => !shown.has(m)),
      }];
    }
    return [{ label, size: size(c, n), families: fams, hidden: [] }];
  }

  // ---------- sprites and motion ----------

  // The ways a theme's world can be drawn, the default first: "2d", "3d" or both. A theme that says nothing is 2D.
  const MODES = ['2d', '3d'];
  function modes(theme) {
    const list = (Array.isArray(theme.modes) ? theme.modes : []).filter((m, i, all) => MODES.includes(m) && all.indexOf(m) === i);
    return list.length ? list : ['2d'];
  }

  // How the scene draws workers. renderer: "sprites" (pixel folk) or "boxes" (emoji faces, the default).
  // motion: true makes sprites walk between stations; false (the default) makes them jump.
  // dwell: the least time in ms a worker stays at a station, so a fast run of tool calls doesn't make it flicker.
  // world: true when the theme has a `world` block, so the page draws rooms (client/world.js) instead of station boxes.
  function scene(theme) {
    return {
      world: theme.renderer === 'sprites' && !!theme.world && typeof theme.world === 'object',
      renderer: theme.renderer === 'sprites' ? 'sprites' : 'boxes',
      motion: theme.motion === true,
      dwell: Number.isFinite(+theme.dwell) && +theme.dwell >= 0 ? +theme.dwell : 500,
    };
  }

  // How a worker's role changes its look: sessions (main agents) and helpers (subagents) each have a `roles` entry.
  // size: drawn this many times a helper's size (world and websites). parts: extra sprite parts on top of the class.
  // glow: true for a faint glow in the project colour, or a #rrggbb colour. banner: the name always shows under it.
  // With no `roles` block everyone looks as their class alone.
  function role(theme, m) {
    const key = m.role === 'main' ? 'session' : 'helper';
    const r = theme.roles?.[key];
    const def = r && typeof r === 'object' ? r : {};
    const size = Number.isFinite(+def.size) && +def.size >= 0.5 && +def.size <= 3 ? +def.size : 1;
    const color = /^#[0-9a-f]{6}$/i;
    const glow = typeof def.glow === 'string' && color.test(def.glow) ? def.glow
      : def.glow === true ? [m.color, theme.colors?.accent, '#f0b030'].find((c) => color.test(c || '')) : null;
    return {
      key,
      size,
      parts: Array.isArray(def.parts) ? def.parts.filter((p) => typeof p === 'string') : [],
      glow,
      banner: def.banner === true,
    };
  }

  // One of a theme's list, the same one for the same worker, or the value itself when it is no list.
  function oneName(v, id) {
    if (!Array.isArray(v)) return typeof v === 'string' ? v : null;
    let h = 7;
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return typeof v[h % v.length] === 'string' ? v[h % v.length] : null;
  }

  // What a helper hands over when it is done: its class's own (`sprite.tools.handover`), or the theme's `handover.prop`.
  const handed = (theme, m) => oneName(cls(theme, m).sprite?.tools?.handover, m.id) || oneName(theme.handover?.prop, m.id);

  // Small differences between workers of the same class, from the theme's `variety` or the class's own `sprite.variety`: extra parts
  // by chance, colours for slots the class leaves open, and how tall and how broad someone is. The same worker always gets the same.
  // `taken` are the parts it wears already: nothing is added to a layer that has one.
  const NO_VARIETY = { parts: [], colors: {}, height: 1, build: 1 };
  function varietyOf(theme, m, own, taken) {
    if (own.variety === false || !(theme.variety || own.variety)) return NO_VARIETY;
    const v = { ...theme.variety, ...own.variety }, list = (x) => (Array.isArray(x) ? x : []);
    const pick = (from, salt) => from[Math.floor(chanceOf(m.id, salt) * from.length)];
    const between = (range, salt) => {
      const [low, high] = Array.isArray(range) && range.every(Number.isFinite) && range.length === 2 ? range : [1, 1];
      return Math.min(1.1, Math.max(0.9, low + (high - low) * chanceOf(m.id, salt)));
    };
    const layers = new Set(taken.map((p) => p.split('/')[0])), parts = [], colors = {};
    list(v.parts).forEach((group, i) => {
      const fits = list(group?.of).filter((p) => typeof p === 'string' && !layers.has(p.split('/')[0]));
      if (fits.length && chanceOf(m.id, `wears${i}`) < (group.chance ?? 1)) parts.push(pick(fits, `which${i}`));
    });
    for (const [slot, from] of Object.entries(v.colors && typeof v.colors === 'object' ? v.colors : {})) if (list(from).length) colors[slot] = pick(from, `colour ${slot}`);
    return { parts, colors, height: between(v.height, 'height'), build: between(v.build, 'build') };
  }
  // A number from 0 up to 1 that belongs to this worker. The last steps mix the bits, or one salt's numbers would follow another's.
  function chanceOf(id, salt) {
    let h = hashId(`${id}#${salt}`);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Parts, colours, hair styles and held prop for a worker's sprite. The prop is what the class uses for this activity
  // (`sprite.tools`), then what the activity asks for, then what the class always holds. Each may be a list to pick from.
  // The role's extra parts go on after the class's own, so they draw on top within their layer.
  // Hair styles and the base body come from the class, then the theme's `hair` and `body`, so a theme never shows another theme's cast.
  function sprite(theme, m) {
    const s = cls(theme, m).sprite || {};
    const own = Array.isArray(s.parts) ? s.parts : [];
    const extra = role(theme, m).parts.filter((p) => !own.includes(p)), body = [s.body, theme.body].find((p) => typeof p === 'string');
    const vary = varietyOf(theme, m, s, [...own, ...extra, ...(typeof s.body === 'string' ? [s.body] : [])]);
    return {
      parts: [...own, ...extra, ...vary.parts.filter((p) => !p.startsWith('body/'))],
      colors: { ...vary.colors, ...(s.colors && typeof s.colors === 'object' ? s.colors : {}) },
      height: vary.height,
      build: vary.build,
      hair: Array.isArray(s.hair) ? s.hair : Array.isArray(theme.hair) ? theme.hair : null,
      creatures: Array.isArray(s.creatures) ? s.creatures : Array.isArray(theme.creatures) ? theme.creatures : null,
      body: vary.parts.findLast((p) => p.startsWith('body/')) || body,
      prop: oneName(s.tools?.[m.activity], m.id) || oneName(activity(theme, m).prop, m.id) || oneName(s.prop, m.id),
      ...(s.shades && { shades: s.shades }), // a statue: everything about it in a few tones
      travel: s.travel || null, // its own outfit between rooms, in place of the theme's `world.travel.wear`
    };
  }

  // A change of clothes from the theme: `off` takes off whole layers ("head"), `on` puts parts on, `colors` recolours. `body` is another
  // body altogether, such as a bat's; the hair and the head of a creature do not go with it.
  function dressed(spec, wear) {
    if (!wear || typeof wear !== 'object') return spec;
    const list = (v) => (Array.isArray(v) ? v.filter((p) => typeof p === 'string') : []);
    const off = list(wear.off);
    return { ...spec, parts: [...spec.parts.filter((p) => !off.includes(p.split('/')[0])), ...list(wear.on)], colors: { ...spec.colors, ...wear.colors }, ...(wear.shades && { shades: wear.shades }), ...(typeof wear.body === 'string' && { body: wear.body, creatures: [] }), ...(off.includes('creature') && { creatures: [] }), ...(off.includes('hair') && { hair: [] }) };
  }

  // Which animation a sprite plays: walking wins, then the worker's state.
  const SPRITE_STATES = { working: 'work', sleepy: 'sleep', alert: 'alert', done: 'done' };
  function spriteState(m, walking) {
    return walking ? 'walk' : SPRITE_STATES[m.state] || 'idle';
  }

  // A plain sentence about what a worker is doing, from meta.json's `describe` templates.
  function describe(meta, m) {
    const key = ['alert', 'sleepy', 'done'].includes(m.state) ? m.state : m.activity;
    const tpl = meta?.describe?.[key];
    if (!tpl) return m.activity || m.tool || '';
    const dir = m.target?.dir && m.target.dir !== '.' ? `${m.target.dir.replace(/\/$/, '')}/` : '';
    const vals = { file: m.target?.file, dir, detail: m.detail, tool: m.tool };
    const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => vals[k] || '');
    // Optional parts: dropped when any value inside them is missing.
    const text = tpl.replace(/\[([^\]]*)\]/g, (_, part) => (/\{(\w+)\}/g.test(part) && [...part.matchAll(/\{(\w+)\}/g)].some(([, k]) => !vals[k]) ? '' : fill(part)));
    return fill(text) || m.activity || '';
  }

  // ---------- moods: how a bubble looks for someone at work, done, failed, stopped or waiting for you ----------

  // The theme's `moods` changes any of it. ms: how long `say` stays when there is nothing else to show.
  const MOODS = {
    busy: {},
    done: { icon: 'check', color: '#2f9e57', say: 'Done', ms: 45000 },
    failed: { icon: 'cross', color: '#c4501b', say: 'It went wrong', ms: 120000 },
    stopped: { icon: 'pause', color: '#77747f', say: 'Stopped', ms: 10000 },
    waiting: { icon: 'bang' },
  };
  const moodName = (m) => (m.state === 'alert' ? 'waiting' : m.state === 'working' ? 'busy' : Object.hasOwn(MOODS, m.turn?.result || '') ? m.turn.result : 'busy');

  // looks: the normal bubble's { bg, text, border } and the colour for needs-you, `alert`.
  function mood(theme, m, looks = {}) {
    const name = moodName(m), own = theme.moods?.[name], out = { ...MOODS[name] };
    if (name === 'waiting') out.color = looks.alert;
    for (const key of ['icon', 'color', 'say', 'bg', 'text', 'border']) if (typeof own?.[key] === 'string') out[key] = own[key];
    if (Number.isFinite(own?.ms) && own.ms >= 0) out.ms = own.ms;
    return { ...out, bg: out.bg || looks.bg, text: out.text || looks.text, border: out.border || out.color || looks.border };
  }

  // The words for how the last turn ended, for as long as they count, or null.
  function ending(theme, m, now = Date.now()) {
    if (!m.turn || (m.state !== 'sleepy' && m.state !== 'done')) return null;
    const { say, ms } = mood(theme, m);
    return say && (m.state === 'done' || now - m.turn.at < ms) ? say : null;
  }

  // How hard someone who waits for you tries to be seen: the last of the theme's `moods.waiting.urgent` steps it has reached, or null.
  // Each step: { after (seconds), hop (how high, in tiles), haste (how much faster it waves), pulse (its bubble glows), effect, every }.
  const URGENT = [{ after: 30, hop: 0.2, haste: 1.3 }, { after: 120, hop: 0.4, haste: 1.7, pulse: true }];
  function urgency(theme, m, now = Date.now()) {
    if (m.state !== 'alert' || !m.asked) return null;
    const own = theme.moods?.waiting?.urgent, steps = (Array.isArray(own) ? own : URGENT).filter((s) => s && Number.isFinite(s.after));
    return steps.reduce((best, s) => (now - m.asked >= s.after * 1000 && (!best || s.after >= best.after) ? s : best), null);
  }
  const between = (v, or, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
  const haste = (step) => between(step?.haste, 1, 0.2, 4);
  // How high it is now, in tiles: two quick hops, then a rest. Everyone has a beat of their own.
  function hop(step, id, now) {
    const high = between(step?.hop, 0, 0, 3);
    if (!high || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 0;
    const t = ((now / 1000) * haste(step) + (globalThis.FolkSprite?.hash(id) || 0) % 7) % 2.2;
    return t < 0.9 ? high * Math.abs(Math.sin((t / 0.9) * 2 * Math.PI)) : 0;
  }

  // How tired someone is whose context fills up: the last of the theme's `life.tired` steps it has reached, or null.
  // m.context is { used, limit, share }, where a share of 1 is the moment it compacts by itself.
  function tiredness(theme, m) {
    const steps = theme.life?.tired, share = m.context?.share;
    if (!Array.isArray(steps) || !Number.isFinite(share)) return null;
    return steps.reduce((best, s) => (Number.isFinite(s?.at) && share >= s.at && (!best || s.at >= best.at) ? s : best), null);
  }

  // The fonts a theme can pick by name, all from the reader's own computer.
  const FONTS = {
    sans: 'system-ui, sans-serif',
    rounded: 'ui-rounded, "Arial Rounded MT Bold", Nunito, Quicksand, system-ui, sans-serif',
    serif: 'ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
    narrow: '"Bahnschrift SemiCondensed", Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif',
    mono: 'ui-monospace, "Cascadia Code", Menlo, Consolas, monospace',
  };
  // Puts a theme's colours, fonts and corners on an element, for the styles of the page and the popup. `before` is the theme it had.
  function paint(el, theme, before = {}) {
    for (const k of Object.keys(before.colors || {})) el.style.removeProperty(`--${k}`);
    for (const [k, v] of Object.entries(theme.colors || {})) el.style.setProperty(`--${k}`, v);
    const ui = theme.ui || {}, set = (name, v) => (v ? el.style.setProperty(name, v) : el.style.removeProperty(name));
    set('--font', Object.hasOwn(FONTS, ui.font) && FONTS[ui.font]);
    set('--headings', Object.hasOwn(FONTS, ui.headings) && FONTS[ui.headings]);
    const gradient = Array.isArray(theme.swap?.gradient) ? theme.swap.gradient : []; // of the curtain when this theme comes in
    for (const i of [0, 1, 2]) set(`--swap-${i + 1}`, /^#[0-9a-f]{3,8}$/i.test(gradient[i] || '') && gradient[i]);
    set('--round', Number.isFinite(ui.corners) && `${Math.min(16, Math.max(0, ui.corners))}px`);
  }

  // The mark in front of the words: one of these drawn on a disc in the mood's colour, or the theme's own short text or emoji.
  const MARKS = {
    check: [[-3.2, 0.2, -0.8, 2.6, 3.4, -2.6]], cross: [[-2.6, -2.6, 2.6, 2.6], [2.6, -2.6, -2.6, 2.6]],
    pause: [[-1.8, -2.8, -1.8, 2.8], [1.8, -2.8, 1.8, 2.8]], bang: [[0, -3.6, 0, 0.8], [0, 3.4, 0, 3.5]],
  };
  const MARK = 14; // its size in pixels
  function drawMark(ctx, { icon, color, text }, x, y) {
    ctx.save();
    ctx.fillStyle = color || text;
    if (!Object.hasOwn(MARKS, icon)) {
      ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(icon, x, y);
    } else {
      ctx.beginPath(); ctx.arc(x, y, MARK / 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = ctx.lineJoin = 'round';
      for (const [x0, y0, ...rest] of MARKS[icon]) { ctx.beginPath(); ctx.moveTo(x + x0, y + y0); for (let i = 0; i < rest.length; i += 2) ctx.lineTo(x + rest[i], y + rest[i + 1]); ctx.stroke(); }
    }
    ctx.restore();
  }

  globalThis.FolkLook = { mood, ending, tiredness, urgency, haste, hop, paint, drawMark, MARK, describe, face, doing, station, title, cls, activity, kindIcon, stationInfo, crowd, arrange, scene, modes, sprite, handed, dressed, spriteState, role };
})();
