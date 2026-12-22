const $ = (id) => document.getElementById(id);
const L = globalThis.MatesLook;
const SERVER = 'http://127.0.0.1:4747';
const PAGE = 'http://localhost:4747';
// Sites are opt in: mates only show on hosts listed in `sites`.
const DEFAULTS = { enabled: true, sites: [], corner: 'br', size: 'm', mode: 'walk', area: 'full', jumping: true, when: 'always' };
const CHOICES = ['when', 'area', 'corner', 'size'];
// One choice for the user, two settings underneath.
const BEHAVIOURS = { jump: { mode: 'walk', jumping: true }, walk: { mode: 'walk', jumping: false }, list: { mode: 'corner' } };
const MAX_LISTED = 6;
const REFRESH_MS = 2000;

let site = '';
let shortcut = '';
let settings = { ...DEFAULTS };
let painted = {};
let themesLoaded = false;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const save = (patch) => { Object.assign(settings, patch); chrome.storage.local.set(patch); render(); };

// The list is redrawn every few seconds, so the page is only touched when something changed.
const drawn = new Map();
function setHtml(el, html) {
  if (drawn.get(el) === html) return false;
  drawn.set(el, html);
  el.innerHTML = html;
  return true;
}
function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

// ---------- who is working ----------

const RANK = { alert: 0, working: 1, sleepy: 2, done: 3 };
const byUrgency = (a, b) => (RANK[a.state] ?? 1) - (RANK[b.state] ?? 1) || (b.born || 0) - (a.born || 0);

// Sessions with their helpers right under them; a session whose helper waits for the user counts as waiting.
function families(mates) {
  const ids = new Set(mates.map((m) => m.id));
  const heads = mates.filter((m) => !m.parent || !ids.has(m.parent));
  const list = heads.map((head) => [head, ...mates.filter((m) => m !== head && m.parent === head.id).sort(byUrgency)]);
  const waits = (family) => (family.some((m) => m.state === 'alert') ? 0 : 1);
  return list.sort((a, b) => waits(a) - waits(b) || byUrgency(a[0], b[0]));
}

// At most MAX_LISTED rows. Whoever waits for the user, and their session, gets a row first.
function rows(mates) {
  const ordered = families(mates).flat();
  const waiting = ordered.filter((m) => m.state === 'alert');
  const first = new Set([...waiting.map((m) => m.parent), ...waiting.map((m) => m.id)]);
  const kept = new Set([...ordered.filter((m) => first.has(m.id)), ...ordered.filter((m) => !first.has(m.id))].slice(0, MAX_LISTED));
  return ordered.filter((m) => kept.has(m));
}

const colorOf = (m) => (/^#[0-9a-f]{3,8}$/i.test(m.color || '') ? m.color : 'var(--muted)');

function row(theme, m) {
  const what = L.ending(theme, m) || L.doing(theme, m);
  return `<li class="${m.parent ? 'helper ' : ''}${esc(m.state)}" title="${esc([L.title(theme, m), m.title, what].filter(Boolean).join(' · '))}">`
    + `<span class="stripe" style="background:${colorOf(m)}"></span><span class="face" aria-hidden="true">${esc(L.face(theme, m))}</span>`
    + `<span class="who">${esc(m.name)}</span><span class="what">${esc(what)}</span></li>`;
}

function paint(theme) {
  if (!theme?.colors && !theme?.ui) return; // the server has not sent a theme: keep what is there
  if (JSON.stringify([theme.colors, theme.ui]) === JSON.stringify([painted.colors, painted.ui])) return;
  L.paint(document.documentElement, theme, painted);
  painted = theme;
}

function showStatus(status) {
  const connected = !!status?.connected;
  const mates = connected ? status.mates || [] : [];
  const theme = status?.theme || {};
  paint(theme);

  const helpers = mates.filter((m) => m.parent).length;
  const counts = [plural(mates.length - helpers, 'session'), helpers && plural(helpers, 'helper')].filter(Boolean).join(', ');
  setText($('status'), connected ? counts : 'Offline');
  $('status').title = connected ? counts : '';
  $('status').className = connected ? '' : 'off';

  const waiting = mates.filter((m) => m.state === 'alert').length;
  $('needs-you').hidden = !waiting;
  setText($('needs-you'), `${waiting} need${waiting === 1 ? 's' : ''} you`);

  const shown = rows(mates);
  const rest = mates.length - shown.length;
  setHtml($('mates'), shown.map((m) => row(theme, m)).join('') + (rest ? `<li class="more">and ${rest} more</li>` : ''));
  $('noServer').hidden = connected;
  $('noMates').hidden = !connected || mates.length > 0;

  if (connected && !themesLoaded) loadThemes();
  if (themesLoaded && theme.id && document.activeElement !== $('theme')) $('theme').value = theme.id;
}

const refresh = () => chrome.runtime.sendMessage({ type: 'status' }, (status) => { void chrome.runtime.lastError; showStatus(status); });

// ---------- settings ----------

function siteLine() {
  if (!site) return 'Cannot show on this page';
  if (!settings.sites.includes(site)) return 'Off here';
  if (!settings.enabled) return 'Paused everywhere';
  return settings.when === 'needed' ? 'Shown here when someone needs you' : 'Shown here';
}

function render() {
  $('siteOn').checked = !!site && settings.sites.includes(site);
  $('siteOn').disabled = !site;
  setHtml($('siteSub'), esc(siteLine()) + (site && shortcut ? ` · <kbd>${esc(shortcut)}</kbd>` : ''));
  for (const name of CHOICES) for (const input of document.getElementsByName(name)) input.checked = input.value === settings[name];
  const list = settings.mode === 'corner';
  $('behaviour').value = list ? 'list' : settings.jumping ? 'jump' : 'walk';
  $('areaRow').hidden = list;
  $('cornerRow').hidden = !list;
  $('paused').checked = !settings.enabled;
  $('sitesBox').hidden = settings.sites.length === 0;
  setText($('siteCount'), String(settings.sites.length));
  setHtml($('sites'), settings.sites.map((h) => `<li><span title="${esc(h)}">${esc(h)}</span><button type="button" class="icon" data-host="${esc(h)}" title="Remove" aria-label="Remove ${esc(h)}">&times;</button></li>`).join(''));
}

$('siteOn').onchange = () => {
  const rest = settings.sites.filter((h) => h !== site);
  save({ sites: $('siteOn').checked ? [...rest, site] : rest });
};
$('paused').onchange = () => save({ enabled: !$('paused').checked });
$('behaviour').onchange = () => save(BEHAVIOURS[$('behaviour').value]);
for (const name of CHOICES) for (const input of document.getElementsByName(name)) input.onchange = () => save({ [name]: input.value });
$('sites').onclick = (e) => {
  const button = e.target.closest('button[data-host]');
  if (!button) return;
  save({ sites: settings.sites.filter((h) => h !== button.dataset.host) });
  // The button is gone, so the keyboard moves on to the next one.
  ($('sites').querySelector('button') || $('siteOn')).focus();
};
$('open').onclick = $('needs-you').onclick = () => chrome.tabs.create({ url: PAGE });

// Themes live on the server, so every page and browser shows the same one.
function loadThemes() {
  themesLoaded = true;
  fetch(`${SERVER}/themes`).then((r) => r.json()).then(({ current, themes }) => {
    const select = $('theme');
    select.replaceChildren(...themes.map((t) => new Option(t.name, t.id)));
    select.value = current;
    select.disabled = false;
  }).catch(() => { themesLoaded = false; });
}
$('theme').onchange = () => fetch(`${SERVER}/theme`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: $('theme').value }) })
  .then(refresh, () => {});

chrome.tabs.query({ active: true, currentWindow: true }, async ([tab]) => {
  try {
    const url = new URL(tab.url);
    if (url.protocol === 'http:' || url.protocol === 'https:') site = url.hostname;
  } catch {}
  setText($('host'), site || 'this page');
  $('host').title = site;
  settings = await chrome.storage.local.get(DEFAULTS);
  render();
});

chrome.commands?.getAll?.((cmds) => {
  shortcut = cmds.find((c) => c.name === 'toggle-site')?.shortcut || '';
  render();
});

// The keyboard shortcut can change the sites while the popup is open.
chrome.storage.onChanged?.addListener(async () => {
  settings = await chrome.storage.local.get(DEFAULTS);
  render();
});

refresh();
setInterval(refresh, REFRESH_MS);
