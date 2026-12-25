// Walking folk on a website: pixel folk walk on the top edges of the page's boxes (headers, headings, images,
// cards) and along the bottom of the window. Plain script that sets globalThis.FolkWalk; content.js uses it.
// It reads only where elements are (their boxes and whether they are pinned), never their text, and draws on one
// see-through canvas inside a shadow root, so the page's own DOM is left alone. With jumping off they only use the bottom. Clicks pass through except on a person.
(function () {
  'use strict';

  const S = () => globalThis.FolkSprite;
  const L = () => globalThis.FolkLook;

  const MAX_SHOWN = 6;
  const SCALES = { s: 2, m: 3, l: 4 };
  const SCAN_MS = 250; // at most four layout reads a second while scrolling
  const RESCAN_MS = 2000; // picks up layout changes that come without a scroll or resize
  const MAX_PLATFORMS = 40;
  const MAX_CARD_CHECKS = 600; // style reads of possible cards per scan
  const MAX_CARD_READS = 4000; // box reads of possible cards per scan, for very long pages
  const GRAVITY = 2400; // px/s²
  const REACH = { up: 400, side: 320, walk: 320 }; // how far one jump goes
  const BUBBLE = { ms: 6000, fade: 600, max: 34, again: 20000 }; // a working person says again what it does every so often
  const OFFSCREEN_MS = 500; // a person holds on this long when its edge scrolls away, then drops back in
  const SIDE = { least: 340, share: 0.35 }; // how wide the left or right side is, in pixels and as a share of the window
  const HOP = { near: 30, cooldown: 1500 };
  const REST_MS = 80; // while nobody moves, the picture changes only this often
  const RESTING = ['idle', 'sit'];
  const CHEER_MS = 1500, FADE_MS = 600;
  const LOOKS = { bg: '#fff7e6', text: '#1d1724', border: '#1d1724', alert: '#e0453a' };
  const HEADS = 'header, nav, h1, h2, h3, [role=banner], [role=navigation]';
  const BOXES = 'img, video, iframe, picture, figure, article, aside, section, table, pre, blockquote, footer';
  const CARDS = 'div, li, a';

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function since(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.round(s / 60);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }

  function create() {
    const host = document.createElement('div');
    host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; --card: initial; --text: initial; --muted: initial;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      canvas { position: absolute; inset: 0; pointer-events: none; }
      .hit { position: absolute; pointer-events: auto; } /* takes the mouse over a person, so the page under it is not clicked */
      .card { -webkit-user-modify: read-only; user-select: none; position: absolute; font: 12.5px/1.35 system-ui, sans-serif; background: var(--card, #1b1b1f); color: var(--text, #eee);
        border: 1px solid var(--muted, #777); border-radius: 8px; padding: 8px 12px; max-width: 300px; min-width: 180px; box-shadow: 0 2px 8px rgba(0,0,0,.35); }
      .card b { font-size: 14px; }
      .card .m { color: var(--muted, #999); }
      .card .say { font-size: 13.5px; margin-top: 2px; }
      .swatch { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
      [hidden] { display: none !important; }
      @media print { :host { display: none !important; } }
    </style><canvas></canvas><div class="hit" hidden></div><div class="card" inert hidden></div>`; // inert: a site could otherwise find these words with window.find(), also in here
    const canvas = root.querySelector('canvas');
    const hit = root.querySelector('.hit');
    const card = root.querySelector('.card');
    const ctx = canvas.getContext('2d');

    let theme = {}, meta = {};
    let folk = new Map();
    let scale = SCALES.m;
    let onlyWaiting = false; // on: only those that need you come in, and they leave when that is over
    let jumping = true; // off: everyone stays on the bottom of the window
    let area = 'full'; // the part of the window they use: 'left', 'right' or 'full'
    let platforms = [];
    let byEl = new Map();
    const floor = { el: null, kind: 'floor', fixed: true, left: 0, right: 0, top: 0, bottom: 0 };
    const walkers = new Map();
    const looks = new Map();
    let shown = [], extra = 0;
    let mouse = null, hovered = null;
    let running = false, raf = 0, lastFrame = 0, lastScan = 0, scanQueued = false;
    let resting = false, scrolledAt = 0;

    // From where to where they may go, in pixels.
    function zone() {
      const width = area === 'full' ? innerWidth : Math.min(innerWidth, Math.max(SIDE.least, innerWidth * SIDE.share));
      return area === 'right' ? [innerWidth - width, innerWidth] : [0, width];
    }

    const personW = () => 16 * scale;
    const personH = () => 16 * scale;
    // Pixels per art pixel for one person: a session may be bigger than its helpers (the theme's `roles`), rounded to
    // whole pixels so the art stays crisp (3 against 2 at the small size).
    const scaleOf = (m) => Math.max(1, Math.round(scale * (m ? L().role(theme, m).size : 1)));

    // ---------- reading the page: top edges become platforms ----------

    // Fixed or sticky on itself or a close parent: such a bar stays put when the page scrolls.
    function pinned(el) {
      for (let e = el, i = 0; e && e !== document.body && i < 5; e = e.parentElement, i++) {
        const p = getComputedStyle(e).position;
        if (p === 'fixed' || p === 'sticky') return true;
      }
      return false;
    }

    function looksLikeCard(cs, r) {
      if (r.width < 120 || r.height < 40) return false;
      const bg = cs.backgroundColor;
      const filled = bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg);
      const bordered = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
      return filled || bordered || cs.boxShadow !== 'none' || cs.backgroundImage !== 'none';
    }

    function scan() {
      lastScan = performance.now();
      scanQueued = false;
      const vw = innerWidth, vh = innerHeight;
      const found = [], [from, to] = zone();
      if (jumping) readPage(found, vw, vh, from, to);
      const rank = { head: 0, box: 1, card: 2 };
      platforms = found.sort((a, b) => rank[a.kind] - rank[b.kind] || (b.right - b.left) - (a.right - a.left)).slice(0, MAX_PLATFORMS);
      byEl = new Map(platforms.map((p) => [p.el, p]));
      placeFloor();
      // Folk keep standing on the same element, wherever it moved to; one that is gone drops down.
      for (const w of walkers.values()) {
        if (w.plat && w.plat !== floor) { const p = byEl.get(w.plat.el); if (p) w.plat = p; else fall(w); }
        if (w.jump && w.jump.plat !== floor) { const p = byEl.get(w.jump.plat.el); if (p) w.jump.plat = p; else fall(w); }
      }
    }
    // Every edge on the page that could hold a person.
    function readPage(found, vw, vh, from, to) {
      let cardChecks = 0;
      const consider = (el, kind) => {
        const r = el.getBoundingClientRect();
        if (r.width < 48 || r.height < 12 || r.bottom < -200 || r.top > vh + 200 || r.right < 0 || r.left > vw) return;
        if (r.width > vw * 0.95 && r.height > vh * 0.8) return; // page-sized wrappers
        const left = Math.max(from, r.left), right = Math.min(to, r.right);
        if (right - left < 48) return;
        if (found.some((p) => Math.abs(p.top - r.top) < 4 && Math.abs(p.left - left) < 8 && Math.abs(p.right - right) < 8)) return; // nested wrappers
        if (kind === 'card' && ++cardChecks > MAX_CARD_CHECKS) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.1) return;
        if (kind === 'card' && !looksLikeCard(cs, r)) return;
        found.push({ el, kind, left, right, top: r.top, bottom: r.bottom, fixed: pinned(el), sx: scrollX, sy: scrollY });
      };
      document.querySelectorAll(HEADS).forEach((el) => consider(el, 'head'));
      document.querySelectorAll(BOXES).forEach((el) => consider(el, 'box'));
      const cards = document.querySelectorAll(CARDS);
      for (let i = 0; i < cards.length && i < MAX_CARD_READS; i++) consider(cards[i], 'card');
    }

    function placeFloor() {
      const before = floor.left;
      [floor.left, floor.right] = zone();
      for (const w of walkers.values()) if (w.plat === floor) w.off += before - floor.left; // stays where it is, and walks over from there
      floor.top = innerHeight; floor.bottom = innerHeight;
    }

    const dy = (p) => (p.fixed ? 0 : scrollY - p.sy);
    const dx = (p) => (p.fixed ? 0 : scrollX - p.sx);
    const topOf = (p) => p.top - dy(p);
    const bottomOf = (p) => p.bottom - dy(p);
    const leftOf = (p) => p.left - dx(p);
    const rightOf = (p) => p.right - dx(p);

    // An edge a person can stand on now: on screen, with room above, wide enough, and not behind a pinned bar.
    function usable(p) {
      if (p === floor) return true;
      const t = topOf(p);
      if (t < personH() + 8 || t > innerHeight - 24 || rightOf(p) - leftOf(p) < personW()) return false;
      if (p.fixed) return true;
      return !platforms.some((q) => q !== p && q.fixed && t >= topOf(q) - 4 && t <= bottomOf(q) + personH()
        && leftOf(q) < rightOf(p) && leftOf(p) < rightOf(q));
    }

    function queueScan() {
      if (scanQueued) return;
      scanQueued = true;
      setTimeout(() => running && scan(), Math.max(0, SCAN_MS - (performance.now() - lastScan)));
    }

    // ---------- movement ----------

    const halfW = () => personW() / 2;
    function clampOff(p, off) {
      const w = rightOf(p) - leftOf(p);
      return w < personW() ? w / 2 : clamp(off, halfW(), w - halfW());
    }

    // Where a person's feet are on an edge: on top of it, or under it when it hangs from a pinned bar.
    const standY = (p, under) => (under ? bottomOf(p) + personH() - 2 * scale : topOf(p));

    function land(w, p, off, under) {
      w.plat = p; w.off = p === floor ? off : clampOff(p, off); w.jump = null; w.vy = 0; w.under = !!under;
      w.mode = 'idle'; w.until = performance.now() + rand(300, 1200); w.target = null;
    }

    function fall(w) {
      w.plat = null; w.jump = null; w.mode = 'fall'; w.vy = w.vy || 0; w.under = false;
    }

    function jumpTo(w, p, xScreen, now, under = false) {
      const x1off = clampOff(p, xScreen - leftOf(p));
      const dist = Math.hypot(leftOf(p) + x1off - w.x, standY(p, under) - w.y);
      w.jump = { plat: p, off: x1off, under, x0: w.x, y0: w.y, t0: now, dur: clamp(350 + dist * 0.9, 400, 1000) };
      w.facing = leftOf(p) + x1off < w.x ? 'left' : 'right';
      w.plat = null; w.mode = 'jump'; w.under = false;
    }

    // The next edge on the way to `goal`: the goal itself when it is in reach, else a higher edge in reach that gets
    // closer, else the goal anyway with a big leap.
    function stepToward(w, goal, under) {
      const gt = standY(goal, under);
      if (w.y - gt <= REACH.up) return goal;
      const gx = (leftOf(goal) + rightOf(goal)) / 2;
      const steps = platforms.filter((p) => usable(p) && topOf(p) < w.y - 20 && w.y - topOf(p) <= REACH.up && topOf(p) >= gt);
      steps.sort((a, b) => Math.abs((leftOf(a) + rightOf(a)) / 2 - gx) - Math.abs((leftOf(b) + rightOf(b)) / 2 - gx));
      return steps[0] || goal;
    }

    // Edges in jump reach, plus the floor: any person up on the page can always drop back down.
    function reachable(w) {
      const near = platforms.filter((p) => p !== w.plat && usable(p)
        && w.y - topOf(p) <= REACH.up
        && Math.max(leftOf(p) - w.x, w.x - rightOf(p), 0) <= REACH.side);
      if (w.plat && w.plat !== floor) near.push(floor);
      return near;
    }

    // Everyone who naps on the floor has a place there of its own, the same one until it wakes up.
    function napPlace(w) {
      if (w.nap === undefined) {
        const taken = new Set(shown.filter((id) => id !== w.id).map((id) => walkers.get(id)?.nap));
        w.nap = S().hash(w.id + 'nap') % MAX_SHOWN;
        for (let i = 0; i < MAX_SHOWN && taken.has(w.nap); i++) w.nap = (w.nap + 1) % MAX_SHOWN;
      }
      return w.nap;
    }

    // Where a person wants to be: { plat, x, rest } or null to wander where it is.
    function goalFor(w, m) {
      const ok = platforms.filter(usable);
      if (m.state === 'alert') {
        // Waves where it stands (the bubble and glow already catch the eye); only a person in the air picks the nearest edge.
        if (w.plat === floor) {
          // Not halfway out of the window: next to the others that wait on that side.
          const side = area === 'left' || (area === 'full' && w.x < innerWidth / 2) ? 1 : -1, edge = side > 0 ? 0 : innerWidth, inside = Math.abs(w.x - edge) >= personW() * 1.4;
          if (!inside && w.post === undefined) w.post = shown.filter((id) => id !== w.id && walkers.get(id)?.post !== undefined && walkers.get(id).side === side).length;
          if (w.post !== undefined) { w.side ??= side; return { plat: floor, x: clamp((w.side > 0 ? 0 : innerWidth) + w.side * personW() * (1.6 + w.post * 2.4), personW(), innerWidth - personW()), rest: 'wave' }; }
        }
        if (w.plat && usable(w.plat)) return { plat: w.plat, x: w.x, rest: 'wave' };
        const near = ok.reduce((a, p) => (!a || Math.abs(topOf(p) - w.y) < Math.abs(topOf(a) - w.y) ? p : a), null) || floor;
        return { plat: near, rest: 'wave' };
      }
      if (m.state === 'sleepy') {
        // Naps on top of a heading, or hangs from a pinned bar such as a sticky nav; each person has its own liking.
        const bars = platforms.filter((p) => p.fixed && p.kind === 'head' && bottomOf(p) > 0 && bottomOf(p) < innerHeight * 0.5 && rightOf(p) - leftOf(p) >= personW());
        // Each person has its own heading, spread over the whole window, and some just nap on the floor, so they do not all pile up at the top.
        const heads = ok.filter((p) => p.kind === 'head').sort((a, b) => topOf(a) - topOf(b));
        const hang = bars.length > 0 && !L().ending(theme, m) && S().hash(m.id + 'hang') % 3 === 0;
        const pickHead = heads.length && S().hash(m.id + 'floor') % 3 !== 0;
        const spot = hang ? bars[0] : pickHead ? heads[S().hash(m.id + 'head') % heads.length] : floor;
        if (spot === floor) return { plat: floor, x: floor.left + (floor.right - floor.left) * (0.1 + (0.8 * (napPlace(w) + 0.5)) / MAX_SHOWN), rest: 'sit' };
        const width = rightOf(spot) - leftOf(spot);
        const x = leftOf(spot) + width * (0.15 + (S().hash(m.id + 'nap') % 70) / 100);
        return { plat: spot, x, rest: hang ? 'hang' : 'sit', under: hang };
      }
      const parent = m.parent && walkers.get(m.parent);
      if (parent && parent.plat && usable(parent.plat) && shown.includes(m.parent)) {
        const kids = shown.filter((id) => folk.get(id)?.parent === m.parent);
        const i = kids.indexOf(m.id) + 1;
        const room = (scaleOf(folk.get(m.parent)) - scale) * 8; // keeps helpers clear of a bigger parent
        return { plat: parent.plat, x: parent.x + (i % 2 ? -1 : 1) * (Math.ceil(i / 2) * personW() * 1.2 + room), rest: null, follow: true };
      }
      return null;
    }

    const leaves = (m) => m.state === 'done' || (onlyWaiting && m.state !== 'alert');

    function think(w, m, now) {
      if (leaves(m)) {
        w.doneAt ||= now;
        if (now - w.doneAt < CHEER_MS) { w.mode = 'cheer'; return; }
        if (!jumping) { w.mode = 'fade'; if (now - w.doneAt > CHEER_MS + FADE_MS) w.gone = true; return; }
        // Cheers, then jumps off the nearest side of the window.
        w.plat = null; w.mode = 'fly'; w.vx = (w.x < innerWidth / 2 ? -1 : 1) * 380; w.vy = -900; w.facing = w.vx < 0 ? 'left' : 'right';
        return;
      }
      w.doneAt = 0;
      if (m.state !== 'sleepy') w.nap = undefined;
      if (m.state !== 'alert') w.post = w.side = undefined;
      const goal = goalFor(w, m);
      if (goal && (goal.plat !== w.plat || !!goal.under !== !!w.under)) {
        if (now >= w.until) {
          const next = stepToward(w, goal.plat, goal.under);
          jumpTo(w, next, goal.x ?? w.x, now, next === goal.plat && !!goal.under);
        }
        return;
      }
      if (w.under && !goal) { fall(w); return; } // woke up: lets go of the bar
      const p = w.plat;
      if (goal) {
        const want = clampOff(p, (goal.x ?? w.x) - leftOf(p));
        if (Math.abs(want - w.off) > 4 && !(goal.follow && Math.abs(want - w.off) < personW())) { w.mode = 'walk'; w.target = want; return; }
        if (goal.rest) { w.mode = goal.rest; return; }
        if (w.mode === 'walk') w.mode = 'idle';
        return;
      }
      if (w.mode === 'walk' || now < w.until) return;
      // Wandering: mostly walks along its edge, sometimes jumps to another one in reach.
      const near = reachable(w);
      if (near.length && Math.random() < (p === floor ? 0.6 : 0.35)) {
        // The higher it is, the more it wants to go down again; from the top half it mostly drops to the floor.
        const high = 1 - w.y / innerHeight;
        const down = near.filter((q) => topOf(q) > w.y);
        const pool = down.length && Math.random() < high ? down : near;
        const q = pool.includes(floor) && Math.random() < high * 0.6 ? floor : pool[Math.floor(Math.random() * pool.length)];
        jumpTo(w, q, rand(leftOf(q), rightOf(q)), now);
        return;
      }
      w.mode = 'walk';
      w.target = clampOff(p, w.off + rand(-REACH.walk, REACH.walk));
    }

    function move(w, m, dt, now) {
      if (w.mode === 'jump') {
        const j = w.jump;
        const t = Math.min(1, (now - j.t0) / j.dur);
        const x1 = leftOf(j.plat) + j.off, y1 = standY(j.plat, j.under);
        const arc = Math.max(40, j.y0 - y1 + 40);
        w.x = j.x0 + (x1 - j.x0) * t;
        w.y = j.y0 + (y1 - j.y0) * t - arc * 4 * t * (1 - t);
        if (t >= 1) land(w, j.plat, j.off, j.under);
        return;
      }
      if (w.mode === 'fall' || w.mode === 'fly') {
        const prev = w.y;
        w.vy += GRAVITY * dt;
        w.y += w.vy * dt;
        w.x += (w.vx || 0) * dt;
        if (w.mode === 'fly') { if (w.x < -personW() * 2 || w.x > innerWidth + personW() * 2 || w.y > innerHeight + personH() * 2) w.gone = true; return; }
        const hitP = platforms.find((p) => usable(p) && w.x >= leftOf(p) && w.x <= rightOf(p) && prev <= topOf(p) && w.y >= topOf(p));
        if (hitP) land(w, hitP, w.x - leftOf(hitP));
        else if (w.y >= floor.top) land(w, floor, w.x - floor.left);
        return;
      }
      if (!w.plat) { fall(w); return; }
      // Standing on an edge: follows it when the page scrolls, holds on for a moment when it scrolls away.
      const t = topOf(w.plat);
      if (!w.plat.fixed && (t < 0 || t > innerHeight)) {
        w.offSince ||= now;
        if (now - w.offSince > OFFSCREEN_MS) {
          w.offSince = 0;
          if (t < 0) { w.x = leftOf(w.plat) + w.off; w.y = -4; w.vy = 0; fall(w); }
          else { w.x = clamp(leftOf(w.plat) + w.off, halfW(), innerWidth - halfW()); w.y = innerHeight + personH(); jumpTo(w, floor, w.x, now); }
          return;
        }
      } else w.offSince = 0;
      if (w.mode === 'walk' && w.target != null) {
        const speed = 22 * scaleOf(m) * (m.state === 'sleepy' ? 0.6 : m.state === 'alert' ? 2 : 1) * w.pace;
        const d = w.target - w.off;
        w.facing = d < 0 ? 'left' : 'right';
        w.off += Math.sign(d) * Math.min(Math.abs(d), speed * dt);
        if (Math.abs(w.target - w.off) < 1) { w.mode = 'idle'; w.target = null; w.until = now + rand(600, 2500); }
      }
      w.off = w.plat === floor ? clamp(w.off, -floor.left - personW(), innerWidth - floor.left + personW()) : w.off;
      w.x = leftOf(w.plat) + w.off;
      w.y = w.plat === floor ? floor.top : standY(w.plat, w.under);
    }

    // Hops away when the mouse comes close, unless it is hovering the person.
    function shy(w, now) {
      if (!jumping || !mouse || hovered === w.id || !w.plat || w.under || now < w.hopCool || !['idle', 'walk', 'sit'].includes(w.mode)) return;
      const cx = w.x, cy = w.y - personH() / 2;
      if (Math.hypot(mouse.x - cx, mouse.y - cy) > Math.max(HOP.near, personW()) + 10) return;
      if (Math.abs(mouse.x - cx) < halfW() && mouse.y > w.y - personH() && mouse.y < w.y) return; // right on top: that is a hover
      w.hopCool = now + HOP.cooldown;
      jumpTo(w, w.plat, w.x + (mouse.x < cx ? 1 : -1) * personW() * 2.5, now);
    }

    function walkerFor(m, now) {
      let w = walkers.get(m.id);
      if (w) return w;
      // New folk peek in from a side of the window and walk in along the bottom.
      const fromLeft = area === 'full' ? S().hash(m.id) % 2 === 0 : area === 'left';
      placeFloor();
      w = { id: m.id, plat: floor, off: (fromLeft ? -halfW() : innerWidth + halfW()) - floor.left, x: 0, y: floor.top, facing: fromLeft ? 'right' : 'left',
        mode: 'walk', target: rand(0.1, 0.9) * (floor.right - floor.left), until: 0, hopCool: 0, pace: 0.85 + (S().hash(m.id + 'pace') % 30) / 100,
        bubbleKey: null, bubbleAt: 0, since: now };
      w.x = floor.left + w.off;
      walkers.set(m.id, w);
      return w;
    }

    // ---------- drawing ----------

    function lookOf(m) {
      const spec = L().sprite(theme, m);
      const key = JSON.stringify([spec.parts, spec.colors, spec.hair, spec.creatures, spec.body, spec.height, spec.build]);
      let l = looks.get(m.id);
      if (!l || l.key !== key) { l = { key, look: S().compose(m.id, spec) }; looks.set(m.id, l); }
      return l.look;
    }

    const SPRITE_FOR = { walk: 'walk', sit: 'sleep', hang: 'idle', wave: 'alert', cheer: 'done', fade: 'done', jump: 'idle', fall: 'idle', fly: 'done' };
    function spriteState(w, m, frozen) {
      if (frozen && w.mode === 'walk') return 'idle';
      if (w.mode === 'idle') return L().spriteState(m, false) === 'sleep' ? 'idle' : L().spriteState(m, false);
      return SPRITE_FOR[w.mode] || 'idle';
    }

    // The box a person covers on screen, for hover and clicks.
    function boxOf(w) {
      const s = scaleOf(folk.get(w.id)), size = 16 * s;
      if (w.mode === 'hang' && w.under) return { x: w.x - size / 2, y: bottomOf(w.plat) - 2 * s, w: size, h: size };
      return { x: w.x - size / 2, y: w.y - size, w: size, h: size };
    }

    function drawPerson(w, m, now) {
      const s = scaleOf(m);
      const role = L().role(theme, m);
      const state = spriteState(w, m, hovered === w.id);
      const step = L().urgency(theme, m), lift = w.mode === 'wave' ? L().hop(step, m.id, now) * 16 * s : 0;
      const ms = now * (w.mode === 'wave' ? L().haste(step) : 1) + (S().hash(m.id) % 1000);
      const opts = { state, frame: S().frameAt(state, ms), facing: w.facing, scale: s, prop: state === 'work' ? L().sprite(theme, m).prop : null };
      if (role.glow && !(w.mode === 'hang' && w.under)) drawGlow(role.glow, w.x, w.y - 8 * s, 16 * s);
      if (hovered === w.id) {
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.ellipse(w.x, w.y, 8 * s, 2.5 * s, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (w.mode === 'hang' && w.under) {
        // Hangs from the bottom of a pinned bar by its hands, swaying a little.
        const top = bottomOf(w.plat) - 2 * s;
        ctx.save();
        ctx.translate(Math.round(w.x), Math.round(top));
        ctx.rotate(Math.sin(ms / 900) * 0.12);
        S().draw(ctx, lookOf(m), { ...opts, x: -8 * s, y: 0 });
        S().overlay(ctx, 'sleep', { frame: S().frameAt('walk', ms) >> 2, scale: s, x: -8 * s, y: 0 });
        ctx.restore();
        return;
      }
      const x = Math.round(w.x - 8 * s), y = Math.round(w.y - 16 * s - lift);
      S().draw(ctx, lookOf(m), { ...opts, x, y });
      if (state === 'alert') S().overlay(ctx, 'alert', { frame: S().frameAt('alert', ms), scale: s, x, y });
      if (state === 'sleep') S().overlay(ctx, 'sleep', { frame: S().frameAt('walk', ms) >> 2, scale: s, x, y });
    }

    // A faint round glow behind a person, in its project's colour.
    function drawGlow(color, cx, cy, r) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, color + '8c');
      g.addColorStop(0.5, color + '44');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }

    // Name banners under folk whose role always shows one (sessions in Castle). Returns their boxes for the bubbles.
    function drawBanners() {
      const placed = [];
      ctx.font = '600 11px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      for (const id of shown) {
        const w = walkers.get(id), m = folk.get(id);
        if (!w || !m || w.gone || hovered === id || w.mode === 'hang' || !L().role(theme, m).banner) continue;
        const stripe = m.color ? 4 : 0;
        const tw = Math.round(ctx.measureText(m.name).width + 10 + stripe);
        const below = w.y + 20 <= innerHeight; // at the bottom of the window the banner goes over the head
        const y = below ? w.y + 3 : w.y - 16 * scaleOf(m) - 19;
        const tag = { id, x: Math.round(clamp(w.x - tw / 2, 2, innerWidth - tw - 2)), y: Math.round(Math.max(2, y)), w: tw, h: 15 };
        placed.push(tag);
        ctx.fillStyle = 'rgba(20,16,12,.82)'; roundRect(tag.x, tag.y, tag.w, tag.h, 3); ctx.fill();
        if (stripe) { ctx.fillStyle = m.color; ctx.fillRect(tag.x, tag.y, stripe, tag.h); }
        ctx.fillStyle = '#f3ead2'; ctx.fillText(m.name, tag.x + stripe + (tag.w - stripe) / 2, tag.y + tag.h / 2 + 1);
      }
      return placed;
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }

    const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

    // Bubbles over the heads, as on the page: what a working person just started, how its turn ended, and "needs you" until handled.
    function drawBubbles(now, placed = []) {
      const list = [];
      for (const id of shown) {
        const w = walkers.get(id), m = folk.get(id);
        if (!w || !m || w.gone || hovered === id || w.mode === 'hang' || w.mode === 'fade') continue;
        const alert = m.state === 'alert', ending = L().ending(theme, m), stays = alert || !!ending;
        const age = now - w.bubbleAt;
        if (!stays && (m.state !== 'working' || age > BUBBLE.ms + BUBBLE.fade)) continue;
        list.push({ w, m, alert, ending, age, alpha: stays ? 1 : clamp((BUBBLE.ms + BUBBLE.fade - age) / BUBBLE.fade, 0, 1) });
      }
      list.sort((p, q) => (q.alert - p.alert) || (!!q.ending - !!p.ending) || (p.age - q.age));
      const looks = { ...LOOKS };
      for (const key of Object.keys(LOOKS)) if (typeof theme.bubble?.[key] === 'string') looks[key] = theme.bubble[key];
      if (typeof theme.labels?.alert === 'string') looks.alert = theme.labels.alert;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      for (const it of list) {
        const mood = L().mood(theme, it.m, looks), mark = mood.icon ? L().MARK + 5 : 0;
        let text = it.ending || L().doing(theme, it.m);
        if (text.length > BUBBLE.max) text = text.slice(0, BUBBLE.max - 1) + '…';
        ctx.font = '12px system-ui, sans-serif';
        const s = scaleOf(it.m);
        const own = placed.find((p) => p.id === it.w.id && p.y < it.w.y); // its banner over its head: the bubble goes above it
        const hx = it.w.x, hy = own ? own.y + 4 : it.w.y - 16 * s - (it.alert ? 6 * s : 2);
        const fit = (q) => ({ ...q, x: clamp(q.x, 2, innerWidth - q.w - 2), y: Math.max(2, q.y) });
        let w = ctx.measureText(text).width + 12 + mark, h = 20;
        let r = fit({ x: hx - w / 2, y: hy - h - 6, w, h });
        if (placed.some((p) => overlaps(p, r))) {
          text = mark ? '' : L().activity(theme, it.m).emoji || L().face(theme, it.m) || '…';
          w = ctx.measureText(text).width + 10 + (mark ? L().MARK : 0); h = 18;
          r = fit({ x: hx - w / 2, y: hy - h - 6, w, h });
          if (!it.alert && placed.some((p) => overlaps(p, r))) continue;
        }
        placed.push(r);
        ctx.globalAlpha = it.alpha;
        if (L().urgency(theme, it.m)?.pulse) { // waited long: a soft edge that swells
          const k = 0.5 + 0.5 * Math.sin(now / 260);
          ctx.globalAlpha = 0.18 + 0.27 * k; ctx.strokeStyle = mood.border; ctx.lineWidth = 5 + 5 * k;
          roundRect(r.x, r.y, r.w, r.h, 6); ctx.stroke(); ctx.globalAlpha = 1;
        }
        ctx.fillStyle = mood.bg; ctx.strokeStyle = mood.border; ctx.lineWidth = mood.color ? 2 : 1;
        roundRect(r.x, r.y, r.w, r.h, 6); ctx.fill(); ctx.stroke();
        const tx = clamp(hx, r.x + 6, r.x + r.w - 6);
        ctx.beginPath(); ctx.moveTo(tx - 4, r.y + r.h); ctx.lineTo(tx, r.y + r.h + 5); ctx.lineTo(tx + 4, r.y + r.h); ctx.fill();
        if (mark) L().drawMark(ctx, mood, text ? r.x + 5 + L().MARK / 2 : r.x + r.w / 2, r.y + r.h / 2);
        ctx.fillStyle = mood.text;
        ctx.fillText(text, r.x + (r.w + (text ? mark : 0)) / 2, r.y + r.h / 2 + 1);
        ctx.globalAlpha = 1; ctx.lineWidth = 1;
      }
    }

    // Folk past the cap show as a small counter in the bottom corner.
    function drawCounter() {
      if (!extra) return;
      const text = `+${extra}`;
      ctx.font = '600 12px system-ui, sans-serif';
      const w = ctx.measureText(text).width + 14, h = 20, x = area === 'left' ? 8 : innerWidth - w - 8, y = innerHeight - h - 8;
      ctx.globalAlpha = 0.85; ctx.fillStyle = '#1d1724'; roundRect(x, y, w, h, 10); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff7e6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 1);
    }

    let cardHtml = '', cardW = 0, cardH = 0;
    function showCard(now) {
      const w = hovered && walkers.get(hovered), m = hovered && folk.get(hovered);
      if (!w || !m) { card.hidden = true; hit.hidden = true; return; }
      const b = boxOf(w);
      Object.assign(hit.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
      hit.hidden = false;
      const parent = m.parent && folk.get(m.parent);
      const lines = [
        `<b>${esc(m.name)}</b> <span class="m">${esc(L().title(theme, m))}</span>`,
        [parent && `of ${esc(parent.name)}`, m.background && 'background', m.project && `<i class="swatch" style="background:${/^#[0-9a-f]{3,8}$/i.test(m.color || '') ? m.color : '#888'}"></i>${esc(m.project)}`].filter(Boolean).join(' · '),
        `<div class="say">${esc(L().describe(meta, m) || L().doing(theme, m))}</div>`,
        `<span class="m">for ${since(now - w.since)}</span>`,
      ].filter(Boolean);
      const html = lines.map((l) => `<div>${l}</div>`).join('');
      card.hidden = false;
      if (html !== cardHtml) { card.innerHTML = cardHtml = html; cardW = card.offsetWidth; cardH = card.offsetHeight; }
      const roomRight = b.x + b.w + 10 + cardW <= innerWidth - 4;
      card.style.left = `${Math.max(4, roomRight ? b.x + b.w + 10 : b.x - 10 - cardW)}px`;
      card.style.top = `${clamp(b.y + b.h / 2 - cardH / 2, 4, innerHeight - cardH - 4)}px`;
    }

    function hoverAt(now) {
      if (!mouse) { hovered = null; return; }
      let found = null;
      for (const id of shown) {
        const w = walkers.get(id);
        if (!w || w.gone) continue;
        const b = boxOf(w);
        if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) found = id;
      }
      hovered = found;
    }

    // ---------- the loop ----------

    function resize() {
      const dpr = devicePixelRatio || 1;
      canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
      canvas.style.width = `${innerWidth}px`; canvas.style.height = `${innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      placeFloor();
      queueScan();
    }

    function frame(now) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (resting && now - lastFrame < REST_MS && now - scrolledAt > 300) return;
      const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
      lastFrame = now;
      if (now - lastScan > RESCAN_MS) scan();
      hoverAt(now);
      for (const id of shown) {
        const w = walkers.get(id), m = folk.get(id);
        if (!w || !m || w.gone) continue;
        const grounded = w.plat && !['jump', 'fall', 'fly'].includes(w.mode);
        if (hovered === id && grounded) continue; // hover freezes a person
        if (m.state === 'working' && now - w.bubbleAt > BUBBLE.again + (S().hash(id) % 8000)) w.bubbleAt = now;
        if (grounded) { shy(w, now); if (w.plat) think(w, m, now); }
        move(w, m, dt, now);
      }
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (shown.every((id) => !walkers.get(id) || walkers.get(id).gone)) { hovered = null; showCard(now); drawCounter(); stop(); return; } // nobody left: rest until the next update
      const order = shown.map((id) => [walkers.get(id), folk.get(id)]).filter(([w, m]) => w && m && !w.gone).sort((a, b) => a[0].y - b[0].y);
      resting = order.every(([w]) => RESTING.includes(w.mode));
      for (const [w, m] of order) {
        ctx.globalAlpha = w.mode === 'fade' ? clamp(1 - (now - w.doneAt - CHEER_MS) / FADE_MS, 0, 1) : 1;
        drawPerson(w, m, now);
      }
      ctx.globalAlpha = 1;
      drawBubbles(now, drawBanners());
      drawCounter();
      showCard(now);
    }

    function start() {
      if (running || document.hidden) return;
      running = true; lastFrame = 0;
      scan();
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    const onScroll = () => { scrolledAt = performance.now(); queueScan(); };
    const onMove = (e) => { if (e.isTrusted) mouse = { x: e.clientX, y: e.clientY }; };
    const onLeave = () => { mouse = null; };
    const onVisible = () => (document.hidden ? stop() : shown.length && start());
    addEventListener('scroll', onScroll, { passive: true, capture: true });
    addEventListener('resize', resize, { passive: true });
    addEventListener('mousemove', onMove, { passive: true, capture: true });
    document.addEventListener('mouseleave', onLeave);
    hit.addEventListener('mouseleave', onLeave); // into an iframe, where the page gets no mouse moves
    document.addEventListener('visibilitychange', onVisible);

    // Which folk get a body: needs-you first, then working, then the newest. Subagents come right after their parent.
    function pick(list) {
      const order = (m) => (m.state === 'alert' ? 0 : m.state === 'working' ? 1 : m.state === 'done' ? 3 : 2);
      const ranked = [...list].sort((a, b) => order(a) - order(b) || b.born - a.born);
      const keep = new Set(shown.filter((id) => folk.has(id) && !walkers.get(id)?.gone)); // no swapping bodies every update
      for (const m of ranked) { if (keep.size >= MAX_SHOWN && order(m) > 1) break; keep.add(m.id); }
      if (keep.size > MAX_SHOWN) {
        const out = [...keep].sort((a, b) => order(folk.get(a)) - order(folk.get(b))).slice(MAX_SHOWN);
        for (const id of out) keep.delete(id);
      }
      return [...keep];
    }

    return {
      host,
      // Called with every update: the theme, meta.json phrases, all workers by id and the settings: size, area, jumping and when.
      update(nextTheme, nextMeta, all, settings) {
        const { size, jumping: mayJump = true } = settings;
        onlyWaiting = settings.when === 'needed';
        theme = nextTheme || {};
        meta = nextMeta || {};
        for (const [k, v] of Object.entries(theme.colors || {})) host.style.setProperty(`--${k}`, v);
        folk = all;
        if (mayJump !== jumping) { jumping = mayJump; queueScan(); } // the scan lets everyone up on the page drop down
        const nextArea = ['left', 'right'].includes(settings.area) ? settings.area : 'full';
        if (nextArea !== area) { // everyone comes down and walks over
          area = nextArea;
          for (const w of walkers.values()) if (w.plat !== floor) fall(w); else if (w.mode === 'walk') { w.mode = 'idle'; w.target = null; }
          placeFloor(); queueScan();
        }
        const nextScale = SCALES[size] || SCALES.m;
        if (nextScale !== scale) { scale = nextScale; queueScan(); }
        for (const id of [...walkers.keys()]) if (!folk.has(id)) { walkers.delete(id); looks.delete(id); }
        // Finished and gone, then busy again: it comes back.
        for (const [id, w] of [...walkers]) if (!leaves(folk.get(id)) && (w.gone || w.mode === 'fly' || w.mode === 'fade')) walkers.delete(id);
        const now = performance.now();
        const here = [...folk.values()].filter((m) => !walkers.get(m.id)?.gone && (!onlyWaiting || m.state === 'alert' || walkers.has(m.id)));
        shown = pick(here);
        extra = here.length - shown.length;
        for (const id of shown) {
          const m = folk.get(id), w = walkerFor(m, now);
          const key = [m.state, m.activity, m.target && m.target.file, m.detail].join('|');
          if (key !== w.bubbleKey) { w.bubbleKey = key; w.bubbleAt = w.since = now; w.until = Math.min(w.until, now); }
        }
        if (!host.isConnected) { document.documentElement.appendChild(host); resize(); }
        if (shown.length) start(); else stop();
      },
      destroy() {
        stop();
        host.remove();
        removeEventListener('scroll', onScroll, { capture: true });
        removeEventListener('resize', resize);
        removeEventListener('mousemove', onMove, { capture: true });
        document.removeEventListener('mouseleave', onLeave);
        document.removeEventListener('visibilitychange', onVisible);
      },
    };
  }

  globalThis.FolkWalk = { create };
})();
