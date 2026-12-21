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

  globalThis.MatesLook = { face, doing, station, title, cls, activity, kindIcon, stationInfo };
})();
