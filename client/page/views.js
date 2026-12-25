// What the page shows and how: 2D, 3D or the list, the theme, the zoom, and the change from one world to the next.

// Themes with a `world` draw the scene as rooms the folk walk between (client/world.js); the rest as station boxes.
let world = null;
const usingWorld = () => view === 'scene' && layoutNow() !== 'split' && usingSprites() && !!globalThis.FolkWorld && L.scene(theme).world;

// A theme can support a 2D world, a 3D one or both; with both, the switch in the top bar picks. The 3D code loads when first needed.
let mode = new URLSearchParams(location.search).get('mode') || localStorage.getItem('tinyfolk-mode') || '';
const modeFor = (t) => (L.modes(t).includes(mode) ? mode : L.modes(t)[0]);
let world3d = null; // null: not asked for yet, then "loading", "ready" or "failed"
let loading3d = null; // the promise of that
function load3d() {
  if (!world3d) {
    world3d = 'loading';
    loading3d = import('/client/world3d.js').then(() => { world3d = 'ready'; }, (err) => { world3d = 'failed'; console.warn('3D did not load, drawing flat:', err.message); }).then(render);
  }
  return loading3d;
}
function solid(t) {
  if (modeFor(t) !== '3d') return false;
  load3d();
  return world3d === 'ready';
}
const in3d = (t) => ({ solid: solid(t), coming: modeFor(t) === '3d' && world3d === 'loading' });

// What the page still waits for, for the loading screen, or null when everything shown is complete.
let offline = false, spritesSettled = false;
function loadingStage() {
  if (offline) return null;
  if (!pageTheme.name) return { part: 0.03, text: lastTheme ? 'Waking the characters' : 'Connecting' };
  if (!spritesSettled) return { part: 0.08, text: 'Waking the characters' };
  if (view !== 'scene') return null;
  if (world3d === 'loading') return { part: 0.15, text: 'Loading the 3D world' };
  const waiting = (usingWorld() ? [world] : splitWorlds()).filter((w) => w && !w.ready());
  if (!waiting.length) return null;
  const part = Math.min(...waiting.map((w) => w.progress()));
  return { part: 0.2 + part * 0.8, text: part < 0.85 ? 'Building the rooms' : 'Turning on the lights' };
}

// One choice for the whole page: the world flat, the world in 3D, or the list. A theme with one kind of world has just "World".
function renderViews(shownThemes) {
  const both = shownThemes.find((t) => L.modes(t).length > 1), now = modeFor(both || shownThemes[0] || theme);
  const scene = view === 'scene';
  for (const [id, shown, on] of [['v-scene', !both, scene], ['m-2d', both, scene && now === '2d'], ['m-3d', both, scene && now === '3d'], ['v-list', true, !scene]]) {
    const button = document.getElementById(id);
    button.hidden = !shown;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', on);
  }
  FolkShow.setMode(now);
}
function showView(v) {
  if (v !== view) {
    view = v; localStorage.setItem('tinyfolk-view', v);
    for (const id of folk.keys()) known.add(id); // switching views places sprites again, without walks or puffs
    walkers.clear();
  }
  render();
}
for (const m of ['2d', '3d']) document.getElementById(`m-${m}`).onclick = () => {
  const change = () => { mode = m; localStorage.setItem('tinyfolk-mode', m); showView('scene'); };
  if (view === 'scene' && modeFor(theme) === m) return;
  if (view !== 'scene' || !swapWorlds({ theme, change, to: m })) change();
};
for (const v of ['scene', 'list']) document.getElementById(`v-${v}`).onclick = () => showView(v);

function renderWorld(all, marks) {
  if (!world) {
    world = FolkWorld.create(document.getElementById('world'), {
      zoom: 'fit', // every load fills the window; a zoom from another screen size would leave the world tiny in a corner
      onZoom: (z) => { localStorage.setItem('tinyfolk-world-zoom', z); showZoom(); },
      onAllLeft: () => render(),
      byId: (id) => folk.get(id),
    });
  }
  world.update(all, theme, meta, { marks, ...in3d(theme) });
}

// The boxes of a theme without a world shrink until they fit the window, down to MIN_ZOOM.
const MIN_ZOOM = 0.4;
localStorage.setItem('tinyfolk-world-zoom', 'fit');

function showZoom() {
  if (!world || !usingWorld()) return;
  document.getElementById('z-fit').hidden = localStorage.getItem('tinyfolk-world-zoom') === 'fit';
}

function applyZoom() {
  const el = document.getElementById('view');
  if (usingWorld()) { el.style.zoom = 1; showZoom(); return 1; }
  if (view === 'scene' && layoutNow() === 'split') { el.style.zoom = 1; document.getElementById('z-fit').hidden = false; return 1; }
  let z = 1;
  el.style.zoom = z;
  if (view !== 'list') { // the list scrolls instead of shrinking
    const room = () => innerHeight - el.getBoundingClientRect().top - 12;
    while (z > MIN_ZOOM && el.getBoundingClientRect().height > room()) {
      z = Math.round((z - 0.05) * 100) / 100;
      el.style.zoom = z;
    }
  }
  return z;
}

// In split view the buttons zoom every world panel at once.
const zoomWorlds = (change) => (usingWorld() ? [world] : splitWorlds()).forEach(change);
document.getElementById('z-in').onclick = () => zoomWorlds((w) => w.zoomBy(1.25));
document.getElementById('z-out').onclick = () => zoomWorlds((w) => w.zoomBy(0.8));
document.getElementById('z-fit').onclick = () => zoomWorlds((w) => w.setZoom('fit'));
addEventListener('resize', applyZoom);

// The theme the single view shows: the page theme, or in focus layout the focused project's own.
function showTheme(t) {
  if (t === theme || (!t?.id && lastTheme)) return; // until the server has answered, last time's colours stay
  L.paint(document.documentElement, t || {}, theme.id ? theme : lastTheme || {});
  theme = t || {};
  if (theme.id) try { localStorage.setItem('tinyfolk-last-theme', JSON.stringify(theme)); } catch {} // full or blocked storage: the next start is only less smooth
  FolkShow.setTheme(theme);
  looks.clear();
}

const pickTheme = (id) => fetch('/theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
document.getElementById('theme').onclick = () => FolkThemePicker.open(Object.values(themes), pageTheme.id, pickTheme);

// The button in the settings: the picture and the name of the theme the page has now.
let themeShown = null;
function showThemeButton() {
  const key = JSON.stringify([pageTheme.id, pageTheme.name, spritesSettled]); // a theme without a picture needs the sprites
  if (!pageTheme.id || !spritesSettled || key === themeShown) return;
  themeShown = key;
  const name = document.createElement('span');
  name.textContent = pageTheme.name || pageTheme.id;
  document.getElementById('theme').replaceChildren(FolkThemePicker.picture(pageTheme), name);
}

// Goes to another theme, or `to` 2D or 3D. The next world is made first, while this one goes on; the curtain only hides the change.
// False: there is no world on the screen to do that with.
function swapWorlds({ theme: next, leave, change, to = modeFor(next) }) {
  const shown = usingWorld() ? [world] : splitWorlds();
  if (!pageTheme.id || document.hidden || !FolkShow.on('swap') || !shown.some(Boolean) || !next?.world) return false;
  document.documentElement.classList.add('glides');
  FolkLoading.swap({
    theme: next, change, stage: loadingStage,
    leave: () => (leave ? Math.max(0, ...shown.map((w) => w.depart())) : 0),
    ready: async () => {
      if (to === '3d') await load3d();
      await (usingWorld() && world ? world.prepare(next, { solid: to === '3d' && world3d === 'ready' }) : FolkWorld.preload(next));
    },
    part: () => (usingWorld() && world ? world.ahead() : 0),
    settled: () => (usingWorld() ? [world] : splitWorlds()).every((w) => !w || w.settled()),
  });
  return true;
}
