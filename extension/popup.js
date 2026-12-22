const $ = (id) => document.getElementById(id);
const L = globalThis.MatesLook;
const SERVER = 'http://127.0.0.1:4747';
const PAGE = 'http://localhost:4747';
// Sites are opt in: mates only show on hosts listed in `sites`.
const DEFAULTS = { enabled: true, sites: [], corner: 'br', size: 'm', mode: 'walk' };
const MAX_LISTED = 6;

let site = '';
let settings = { ...DEFAULTS };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const save = (patch) => { Object.assign(settings, patch); chrome.storage.local.set(patch); render(); };

function applyColors(theme) {
  for (const [k, v] of Object.entries(theme?.colors || {})) document.documentElement.style.setProperty(`--${k}`, v);
}

function showMates(s) {
  const mates = s?.mates || [];
  const theme = s?.theme || {};
  applyColors(theme);
  $('dot').className = s?.connected ? 'dot on' : 'dot';
  $('status').textContent = s?.connected ? `${mates.length} mate${mates.length === 1 ? '' : 's'}` : 'Offline';
  $('noServer').hidden = !!s?.connected;
  $('noMates').hidden = !s?.connected || mates.length > 0;
  // Workers that need you first, then the newest.
  const order = (m) => (m.state === 'alert' ? 0 : m.state === 'done' ? 2 : 1);
  const shown = [...mates].sort((a, b) => order(a) - order(b) || b.born - a.born).slice(0, MAX_LISTED);
  $('mates').innerHTML = shown.map((m) => `<li class="${m.state}" style="border-color:${m.color || `hsl(${m.hue} 60% 55%)`}" title="${esc(L.title(theme, m))}">
      <span>${esc(L.face(theme, m))}</span><span class="who">${esc(m.name)}</span><span class="what">${esc(L.doing(theme, m))}</span></li>`).join('')
    + (mates.length > MAX_LISTED ? `<li class="empty">and ${mates.length - MAX_LISTED} more</li>` : '');
}

function render() {
  const on = !!site && settings.sites.includes(site);
  $('siteOn').checked = on;
  $('siteOn').disabled = !site;
  $('siteSub').textContent = !site ? 'Mates cannot show on this page' : on ? (settings.enabled ? 'Mates are shown here' : 'Paused on all sites') : 'Mates are off here';
  $('enabled').checked = settings.enabled;
  for (const b of $('size').children) b.classList.toggle('on', b.dataset.v === settings.size);
  for (const b of $('mode').children) b.classList.toggle('on', b.dataset.v === settings.mode);
  $('cornerRow').hidden = settings.mode !== 'corner';
  for (const b of $('corner').children) b.classList.toggle('on', b.dataset.v === settings.corner);
  $('sitesBox').hidden = settings.sites.length === 0;
  $('sites').innerHTML = settings.sites.map((h) => `<li>${esc(h)}<button data-host="${esc(h)}" title="Remove">&times;</button></li>`).join('');
}

$('siteOn').onchange = () => {
  const rest = settings.sites.filter((h) => h !== site);
  save({ sites: $('siteOn').checked ? [...rest, site] : rest });
};
$('enabled').onchange = () => save({ enabled: $('enabled').checked });
$('size').onclick = (e) => e.target.dataset.v && save({ size: e.target.dataset.v });
$('mode').onclick = (e) => e.target.dataset.v && save({ mode: e.target.dataset.v });
$('corner').onclick = (e) => e.target.dataset.v && save({ corner: e.target.dataset.v });
$('sites').onclick = (e) => e.target.dataset.host && save({ sites: settings.sites.filter((h) => h !== e.target.dataset.host) });
$('open').onclick = () => chrome.tabs.create({ url: PAGE });

chrome.tabs.query({ active: true, currentWindow: true }, async ([tab]) => {
  try {
    const url = new URL(tab.url);
    if (url.protocol === 'http:' || url.protocol === 'https:') site = url.hostname;
  } catch {}
  $('host').textContent = site || 'this page';
  settings = await chrome.storage.local.get(DEFAULTS);
  render();
});

chrome.runtime.sendMessage({ type: 'status' }, showMates);

chrome.commands?.getAll?.((cmds) => {
  const key = cmds.find((c) => c.name === 'toggle-site')?.shortcut;
  if (key) $('shortcut').innerHTML = `<kbd>${esc(key)}</kbd> toggles this site`;
});

// Themes live on the server, so every page and browser shows the same one.
fetch(`${SERVER}/themes`).then((r) => r.json()).then(({ current, themes }) => {
  const sel = $('theme');
  for (const t of themes) sel.add(new Option(t.name, t.id));
  sel.value = current;
  sel.disabled = false;
  sel.onchange = () => fetch(`${SERVER}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sel.value }) })
    .then(() => chrome.runtime.sendMessage({ type: 'status' }, showMates));
}).catch(() => {});
