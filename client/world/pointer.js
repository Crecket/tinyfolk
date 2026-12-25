// The mouse, the fingers and the keys that move the view of a world, and what they point at.
(() => {
  const { T } = globalThis.FolkArt;

  // ---------- keys: W, A, S and D move the view of the world the mouse was over last ----------

  const KEYS = { KeyW: [0, 1], KeyA: [-1, 0], KeyS: [0, -1], KeyD: [1, 0] };
  const held = new Set();
  let keyWorld = null;
  const typing = (e) => e.target.closest?.('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]');
  addEventListener('keydown', (e) => { if (KEYS[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e)) held.add(e.code); });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());

  function create(world) {
    const { container, opts, canvas, info, walkers, labels } = world;

    const INFO_MS = 500; // a room's box stays this long after the mouse leaves it

    // Moves the view while W, A, S or D is held.
    function moveByKeys(dt) {
      if (!held.size || (keyWorld && keyWorld !== container && keyWorld.clientWidth)) return;
      let right = 0, ahead = 0;
      for (const k of held) { right += KEYS[k][0]; ahead += KEYS[k][1]; }
      if (!right && !ahead) return;
      world.camera.follow(null);
      if (world.zoom === 'fit') { world.zoom = world.camera.scaleNow(); if (opts.onZoom) opts.onZoom(world.zoom); }
      if (world.painter) { world.painter.walk(right, ahead, dt); return; }
      const far = container.clientHeight * 0.8 * dt;
      world.panX -= right * far; world.panY += ahead * far;
    }

    // ---------- mouse: hover freezes a worker, drag pans, click opens ----------

    function local(e) {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }

    // In 3D: the nearest person whose outline on the screen, from feet to head, is under the pointer.
    function hitSolid(sx, sy) {
      let best = null, front = -Infinity;
      for (const [id, w] of walkers) {
        if (!w.box) continue;
        const [fx, fy] = world.camera.toScreen(w.x, w.y), [hx, hy] = world.camera.toScreen(w.x, w.y, world.camera.headUp(w));
        const half = Math.max(8, world.camera.scaleNow() * T * 0.35 * (w.size || 1));
        if (Math.abs(sx - (fx + hx) / 2) <= half && sy >= hy - 4 && sy <= fy + 4 && fy > front) { best = id; front = fy; }
      }
      return best;
    }

    function hit(sx, sy) {
      if (world.painter) return hitSolid(sx, sy);
      const x = (sx - world.panX) / world.scale, y = (sy - world.panY) / world.scale;
      const pad = Math.max(0, 6 / world.scale - 2);
      let best = null;
      for (const [id, w] of walkers) { // also the ones on their way out
        const b = w.box;
        if (b && x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) {
          if (!best || w.y > walkers.get(best).y) best = id;
        }
      }
      return best;
    }

    function setHover(id) {
      if (id === world.hovered) return;
      if (world.hovered) { const w = walkers.get(world.hovered); if (w) { w.lingerUntil = Date.now() + world.cfg.hover.linger; world.lingering = world.hovered; } }
      world.hovered = id;
      canvas.style.cursor = world.drag ? 'grabbing' : id ? 'pointer' : 'grab';
    }

    // Looks again at what is under the mouse, every frame: folk walk and the view moves, also while the mouse does not.
    function pointAt(now) {
      if (world.drag) return;
      const id = world.mouse && hit(...world.mouse);
      if (id !== world.clicked) world.clicked = null;
      setHover(id && id !== world.clicked ? id : null);
      canvas.style.cursor = id ? 'pointer' : 'grab';
      if (world.mouse && (labels.arrowAt(...world.mouse) || labels.signAt(...world.mouse))) canvas.style.cursor = 'pointer';
      if (!world.openRoom) return;
      if ((world.mouse && labels.signAt(...world.mouse)?.id === world.openRoom) || info.matches(':hover')) world.infoLeftAt = now;
      else if (!world.touched && now - world.infoLeftAt > INFO_MS) world.openRoom = null; // for a finger it stays until the next tap
    }

    // ---------- fingers: one moves the view, two zoom around the point between them, and in 3D they also turn and tilt ----------

    const fingers = new Map(); // pointer id -> [x, y]
    let swiped = false, grip = null; // grip: what two fingers are doing, chosen by how they start to move
    const SLOP = 6; // pixels a finger may move and still be a tap
    const pairOf = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, wide: Math.max(20, Math.hypot(b[0] - a[0], b[1] - a[1])), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
    function moveView(x0, y0, x1, y1) {
      if (world.zoom === 'fit') { world.zoom = world.camera.scaleNow(); if (opts.onZoom) opts.onZoom(world.zoom); }
      if (world.painter) world.painter.slide(x0, y0, x1, y1); else { world.panX += x1 - x0; world.panY += y1 - y0; }
    }
    // Both the same way is tilting; anything else is zooming and twisting.
    function choose(from, to) {
      const together = Math.hypot(to.x - from.x, to.y - from.y), apart = Math.abs(to.wide - from.wide), arc = Math.abs(turned(from, to)) * to.wide / 2;
      if (Math.max(together, apart, arc) < SLOP) return null;
      return world.painter && Math.abs(to.y - from.y) > 1.5 * Math.max(apart, arc, Math.abs(to.x - from.x)) ? 'tilt' : 'zoom';
    }
    const turned = (from, to) => Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));

    canvas.addEventListener('pointerdown', (e) => {
      world.touched = e.pointerType === 'touch';
      if (!world.touched) return;
      if (e.isPrimary) { fingers.clear(); swiped = false; }
      keyWorld = container; world.mouse = null; world.drag = null; setHover(null);
      fingers.set(e.pointerId, local(e));
      if (fingers.size === 2) { swiped = true; grip = { how: null, last: pairOf() }; }
    });
    canvas.addEventListener('pointermove', (e) => {
      world.touched = e.pointerType === 'touch';
      const before = world.touched && fingers.get(e.pointerId);
      if (!before) return;
      const [x, y] = local(e);
      if (fingers.size === 1) {
        if (!swiped && Math.hypot(x - before[0], y - before[1]) <= SLOP) return;
        if (!swiped) { swiped = true; world.camera.follow(null); }
        moveView(...before, x, y);
      }
      fingers.set(e.pointerId, [x, y]);
      if (fingers.size === 2) {
        const now = pairOf(), { last } = grip;
        grip.how ||= choose(last, now);
        if (!grip.how) return;
        if (grip.how === 'tilt') world.painter.turn(0, now.y - last.y);
        else {
          world.followZoom = null;
          world.camera.setZoom(world.camera.scaleNow() * (now.wide / last.wide), [last.x, last.y]);
          if (world.painter) world.painter.twist(turned(last, now), last.x, last.y);
          if (!world.following) moveView(last.x, last.y, now.x, now.y);
        }
        grip.last = now;
      }
      world.movedAt = performance.now();
    });
    const lift = (e) => { if (fingers.delete(e.pointerId)) grip = fingers.size === 2 ? { how: null, last: pairOf() } : null; };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 && !(world.painter && e.button === 2)) return;
      const [x, y] = local(e);
      world.drag = { x, y, panX: world.panX, panY: world.panY, moved: false, slide: e.button === 2 || e.shiftKey, button: e.button };
    });
    canvas.addEventListener('mousemove', (e) => {
      if (world.touched) return; // a tap also sends this, and nothing stays under a finger
      keyWorld = container;
      if (!e.buttons) world.drag = null; // let go where the page could not see it
      const [x, y] = world.mouse = local(e);
      if (world.drag) {
        if (!world.drag.moved && Math.hypot(x - world.drag.x, y - world.drag.y) > 4) { world.drag.moved = true; if (!world.painter || world.drag.slide) world.camera.follow(null); if (world.zoom === 'fit' && (!world.painter || world.drag.slide)) { world.zoom = world.camera.scaleNow(); if (opts.onZoom) opts.onZoom(world.zoom); } }
        if (world.drag.moved) world.movedAt = performance.now();
        if (world.drag.moved && world.painter) { // dragging turns the camera; with the right button or Shift it moves the view
          if (world.drag.slide) world.painter.slide(world.drag.x, world.drag.y, x, y); else world.painter.turn(x - world.drag.x, y - world.drag.y);
          if (world.zoom === 'fit') world.painter.fit(world.map); // stays whole while it turns
          world.drag.x = x; world.drag.y = y; setHover(null); return;
        }
        if (world.drag.moved) { world.panX = world.drag.panX + x - world.drag.x; world.panY = world.drag.panY + y - world.drag.y; setHover(null); return; }
      }
    });
    canvas.addEventListener('contextmenu', (e) => { if (world.painter || world.touched) e.preventDefault(); });
    canvas.addEventListener('mouseleave', () => { world.mouse = null; setHover(null); });
    // Scrolling zooms around the mouse pointer; a trackpad's small steps give a smooth zoom.
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      world.followZoom = null; world.movedAt = performance.now();
      const step = Math.max(-100, Math.min(100, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY));
      world.camera.setZoom(world.camera.scaleNow() * Math.exp(-step * 0.0015), local(e));
    }, { passive: false });
    addEventListener('mouseup', onUp);
    function onUp(e) {
      if (!world.drag) return;
      const wasDrag = world.drag.moved || world.drag.button === 2;
      world.drag = null;
      if (wasDrag || (world.touched && swiped) || e.target !== canvas) return;
      const [x, y] = local(e);
      const arrow = labels.arrowAt(x, y);
      if (arrow) { world.camera.follow(arrow.id); return; }
      const sign = labels.signAt(x, y);
      if (sign) { world.cards.openInfo(sign.id); return; }
      const id = hit(x, y);
      if (id) { world.camera.follow(id); return; }
      world.camera.follow(null);
      world.openRoom = null;
      world.lingering = null; // a click on empty ground lets a just-left worker walk on right away
    }

    const stop = () => { removeEventListener('mouseup', onUp); removeEventListener('keydown', onEscape); };
    const onEscape = (e) => { if (e.key === 'Escape') { world.camera.follow(null); world.openRoom = null; } };
    addEventListener('keydown', onEscape);

    return { moveByKeys, setHover, pointAt, stop };
  }

  globalThis.FolkPointer = { create, moving: () => held.size > 0 };
})();
