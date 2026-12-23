// Picks the quality of the 3D world by how fast it is really drawn: it goes a step down when frames take too long, and tries a
// step up again after a long smooth time. Plain script that sets globalThis.FolkAutoQuality.
(() => {
  const WINDOW_MS = 4000; // looks at this much time at once
  const SLOW_WINDOWS = 2; // a step down only when this many in a row were slow
  const SLOW_MS = 24, SMOOTH_MS = 19; // a frame in the middle of the row; slower than about 42 a second is too slow
  const PAUSE_MS = 300; // a longer gap is a hidden page or a world being built, not a slow frame
  const TRY_AGAIN_MS = 5 * 60000; // smooth for this long before a step up; twice as long after every step up that failed
  const GAIN = 0.92; // a step down has to make frames at least this much shorter, or it was not the drawing that was slow
  const STORE = 'tinyfolk-quality-auto', NAMES = { high: 'High', medium: 'Medium', low: 'Low' };

  // levels: from best to lowest. frameMs(): the shortest time between frames that the settings allow, or 0.
  function create({ levels, frameMs, onChange }) {
    let level = Math.max(0, levels.indexOf(localStorage.getItem(STORE)));
    let times = [], last = 0, since = 0, slow = 0, smoothFor = 0, wait = TRY_AGAIN_MS, tried = false, before = 0, helpless = false;

    function restart() { times = []; since = 0; }
    function begin() { restart(); last = slow = smoothFor = before = 0; wait = TRY_AGAIN_MS; tried = helpless = false; }
    function go(to) { level = to; localStorage.setItem(STORE, levels[to]); restart(); slow = smoothFor = 0; onChange(); }

    // Called for every frame that is drawn. busy: the world is being built, so it says nothing.
    function drew(at, busy) {
      const took = at - last;
      last = at;
      if (busy || took > PAUSE_MS) { restart(); return; }
      since ||= at;
      times.push(took);
      if (at - since < WINDOW_MS) return;
      const middle = times.sort((a, b) => a - b)[times.length >> 1], least = frameMs();
      restart();
      judge(middle, Math.max(SLOW_MS, least * 1.4), Math.max(SMOOTH_MS, least * 1.2));
    }

    function judge(ms, tooSlow, smooth) {
      if (before) { // the first look after a step down
        const helped = ms < before * GAIN || ms <= smooth;
        before = 0;
        if (!helped && level > 0) { helpless = true; go(level - 1); return; }
      }
      slow = ms > tooSlow ? slow + 1 : 0;
      smoothFor = ms <= smooth ? smoothFor + WINDOW_MS : 0;
      if (slow >= SLOW_WINDOWS && level < levels.length - 1 && !helpless) {
        if (tried) wait *= 2;
        tried = false; before = ms;
        go(level + 1);
      } else if (smoothFor >= wait && level > 0) { tried = true; go(level - 1); }
      else if (smoothFor >= wait) tried = helpless = false;
    }

    const says = () => (helpless ? `Now: ${NAMES[levels[level]]}. Frames are slow, but less quality does not help.` : level ? `Now: ${NAMES[levels[level]]}, because frames took too long` : `Now: ${NAMES[levels[level]]}`);
    return { level: () => levels[level], drew, begin, says };
  }

  globalThis.FolkAutoQuality = { create };
})();
