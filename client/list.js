// The List view: one card per session with its helpers under it, sorted so whoever needs the user comes first.
// It runs in the page's global scope and uses the page's helpers: esc, faceOf, projectOf, mates, meta, theme and L.

const LIST_ORDER = { alert: 0, working: 1, sleepy: 2, done: 3 };
const LIST_GROUPS = [
  { key: 'alert', title: 'Needs you', note: 'Waiting for your answer' },
  { key: 'working', title: 'Working' },
  { key: 'sleepy', title: 'Resting', note: 'Waiting for your next message' },
  { key: 'done', title: 'Finished' },
];

// When each worker started what it is doing now. The server only sends the time of the last event, so a change
// seen on this page starts the clock; anything already going when the page loaded counts from its last event.
const listSince = new Map(); // id -> { key, at }
function sinceOf(m) {
  const key = [m.state, m.activity, m.tool, m.target?.file, m.detail].join('|');
  const prev = listSince.get(m.id);
  if (!prev || prev.key !== key) listSince.set(m.id, { key, at: prev ? Date.now() : m.last || Date.now() });
  return listSince.get(m.id).at;
}

function ago(at) {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 10) return ''; // it just began: most rows would say so all the time
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

const rank = (m) => LIST_ORDER[m.state] ?? 1;
const byState = (a, b) => rank(a) - rank(b) || a.born - b.born;

// A session counts as its most urgent member: a helper waiting for an answer puts its session under "Needs you".
function sessionState(s, helpers) {
  return [s, ...helpers].reduce((best, m) => (rank(m) < rank(best) ? m : best), s).state;
}

function timeTag(m) {
  return `<span class="when" data-since="${sinceOf(m)}" title="How long it has been doing this">${ago(sinceOf(m))}</span>`;
}

function projectTag(m) {
  return m.project ? `<span class="proj" style="--pc:${esc(m.color || '#888')}"><span class="ptag"></span>${esc(m.project)}</span>` : '';
}

function helperRow(m) {
  const kind = [L.title(theme, m), m.background && 'in the background'].filter(Boolean).join(', ');
  return `<li class="helper st-${esc(m.state)}" title="${esc(L.doing(theme, m))}">
    ${faceOf(m, 'helper')}
    <span class="who"><b>${esc(m.name)}</b> <small>${esc([kind, MatesNotes.onScreen(m.tokens)].filter(Boolean).join(' · '))}</small></span>
    <span class="what">${esc(saysOf(m) || L.describe(meta, m))}</span>
    ${timeTag(m)}
  </li>`;
}

function helpersBlock(helpers) {
  if (!helpers.length) return '';
  const done = helpers.filter((m) => m.state === 'done').length;
  const busy = helpers.length - done;
  const count = `${helpers.length} helper${helpers.length === 1 ? '' : 's'}${done ? `, ${busy} still going` : ''}`;
  return `<div class="helpers"><div class="count">${count}</div><ul>${helpers.map(helperRow).join('')}</ul></div>`;
}

// One session: who it is, what it is doing in a plain sentence, how long, and its helpers.
// An orphan helper (its session is gone or hidden) gets a card of its own.
function sessionCard(s, helpers, state) {
  const kind = s.parent ? L.title(theme, s) : '';
  const fromHelper = state === 'alert' && s.state !== 'alert' ? 'A helper needs you' : '';
  return `<article class="session st-${esc(state)}" style="--pc:${esc(s.color || `hsl(${s.hue} 60% 55%)`)}">
    <div class="top">
      ${faceOf(s, 'session')}
      <div class="head">
        <div class="line1"><b class="name">${esc(s.name)}</b>${kind ? ` <small>${esc(kind)}</small>` : ''}${projectTag(s)}${s.title ? `<span class="title">${esc(s.title)}</span>` : ''}</div>
        ${s.summary ? `<div class="summary">${esc(s.summary.text)}</div>` : ''}
        <div class="now">${esc(L.describe(meta, s))}</div>
      </div>
      <div class="side">${fromHelper ? `<span class="from-helper">${fromHelper}</span>` : ''}${timeTag(s)}${s.tokens ? `<span class="used" title="${esc(MatesNotes.detail(s.tokens))}">${esc(MatesNotes.onScreen(s.tokens, s))}</span>` : ''}${s.context?.share >= 0.7 ? `<span class="used" title="${esc(MatesNotes.contextText(s))}">Context ${esc(MatesNotes.percent(s))}</span>` : ''}${L.chatOf(s, (id) => mates.get(id)) ? `<a class="link" href="${esc(L.chatOf(s, (id) => mates.get(id)))}" title="Opens this chat in the Claude app">Open chat</a>` : ''}</div>
    </div>
    ${helpersBlock(helpers)}
    ${MatesNotes.finished(s.finished?.filter((f) => !helpers.some((m) => m.id === f.id)))}
  </article>`;
}

let lastList = null;
function renderList(all) {
  // Sprite sizes for the list grow with the text on big screens (the sprite layer draws at these scales).
  const big = innerWidth >= 2400;
  SPRITE_SCALE.session = big ? 5 : 3;
  SPRITE_SCALE.helper = big ? 3 : 2;
  const ids = new Set(all.map((m) => m.id));
  for (const id of listSince.keys()) if (!mates.has(id)) listSince.delete(id);
  const roots = all.filter((m) => !m.parent || !ids.has(m.parent));
  const groups = Object.fromEntries(LIST_GROUPS.map((g) => [g.key, []]));
  for (const s of roots) {
    const helpers = all.filter((k) => k.parent === s.id).sort(byState);
    const state = sessionState(s, helpers);
    (groups[state] || groups.working).push(sessionCard(s, helpers, state));
  }
  const html = LIST_GROUPS.filter((g) => groups[g.key].length).map((g) => `
    <section class="group g-${g.key}">
      <h2>${esc(g.title)} <small>${groups[g.key].length}</small></h2>
      <div class="cards">${groups[g.key].join('')}</div>
    </section>`).join('');
  if (html === lastList) return; // keeps a text selection alive while nothing changed
  lastList = html;
  document.getElementById('list').innerHTML = html;
}

// Times tick on without a full redraw, so a text selection in the list survives.
setInterval(() => {
  for (const el of document.querySelectorAll('#list .when[data-since]')) el.textContent = ago(Number(el.dataset.since));
}, 5000);
