// The projects: a project is the folder a session runs in. Their settings come from the server (settings.json).

let settings = { layout: 'together', projects: {} };
let focusId = localStorage.getItem('tinyfolk-focus') || '';
const LAYOUTS = ['together', 'split', 'focus'];
const layoutNow = () => (LAYOUTS.includes(settings.layout) ? settings.layout : 'together');
const projectOf = (m) => m.projectId || '';
const folderName = (id) => id.split(/[\\/]/).filter(Boolean).pop() || id || 'no folder';
const themeFor = (id) => themes[settings.projects?.[id]?.theme] || pageTheme;

// A project with no workers stays on screen and in the Projects panel this long, then goes until a worker shows up again.
// Its name, colour and theme stay saved.
const EMPTY_MS = 20000;
const lastBusy = new Map();
let emptyTimer = null;
function stillBusy(id, all) {
  const now = Date.now();
  if (all.some((m) => projectOf(m) === id)) return true;
  const left = (lastBusy.get(id)?.at || 0) + EMPTY_MS - now;
  if (left <= 0) { if (lastBusy.get(id)) lastBusy.get(id).p = null; return false; }
  if (!emptyTimer) emptyTimer = setTimeout(() => { emptyTimer = null; render(); }, Math.min(left, 2000) + 50); // checks again soon; each render re-arms it
  return true;
}

// Every project that has workers now: { id, name, color, theme, hidden }. Projects in the saved order
// (set by dragging side by side panels) come first, the rest follow in order of their first worker.
function projectList(all) {
  const out = new Map();
  const own = (id) => settings.projects?.[id] || {};
  for (const m of all) {
    const id = projectOf(m);
    if (!out.has(id)) out.set(id, { id, name: m.project || folderName(id), color: m.color || '#888888' });
  }
  for (const [id, seen] of lastBusy) if (!out.has(id) && seen.p) out.set(id, seen.p); // just emptied: kept for EMPTY_MS
  for (const p of out.values()) if (all.some((m) => projectOf(m) === p.id)) lastBusy.set(p.id, { at: Date.now(), p });
  const order = Array.isArray(settings.order) ? settings.order : [];
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...out.values()].map((p) => ({ ...p, theme: own(p.id).theme || '', hidden: own(p.id).hidden === true }))
    .sort((a, b) => rank(a.id) - rank(b.id)); // sort is stable, so unsaved projects keep their order
}

const themeOptions = (cur) => `<option value="">Page theme</option>` + Object.values(themes)
  .map((t) => `<option value="${esc(t.id)}"${t.id === cur ? ' selected' : ''}>${esc(t.name || t.id)}</option>`).join('');

function saveProjectTheme(id, theme) {
  saveSettings({ projects: { [id]: { theme } } }); // an empty theme follows the page theme
}

function saveSettings(change) {
  if (FolkDemo.keeps(change)) return;
  fetch('/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) })
    .catch((err) => console.error('could not save settings', err));
}

// The header's layout and focus pickers.
function renderControls(projs, lay) {
  for (const input of document.querySelectorAll('#layout input')) input.checked = input.value === lay;
  const sel = document.getElementById('focus');
  document.getElementById('focus-field').hidden = lay !== 'focus';
  const html = projs.filter((p) => !p.hidden).map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
  sel.value = focusId;
}
document.getElementById('layout').onchange = (e) => { settings = { ...settings, layout: e.target.value }; saveSettings({ layout: e.target.value }); render(); };
document.getElementById('focus').onchange = (e) => { focusId = e.target.value; localStorage.setItem('tinyfolk-focus', focusId); render(); };

// The settings panel: name, colour, theme and hidden per project. Rebuilt only when something in it changed,
// and not while the user is typing in it.
let settingsKey = '';
const CLOSE_ICON = document.getElementById('side-close').innerHTML;
function renderSettings(projs, force = false) {
  const box = document.getElementById('settings');
  if (box.hidden) return;
  const list = projs.filter((p) => p.id);
  const key = JSON.stringify([list, Object.keys(themes)]);
  if (!force && (key === settingsKey || box.contains(document.activeElement))) return;
  settingsKey = key;
  box.innerHTML = `<div class="title"><h3>Projects</h3><button class="icon close" title="Close (Esc)" aria-label="Close">${CLOSE_ICON}</button></div>
    <p>A project is the folder a session runs in. Only projects with agents in them right now are listed. Switch one off to hide its workers.</p>
    ${list.length ? `<ul>${list.map((p) => `
      <li data-p="${esc(p.id)}" title="${esc(p.id)}"${p.hidden ? ' class="off"' : ''}>
        <input type="color" data-k="color" value="${esc(p.color)}" aria-label="Colour of ${esc(p.name)}">
        <input data-k="name" value="${esc(settings.projects?.[p.id]?.name || '')}" placeholder="${esc(folderName(p.id))}" aria-label="Name of ${esc(p.name)}">
        <select data-k="theme" aria-label="Theme of ${esc(p.name)}">${themeOptions(p.theme)}</select>
        <input class="toggle" type="checkbox" role="switch" data-k="hidden"${p.hidden ? '' : ' checked'} aria-label="Show ${esc(p.name)}">
      </li>`).join('')}</ul>` : '<p>No agents in any project right now.</p>'}`;
  box.querySelector('.close').onclick = () => { box.hidden = true; };
}
document.getElementById('settings').addEventListener('change', (e) => {
  const row = e.target.closest('[data-p]');
  const k = e.target.dataset.k;
  if (!row || !k) return;
  const value = k === 'hidden' ? !e.target.checked : e.target.value; // an empty name or theme clears it
  saveSettings({ projects: { [row.dataset.p]: { [k]: value } } });
});
document.getElementById('s-open').onclick = () => {
  const box = document.getElementById('settings');
  box.hidden = !box.hidden;
  const all = [...folk.values()];
  renderSettings(projectList(all).filter((p) => stillBusy(p.id, all)), true);
};
// A click anywhere outside the panel, or Escape, closes it. The Projects button toggles it itself.
document.addEventListener('pointerdown', (e) => {
  const box = document.getElementById('settings');
  if (!box.hidden && !box.contains(e.target) && !e.target.closest('#s-open')) box.hidden = true;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.getElementById('settings').hidden = true; });
