// The page itself: what it knows about the workers, and render(), which shows all of it.
// The files in client/page/ are plain scripts that share their names, loaded in the order of index.html; start.js comes last and starts everything.
const L = globalThis.FolkLook;
let folk = new Map(); // the workers on screen: the real ones, or the made-up ones while the demo runs (client/demo.js)
const realFolk = folk;
let theme = {};
let meta = {};
let connected = false;
let stats = null; // { events, lastEventAt, startedAt } from the server; null when an older server leaves it out
let sawEvent = false; // a worker update arrived while this page was open
// ?view=list or ?view=scene opens that view, for a bookmark or a screenshot; otherwise the last one picked.
let view = new URLSearchParams(location.search).get('view') || localStorage.getItem('tinyfolk-view') || 'scene';
if (!['scene', 'list'].includes(view)) view = 'scene';

const { esc } = globalThis.FolkCommon;

let pageTheme = {}; // the theme picked in the header; theme is the one the single view shows (a focused project's own)
let themes = {};

// The button in the top bar goes to the workers that wait for the user, one after another.
let lastCalled = '';
document.getElementById('needs-you').onclick = () => {
  const ids = [...folk.values()].filter((m) => m.state === 'alert').map((m) => m.id);
  lastCalled = ids[(ids.indexOf(lastCalled) + 1) % ids.length] || '';
  if (view === 'list') { scrollTo({ top: 0, behavior: 'smooth' }); return; }
  for (const w of usingWorld() ? [world] : splitWorlds()) w.follow(lastCalled);
};

function render() {
  const all = [...folk.values()].sort((a, b) => a.born - b.born);
  // The tab shows how many workers need you, so it can be spotted among other tabs.
  const waiting = connected ? all.filter((m) => m.state === 'alert').length : 0;
  document.title = waiting ? `(${waiting}) Tinyfolk` : 'Tinyfolk';
  if (connected) {
    const sessions = all.filter((m) => !m.parent).length, helpers = all.length - sessions;
    const parts = [`${sessions} session${sessions === 1 ? '' : 's'}`];
    if (helpers) parts.push(`${helpers} helper${helpers === 1 ? '' : 's'}`);
    document.getElementById('status-text').textContent = parts.join(', ');
  }
  const call = document.getElementById('needs-you');
  call.hidden = !waiting;
  call.textContent = `${waiting} need${waiting === 1 ? 's' : ''} you`;
  const projs = projectList(all);
  const active = projs.filter((p) => stillBusy(p.id, all));
  const shown = active.filter((p) => !p.hidden);
  const lay = layoutNow();
  let visible = all.filter((m) => shown.some((p) => p.id === projectOf(m)));
  if (lay === 'focus') {
    if (!shown.some((p) => p.id === focusId)) focusId = shown[0]?.id || '';
    visible = visible.filter((m) => projectOf(m) === focusId);
  }
  showTheme(lay === 'focus' ? themeFor(focusId) : pageTheme);
  renderControls(active, lay);
  document.getElementById('demo-open').checked = !!globalThis.FolkDemo?.running();
  renderSettings(active);
  const split = view === 'scene' && lay === 'split';
  const inWorld = usingWorld();
  document.getElementById('scene').hidden = view !== 'scene' || inWorld || split;
  document.getElementById('world').hidden = !inWorld;
  document.getElementById('split').hidden = !split;
  document.getElementById('list').hidden = view !== 'list';
  renderViews(lay === 'split' ? shown.map((p) => themeFor(p.id)) : [theme.id ? theme : lastTheme || theme]);
  document.getElementById('zoom').hidden = view === 'list' || (!inWorld && !splitWorlds().length);
  if (split) renderSplit(shown, visible);
  else if (inWorld) renderWorld(visible, lay === 'together' && new Set(visible.map(projectOf)).size > 1);
  else if (view === 'scene') renderScene(visible); else renderList(visible);
  applyZoom();
  renderEmpty(all, visible, shown.length > 0);
  FolkLoading.watch(loadingStage);
}
