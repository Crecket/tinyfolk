// Which part of the world is on the screen: zooming, following someone, and where a place in the world is on the screen. In 3D the painter
// has the camera, and this asks it.
(() => {
  const { T } = globalThis.FolkArt;

  const MIN_ZOOM = 0.25, MAX_ZOOM = 8;

  function create(world) {
    const { container, opts, walkers } = world;

    const fitScale = () => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(container.clientWidth / (world.map.W * T), container.clientHeight / (world.map.H * T))));

    function fit() {
      if (!world.map) return;
      const cw = container.clientWidth, chh = container.clientHeight;
      if (!cw || !chh) return;
      if (world.painter) { world.painter.fit(world.map); return; }
      world.scale = fitScale();
      world.panX = (cw - world.map.W * T * world.scale) / 2;
      world.panY = (chh - world.map.H * T * world.scale) / 2;
    }

    // Zooms around a point on screen (the middle by default), so that point stays put.
    function setZoom(z, at) {
      if (z === 'fit') { follow(null); world.zoom = 'fit'; fit(); }
      else {
        const [cx, cy] = at || [container.clientWidth / 2, container.clientHeight / 2];
        if (world.painter) {
          world.painter.zoomTo(+z || 1, cx, cy);
          world.zoom = scaleNow(); // the painter has its own limits
          if (opts.onZoom) opts.onZoom(world.zoom);
          return;
        }
        // Out to a bit more than the whole map, not until it is a speck.
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, world.map ? fitScale() / 1.2 : 0, +z || 1));
        world.zoom = next;
        world.panX = cx - (cx - world.panX) * (next / world.scale); world.panY = cy - (cy - world.panY) * (next / world.scale);
        world.scale = next;
      }
      if (opts.onZoom) opts.onZoom(world.zoom);
    }

    // Once the view moves by hand it no longer follows the size of the window.
    function leaveFit() {
      if (world.zoom !== 'fit') return;
      world.zoom = scaleNow();
      if (opts.onZoom) opts.onZoom(world.zoom);
    }

    // Keeps the view on one person until something else moves the view. null lets go.
    const FOLLOW_SCALE = 2.6; // comes at least this close
    function follow(id) {
      if (id === world.following) return;
      world.following = id && walkers.has(id) ? id : null;
      if (!world.following) return;
      world.pointer.setHover(null); world.lingering = null; world.clicked = id; // it walks on, also with the mouse still on it
      world.followZoom = scaleNow() < FOLLOW_SCALE ? FOLLOW_SCALE : null;
    }
    function followStep(dt) {
      const w = world.following && walkers.get(world.following);
      if (!w || w.goneAt || w.x === undefined) { follow(null); return; }
      const ease = 1 - Math.exp(-dt * 4), cw = container.clientWidth, chh = container.clientHeight;
      if (world.followZoom) {
        const next = scaleNow() * (world.followZoom / scaleNow()) ** ease;
        setZoom(next);
        if (Math.abs(next / world.followZoom - 1) < 0.02 || Math.abs(scaleNow() / next - 1) > 0.02) world.followZoom = null; // there, or at the limit
      }
      if (world.painter) { world.painter.look(w.x, w.y, ease); return; }
      world.panX += (cw / 2 - w.x * world.scale - world.panX) * ease;
      world.panY += (chh / 2 - (w.y - T / 2) * world.scale - world.panY) * ease;
    }

    // A point in the world on the screen; up is how far it is above the floor, in art pixels.
    const toScreen = (x, y, up = 0) => (world.painter ? world.painter.project(x, y, up) : [world.panX + x * world.scale, world.panY + (y - up) * world.scale]);
    const scaleNow = () => (world.painter ? world.painter.scale() : world.scale);
    const headUp = (w) => T * (w.size || 1) * (world.painter ? world.painter.tall * (w.height || 1) : 1);

    return { fit, setZoom, leaveFit, follow, followStep, toScreen, scaleNow, headUp };
  }

  globalThis.FolkCamera = { create };
})();
