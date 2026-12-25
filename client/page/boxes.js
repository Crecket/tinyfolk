// The view of a theme without a world: a box for every station, with cards in it. The list and the side by side panels use the cards too.

const seen = new Set();
const lastStation = new Map(); // where each worker stood, for states that don't move them
const openInfo = new Set(); // stations whose info panel is open
const openStack = new Set(); // stacked stations the user expanded

// size: full (default), compact (one line), mini (face and name) or dot (face only). Smaller sizes keep the rest in the tooltip.
// inList adds the session's title (main agents) to the card; the scene keeps it in the tooltip.
// t is the theme to show it in: a split panel can have its own. The left edge is the project's colour.
function card(m, size = 'full', inList = false, t = theme) {
  const fresh = !seen.has(m.id); seen.add(m.id);
  const parent = m.parent && folk.get(m.parent);
  const sub = [L.title(t, m), parent && `of ${parent.name}`, m.background && 'background', m.role === 'main' && m.project].filter(Boolean).join(' · ');
  const cls = `person ${m.state}${fresh ? ' new' : ''}${size !== 'full' ? ' ' + size : ''}${m.background ? ' bg' : ''}`;
  const color = `border-color:${esc(m.color || `hsl(${m.hue} 60% 55%)`)}`;
  const tip = esc([m.name, m.title && `"${m.title}"`, sub, m.role !== 'main' && m.project, L.doing(t, m)].filter(Boolean).join(' · '));
  const face = faceOf(m, size, t);
  if (size === 'compact') return `<div class="${cls}" style="${color}" title="${tip}">${face} <span class="name">${esc(m.name)}</span> <span class="info">${esc(L.doing(t, m))}</span></div>`;
  if (size === 'mini') return `<div class="${cls}" style="${color}" title="${tip}">${face} <span class="name">${esc(m.name)}</span></div>`;
  if (size === 'dot') return `<div class="${cls}" style="${color}" title="${tip}">${face}</div>`;
  return `<div class="${cls}" style="${color}" title="${tip}">
    ${face} <span class="name">${esc(m.name)}</span>
    ${inList && m.title ? `<div class="session">${esc(m.title)}</div>` : ''}<div class="title">${esc(sub)}</div>
    ${saysOf(m) ? `<div>${esc(saysOf(m))}</div>` : ''}
    <div class="info" title="${esc(L.doing(t, m))}">${esc(L.doing(t, m))}</div></div>`;
}

// A helper's result or a session's summary, unless the settings hide it.
const saysOf = (m) => (m.said ? FolkShow.on('results') && m.said : FolkShow.on('summaries') && m.summary?.text) || '';

// The emoji face, or with the sprite renderer an empty slot the sprite layer draws into.
function faceOf(m, size, t = theme) {
  if (t !== theme || !usingSprites()) return `<span class="face">${esc(L.face(t, m))}</span>`;
  const px = FolkSprite.SIZE * SPRITE_SCALE[size];
  const room = FolkSprite.PAD * SPRITE_SCALE[size]; // props and hats stick out past the 16x16 body
  return `<span class="slot" data-person="${esc(m.id)}" data-scale="${SPRITE_SCALE[size]}" style="width:${px}px;height:${px}px;margin:${room / 2}px ${room}px 0 0"></span>`;
}

function renderScene(all) {
  const el = document.getElementById('scene');
  const stations = theme.stations || {};
  const { cols = 4, rows = 2 } = theme.layout || {};
  el.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  el.style.gridTemplateRows = `repeat(${rows}, auto)`;
  const at = {};
  for (const m of all) {
    const id = stationFor(m);
    (at[id] ||= []).push(m);
  }
  const byId = (id) => folk.get(id);
  el.innerHTML = Object.entries(stations).map(([id, station]) => {
    const s = station || {};
    const here = at[id] || [];
    const copies = L.arrange(theme, id, here, byId, openStack.has(id));
    const c = L.crowd(theme, id);
    const canFold = c.overflow === 'stack' && here.length > c.capacity && openStack.has(id);
    return `<div class="cell" style="grid-column:${Number(s.x) || 'auto'};grid-row:${Number(s.y) || 'auto'}">${copies.map((copy, i) => `
      <div class="station${i ? ' copy' : ''}">
        <h3>${esc(s.emoji)} ${esc(copy.label)}${here.length > c.capacity && !i ? ` <span title="Workers here">(${here.length})</span>` : ''}${i ? '' : ` <button class="i${openInfo.has(id) ? ' on' : ''}" data-info="${esc(id)}" title="What happens here">i</button>`}</h3>
        ${!i && openInfo.has(id) ? info(id, s) : ''}
        <div class="crowd size-${copy.size}">${copy.families.map((f) => family(f, copy.size)).join('')}${more(id, copy.hidden)}${canFold ? `<button class="more less" data-stack="${esc(id)}">show less</button>` : ''}</div>
      </div>`).join('')}</div>`;
  }).join('');
}

// Where a worker stands. It stays at least `dwell` ms at a station (a walking sprite counts from arrival), so a fast run
// of tool calls doesn't make it flicker; a change that comes sooner waits, and a render is booked for when the wait is over.
const movedAt = new Map();
let dwellTimer = null, dwellDue = Infinity;
function stationFor(m) {
  const prev = lastStation.get(m.id);
  const next = L.station(theme, m, prev);
  const now = Date.now();
  if (prev && next !== prev) {
    if (walkers.get(m.id)?.walking) { renderAfter(200); return prev; } // finish the walk first, then the stay starts
    const wait = (movedAt.get(m.id) || 0) + L.scene(theme).dwell - now;
    if (wait > 0) { renderAfter(wait); return prev; }
  }
  if (next !== prev) movedAt.set(m.id, now);
  lastStation.set(m.id, next);
  return next;
}

function renderAfter(ms) {
  const due = Date.now() + ms;
  if (dwellTimer && dwellDue <= due) return;
  clearTimeout(dwellTimer);
  dwellDue = due;
  dwellTimer = setTimeout(() => { dwellTimer = null; dwellDue = Infinity; render(); }, ms + 10);
}

// A family with more than one worker here gets a box in the parent's colour, so subagents stay next to their parent.
function family(f, size) {
  const cards = f.members.map((m) => card(m, size)).join('');
  if (f.members.length < 2) return cards;
  const parentHere = f.members.includes(f.parent);
  const caption = !parentHere && size !== 'full' ? `<span class="of">of ${esc(f.parent.name)}</span>` : '';
  return `<div class="family" style="--fam:hsl(${f.parent.hue} 50% 50%)">${caption}${cards}</div>`;
}

// The +N chip of a stacked station; it says how many of the hidden workers need the user.
function more(id, hidden) {
  if (!hidden.length) return '';
  const alerts = hidden.filter((m) => m.state === 'alert').length;
  const tip = esc(hidden.map((m) => m.name).join(', '));
  return `<button class="more${alerts ? ' alerting' : ''}" data-stack="${esc(id)}" title="${tip}">+${hidden.length}${alerts ? ` (${alerts} need you)` : ''}</button>`;
}

// Explains a station: its own description, then every activity that sends workers here and the tools behind it.
function info(id, s) {
  const { list, rest } = L.stationInfo(theme, meta, id);
  const items = list.map((a) => `<li>${esc(a.verb)} <code>${esc(a.activity)}</code>${a.tools.length ? ': ' + a.tools.map(esc).join(', ') : ''}</li>`);
  if (rest) items.push('<li>resting: waiting for your next prompt</li>');
  return `<div class="about">${s.about ? `<p>${esc(s.about)}</p>` : ''}${items.length ? `<ul>${items.join('')}</ul>` : 'Nothing sends workers here yet.'}</div>`;
}

const toggle = (set, id) => { if (set.has(id)) set.delete(id); else set.add(id); };
document.getElementById('scene').addEventListener('click', (e) => {
  const { info: infoId, stack } = e.target.dataset || {};
  if (infoId) toggle(openInfo, infoId);
  else if (stack) toggle(openStack, stack);
  else return;
  render();
});
