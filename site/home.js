// The homepage's switch between the worlds, and the three people of the browser extension that walk over it.
(async () => {
  const page = document.documentElement, button = document.getElementById('walkers'), choose = document.getElementById('worlds');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, small = innerWidth < 700;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function show(world) {
    page.dataset.world = world;
    for (const a of document.querySelectorAll('[data-demo]')) a.href = `/demo?theme=${world}`;
  }
  show(page.dataset.world);
  const { themes, meta } = await Folk.ready;

  // ---------- the switch ----------

  // As in Tinyfolk itself: everyone leaves, a gradient in the colours of the next world covers the change, and new people appear.
  let wanted = page.dataset.world, busy = false;
  async function swap() {
    if (busy) return;
    busy = true;
    const curtain = document.createElement('div');
    curtain.className = 'curtain';
    curtain.setAttribute('aria-hidden', 'true');
    try {
      while (wanted !== page.dataset.world) {
        const next = wanted, picture = document.querySelector(`img.in-${next}`); // none when nobody took one yet
        if (picture) picture.loading = 'eager';
        const ready = Promise.race([Promise.resolve(picture?.decode()).catch(() => {}), wait(3000)]);
        if (!curtain.isConnected) await Folk.leave();
        curtain.style.background = `linear-gradient(160deg, ${[themes[next].swap?.gradient || []].flat().filter((c) => /^#[0-9a-f]{3,8}$/i.test(c)).concat('#000', '#000').slice(0, 3).join(', ')})`;
        page.append(curtain);
        curtain.getBoundingClientRect(); // so it starts from nothing
        curtain.style.opacity = 1;
        await Promise.all([wait(calm ? 160 : 520), ready]);
        show(next);
        Folk.fill(themes[next]);
        walkers.renew();
        await wait(150);
      }
      curtain.style.opacity = 0;
      await wait(calm ? 160 : 520);
    } finally { curtain.remove(); busy = false; }
    if (wanted !== page.dataset.world) swap(); // chosen while the curtain went up
  }
  const worlds = [...choose.querySelectorAll('[data-id]')].map((name) => themes[name.dataset.id]); // in the order of the build
  choose.addEventListener('click', () => FolkThemePicker.open(worlds, wanted, (id) => { FolkSync.choose(id); wanted = id; swap(); }));
  FolkSync.follow(worlds.map((t) => t.id), (id) => { if (id !== wanted) { wanted = id; swap(); } });

  // ---------- the extension ----------

  // The real thing, with three made-up agents. They come when the people at the top are out of view, so there is never a crowd.
  const TASKS = [
    { state: 'working', activity: 'editing', target: { file: 'home.css', ext: 'css', dir: '', kind: 'code' } }, { state: 'working', activity: 'reading', target: { file: 'README.md', ext: 'md', dir: '', kind: 'docs' } },
    { state: 'working', activity: 'testing', target: null }, { state: 'alert', activity: 'asking', target: null }, { state: 'working', activity: 'searching', target: null },
  ];
  const FOLK = [{ name: 'Pip', type: null, role: 'main' }, { name: 'Wren', type: 'Explore', role: 'sub' }, { name: 'Moss', type: 'general-purpose', role: 'sub' }].slice(0, small ? 2 : 3);
  const agents = new Map(FOLK.map((f, i) => [f.name, { id: f.name, parent: null, project: 'your project', color: '#d4a64a', hue: i * 120, born: Date.now() + i, last: Date.now(), ...f, ...TASKS[i] }]));
  const walkers = {
    on: !calm, away: false, walk: null, turn: 0,
    update() { this.walk?.update(themes[page.dataset.world], meta, agents, { size: small ? 's' : 'm', area: 'full', jumping: !small, when: 'always' }); },
    refresh() {
      const here = this.on && this.away;
      if (here && !this.walk) { this.walk = FolkWalk.create(); this.walk.host.setAttribute('aria-hidden', 'true'); this.update(); }
      if (!here && this.walk) { this.walk.destroy(); this.walk = null; }
      button.textContent = this.on ? 'Send them away' : 'Let them walk here';
      button.setAttribute('aria-pressed', String(this.on));
    },
    renew() { this.walk?.destroy(); this.walk = null; this.refresh(); },
  };
  button.addEventListener('click', () => { walkers.on = !walkers.on; walkers.refresh(); });
  new IntersectionObserver(([e]) => { walkers.away = !e.isIntersecting; walkers.refresh(); }).observe(document.getElementById('folk'));
  setInterval(() => {
    if (!walkers.walk) return;
    const who = [...agents.values()][walkers.turn++ % agents.size], waits = [...agents.values()].some((a) => a !== who && a.state === 'alert');
    const tasks = TASKS.filter((t) => t.activity !== who.activity && !(waits && t.state === 'alert'));
    agents.set(who.id, { ...who, ...tasks[Math.floor(Math.random() * tasks.length)], last: Date.now() });
    walkers.update();
  }, 7000);
})();

// A button on each block of commands that copies it. Without script or permission they can still be selected.
if (navigator.clipboard) for (const pre of document.querySelectorAll('pre')) {
  const box = document.createElement('div'), button = document.createElement('button');
  box.className = 'copy'; button.type = 'button'; button.textContent = 'Copy';
  button.setAttribute('aria-label', `Copy: ${pre.dataset.name}`);
  pre.replaceWith(box); box.append(pre, button);
  button.onclick = async () => {
    try { await navigator.clipboard.writeText(pre.textContent); button.textContent = 'Copied'; } catch { button.textContent = 'Not copied'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 2000);
  };
}

// The row of worlds. All its pictures load when it comes near, so none is still empty when it drifts in.
{
  const row = document.querySelector('.tiles');
  new IntersectionObserver(([e], seen) => {
    if (!e.isIntersecting) return;
    seen.disconnect();
    for (const picture of row.querySelectorAll('img')) picture.loading = 'eager';
  }, { rootMargin: '800px' }).observe(row);
  // With the Tab key it stands still and scrolls to the world that has the focus. Afterwards it goes back, or the end of the row would show.
  row.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  row.addEventListener('focusout', (e) => { if (!row.contains(e.relatedTarget) && getComputedStyle(row).overflowX === 'hidden') row.scrollLeft = 0; });
}
