// Light and weather in 2D. The 3D painter does its own from the same FolkSky.
(() => {
  const { T, art, rgbOf, css } = globalThis.FolkArt;

  function create(world) {
    const sky = { day: null, low: 0, layer: null, mask: null, maskKey: '' };
    const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

    function drawSky(ctx, now, dt) {
      const goal = FolkSky.light(world.theme, now), list = FolkSky.weather(world.theme, now), air = FolkSky.air(list, now), tints = FolkSky.tints(world.theme);
      const ease = sky.day === null ? 1 : 1 - Math.exp(-dt * 2.5);
      sky.day = (sky.day || 0) + (goal.day - (sky.day || 0)) * ease; sky.low += (goal.low - sky.low) * ease;
      let tint = between(rgbOf(tints.night), [255, 255, 255], sky.day);
      tint = between(tint, rgbOf(tints.dusk), goal.moving ? sky.low * 0.6 : 0).map((v) => v * (1 - air.dim * 0.6));
      if (Math.min(...tint) < 250) drawShade(ctx, tint, now);
      ctx.save();
      const v = world.flat.inView();
      ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
      if (air.fog) { ctx.globalAlpha = air.fog * 0.7; ctx.imageSmoothingEnabled = true; const color = air.color || '#c8d0d4'; world.flat.onScreen(ctx, (...at) => ctx.drawImage(openMask(color), ...at), (...at) => { ctx.fillStyle = color; ctx.fillRect(...at); }); }
      if (list.length) drawFalling(ctx, list, now);
      ctx.restore();
      if (air.flash) { ctx.fillStyle = `rgba(255,255,255,${air.flash * 0.45})`; const v = world.flat.inView(); ctx.fillRect(v.x, v.y, v.w, v.h); }
    }

    // Colours the whole world, with holes of light around the furniture that shines (`light` in its file).
    function drawShade(ctx, tint, now) {
      const c = sky.layer ||= document.createElement('canvas');
      if (c.width !== world.map.W * 4 || c.height !== world.map.H * 4) { c.width = world.map.W * 4; c.height = world.map.H * 4; }
      const g = c.getContext('2d'), dark = 1 - Math.min(...tint) / 255;
      g.globalCompositeOperation = 'source-over'; g.fillStyle = css(tint); g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'lighter';
      for (const f of world.map.furniture) {
        const lamp = art.furniture[world.artNow(f)]?.light;
        if (!lamp || !FolkShow.on('lamps')) continue;
        const flicker = FolkSky.flicker(now, f.x * 7 + f.y * 5, 0.08);
        const x = (f.x + f.w / T / 2) * 4, y = (f.y + f.h / T / 2) * 4, r = Math.min(20, Math.max(1, +lamp.reach || 4)) * 4 * flicker;
        const glow = g.createRadialGradient(x, y, 0, x, y, r), color = rgbOf(lamp.color || '#ffc070');
        glow.addColorStop(0, css(color, Math.min(1, dark * 1.3))); glow.addColorStop(0.5, css(color, dark * 0.45)); glow.addColorStop(1, css(color, 0));
        g.fillStyle = glow; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.save();
      ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingEnabled = true;
      world.flat.onScreen(ctx, (...at) => ctx.drawImage(c, ...at), (...at) => { ctx.fillStyle = css(tint); ctx.fillRect(...at); });
      ctx.restore();
    }

    // The tiles under the open sky as a picture of one pixel per tile; drawn large it gives fog a soft edge.
    function openMask(color) {
      const key = world.mapKey + color;
      if (sky.maskKey === key) return sky.mask;
      const c = document.createElement('canvas'), open = FolkSky.openTo(world.map); c.width = world.map.W; c.height = world.map.H;
      const g = c.getContext('2d'); g.fillStyle = color;
      for (let y = 0; y < world.map.H; y++) for (let x = 0; x < world.map.W; x++) if (open(x, y)) g.fillRect(x, y, 1, 1);
      sky.maskKey = key; sky.mask = c;
      return c;
    }

    const FALL_TOP = 4; // tiles: from higher up, 2D rain would seem to fall on the room behind
    function drawFalling(ctx, list, now) {
      const v = world.flat.inView(), area = { x: v.x / T, y: v.y / T, w: v.w / T, h: v.h / T + FALL_TOP };
      if (area.w <= 0 || area.h <= 0) return;
      const open = FolkSky.openTo(world.map);
      FolkSky.particles(list, area, open, now, (x, y, up, alpha, p, fall) => {
        if (!open(Math.floor(x), Math.floor(y - up))) return;
        const px = x * T, py = (y - up) * T, size = Math.max(0.6, p.size * T);
        ctx.globalAlpha = alpha;
        if (p.shape !== 'streak') { ctx.fillStyle = p.color; ctx.fillRect(px - size / 2, py - size / 2, size, size); return; }
        const dx = +p.drift?.[0] || 0, dy = (+p.drift?.[1] || 0) + fall, len = (p.length * T) / (Math.hypot(dx, dy) || 1);
        ctx.strokeStyle = p.color; ctx.lineWidth = size;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - dx * len, py - dy * len); ctx.stroke();
      }, FALL_TOP);
    }

    return { drawSky };
  }

  globalThis.FolkFlatSky = { create };
})();
