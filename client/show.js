// The settings sidebar: which visuals are drawn, the light, the weather and the quality. The hover card always shows everything.
// Choices stay in this browser. Drawing code asks FolkShow.on('<key>'); page styles use the class hide-<key> on the body.
// Theme, layout, projects and notes sit in the same sidebar, but belong to client/page/ and notes.js.
(() => {
  // only: '3d' for what the flat world does not have. world: only where characters walk around.
  const SHOWN = [
    { key: 'names', world: true, label: 'Names', about: 'Name tags in the world' },
    { key: 'summaries', label: 'Session summaries', about: 'What a session is working on, over its head' },
    { key: 'results', label: 'Helper results', about: 'What a helper found, as it leaves' },
    { key: 'activity', world: true, label: 'Activity bubbles', about: 'What a worker just started doing' },
    { key: 'moods', world: true, label: 'Done and failed', about: 'Marks and colours on bubbles, for how the work ended' },
    { key: 'rooms', world: true, label: 'Room signs' },
    { key: 'urgent', world: true, label: 'More urgent over time', about: 'Someone who waits for you waves harder and starts to hop' },
    { key: 'arrows', world: true, label: 'Arrows', about: 'At the edge of the view, to workers out of sight that need you' },
    { key: 'closeup', world: true, label: 'Close-up', about: 'A live picture of the character you follow, in its box' },
    { key: 'colors', label: 'Project colours', about: 'Flags and stripes' },
    { key: 'glow', world: true, label: 'Glow', about: 'The light around characters, in the colour of their project' },
  ];
  const LIGHT = [
    { key: 'flicker', label: 'Flickering lamps' },
    { key: 'lamps', label: 'Lamplight', about: 'Light around fires, torches and lamps' },
    { key: 'stars', label: 'Stars', only: '3d' },
    { key: 'clouds', label: 'Clouds of colour', about: 'In the dark behind the rooms' }, // only in a theme with `world.clouds`
    { key: 'surf', label: 'Moving water', about: 'Foam, ripples and mist around the land' }, // only in a theme with `world.shore`
    { key: 'trails', label: 'Trails', about: 'Behind characters that fly' },
  ];
  const PETS = { key: 'pets', label: 'Pets', about: 'Small animals or robots that wander about and visit people' }; // only in a theme with `pets`
  const LIFE = [ // only in a theme with `life`
    { key: 'greetings', label: 'Greetings and chats', about: 'People who meet greet each other, and talk where they rest' },
    { key: 'feelings', label: 'Feelings', about: 'How they feel about their work, over their heads' },
    { key: 'faces', label: 'Faces', about: 'They smile, cry, look tired and more' },
    { key: 'tired', label: 'Tiredness', about: 'Someone whose context is nearly full gets tired' },
  ];
  const ROOMWEAR = { key: 'roomwear', label: 'Clothes of a room', about: 'People change to fit the room they are in' }; // only in a theme with a room that has `wear`
  const TRAFFIC = { key: 'traffic', label: 'Traffic', about: 'Large things that come by on their own, such as a plane or a train' }; // only in a theme with `traffic`
  const PASSING = { key: 'passing', label: 'Moving landscape', about: 'The land outside slides past; without it, it stands still' }; // only in a theme with `world.passing`
  const ACTS = { key: 'acts', label: 'Stunts', about: 'Someone who falls to pieces, loses his head or melts, and gets back together' }; // only in a theme with an `act`
  const TALLY = { key: 'tally', label: 'Marks of finished work', about: 'Things in the world that change when a task is done' }; // only in a theme with a `tally`
  const EFFECTS = [
    { key: 'entrance', label: 'Entrances', about: 'How someone new comes in' },
    { key: 'swap', label: 'Theme changes', about: 'Everyone leaves and a gradient opens on the next world' },
    { key: 'handover', label: 'Hand-overs', about: 'A finished helper brings its result to its session' },
    { key: 'effects', label: 'Room effects', about: 'What happens in a room because of the work done there' },
  ];
  const WEATHER = [
    { key: 'weather', label: 'Weather' },
    { key: 'flash', part: 'weather', label: 'Lightning', about: 'Flashes in a storm' },
  ];
  // One of several. The first is the default.
  const CHOICES = {
    number: { store: 'tinyfolk-number', label: 'Number under characters', list: [['tokens', 'Tokens'], ['dollars', 'Dollars'], ['context', 'Context used'], ['off', 'Off']] },
    // A theme decides how long the cycle takes, or that it has no nights.
    daylight: { store: 'tinyfolk-daylight', label: 'Time of day', list: [['day', 'Day'], ['night', 'Night'], ['cycle', 'Day and night in turn, as fast as the theme says'], ['clock', 'The same time as where you are']] },
    quality: { store: 'tinyfolk-quality', label: 'Quality', list: [['auto', 'Automatic'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] },
    // With the first one, the quality above decides.
    sharpness: { store: 'tinyfolk-sharpness', label: 'Sharpness', about: 'How many pixels are drawn', list: [['', 'By quality'], ['full', 'Full'], ['half', 'Medium'], ['low', 'Low']] },
    shadows: { store: 'tinyfolk-shadows', label: 'Shadows', about: 'About half of all the shapes that are drawn are for the shadows', list: [['', 'By quality'], ['sharp', 'On'], ['off', 'Off']] },
    detail: { store: 'tinyfolk-detail', label: 'Detail', about: 'From how far away shapes get finer', list: [['', 'By quality'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] },
    frames: { store: 'tinyfolk-frames', label: 'Frames a second', about: 'Saves the most power. On a fast screen, All can keep the graphics card busy the whole time', list: [['', 'By quality'], ['view', '60, more while moving'], ['full', 'All'], ['60', '60'], ['30', '30'], ['15', '15']] },
  };
  // What each quality stands for.
  const QUALITIES = {
    high: { sharpness: 'full', shadows: 'sharp', detail: 'high', frames: 'view' },
    medium: { sharpness: 'half', shadows: 'soft', detail: 'medium', frames: '60' },
    low: { sharpness: 'low', shadows: 'off', detail: 'low', frames: '30' },
  };
  const FINE_TUNING = ['sharpness', 'shadows', 'detail', 'frames'];
  const icon = (d) => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const DAY_ICONS = {
    day: icon('<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9"/>'),
    night: icon('<path d="M13.3 9.6A5.7 5.7 0 0 1 6.4 2.7a5.7 5.7 0 1 0 6.9 6.9z"/>'),
    cycle: icon('<path d="M13.5 6.5A5.8 5.8 0 0 0 3 5M2.5 9.5A5.8 5.8 0 0 0 13 11M3 2v3h3M13 14v-3h-3"/>'),
    clock: icon('<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.2 1.4"/>'),
  };
  const ITEMS = [...SHOWN, PETS, ...LIFE, ACTS, TALLY, ...EFFECTS, ...LIGHT, ...WEATHER];
  const HIDDEN = 'tinyfolk-hidden', UNFOLDED = 'tinyfolk-unfolded', OPEN = 'tinyfolk-sidebar';
  const query = new URLSearchParams(location.search);
  const escape = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (id) => document.getElementById(id);

  const readSet = (store) => { try { return new Set(JSON.parse(localStorage.getItem(store)) || []); } catch { return new Set(); } };
  const hidden = readSet(HIDDEN), unfolded = readSet(UNFOLDED);
  // Shadows and detail were switches before; one that was off stays off.
  for (const [old, now] of [['shadows', 'off'], ['detail', 'low']]) if (hidden.delete(old)) { localStorage.setItem(HIDDEN, JSON.stringify([...hidden])); localStorage.setItem(CHOICES[old].store, now); }
  const chosen = {}, picked = new Set(); // picked: what this person chose, so not the default
  for (const [name, c] of Object.entries(CHOICES)) {
    const v = query.get(name) || localStorage.getItem(c.store);
    if (c.list.some(([id]) => id === v)) picked.add(name);
    chosen[name] = picked.has(name) ? v : c.list[0][0];
  }
  let theme = {}, mode = '', changed = () => {}, started = false;

  const on = (key) => !hidden.has(key);
  // The time of day someone picked, or else the one the theme opens with (`day.first`).
  const daylight = (t = theme) => (!picked.has('daylight') && CHOICES.daylight.list.some(([id]) => id === t.day?.first) ? t.day.first : chosen.daylight);

  // ---------- a theme's own weather, by the names it gives ----------

  const weatherKey = (t, kind) => `weather/${t.id || ''}/${kind}`;
  const nameOf = (id, kind) => (typeof kind.label === 'string' && kind.label) || id.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const shows = (kind) => kind && typeof kind === 'object' && (kind.particles || kind.dim || kind.fog || kind.flash);
  function weatherItems() {
    const kinds = Object.entries(theme.weather?.kinds || {}).filter(([, kind]) => shows(kind));
    if (!kinds.length) return [];
    return [WEATHER[0], ...kinds.map(([id, kind]) => ({ key: weatherKey(theme, id), label: nameOf(id, kind), part: 'weather' })), ...(kinds.some(([, k]) => k.flash) ? [WEATHER[1]] : [])];
  }

  // The same for its effects. `"switch": false` leaves out one that is only a part of another.
  const effectKey = (t, id) => `effect/${t.id || ''}/${id}`;
  function effectItems() {
    const own = Object.entries(theme.effects && typeof theme.effects === 'object' ? theme.effects : {}).filter(([, e]) => e && typeof e === 'object' && e.switch !== false);
    return [EFFECTS[0], ...(Object.values(theme.stations || {}).some((s) => s?.room?.wear) ? [ROOMWEAR] : []), ...(theme.pets ? [PETS] : []), ...(FolkTraffic.routesOf(theme).length ? [TRAFFIC] : []), ...(FolkTraffic.passingOf(theme) ? [PASSING] : []), ...(theme.life ? LIFE : []), ...(FolkActs.has(theme) ? [ACTS] : []), ...(FolkTally.rulesOf(theme).length ? [{ ...TALLY, label: FolkTally.label(theme) || TALLY.label }] : []), ...(theme.handover ? [EFFECTS[1]] : []), ...(own.length ? [EFFECTS[2], ...own.map(([id, e]) => ({ key: effectKey(theme, id), label: nameOf(id, e), part: 'effects' }))] : [])];
  }

  // ---------- drawing the sidebar ----------

  // The flat world has only its frames to save on.
  function qualityRows() {
    if (mode !== '3d') return choice('frames', [['', '60, more while moving'], ...CHOICES.frames.list.filter(([v]) => v && v !== 'view')]);
    const open = unfolded.has('g-quality');
    return `${choice('quality')}<div class="hint" id="quality-now" role="status"></div>
      <div class="row fold"><button type="button" data-fold="quality" aria-expanded="${open}" aria-controls="g-quality">More control<small></small></button></div>
      <div class="parts" id="g-quality"${open ? '' : ' hidden'}>${FINE_TUNING.map((name) => choice(name)).join('')}</div>`;
  }
  // What Automatic picked, and how many choices of their own there are.
  function tellQuality() {
    const own = mode === '3d' ? FINE_TUNING.filter((name) => chosen[name]).length : 0;
    $('d-quality').querySelector('summary small').textContent = own ? `${own} changed` : '';
    if (mode !== '3d') return;
    $('quality-now').textContent = chosen.quality === 'auto' ? auto.says() : '';
    $('side-quality').querySelector('[data-fold] small').textContent = own ? `${own} changed` : '';
  }

  const inMode = (i) => !i.only || i.only === mode;
  const check = (i) => `<label class="row${i.part ? ' part' : ''}" title="${escape(i.about)}"><span>${escape(i.label)}</span><input class="toggle" type="checkbox" role="switch" value="${escape(i.key)}"${on(i.key) ? ' checked' : ''}${i.part && !on(i.part) ? ' disabled' : ''}${i.part ? ` data-part="${i.part}"` : ''}></label>`;
  // One with parts is a single line that folds out: its name opens the list, its switch turns all of them off.
  function group(i, parts) {
    const open = unfolded.has(`g-${i.key}`);
    return `<div class="row fold" title="${escape(i.about)}"><button type="button" data-fold="${escape(i.key)}" aria-expanded="${open}" aria-controls="g-${escape(i.key)}">${escape(i.label)}<small></small></button><input class="toggle" type="checkbox" role="switch" aria-label="${escape(i.label)}" value="${escape(i.key)}"${on(i.key) ? ' checked' : ''}></div>
      <div class="parts" id="g-${escape(i.key)}"${open ? '' : ' hidden'}>${parts.map(check).join('')}</div>`;
  }
  function checks(items) {
    const shown = items.filter(inMode);
    return shown.filter((i) => !i.part).map((i) => { const parts = shown.filter((p) => p.part === i.key); return parts.length ? group(i, parts) : check(i); }).join('');
  }
  const choice = (name, list = CHOICES[name].list) => `<label class="row" title="${escape(CHOICES[name].about)}"><span>${CHOICES[name].label}</span><select name="${name}">${list.map(([v, label]) => `<option value="${v}"${v === chosen[name] ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`;
  const dayRow = () => `<div class="row"><span id="day-label">${CHOICES.daylight.label}</span><div class="icons" role="radiogroup" aria-labelledby="day-label">${CHOICES.daylight.list.map(([v, label]) => `<label title="${label}"><input type="radio" name="daylight" value="${v}" aria-label="${label}"${v === daylight() ? ' checked' : ''}><span>${DAY_ICONS[v]}</span></label>`).join('')}</div></div>`;

  const lights = () => LIGHT.filter((i) => (i.key !== 'trails' || theme.world?.travel?.trail) && (i.key !== 'clouds' || theme.world?.clouds) && (i.key !== 'surf' || theme.world?.shore?.foam || theme.world?.shore?.ripples || theme.world?.shore?.billows));
  // Boxes and lists have no light, no weather and nothing to draw faster.
  function draw() {
    const world = !!theme.world;
    $('side-day').innerHTML = world && theme.day !== false ? dayRow() : '';
    $('side-shown').innerHTML = checks(SHOWN.filter((i) => world || !i.world)) + choice('number');
    $('side-effects').innerHTML = checks(effectItems());
    $('side-light').innerHTML = checks(lights()) + checks(weatherItems());
    $('side-quality').innerHTML = qualityRows();
    tellQuality();
    for (const id of ['d-effects', 'd-light', 'd-quality']) $(id).hidden = !world;
    count();
  }

  // A closed group says how much in it is off.
  function count() {
    for (const [id, items] of [['d-shown', SHOWN], ['d-effects', effectItems()], ['d-light', [...lights(), ...weatherItems()]]]) {
      const off = items.filter((i) => inMode(i) && !on(i.key)).length;
      $(id).querySelector('summary small').textContent = off ? `${off} off` : '';
    }
    for (const button of $('side').querySelectorAll('[data-fold]:not([data-fold=quality])')) {
      const off = on(button.dataset.fold) ? $(button.getAttribute('aria-controls')).querySelectorAll('input:not(:checked)').length : 0;
      button.querySelector('small').textContent = off ? `${off} off` : '';
    }
  }

  function apply() {
    for (const { key } of ITEMS) document.body.classList.toggle(`hide-${key}`, !on(key));
    $('side-reset').hidden = !hidden.size;
    $('side-open').classList.toggle('some-off', hidden.size > 0);
    count();
  }

  // '2d' or '3d': what only one of them has shows only there.
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    draw();
  }

  // The theme on the page: its weather and its light have their own switches.
  function setTheme(t) {
    if (t === theme) return;
    theme = t || {};
    draw();
  }

  // ---------- opening and closing ----------

  const isOpen = () => document.body.classList.contains('side-open');
  function toggle(open = !isOpen()) {
    const before = isOpen();
    document.body.classList.toggle('side-open', open);
    $('side').inert = !open; // closed, the Tab key skips it
    $('side-open').setAttribute('aria-expanded', open);
    localStorage.setItem(OPEN, open ? '1' : '');
    if (!open && $('side').contains(document.activeElement)) $('side-open').focus();
    if (started && open !== before) dispatchEvent(new Event('resize')); // the page beside it got another width
  }

  // Bare: only the world, without the header, the settings and the zoom buttons. A reload brings them back.
  const isBare = () => document.body.classList.contains('bare');
  function toggleBare() {
    const bare = document.body.classList.toggle('bare');
    if (bare) $('settings').hidden = $('notes').hidden = true;
    $('bare-hint').hidden = !bare;
    dispatchEvent(new Event('resize'));
  }

  // onChange redraws the page.
  function setup(onChange) {
    changed = onChange;
    const side = $('side');
    for (const d of side.querySelectorAll('details')) {
      d.open = unfolded.has(d.id);
      d.addEventListener('toggle', () => { if (d.open) unfolded.add(d.id); else unfolded.delete(d.id); localStorage.setItem(UNFOLDED, JSON.stringify([...unfolded])); });
    }
    side.addEventListener('click', (e) => {
      const button = e.target.closest('[data-fold]');
      if (!button) return;
      const id = button.getAttribute('aria-controls'), open = !unfolded.has(id);
      if (open) unfolded.add(id); else unfolded.delete(id);
      localStorage.setItem(UNFOLDED, JSON.stringify([...unfolded]));
      button.setAttribute('aria-expanded', open);
      $(id).hidden = !open;
    });
    side.addEventListener('change', (e) => {
      const c = CHOICES[e.target.name], check = e.target.type === 'checkbox' && e.target.closest('details');
      if (c) { chosen[e.target.name] = e.target.value; picked.add(e.target.name); localStorage.setItem(c.store, e.target.value); if (c === CHOICES.quality) auto.begin(); tellQuality(); }
      else if (check) {
        if (e.target.checked) hidden.delete(e.target.value); else hidden.add(e.target.value);
        localStorage.setItem(HIDDEN, JSON.stringify([...hidden]));
        for (const part of side.querySelectorAll(`[data-part="${CSS.escape(e.target.value)}"]`)) part.disabled = !e.target.checked;
      } else return;
      apply();
      changed();
    });
    $('side-reset').onclick = () => { hidden.clear(); localStorage.removeItem(HIDDEN); draw(); apply(); changed(); };
    $('side-open').onclick = () => toggle();
    $('side-close').onclick = () => toggle(false);
    document.addEventListener('keydown', (e) => {
      const panelOpen = !$('settings').hidden || !$('notes').hidden; // Esc closes that one first
      if (e.key === 'Escape' && !panelOpen && side.contains(document.activeElement)) toggle(false);
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input:not([type=checkbox], [type=radio]), textarea, select, dialog')) return;
      if (e.key.toLowerCase() === 'u') toggleBare();
      if (e.key === ',') { if (isBare()) { toggleBare(); toggle(true); } else toggle(); }
    }, true);
    draw();
    apply();
    toggle(query.has('settings') || localStorage.getItem(OPEN) === '1'); // ?settings opens it, for a bookmark or a screenshot
    started = true;
    requestAnimationFrame(() => document.body.classList.add('slides')); // not while the page loads
    document.body.addEventListener('transitionend', (e) => { if (e.target === document.body && ['--bar', '--side'].includes(e.propertyName)) dispatchEvent(new Event('resize')); }); // the page has its new size
  }

  // ---------- quality ----------

  const SHARPNESS = { full: 1, half: 0.7, low: 0.45 }, SHADOWS = { sharp: 4096, soft: 2048, off: 0 }, DETAIL = { high: 1, medium: 0.6, low: 0 };
  const set = (name) => chosen[name] || QUALITIES[mode !== '3d' ? 'high' : chosen.quality === 'auto' ? auto.level() : chosen.quality][name];
  // The shortest time between two frames, 0 for as fast as the screen. moving: someone moves the view, where every frame shows.
  const frameMs = (moving = false) => (set('frames') === 'full' || (moving && set('frames') === 'view') ? 0 : 1000 / (Number(set('frames')) || 60));
  const auto = globalThis.FolkAutoQuality.create({ levels: Object.keys(QUALITIES), frameMs, onChange: () => tellQuality() });

  globalThis.FolkShow = {
    on, setup, setTheme, setMode, weatherOn: (t, kind) => on(weatherKey(t, kind)), effectOn: (t, id) => on(effectKey(t, id)),
    number: () => chosen.number, daylight,
    // Sharpness is a part of all pixels, shadows how many pixels their picture is wide, detail as levelFor in pieces3d.js takes it.
    sharpness: () => SHARPNESS[set('sharpness')], shadowSize: () => SHADOWS[set('shadows')], detail: () => DETAIL[set('detail')], frameMs,
    drew: (at, busy) => { if (mode === '3d' && chosen.quality === 'auto') auto.drew(at, busy); },
  };
})();
