// Turns a worker's metadata plus the current theme into what to show. Shared by the page and the extension.
// Every lookup falls back, so a theme can leave out anything it doesn't care about.
(() => {
  const BASE = { working: '🔨', sleepy: '💤', alert: '❗', done: '👋' };

  // Class (knight, ranger, …): main agents use "main", subagents their agent type, then "default".
  function cls(theme, m) {
    const c = theme.classes || {};
    return (m.role === 'main' ? c.main : c[m.type]) || c.default || {};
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
    // A theme can set showTool to add the raw tool name, as the Debug theme does.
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

  // A class title may use {type}, which becomes the subagent type (the Debug theme shows types as they are).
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

  // Parts, colours and held prop for a worker's sprite. The prop comes from the activity first, then the class.
  function sprite(theme, m) {
    const s = cls(theme, m).sprite || {};
    return {
      parts: Array.isArray(s.parts) ? s.parts : [],
      colors: s.colors && typeof s.colors === 'object' ? s.colors : {},
      prop: activity(theme, m).prop || s.prop || null,
    };
  }

  // Which animation a sprite plays: walking wins, then the worker's state.
  const SPRITE_STATES = { working: 'work', sleepy: 'sleep', alert: 'alert', done: 'done' };
  function spriteState(m, walking) {
    return walking ? 'walk' : SPRITE_STATES[m.state] || 'idle';
  }

  // The session a worker belongs to (a subagent's is its parent's) and the shell command that resumes it, or null
  // when the id does not look like a Claude Code session id. No link opens an existing Code session in the desktop
  // app, and `claude --desktop` does not run inside WSL, so a command to copy is what the page can offer.
  const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  function session(m, byId) {
    const main = m.parent ? byId(m.parent) || { id: m.parent } : m;
    if (!/^[\w-]+$/.test(main.id || '')) return null;
    const resume = `claude --resume ${main.id}`;
    return {
      id: main.id,
      title: main.title || null,
      host: main.host || null,
      cwd: main.cwd || null,
      viaParent: main !== m,
      command: main.cwd ? `cd ${quote(main.cwd)} && ${resume}` : resume,
    };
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

  globalThis.MatesLook = { describe, face, doing, station, title, cls, activity, kindIcon, stationInfo, crowd, arrange, scene, sprite, spriteState, session };
})();
