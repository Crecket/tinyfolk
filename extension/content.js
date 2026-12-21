// Draws the mates strip in the corner of every page, inside a shadow root so site CSS can't touch it.
(() => {
  if (window.top !== window) return;

  const L = globalThis.MatesLook;
  let theme = {};
  const mates = new Map();
  const seen = new Set();
  const site = location.hostname;
  // Sites are opt in: nothing shows unless this host is in `sites`.
  const DEFAULTS = { enabled: true, sites: [], corner: 'br', size: 'm' };
  const SIZES = { s: 11, m: 12, l: 14 };
  let settings = { ...DEFAULTS };
  let connected = false;

  const host = document.createElement('div');
  function place() {
    const [v, h] = settings.corner;
    host.style.cssText = `all: initial; position: fixed; ${v === 't' ? 'top' : 'bottom'}: 12px; ${h === 'l' ? 'left' : 'right'}: 12px; z-index: 2147483647; pointer-events: none;`;
    wrap.style.alignItems = h === 'l' ? 'flex-start' : 'flex-end';
    wrap.style.fontSize = `${SIZES[settings.size] || SIZES.m}px`;
  }
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    .wrap { font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .mate { background: var(--card, #1b1b1f); color: var(--text, #eee); opacity: .93; border-radius: 12px; padding: 3px 9px 3px 6px; border-left: 4px solid; white-space: nowrap; box-shadow: 0 1px 4px rgba(0,0,0,.3); }
    .kid { margin: 0 14px; font-size: .9em; }
    .alert { outline: 2px solid #f5a623; }
    .mate.done { opacity: .45; }
    .tool { color: var(--muted, #999); }
    .new { animation: pop .35s; }
    @keyframes pop { from { transform: scale(0); } to { transform: scale(1); } }
  </style><div class="wrap"></div>`;
  const wrap = root.querySelector('.wrap');

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function chip(m, kid) {
    const fresh = !seen.has(m.id); seen.add(m.id);
    const doing = ` <span class="tool">${esc(L.doing(theme, m))}</span>`;
    return `<div class="mate ${m.state}${kid ? ' kid' : ''}${fresh ? ' new' : ''}" style="border-color:hsl(${m.hue} 60% 55%)" title="${esc(L.title(theme, m))}">${L.face(theme, m)} ${esc(m.name)}${doing}</div>`;
  }

  function render() {
    const visible = settings.enabled && settings.sites.includes(site) && connected && mates.size > 0;
    if (!visible) { host.remove(); return; }
    place();
    if (!host.isConnected) document.documentElement.appendChild(host);
    const all = [...mates.values()].sort((a, b) => a.born - b.born);
    const roots = all.filter((m) => !m.parent || !mates.has(m.parent));
    wrap.innerHTML = roots.map((r) => chip(r, false) + all.filter((k) => k.parent === r.id).map((k) => chip(k, true)).join('')).join('');
  }

  function listen() {
    let port;
    try { port = chrome.runtime.connect({ name: 'mates' }); } catch { return; } // extension reloaded: this old script is orphaned
    port.onMessage.addListener((msg) => {
      if (msg.type === 'snapshot') {
        theme = msg.theme || {};
        for (const [k, v] of Object.entries(theme.colors || {})) host.style.setProperty(`--${k}`, v);
        connected = msg.connected; mates.clear(); msg.mates.forEach((m) => mates.set(m.id, m)); }
      if (msg.type === 'mate') { connected = true; mates.set(msg.mate.id, msg.mate); }
      if (msg.type === 'remove') mates.delete(msg.id);
      render();
    });
    // The background may be put to sleep; reconnecting wakes it up again.
    port.onDisconnect.addListener(() => setTimeout(listen, 1000));
  }

  chrome.storage.local.get(DEFAULTS, (s) => { settings = s; render(); listen(); });
  chrome.storage.onChanged.addListener((changes) => {
    for (const k of Object.keys(DEFAULTS)) if (changes[k]) settings[k] = changes[k].newValue ?? DEFAULTS[k];
    render();
  });
})();
