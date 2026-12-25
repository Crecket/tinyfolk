// Side by side: a panel for each project, which together always fill the window, and how they are dragged to another place.

// Split: one panel per project, each in its own theme. A theme with a world gets a world, the rest a list of cards.
// A panel is dragged by its heading to change the order, or held near an edge or corner of the window to snap it
// to that half or quarter. Its dropdown picks the project's theme.
const panels = new Map(); // project id -> { el, world }
let splitIds = []; // the projects shown as panels, in order
let dragging = null; // while a panel is dragged: { pan, id, order, snaps, zone, held, ... }, see startDrag
function renderSplit(projs, visible) {
  const box = document.getElementById('split');
  const ids = new Set(projs.map((p) => p.id));
  for (const [id, pan] of panels) if (!ids.has(id)) { if (pan.world) pan.world.destroy(); pan.el.remove(); panels.delete(id); }
  splitIds = projs.map((p) => p.id);
  if (!projs.length) { box.innerHTML = '<p>No agents yet. Start a Claude Code session with the hooks installed.</p>'; return; }
  box.querySelector(':scope > p')?.remove();
  for (const p of projs) {
    let pan = panels.get(p.id);
    if (!pan) {
      const el = document.createElement('div');
      el.className = 'panel';
      el.dataset.p = p.id;
      el.innerHTML = '<h2 title="Drag to move this project, hold near an edge or corner to snap it there"><span class="ptitle"></span><select class="ptheme" title="Theme for this project"></select></h2><div class="pworld"></div><div class="pboxes"></div>';
      pan = { el, world: null };
      panels.set(p.id, pan);
      el.querySelector('h2').addEventListener('pointerdown', (e) => startDrag(e, pan));
      el.querySelector('.ptheme').onchange = (e) => saveProjectTheme(p.id, e.target.value);
      box.append(el);
    }
    const t = themeFor(p.id);
    const here = visible.filter((m) => projectOf(m) === p.id);
    pan.el.style.setProperty('--pc', p.color);
    const head = `<span class="ptag"></span>${esc(p.name)} <small>${here.length}</small>`;
    const title = pan.el.querySelector('.ptitle');
    if (pan.head !== head) title.innerHTML = pan.head = head;
    const sel = pan.el.querySelector('.ptheme');
    const opts = themeOptions(p.theme);
    if (sel.dataset.html !== opts && document.activeElement !== sel) { sel.innerHTML = opts; sel.dataset.html = opts; sel.value = p.theme; }
    const asWorld = spritesReady && !!globalThis.FolkWorld && L.scene(t).world;
    pan.el.querySelector('.pworld').hidden = !asWorld;
    pan.el.querySelector('.pboxes').hidden = asWorld;
    if (asWorld) {
      pan.world ||= FolkWorld.create(pan.el.querySelector('.pworld'), { zoom: 'fit', byId: (id) => folk.get(id) });
      pan.world.update(here, t, meta, in3d(t));
    } else {
      pan.el.querySelector('.pboxes').innerHTML = here.map((m) => card(m, 'full', true, t)).join('') || '<p>Nobody here.</p>';
    }
  }
  layoutSplit();
}

// ---- split layout: the panels always fill the area. Snapped panels take their half or quarter, the rest share what is left.

const GAP = 10;
// The area is cut in quarters: 0 top left, 1 top right, 2 bottom left, 3 bottom right.
const SNAP_QUARTERS = { left: [0, 2], right: [1, 3], top: [0, 1], bottom: [2, 3], 'top-left': [0], 'top-right': [1], 'bottom-left': [2], 'bottom-right': [3] };
// A rectangle of quarters, in halves of the area: x0..x1 and y0..y1 are 0, 1 or 2.
const quarterRect = (qs) => ({
  x0: Math.min(...qs.map((q) => q % 2)), x1: Math.max(...qs.map((q) => q % 2)) + 1,
  y0: Math.min(...qs.map((q) => q >> 1)), y1: Math.max(...qs.map((q) => q >> 1)) + 1,
});

// The free quarters as few rectangles as possible, full-height columns first so the panels in them are tall.
function freeRects(free) {
  const fullCols = [0, 1].filter((c) => free.includes(c) && free.includes(c + 2));
  if (fullCols.length === 2) return [quarterRect([0, 1, 2, 3])];
  const rects = fullCols.map((c) => quarterRect([c, c + 2]));
  const singles = free.filter((q) => !fullCols.includes(q % 2));
  if (singles.length === 2 && singles[0] >> 1 === singles[1] >> 1) return [...rects, quarterRect(singles)];
  return [...rects, ...singles.map((q) => quarterRect([q]))];
}

// Which panels are snapped where, and which share each free rectangle. A snap that would leave space nobody fills,
// or leave no space for the panels that are not snapped, gives way, the last one first.
function planSplit(ids, snaps) {
  if (!ids.length) return { snapped: [], groups: [] };
  let snapped = [];
  const taken = new Set();
  for (const id of ids) {
    const qs = SNAP_QUARTERS[snaps[id]];
    if (qs && !qs.some((q) => taken.has(q))) { snapped.push({ id, qs }); qs.forEach((q) => taken.add(q)); }
  }
  for (;;) {
    const used = new Set(snapped.flatMap((s) => s.qs));
    const rects = freeRects([0, 1, 2, 3].filter((q) => !used.has(q)));
    const rest = ids.filter((id) => !snapped.some((s) => s.id === id));
    if (rest.length >= rects.length && (rects.length || !rest.length)) return { snapped, groups: shareRects(rest, rects) };
    snapped = snapped.slice(0, -1);
  }
}

// Each rectangle gets at least one panel; the others go where they get the most room.
function shareRects(ids, rects) {
  const area = rects.map((r) => (r.x1 - r.x0) * (r.y1 - r.y0));
  const counts = rects.map(() => 1);
  for (let left = ids.length - rects.length; left > 0; left--) {
    const i = area.reduce((best, a, j) => (a / (counts[j] + 1) > area[best] / (counts[best] + 1) ? j : best), 0);
    counts[i]++;
  }
  let at = 0;
  return rects.map((rect, i) => ({ rect, ids: ids.slice(at, (at += counts[i])) }));
}

// Halves to pixels, with a gap between neighbours.
function toPx(r, W, H) {
  const at = (h, size, end) => (h === 0 ? 0 : h === 2 ? size : (size + (end ? -GAP : GAP)) / 2);
  const x = at(r.x0, W, false), y = at(r.y0, H, false);
  return { x, y, w: at(r.x1, W, true) - x, h: at(r.y1, H, true) - y };
}

// Panels in a rectangle go in columns, and columns with fewer panels come first, so spare room makes panels taller.
// The column count is the one where the smallest panel is biggest and closest to the shape of a wide world.
function fillRect(r, ids) {
  const k = ids.length, shape = 1.6;
  let cols = 1, bestScore = -Infinity;
  for (let c = 1; c <= k; c++) {
    const rows = Math.ceil(k / c);
    const w = (r.w - GAP * (c - 1)) / c, h = (r.h - GAP * (rows - 1)) / rows;
    const a = w / h, score = w * h * Math.min(a, shape) / Math.max(a, shape);
    if (score > bestScore) { cols = c; bestScore = score; }
  }
  const out = [];
  const cw = (r.w - GAP * (cols - 1)) / cols;
  let i = 0;
  for (let c = 0; c < cols; c++) {
    const n = Math.floor(k / cols) + (c >= cols - (k % cols) ? 1 : 0);
    const ch = (r.h - GAP * (n - 1)) / n;
    for (let j = 0; j < n; j++) out.push({ id: ids[i++], x: r.x + c * (cw + GAP), y: r.y + j * (ch + GAP), w: cw, h: ch });
  }
  return out;
}

// Project id -> { x, y, w, h } in pixels inside #split.
function splitPlaces(ids, snaps) {
  const box = document.getElementById('split');
  const W = box.clientWidth, H = box.clientHeight;
  const plan = planSplit(ids, snaps);
  const places = new Map();
  for (const s of plan.snapped) places.set(s.id, toPx(quarterRect(s.qs), W, H));
  for (const g of plan.groups) for (const p of fillRect(toPx(g.rect, W, H), g.ids)) places.set(p.id, p);
  return places;
}

const savedSnaps = () => (settings.snaps && typeof settings.snaps === 'object' ? settings.snaps : {});
// While a panel is dragged the layout follows the drag's order and snaps, with any project that appeared meanwhile last.
const splitOrder = (d = dragging) => (d ? [...d.order.filter((id) => splitIds.includes(id)), ...splitIds.filter((id) => !d.order.includes(id))] : splitIds);

function layoutSplit() {
  if (!document.getElementById('split').clientWidth) return;
  const places = splitPlaces(splitOrder(), dragging ? dragging.snaps : savedSnaps());
  for (const [id, r] of places) {
    const pan = panels.get(id);
    if (!pan || (dragging?.moved && pan === dragging.pan)) continue;
    Object.assign(pan.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }
}
new ResizeObserver(layoutSplit).observe(document.getElementById('split'));

// ---- dragging a panel

const SNAP_HOLD_MS = 350;

// Near an edge of the split area means that half; near a corner (an edge, and close to the next edge) that quarter.
function snapZone(x, y, b) {
  const edge = 32, cw = Math.max(80, b.width * 0.15), ch = Math.max(80, b.height * 0.15);
  const l = x < b.left + edge, r = x > b.right - edge, t = y < b.top + edge, bo = y > b.bottom - edge;
  if (!l && !r && !t && !bo) return null;
  const v = t || ((l || r) && y < b.top + ch) ? 'top' : bo || ((l || r) && y > b.bottom - ch) ? 'bottom' : '';
  const h = l || ((t || bo) && x < b.left + cw) ? 'left' : r || ((t || bo) && x > b.right - cw) ? 'right' : '';
  return v && h ? `${v}-${h}` : v || h;
}

// The see-through outline of where a held panel will land.
function showGhost(zone) {
  const box = document.getElementById('split');
  let ghost = document.getElementById('snap-ghost');
  if (!zone) { ghost?.remove(); return; }
  if (!ghost) { ghost = document.createElement('div'); ghost.id = 'snap-ghost'; box.append(ghost); }
  const r = toPx(quarterRect(SNAP_QUARTERS[zone]), box.clientWidth, box.clientHeight);
  Object.assign(ghost.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

// A click on the heading changes nothing; a drag picks the panel up (and out of its snap) once it moves a few pixels.
function startDrag(e, pan) {
  if (e.button !== 0 || e.target.closest('select')) return;
  e.preventDefault();
  const r = pan.el.getBoundingClientRect();
  dragging = {
    pan, id: pan.el.dataset.p, startX: e.clientX, startY: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top,
    moved: false, order: [...splitIds], snaps: { ...savedSnaps() }, zone: null, held: false, timer: 0, lastOver: null,
  };
  // Listen on the document: moving the panel in the page drops pointer capture.
  const move = (ev) => dragTo(ev.clientX, ev.clientY);
  const end = () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', end);
    document.removeEventListener('pointercancel', end);
    const d = dragging;
    clearTimeout(d.timer);
    showGhost(null);
    pan.el.classList.remove('dragging');
    dragging = null;
    if (d.moved) dropPanel(d);
    layoutSplit();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}

function dragTo(x, y) {
  const d = dragging;
  if (!d.moved) {
    if (Math.hypot(x - d.startX, y - d.startY) < 5) return;
    d.moved = true;
    d.pan.el.classList.add('dragging');
    delete d.snaps[d.id];
    layoutSplit();
  }
  const box = document.getElementById('split');
  const b = box.getBoundingClientRect();
  d.pan.el.style.left = `${x - d.grabX}px`;
  d.pan.el.style.top = `${y - d.grabY}px`;
  const zone = snapZone(x, y, b);
  if (zone !== d.zone) {
    d.zone = zone;
    d.held = false;
    clearTimeout(d.timer);
    showGhost(null);
    if (zone) d.timer = setTimeout(() => { d.held = true; showGhost(zone); }, SNAP_HOLD_MS);
  }
  if (zone) return;
  // Over another panel that is not snapped: take its place in the order.
  const px = x - b.left, py = y - b.top;
  const order = splitOrder();
  const over = [...splitPlaces(order, d.snaps)].find(([id, r]) => id !== d.id && !d.snaps[id] && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h)?.[0] || null;
  if (over && over !== d.lastOver) {
    const later = order.indexOf(d.id) < order.indexOf(over);
    const next = order.filter((id) => id !== d.id);
    next.splice(next.indexOf(over) + (later ? 1 : 0), 0, d.id);
    d.order = next;
    layoutSplit();
  }
  d.lastOver = over;
}

// Held at an edge: the panel snaps there and a panel snapped in the same space lets go. Dropped anywhere else it is
// not snapped. The order is the panels on screen, then any saved project not shown (hidden or without workers right now).
function dropPanel(d) {
  const snaps = { ...d.snaps };
  if (d.held && d.zone) {
    const qs = SNAP_QUARTERS[d.zone];
    for (const [id, place] of Object.entries(snaps)) if ((SNAP_QUARTERS[place] || []).some((q) => qs.includes(q))) delete snaps[id];
    snaps[d.id] = d.zone;
  }
  const shown = splitOrder(d);
  const old = Array.isArray(settings.order) ? settings.order : [];
  const order = [...shown, ...old.filter((id) => !shown.includes(id))];
  const change = {};
  if (JSON.stringify(order) !== JSON.stringify(old)) change.order = order;
  if (JSON.stringify(snaps) !== JSON.stringify(savedSnaps())) change.snaps = snaps;
  if (!Object.keys(change).length) return;
  settings = { ...settings, ...change };
  saveSettings(change);
}
const splitWorlds = () => [...panels.values()].map((p) => p.world).filter((w) => w && view === 'scene' && layoutNow() === 'split');
