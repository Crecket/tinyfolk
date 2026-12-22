// The demo: made-up sessions and helpers that live only in this page, to show tinyfolk without real work going on.
// It runs in the page's global scope. While it runs, `mates` is the demo's own map; the real workers stay up to date in realMates.
// Nothing here is sent anywhere. ?demo starts it with the page, and ?demo=5 runs its story five times as fast, for tests.
(() => {
  const TARGET = 20; // workers on screen, helpers included
  const SESSIONS = 7;
  const MAX_HELPERS = 4; // per session at the same time
  const MAX_ALERTS = 2; // more at once would look like an emergency
  const TICK_MS = 200;
  const FINISHED_SHOWN = 5; // as many as the server keeps

  // ---------- the made-up work ----------

  // Every task has what the session says along the way, and helpers as [type, what it reports].
  const PROJECTS = [
    { folder: '/home/demo/webshop', color: '#5b9bd5', files: ['src/cart.ts:code', 'src/checkout.tsx:markup', 'test/cart.test.ts:test', 'styles/shop.css:style', 'data/products.csv:data', 'README.md:docs', 'package.json:config'], tasks: [
      { title: 'Discount codes in the cart', says: ['Finding out where the cart adds up prices.', 'Adding a field for a discount code.', 'Codes work, now testing expired ones.', 'Discount codes are done and tested.'],
        helpers: [['Explore', 'Prices are added up in two places, cart and checkout.'], ['general-purpose', 'Wrote 9 tests for discount codes, all pass.'], ['code-reviewer', 'One rounding mistake found, the rest looks good.']] },
      { title: 'Checkout is slow on phones', says: ['Measuring what makes the checkout slow.', 'The product pictures are far too big.', 'Making smaller pictures for phones.', 'The checkout now loads twice as fast.'],
        helpers: [['Explore', 'Found 14 pictures larger than 2 MB.'], ['general-purpose', 'All product pictures have a small version now.'], ['Plan', 'Best order: pictures first, then the scripts.']] },
      { title: 'Order confirmation mail', says: ['Looking at how orders are saved.', 'Writing the text of the mail.', 'Mails go out, checking how they look.'],
        helpers: [['general-purpose', 'The mail shows all products and the total.'], ['Explore', 'Orders are saved in one place, easy to hook into.']] },
    ] },
    { folder: '/home/demo/space-game', color: '#c55a8f', files: ['src/engine.rs:code', 'src/enemies.rs:code', 'tests/collision.rs:test', 'levels/level-3.json:config', 'art/ship.png:image', 'docs/design.md:docs'], tasks: [
      { title: 'Enemies fly through walls', says: ['Trying to make the bug happen.', 'Fast enemies skip the wall between two frames.', 'Checking the whole path of a move now.', 'Enemies stop at walls again.'],
        helpers: [['Explore', 'The wall check only looks at the end of a move.'], ['general-purpose', 'Added a test with a very fast enemy.'], ['code-reviewer', 'The fix is right and costs almost no speed.']] },
      { title: 'A boss for level 3', says: ['Planning how the boss should fight.', 'The boss flies and shoots in three phases.', 'Tuning it, it was much too hard.', 'The boss is in and can be beaten.'],
        helpers: [['Plan', 'Three phases, each one with a new attack.'], ['general-purpose', 'The laser attack works and has a warning flash.'], ['general-purpose', 'Boss health bar added at the top.'], ['Explore', 'Level 3 has room for a boss after the last gate.']] },
      { title: 'Save games', says: ['Deciding what a save game must hold.', 'Saving works, loading is next.', 'Save and load both work.'],
        helpers: [['general-purpose', 'Old save files still load.'], ['code-reviewer', 'A broken save file no longer stops the game.']] },
    ] },
    { folder: '/home/demo/recipes', color: '#70ad47', files: ['app/recipes.py:code', 'app/search.py:code', 'tests/test_search.py:test', 'templates/recipe.html:markup', 'data/recipes.sqlite:data', 'config.toml:config'], tasks: [
      { title: 'Search by ingredient', says: ['Reading how the search works now.', 'Building a list of all ingredients.', 'Search finds recipes by what is in the fridge.', 'Done, with tests for typing mistakes.'],
        helpers: [['Explore', 'Ingredients are plain text, they need splitting.'], ['general-purpose', 'Split 1,240 ingredients, 11 need a second look.'], ['general-purpose', 'Search answers in 20 ms now.'], ['Plan', 'Add the new table first, then move the search over.']] },
      { title: 'Print a recipe on one page', says: ['Checking what the print page looks like.', 'Hiding the menu and shrinking pictures.', 'Every recipe fits on one page.'],
        helpers: [['general-purpose', 'Tried 30 recipes, all fit on one page.'], ['Explore', 'The print style is missing on two pages.']] },
      { title: 'Move to the new database', says: ['Making a copy before anything changes.', 'Moving the recipes over.', 'Comparing old and new, one by one.', 'All recipes moved, nothing lost.'],
        helpers: [['Plan', 'Copy, move, compare, and only then switch.'], ['general-purpose', 'All 860 recipes are the same in both.'], ['code-reviewer', 'The way back is written down and works.']] },
    ] },
    { folder: '/home/demo/weather-station', color: '#e07b39', files: ['src/sensor.py:code', 'src/report.js:code', 'web/index.html:markup', 'data/may.csv:data', 'docs/wiring.md:docs', 'test/sensor.test.js:test', 'settings.yaml:config'], tasks: [
      { title: 'Rain graph for the last week', says: ['Looking for the rain numbers.', 'Drawing the first graph.', 'Adding days without rain, they were missing.', 'The rain graph is on the front page.'],
        helpers: [['Explore', 'Rain is measured every ten minutes since May.'], ['general-purpose', 'The graph also works on a small screen.'], ['general-purpose', 'Dry days show as zero now.']] },
      { title: 'Warn when a sensor stops', says: ['Finding out how a dead sensor looks.', 'A sensor that is quiet for an hour gets a warning.', 'Warnings work, tested with the plug out.'],
        helpers: [['general-purpose', 'The warning comes after one hour and only once.'], ['code-reviewer', 'Clear code, one name could be better.'], ['Explore', 'Two sensors were quiet for days last month.']] },
    ] },
  ];

  // What each activity shows next to its verb. `files` picks one of the project's files, with `text` only one people write by hand.
  const WORK = {
    thinking: {}, compacting: {}, planning: { tool: 'TodoWrite' }, asking: { tool: 'AskUserQuestion' }, delegating: { tool: 'Agent' }, reporting: { tool: 'SubagentHandback' },
    reading: { tool: 'Read', files: true }, editing: { tool: 'Edit', files: true, text: true }, writing: { tool: 'Write', files: true, text: true },
    searching: { tool: 'Grep', details: ['TODO', 'total', 'onClick', 'import', 'load('] },
    running: { tool: 'Bash', details: ['node server.js', 'python app.py', 'docker compose'] },
    testing: { tool: 'Bash', details: ['npm test', 'npx vitest', 'pytest', 'cargo test'] },
    building: { tool: 'Bash', details: ['npm run', 'cargo build', 'make'] },
    installing: { tool: 'Bash', details: ['npm install', 'pip install'] },
    git: { tool: 'Bash', details: ['git status', 'git diff', 'git commit', 'gh pr'] },
    web: { tool: 'WebFetch', details: ['developer.mozilla.org', 'nodejs.org', 'docs.python.org', 'doc.rust-lang.org'] },
    tool: { tool: 'mcp__docs__search' },
  };
  // How often each kind of worker does what, compared with its other work.
  const HABITS = {
    main: { reading: 4, editing: 4, thinking: 2, searching: 2, writing: 2, running: 2, testing: 2, git: 1.5, planning: 1.5, building: 1, web: 1, installing: 0.6, tool: 0.6, compacting: 0.4 },
    Explore: { reading: 5, searching: 5, web: 2, tool: 0.5 },
    Plan: { planning: 3, reading: 3, searching: 2, thinking: 1, web: 1 },
    'general-purpose': { editing: 4, testing: 3, writing: 2, running: 2, reading: 2, building: 1, installing: 0.5, git: 0.5, web: 0.5 },
    'code-reviewer': { reading: 4, git: 2, testing: 2, searching: 2, thinking: 1 },
  };
  const EMPTY_ROOM = 3; // work in a room where nobody of the project is counts this much more, so every room gets used

  const between = (min, max) => min + Math.random() * (max - min);
  const whole = (min, max) => Math.floor(between(min, max + 1));
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function weighted(options) { // [[value, weight], ...]
    let r = Math.random() * options.reduce((sum, [, weight]) => sum + weight, 0);
    return (options.find(([, weight]) => (r -= weight) < 0) || options[0])[0];
  }

  // ---------- the cast ----------

  let show = null; // what is running now: see start()
  const running = () => !!show;
  const ownOf = (id) => settings.projects?.[id] || {};
  const isDemoProject = (id) => PROJECTS.some((p) => p.folder === id);
  const cast = () => [...mates.values()];
  const helpersOf = (id) => cast().filter((m) => m.parent === id && m.state !== 'done');

  // A free name from the theme the worker shows in, as the server gives real workers.
  function nameFor(m) {
    const theme = themeFor(m.projectId);
    const names = Array.isArray(theme.names) ? theme.names.filter((n) => typeof n === 'string' && n) : [];
    const taken = new Set(cast().filter((o) => o !== m).map((o) => o.name));
    if (names.includes(m.name) && !taken.has(m.name)) return m.name;
    const free = names.filter((n) => !taken.has(n));
    return pick(free.length ? free : names) || `Agent ${m.id.split('-').pop()}`;
  }

  // The same fields as a worker from the server. Its story, which only the demo needs, is kept apart in show.stories.
  function add(project, fields, story) {
    const id = `demo-${++show.count}`;
    const own = ownOf(project.folder);
    const m = {
      id, parent: null, role: fields.parent ? 'sub' : 'main', tag: null, name: null, title: null, type: null, background: false,
      projectId: project.folder, project: own.name || folderName(project.folder), color: own.color || project.color, cwd: null, host: null,
      state: 'sleepy', activity: 'thinking', tool: null, target: null, detail: null, hue: whole(0, 359), born: Date.now(), last: Date.now(), ...fields,
    };
    m.name = nameFor(m);
    mates.set(id, m);
    show.stories.set(id, { project, wait: 0, ...story });
    return m;
  }

  function change(m, fields, seconds) {
    // How a turn ended, as the server tells it: mostly well, now and then not.
    const ends = fields.state === 'sleepy' ? (Math.random() < 0.8 ? 'done' : Math.random() < 0.5 ? 'failed' : 'stopped') : fields.state === 'done' && m.parent ? 'done' : null;
    if (fields.state) m.asked = fields.state === 'alert' ? Date.now() : null;
    Object.assign(m, fields, { last: Date.now(), turn: ends && { result: ends, at: Date.now() } });
    const share = (m.context?.share ?? Math.random() * 0.9) + Math.random() * 0.03; // fills up, and starts over when it is compacted
    m.context = { share: share > 1 ? 0.1 : share, limit: 367e3, used: Math.round((share > 1 ? 0.1 : share) * 367e3) };
    show.stories.get(m.id).wait = seconds;
    show.changed = true;
  }

  function work(m, activity, seconds, detail = null) {
    if (m.state === 'working') m.outcome = { activity: m.activity, ok: Math.random() < 0.75, at: Date.now() }; // how the work before this ended
    const { tool = null, files, text, details } = WORK[activity];
    let target = null;
    if (files) {
      const [path, kind] = pick(show.stories.get(m.id).project.files.filter((f) => !text || !/:(image|data)$/.test(f))).split(':');
      const file = path.split('/').pop();
      target = { file, ext: file.split('.').pop(), dir: path.split('/').slice(0, -1).join('/'), kind };
    }
    change(m, { state: 'working', activity, tool, target, detail: detail || (details ? pick(details) : null) }, seconds);
  }

  function nextWork(m) {
    const theme = themeFor(m.projectId);
    const roomOf = (o) => L.station(theme, o);
    const busy = new Set(cast().filter((o) => o !== m && o.projectId === m.projectId).map(roomOf));
    const habits = Object.entries(HABITS[m.type || 'main']);
    const activity = weighted(habits.map(([a, weight]) => [a, busy.has(roomOf({ state: 'working', activity: a })) ? weight : weight * EMPTY_ROOM]));
    work(m, activity, activity === 'thinking' ? between(3, 7) : between(5, 14));
  }

  function forgetWorker(id) {
    mates.delete(id);
    show.stories.delete(id);
    forget(id);
    show.changed = true;
  }

  // ---------- the story ----------

  // A session on the task that was not shown for the longest time, in the project with the fewest sessions.
  function addSession() {
    const sessionsIn = (p) => cast().filter((m) => !m.parent && m.projectId === p.folder).length;
    const fewest = Math.min(...PROJECTS.map(sessionsIn));
    const project = pick(PROJECTS.filter((p) => sessionsIn(p) === fewest));
    const lastShown = (t) => show.told.get(t) || 0;
    const task = [...project.tasks].sort((a, b) => lastShown(a) - lastShown(b))[0];
    show.told.set(task, show.count + 1);
    return add(project, { title: task.title }, { task, said: 0, sent: whole(0, 9), turns: whole(1, 3), steps: whole(8, 15), wait: between(2, 4) });
  }

  function addHelper(parent) {
    const story = show.stories.get(parent.id);
    const [type, report] = story.task.helpers[story.sent++ % story.task.helpers.length];
    const helper = add(story.project, { parent: parent.id, type, background: Math.random() < 0.5, state: 'working' }, { report, steps: whole(7, 14), wait: between(2, 5) });
    show.changed = true;
    return helper;
  }

  function saySummary(m, story) {
    const text = story.task.says[Math.min(story.said++, story.task.says.length - 1)];
    if (m.summary?.text !== text) m.summary = { text, at: Date.now() };
  }

  const alerts = () => cast().filter((m) => m.state === 'alert').length;
  function needYou(m) {
    if (alerts() >= MAX_ALERTS || Math.random() > 0.05) return false;
    if (!m.parent && Math.random() < 0.5) { work(m, 'asking', 4); show.stories.get(m.id).asks = true; }
    else change(m, { state: 'alert', activity: 'running', tool: 'Bash', target: null, detail: pick(WORK.running.details) }, between(10, 22));
    return true;
  }

  function sessionStep(m, story) {
    if (m.state === 'done') { forgetWorker(m.id); return; }
    if (story.asks) { story.asks = false; change(m, { state: 'alert' }, between(10, 22)); return; }
    if (story.calls) { story.calls = false; addHelper(m); } // the call was shown first, now the helper is there
    if (m.state === 'sleepy') { work(m, 'thinking', between(3, 6)); return; } // you sent it a message
    const helpers = helpersOf(m.id);
    if (--story.steps <= 0 && helpers.every((h) => h.background)) { endTurn(m, story, helpers.length > 0); return; }
    if (story.steps % 5 === 0) saySummary(m, story);
    if (story.steps > 3 && helpers.length < MAX_HELPERS && show.live < TARGET && Math.random() < 0.7) {
      work(m, 'delegating', between(2, 4), story.task.helpers[story.sent % story.task.helpers.length][0]);
      story.calls = true;
      show.live++;
      return;
    }
    if (!needYou(m)) nextWork(m);
  }

  // Rests until you write again, or leaves after its last turn. With helpers in the background it stays for them.
  function endTurn(m, story, waits) {
    if (--story.turns <= 0 && !waits) { change(m, { state: 'done' }, 4); return; }
    story.steps = whole(8, 15);
    saySummary(m, story);
    change(m, { state: 'sleepy' }, between(15, 35));
  }

  function helperStep(m, story) {
    if (m.state === 'done') { forgetWorker(m.id); return; }
    if (m.activity === 'reporting') {
      const parent = mates.get(m.parent);
      const entry = { id: m.id, name: m.name, at: Date.now(), tokens: null, text: story.report };
      if (parent) parent.finished = [entry, ...(parent.finished || [])].slice(0, FINISHED_SHOWN);
      change(m, { state: 'done', said: story.report }, 9);
      return;
    }
    if (--story.steps <= 0) work(m, 'reporting', between(3, 6));
    else if (!needYou(m)) nextWork(m);
  }

  // The first scene: most of the crew is there already, each somewhere halfway its work. The rest arrives later.
  function openingScene() {
    for (let i = 0; i < SESSIONS - 1; i++) {
      const m = addSession(), story = show.stories.get(m.id);
      story.steps = whole(5, 16);
      saySummary(m, story);
      if (i === SESSIONS - 2) { change(m, { state: 'sleepy' }, between(8, 20)); continue; }
      nextWork(m);
      for (let n = i % 2 ? 2 : 3; n > 0; n--) { const h = addHelper(m); show.stories.get(h.id).steps = whole(3, 14); nextWork(h); }
    }
    for (const story of show.stories.values()) story.wait = between(1, 12); // not in step
    for (const id of mates.keys()) known.add(id);
    clearWorlds();
  }

  function tick() {
    const now = performance.now();
    const seconds = Math.min(1, (now - show.at) / 1000) * show.speed; // a page in the background does not catch up all at once
    show.at = now;
    if (!pageTheme.id) return; // the first message from the server brings the themes
    if (!mates.size) openingScene();
    followSettings();
    show.live = cast().filter((m) => m.state !== 'done').length;
    for (const m of cast()) {
      const story = show.stories.get(m.id);
      if ((story.wait -= seconds) > 0) continue;
      (m.parent ? helperStep : sessionStep)(m, story);
    }
    show.nextSession -= seconds;
    if (show.nextSession <= 0) {
      show.nextSession = between(4, 12);
      if (cast().filter((m) => !m.parent).length < SESSIONS) { addSession(); show.changed = true; }
    }
    if (show.changed) { show.changed = false; render(); }
  }

  // ---------- settings: what you change about a demo project stays in this page ----------

  // Called by saveSettings. True: the change is about the demo's projects or their panels, so it must not be saved.
  function keeps(change) {
    if (!show || !(change.order || change.snaps || Object.keys(change.projects || {}).some(isDemoProject))) return false;
    const { order, snaps, projects = {} } = change;
    if (order) show.own.order = order;
    if (snaps) show.own.snaps = snaps;
    for (const [id, p] of Object.entries(projects)) show.own.projects[id] = { ...show.own.projects[id], ...p };
    show.settings = null;
    followSettings();
    render();
    return true;
  }

  // Puts the demo's own choices over the page's settings again after the server sent new ones, and names and colours follow.
  function followSettings() {
    if (show.settings === settings) return;
    if (settings.order !== show.own.order) show.real.order = settings.order;
    if (settings.snaps !== show.own.snaps) show.real.snaps = settings.snaps;
    show.settings = settings = { ...settings, ...show.own, projects: { ...settings.projects, ...show.own.projects } };
    for (const m of cast()) {
      const own = ownOf(m.projectId);
      Object.assign(m, { project: own.name || folderName(m.projectId), color: own.color || show.stories.get(m.id).project.color, name: nameFor(m) });
    }
    show.changed = true;
  }

  // The settings without the demo's choices, for when it stops.
  function realSettings() {
    followSettings();
    const projects = Object.fromEntries(Object.entries(settings.projects || {}).filter(([id]) => !isDemoProject(id)));
    return { ...settings, ...show.real, projects };
  }

  // ---------- on and off ----------

  // Everyone on screen goes at once, instead of walking out between the ones that take their place.
  function clearWorlds() {
    for (const w of [world, ...[...panels.values()].map((p) => p.world)]) w?.clear();
    lastBusy.clear();
  }

  function label() {
    const el = document.createElement('div');
    el.id = 'demo-label';
    el.innerHTML = 'Demo<i>, not real agents</i>. <button class="link">Stop</button>';
    el.querySelector('button').onclick = stop;
    document.getElementById('status').append(el);
    return el;
  }

  function start() {
    if (show) return;
    const speed = Math.min(20, Math.max(1, Number(new URLSearchParams(location.search).get('demo')) || 1));
    show = {
      speed, at: performance.now(), count: 0, live: 0, nextSession: 5, changed: true,
      stories: new Map(), // worker id -> its project, seconds until its next step, and what is left of its work
      told: new Map(), // task -> when it was last used, so tasks take turns
      own: { projects: {} }, real: {}, settings: null, // changes to demo projects, the page's own order and snaps, and the settings object they were last put into
      focus: focusId, label: label(),
    };
    mates = new Map();
    clearWorlds();
    show.timer = setInterval(tick, TICK_MS);
    tick();
    render();
  }

  function stop() {
    if (!show) return;
    clearInterval(show.timer);
    show.label.remove();
    for (const id of mates.keys()) forget(id);
    settings = realSettings();
    focusId = show.focus;
    localStorage.setItem('mates-focus', focusId);
    show = null;
    mates = realMates;
    for (const id of mates.keys()) known.add(id);
    clearWorlds();
    const url = new URL(location.href); // a reload must not start it again
    if (url.searchParams.has('demo')) { url.searchParams.delete('demo'); history.replaceState(history.state, '', url); }
    render();
  }

  globalThis.MatesDemo = { start, stop, running, keeps };
})();
