// The loading screen: covers the page under the header until the view behind it is complete, then fades away.
// Plain script that sets globalThis.MatesLoading. watch(stage) asks stage() every frame for { part: 0 to 1, text }, or null when all is ready.
(() => {
  const FADE_MS = 450;
  const GIVE_UP_MS = 30000; // never hide a page that did load behind a stuck screen
  let box = null, watching = false, shown = 0, since = 0;

  // A small floor of blocks that rise one after another, like a room being built.
  function blocks() {
    const out = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
      const px = 60 + (x - y) * 18, py = 34 + (x + y) * 9;
      out.push(`<g style="animation-delay:${(x + y) * 0.13}s"><path class="top" d="M${px} ${py - 9}l18 9-18 9-18-9z"/><path class="left" d="M${px - 18} ${py}l18 9v12l-18-9z"/><path class="right" d="M${px + 18} ${py}l-18 9v12l18-9z"/></g>`);
    }
    return `<svg viewBox="0 0 120 100" width="150" height="125" aria-hidden="true">${out.join('')}</svg>`;
  }

  function open() {
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'loading';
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
    if (watching) return;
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

  globalThis.MatesLoading = { watch };
})();
