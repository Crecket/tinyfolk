// The loading screen: covers the page under the header until the view behind it is complete, then fades away.
// swap() uses the same screen as a curtain between two themes, or between 2D and 3D: a gradient that opens when the next world is there.
// Plain script that sets globalThis.FolkLoading. watch(stage) asks stage() every frame for { part: 0 to 1, text }, or null when all is ready.
(() => {
  const FADE_MS = 450;
  const GIVE_UP_MS = 30000; // never hide a page that did load behind a stuck screen
  const READY_MS = Number(new URLSearchParams(location.search).get('patience')) * 1000 || 20000; // the next world may take this long before the curtain closes anyway; tests on slow computers give it more
  const COVER_MS = 500, OPEN_MS = 800; // the curtain: how long it takes to close and to open
  let box = null, watching = false, swapping = null, shown = 0, since = 0;

  // A small floor of blocks that rise one after another, like a room being built.
  function blocks() {
    const out = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
      const px = 60 + (x - y) * 18, py = 34 + (x + y) * 9;
      out.push(`<g style="animation-delay:${(x + y) * 0.13}s"><path class="top" d="M${px} ${py - 9}l18 9-18 9-18-9z"/><path class="left" d="M${px - 18} ${py}l18 9v12l-18-9z"/><path class="right" d="M${px + 18} ${py}l-18 9v12l18-9z"/></g>`);
    }
    return `<svg viewBox="0 0 120 100" width="150" height="125" aria-hidden="true">${out.join('')}</svg>`;
  }

  function open(kind = '') {
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'loading';
    box.className = kind;
    box.setAttribute('role', 'status');
    box.innerHTML = `${blocks()}<div class="text"></div><div class="bar"><i></i></div>`;
    document.body.append(box);
    shown = 0; since = performance.now();
  }

  function close() {
    const old = box;
    box = null;
    old.classList.add('out');
    setTimeout(() => old.remove(), FADE_MS);
  }

  function watch(stage) {
    if (new URLSearchParams(location.search).get('loading') === 'off') return; // for pictures
    if (watching || swapping) return;
    if (!stage()) return;
    watching = true;
    open();
    const step = () => {
      const now = stage();
      if (!now || performance.now() - since > GIVE_UP_MS) { watching = false; close(); return; }
      box.style.top = `${document.querySelector('header').getBoundingClientRect().bottom}px`;
      shown = Math.max(shown, now.part); // the bar never runs back
      box.querySelector('.bar i').style.transform = `scaleX(${shown})`;
      const text = box.querySelector('.text');
      if (text.textContent !== now.text) text.textContent = now.text;
      requestAnimationFrame(step);
    };
    step();
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const place = () => { box.style.top = `${document.querySelector('header').getBoundingClientRect().bottom}px`; };

  // theme: the one to come, for the colours. ready(): makes the next world while this one goes on, a promise; part(): how far that is.
  // leave(): sends everyone off and returns how many ms that takes. change(): puts the next world there. stage: as for watch. settled(): the next world is complete.
  // A second swap while one runs only replaces what comes out of it.
  async function swap(next) {
    if (swapping) { swapping = next; if (box) FolkLook.paint(box, next.theme); return; }
    swapping = next;
    try {
      do { next = swapping; await soon(next); } while (swapping !== next);
      const quick = matchMedia('(prefers-reduced-motion: reduce)').matches, cover = quick ? 150 : COVER_MS;
      const leaving = next.leave?.() || 0;
      await wait(Math.max(0, leaving - cover * 0.6));
      if (box) { box.remove(); box = null; }
      open('curtain');
      FolkLook.paint(box, swapping.theme);
      place();
      box.style.transitionDuration = `${cover}ms`;
      box.getBoundingClientRect(); // so it starts from nothing
      box.classList.add('closed');
      await wait(cover + 30);
      let done;
      do { done = swapping; if (done !== next) await Promise.race([done.ready?.(), wait(READY_MS)]); done.change(); await covered(done); } while (swapping !== done);
      box.style.transitionDuration = `${quick ? 150 : OPEN_MS}ms`;
      box.classList.remove('closed');
      const old = box;
      box = null;
      setTimeout(() => old.remove(), OPEN_MS + 100);
    } finally { swapping = null; }
  }

  // Waits until the next world is made. The one on the screen goes on, with a small note that says what is coming.
  async function soon(next) {
    let there = false;
    const since = performance.now(), note = document.createElement('div');
    Promise.resolve(next.ready?.()).catch(() => {}).then(() => { there = true; });
    note.id = 'soon'; note.setAttribute('role', 'status');
    note.innerHTML = '<span></span><i></i>';
    note.firstChild.textContent = `Getting ${next.theme.name || 'the next world'} ready`;
    while (!there && swapping === next && performance.now() - since < READY_MS) {
      if (!note.isConnected && performance.now() - since > 250) document.body.append(note);
      note.style.setProperty('--part', next.part?.() || 0);
      await wait(50);
    }
    note.remove();
  }

  // Holds the curtain until the next world is drawn. The blocks and the bar only show when that takes a while.
  async function covered({ stage, settled }) {
    const since = performance.now();
    for (;;) {
      await wait(60);
      const now = stage(), over = performance.now() - since;
      if ((over > 200 && !now && settled()) || over > GIVE_UP_MS) return;
      box.classList.toggle('slow', over > 700);
      box.querySelector('.bar i').style.transform = `scaleX(${now ? now.part : Math.min(0.9, over / 6000)})`;
      box.querySelector('.text').textContent = now?.text || 'Building the rooms';
    }
  }

  globalThis.FolkLoading = { watch, swap, busy: () => !!swapping };
})();
