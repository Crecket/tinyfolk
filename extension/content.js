// Draws the mates strip in the corner of every page, inside a shadow root so site CSS can't touch it.
(() => {
  if (window.top !== window) return;

  const FACE = { working: '🔨', sleepy: '💤', alert: '❗', done: '👋' };
  const mates = new Map();
  const seen = new Set();
  const site = location.hostname;
  let settings = { enabled: true, hiddenSites: [] };
  let connected = false;

  const host = document.createElement('div');
  host.style.cssText = 'all: initial; position: fixed; right: 12px; bottom: 12px; z-index: 2147483647; pointer-events: none;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    .wrap { font: 12px system-ui, sans-serif; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .mate { background: rgba(27,27,31,.88); color: #eee; border-radius: 12px; padding: 3px 9px 3px 6px; border-left: 4px solid; white-space: nowrap; box-shadow: 0 1px 4px rgba(0,0,0,.3); }
    .kid { margin-right: 14px; font-size: 11px; }
    .alert { outline: 2px solid #f5a623; }
    .done { opacity: .45; }
    .tool { color: #999; }
    .new { animation: pop .35s; }
    @keyframes pop { from { transform: scale(0); } to { transform: scale(1); } }
  </style><div class="wrap"></div>`;
  const wrap = root.querySelector('.wrap');

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function chip(m, kid) {
    const fresh = !seen.has(m.id); seen.add(m.id);
    const tool = m.tool ? ` <span class="tool">${esc(m.tool)}</span>` : '';
    return `<div class="mate ${m.state}${kid ? ' kid' : ''}${fresh ? ' new' : ''}" style="border-color:hsl(${m.hue} 60% 55%)">${FACE[m.state] || '•'} ${esc(m.name)}${tool}</div>`;
  }

  function render() {
    const visible = settings.enabled && !settings.hiddenSites.includes(site) && connected && mates.size > 0;
    if (!visible) { host.remove(); return; }
    if (!host.isConnected) document.documentElement.appendChild(host);
    const all = [...mates.values()].sort((a, b) => a.born - b.born);
    const roots = all.filter((m) => !m.parent || !mates.has(m.parent));
    wrap.innerHTML = roots.map((r) => chip(r, false) + all.filter((k) => k.parent === r.id).map((k) => chip(k, true)).join('')).join('');
  }

  function listen() {
    let port;
    try { port = chrome.runtime.connect({ name: 'mates' }); } catch { return; } // extension reloaded: this old script is orphaned
    port.onMessage.addListener((msg) => {
      if (msg.type === 'snapshot') { connected = msg.connected; mates.clear(); msg.mates.forEach((m) => mates.set(m.id, m)); }
      if (msg.type === 'mate') { connected = true; mates.set(msg.mate.id, msg.mate); }
      if (msg.type === 'remove') mates.delete(msg.id);
      render();
    });
    // The background may be put to sleep; reconnecting wakes it up again.
    port.onDisconnect.addListener(() => setTimeout(listen, 1000));
  }

  chrome.storage.local.get({ enabled: true, hiddenSites: [] }, (s) => { settings = s; render(); listen(); });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enabled) settings.enabled = changes.enabled.newValue;
    if (changes.hiddenSites) settings.hiddenSites = changes.hiddenSites.newValue || [];
    render();
  });
})();
