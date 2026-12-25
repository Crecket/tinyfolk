// Shows the folk on the sites you picked: walking on the page (walk.js) or as a list in a corner, both inside a
// shadow root so site CSS can't touch them.
(() => {
  if (window.top !== window) return;

  const L = globalThis.FolkLook;
  let theme = {}, meta = {};
  const folk = new Map();
  const seen = new Set();
  const site = location.hostname;
  // Sites are opt in: nothing shows unless this host is in `sites`.
  const DEFAULTS = { enabled: true, sites: [], corner: 'br', size: 'm', mode: 'walk', area: 'full', jumping: true, when: 'always' };
  const SIZES = { s: 11, m: 12, l: 14 };
  let settings = { ...DEFAULTS };
  let connected = false;
  let walk = null;
  let later = null;
  let art = 'none'; // 'none', 'loading', 'ready' or 'failed'

  // The sprite art comes from the server through the background, which may fetch it; content scripts on https pages may not.
  function loadArt() {
    if (art !== 'none') return;
    art = 'loading';
    const done = (ok) => { art = ok ? 'ready' : 'failed'; render(); };
    try {
      chrome.runtime.sendMessage({ type: 'art' }, (files) => {
        if (chrome.runtime.lastError || !files) { done(false); return; }
        const get = (p) => (files[p] ? Promise.resolve(files[p]) : Promise.reject(new Error('missing ' + p)));
        globalThis.FolkSprite.load('', get).then(() => done(globalThis.FolkSprite.partsIn('body').length > 0), () => done(false));
      });
    } catch { done(false); }
  }

  const host = document.createElement('div');
  function place() {
    const [v, h] = settings.corner;
    host.style.cssText = `all: initial; position: fixed; ${v === 't' ? 'top' : 'bottom'}: 12px; ${h === 'l' ? 'left' : 'right'}: 12px; z-index: 2147483647; pointer-events: none; --card: initial; --text: initial; --muted: initial;`; // the site may use the same names
    for (const [k, v] of Object.entries(theme.colors || {})) if (!/url|;/i.test(v)) host.style.setProperty(`--${k}`, v);
    wrap.style.alignItems = h === 'l' ? 'flex-start' : 'flex-end';
    wrap.style.fontSize = `${SIZES[settings.size] || SIZES.m}px`;
  }
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    .wrap { -webkit-user-modify: read-only; user-select: none; font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .person { background: var(--card, #1b1b1f); color: var(--text, #eee); opacity: .93; border-radius: 12px; padding: 3px 9px 3px 6px; border-left: 4px solid; white-space: nowrap; box-shadow: 0 1px 4px rgba(0,0,0,.3); }
    .kid { margin: 0 14px; font-size: .9em; }
    .alert { outline: 2px solid #f5a623; }
    .person.done { opacity: .45; }
    .tool { color: var(--muted, #999); }
    .new { animation: pop .35s; }
    @keyframes pop { from { transform: scale(0); } to { transform: scale(1); } }
    .hurry { animation: hurry 2s infinite; }
    @keyframes hurry { 0%, 24%, 100% { transform: none; } 6%, 18% { transform: translateY(-5px); } 12% { transform: none; } }
    @media (prefers-reduced-motion: reduce) { .person { animation: none; } }
    @media print { :host { display: none !important; } }
  </style><div class="wrap" inert></div>`; // inert: a site could otherwise find these words with window.find(), also in here
  const wrap = root.querySelector('.wrap');

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function chip(m, kid) {
    const fresh = !seen.has(m.id); seen.add(m.id);
    const hurry = Number.isFinite(L.urgency(theme, m)?.hop) ? ' hurry' : '';
    const ending = L.ending(theme, m), color = ending && L.mood(theme, m).color;
    const doing = ` <span class="tool"${/^#[0-9a-f]{3,8}$/i.test(color || '') ? ` style="border-bottom:2px solid ${color}"` : ''}>${esc(ending || L.doing(theme, m))}</span>`;
    return `<div class="person ${esc(m.state)}${kid ? ' kid' : ''}${fresh ? ' new' : hurry}" style="border-color:hsl(${Number(m.hue) || 0} 60% 55%)" title="${esc(L.title(theme, m))}">${esc(L.face(theme, m))} ${esc(m.name)}${doing}</div>`;
  }

  function render() {
    const visible = wanted() && connected && folk.size > 0;
    const walking = visible && settings.mode !== 'corner';
    if (walking) loadArt();
    // Walking needs the art; until it is there, or if the server has none, the strip shows instead.
    if (walking && art === 'ready') {
      host.remove();
      walk ||= globalThis.FolkWalk.create();
      walk.update(theme, meta, folk, settings);
      return;
    }
    if (walk) { walk.destroy(); walk = null; }
    if (!visible || (walking && art === 'loading')) { host.remove(); return; }
    place();
    if (!host.isConnected) document.documentElement.appendChild(host);
    const all = [...folk.values()].filter((m) => settings.when !== 'needed' || m.state === 'alert').sort((a, b) => a.born - b.born);
    const roots = all.filter((m) => !all.some((p) => p.id === m.parent));
    wrap.innerHTML = roots.map((r) => chip(r, false) + all.filter((k) => k.parent === r.id).map((k) => chip(k, true)).join('')).join('');
    clearTimeout(later);
    if (all.some((m) => m.state === 'alert' || L.ending(theme, m))) later = setTimeout(render, 5000); // those words change after a while
  }

  // Only a page that shows folk gets them.
  let port = null;
  const wanted = () => settings.enabled && settings.sites.includes(site);
  function clear() { connected = false; folk.clear(); render(); }

  function hangUp() {
    const old = port;
    port = null;
    try { old?.disconnect(); } catch {}
  }

  function listen() {
    if (port || !wanted()) return;
    let p;
    try { p = chrome.runtime.connect({ name: 'folk' }); } catch { clear(); return; } // extension reloaded: this old script is orphaned
    port = p;
    p.onMessage.addListener((msg) => {
      if (p !== port) return;
      if (msg.type === 'snapshot') {
        theme = msg.theme || {};
        meta = msg.meta || {};
        if (art === 'failed' && msg.connected) art = 'none'; // the server is back: try the art again
        connected = msg.connected; folk.clear(); msg.folk.forEach((m) => folk.set(m.id, m)); }
      if (msg.type === 'person') { connected = true; folk.set(msg.person.id, msg.person); }
      if (msg.type === 'remove') folk.delete(msg.id);
      render();
    });
    // The background may be put to sleep; reconnecting wakes it up again.
    p.onDisconnect.addListener(() => {
      void chrome.runtime?.lastError; // read, so Chrome does not log it
      if (p !== port) return;
      port = null;
      setTimeout(listen, 1000);
    });
  }

  // The browser closes the port while a page waits behind the Back button.
  addEventListener('pageshow', (e) => { if (e.persisted) { hangUp(); listen(); } });

  chrome.storage.local.get(DEFAULTS, (s) => { settings = s; render(); listen(); });
  chrome.storage.onChanged.addListener((changes) => {
    for (const k of Object.keys(DEFAULTS)) if (changes[k]) settings[k] = changes[k].newValue ?? DEFAULTS[k];
    if (wanted()) listen(); else if (port) { hangUp(); clear(); }
    render();
  });
})();
