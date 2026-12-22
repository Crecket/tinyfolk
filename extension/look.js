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
    if (m.state === 'alert') return `needs you${m.tool ? ` · ${m.tool}` : ''}`;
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

  // How the scene draws workers. renderer: "sprites" (pixel mates) or "boxes" (emoji faces, the default).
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
  function oneOf(v, id) {
    if (!Array.isArray(v)) return typeof v === 'string' ? v : null;
    let h = 7;
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return typeof v[h % v.length] === 'string' ? v[h % v.length] : null;
  }

  // What a helper hands over when it is done: its class's own (`sprite.tools.handover`), or the theme's `handover.prop`.
  const handed = (theme, m) => oneOf(cls(theme, m).sprite?.tools?.handover, m.id) || oneOf(theme.handover?.prop, m.id);

  // Parts, colours, hair styles and held prop for a worker's sprite. The prop is what the class uses for this activity
  // (`sprite.tools`), then what the activity asks for, then what the class always holds. Each may be a list to pick from.
  // The role's extra parts go on after the class's own, so they draw on top within their layer.
  // Hair styles and the base body come from the class, then the theme's `hair` and `body`, so a theme never shows another theme's cast.
  function sprite(theme, m) {
    const s = cls(theme, m).sprite || {};
    const own = Array.isArray(s.parts) ? s.parts : [];
    const extra = role(theme, m).parts.filter((p) => !own.includes(p));
    return {
      parts: [...own, ...extra],
      colors: s.colors && typeof s.colors === 'object' ? s.colors : {},
      hair: Array.isArray(s.hair) ? s.hair : Array.isArray(theme.hair) ? theme.hair : null,
      body: typeof s.body === 'string' ? s.body : typeof theme.body === 'string' ? theme.body : undefined,
      prop: oneOf(s.tools?.[m.activity], m.id) || oneOf(activity(theme, m).prop, m.id) || oneOf(s.prop, m.id),
      travel: s.travel || null, // its own outfit between rooms, in place of the theme's `world.travel.wear`
    };
  }

  // A change of clothes from the theme: `off` takes off whole layers ("head"), `on` puts parts on, `colors` recolours.
  function dressed(spec, wear) {
    if (!wear || typeof wear !== 'object') return spec;
    const list = (v) => (Array.isArray(v) ? v.filter((p) => typeof p === 'string') : []);
    const off = list(wear.off);
    return { ...spec, parts: [...spec.parts.filter((p) => !off.includes(p.split('/')[0])), ...list(wear.on)], colors: { ...spec.colors, ...wear.colors } };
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

  globalThis.MatesLook = { describe, face, doing, station, title, cls, activity, kindIcon, stationInfo, crowd, arrange, scene, modes, sprite, handed, dressed, spriteState, role };
})();
