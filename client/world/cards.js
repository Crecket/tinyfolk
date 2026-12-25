// The boxes over a world: the card of the worker under the mouse, the box of the one that is followed, and what a room is for.
(() => {
  const S = globalThis.FolkSprite, L = globalThis.FolkLook;
  const { esc } = globalThis.FolkCommon;
  const { hash } = globalThis.FolkSprite;
  const { T } = globalThis.FolkArt;
  const { GATE } = globalThis.FolkLayout;

  // "a few seconds", "3 minutes", "1 hour 5 minutes": for the hover card.
  function longSince(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const n = (v, unit) => `${v} ${unit}${v === 1 ? '' : 's'}`;
    if (s < 10) return 'a few seconds';
    if (s < 60) return n(s, 'second');
    if (s < 3600) return n(Math.floor(s / 60), 'minute');
    const m = Math.floor((s % 3600) / 60);
    return n(Math.floor(s / 3600), 'hour') + (m ? ` ${n(m, 'minute')}` : '');
  }

  function create(world) {
    const { container, card, info, box, closeUp, about, walkers, labels } = world;

    // Who a worker is and what it is doing, for its card and for the box of the one that is followed.
    function aboutHtml(m, w, now) {
      const parent = m.parent && world.byId(m.parent);
      const who = parent ? `Helper of ${esc(parent.name)}` : m.parent ? 'Helper' : 'Main session';
      const lines = [
        `<div class="head"><b>${esc(m.name)}</b> <span>${esc(L.title(world.theme, m))}</span></div>`,
        m.summary ? `<div class="say">${esc(m.summary.text)}</div>` : '',
        `<div class="${m.summary ? 'for' : 'say'}">${esc(L.describe(world.meta, m))}</div>`,
        `<div class="for">${m.state === 'working' || !m.state ? 'For' : 'Like this for'} ${longSince(now - (w.since || now))}</div>`,
        `<dl>`,
        m.title ? `<dt>Session</dt><dd>${esc(m.title)}</dd>` : '',
        m.project ? `<dt>Project</dt><dd><i class="swatch" style="background:${esc(m.color || '#888')}"></i>${esc(m.project)}</dd>` : '',
        `<dt>Role</dt><dd>${who}${m.background ? ', runs in the background' : ''}</dd>`,
        m.model ? `<dt>Model</dt><dd>${esc(FolkNotes.modelName(m.model))}</dd>` : '',
        m.tokens ? `<dt>Used</dt><dd>${esc(FolkNotes.both(m.tokens))}</dd>` : '',
        m.context ? `<dt>Context</dt><dd>${esc(FolkNotes.contextText(m))}<i class="meter"><i style="width:${Math.round(m.context.share * 100)}%"></i></i></dd>` : '',
        m.finished?.[0]?.text ? `<dt>Last helper</dt><dd>${esc(m.finished[0].name)}: ${esc(m.finished[0].text)}</dd>` : '',
        `<dt>In the world</dt><dd>${esc(L.doing(world.theme, m))}</dd>`,
        `</dl>`,
      ];
      return lines.join('');
    }

    // The one that is followed: a box in the corner with a close-up of it, live, and what its card says.
    const CLOSE_UP = 104; // pixels wide and high
    let boxHtml = '';
    function showFollowed(drawn, now) {
      const it = world.following && drawn.find((d) => d.m.id === world.following);
      box.hidden = !it;
      if (!it) return;
      const { m, w } = it, html = aboutHtml(m, w, now);
      if (html !== boxHtml) about.innerHTML = boxHtml = html;
      box.classList.toggle('small', container.clientWidth < 960 && container.clientHeight < 560); // the followed one is in the middle: do not cover it
      closeUp.hidden = !FolkShow.on('closeup');
      if (closeUp.hidden) return;
      const size = Math.round(CLOSE_UP * (devicePixelRatio || 1)), back = world.theme.ui?.closeUp;
      closeUp.style.background = /^#[0-9a-f]{6}$/i.test(back || '') ? back : '';
      if (closeUp.width !== size) closeUp.width = closeUp.height = size;
      if (!world.painter?.closeUp?.(m.id, closeUp)) drawCloseUp(m, w, now, size);
    }
    // The flat one, also while the 3D one is being made.
    function drawCloseUp(m, w, now, size) {
      const { state, prop, wear, tool, haste } = world.people.poseOf(m, w, now), c = closeUp.getContext('2d'), f = Math.max(1, Math.floor(size / (T + 4)));
      const drawn = { eat: 'work', lie: 'sleep', give: 'idle' }[state] || state, ms = now * haste + (hash(m.id) % 1000);
      const at = { scale: f, x: Math.round((size - T * f) / 2), y: Math.round(size - (T + 1) * f) };
      c.clearRect(0, 0, size, size);
      S.draw(c, world.people.lookOf(m, wear), { state: drawn, frame: state === 'eat' ? Math.floor(ms / 900) : S.frameAt(drawn, ms), facing: 'right', prop, face: world.people.mienOf(m, w, now, drawn), ...at, ...(tool?.move && world.people.handling(tool, m.id, now)) });
      if (state === 'sleep' || state === 'lie') S.overlay(c, 'sleep', { frame: S.frameAt('walk', ms) >> 2, ...at });
    }

    // The hovered (or just left) worker's card: who it is and what it is doing.
    let cardHtml = '';
    function showCard(drawn, now) {
      const id = world.hovered || (world.lingering && walkers.get(world.lingering) && now < walkers.get(world.lingering).lingerUntil ? world.lingering : null);
      const it = id && drawn.find((d) => d.m.id === id);
      if (!it || id === world.following) { card.hidden = true; if (!world.hovered) world.lingering = null; return; }
      const { m, w } = it, html = aboutHtml(m, w, now);
      if (html !== cardHtml) card.innerHTML = cardHtml = html;
      card.hidden = false;
      const [sx, sy] = world.camera.toScreen(w.x, w.y, world.camera.headUp(w));
      const cw = container.clientWidth, chh = container.clientHeight;
      const room = sx + 14 + card.offsetWidth <= cw - 4;
      const left = Math.max(4, room ? sx + 14 : sx - 14 - card.offsetWidth); // right of the worker, or left when there is no room
      const top = Math.min(chh - card.offsetHeight - 4, Math.max(4, sy - card.offsetHeight / 2));
      card.style.left = left + 'px'; card.style.top = top + 'px';
    }

    function placeInfo() {
      const sign = world.openRoom && labels.sign(world.openRoom);
      if (!sign) { info.hidden = true; return; }
      info.hidden = false;
      info.style.left = Math.max(4, Math.min(container.clientWidth - info.offsetWidth - 4, sign.x)) + 'px';
      info.style.top = (sign.y + sign.h + 4) + 'px';
    }

    function openInfo(id) {
      world.openRoom = world.openRoom === id ? null : id; world.infoLeftAt = Date.now();
      if (!world.openRoom) return;
      const s = (id === GATE ? world.theme.world.gate : (world.theme.stations || {})[id]) || {};
      const { list, rest } = id === GATE ? { list: [] } : L.stationInfo(world.theme, world.meta, id);
      const items = list.map((a) => `<li>${esc(a.verb)}${a.tools.length ? ': ' + a.tools.map(esc).join(', ') : ''}</li>`);
      if (rest) items.push('<li>resting: waiting for your next prompt</li>');
      if (id === GATE) items.push('<li>new workers walk in here, and finished ones walk out</li>');
      info.innerHTML = `${s.about ? `<p>${esc(s.about)}</p>` : ''}${items.length ? `<ul>${items.join('')}</ul>` : 'Nothing sends workers here yet.'}`;
    }

    return { showFollowed, showCard, placeInfo, openInfo };
  }

  globalThis.FolkCards = { create };
})();
