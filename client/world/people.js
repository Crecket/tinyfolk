// What a worker looks like at this moment: its pose, clothes, tool and face, for 2D and 3D, and its drawing in 2D.
(() => {
  const S = globalThis.FolkSprite, L = globalThis.FolkLook;
  const { str } = globalThis.FolkCommon;
  const { hash } = globalThis.FolkSprite;
  const { T } = globalThis.FolkArt;
  const { GATE_FADE_MS } = globalThis.FolkMoving;

  function create(world) {
    // 3D: the painter draws rooms and folk; the floating z goes over the heads in the flat layer on top. Needs-you has its bubble.
    function drawSolid(ctx, drawn, now, dt) {
      const figures = drawn.map(({ m, w }) => {
        const p = poseOf(m, w, now);
        const look = lookOf(m, p.wear);
        w.size = p.role.size; w.height = look.height;
        w.box = { walking: p.walking };
        return { id: m.id, w, look, act: p.act, state: p.fly && p.state === 'idle' ? 'fly' : p.state, walking: p.walking, float: p.float, carry: p.carry, tool: p.tool, ride: p.ride, hop: p.hop, toward: p.state === 'give' ? w.toward : p.hop?.dir || p.glance, grown: p.grown, lift: p.lift, haste: p.haste, droop: p.droop, face: S.face(world.theme, globalThis.FolkLife.face(world.theme, m, w, now)), trail: p.float && p.walking && FolkShow.on('trails') ? str(world.cfg.travel.trail?.color, '') : '', size: p.role.size, alpha: p.alpha,
          prop: p.prop,
          glow: FolkShow.on('glow') ? p.role.glow : null, lit: world.hovered === m.id || world.lingering === m.id };
      });
      world.painter.draw(figures, now, dt, world.shapesNow(now), world.artNow);
      for (const f of figures) {
        if (f.state !== 'sleep' && f.state !== 'lie') continue;
        const z = world.camera.scaleNow() * f.size, [x, y] = f.state === 'lie' ? world.camera.toScreen(f.w.x, f.w.y - 4, T * 1.1) : world.camera.toScreen(f.w.x, f.w.y, world.camera.headUp(f.w));
        const ms = now + (hash(f.id) % 1000);
        S.overlay(ctx, 'sleep', { frame: S.frameAt('walk', ms) >> 2, scale: z, x: x - (T / 2) * z, y: y - 2 * z });
      }
    }

    // What the room they are in makes of their clothes, and on top of that what they wear in bed or at the table there.
    function inRoomWear(w, resting) {
      const room = FolkShow.on('roomwear') ? world.map.rooms[world.map.at(Math.floor(w.x / T), Math.floor(w.y / T))?.room]?.wear : null;
      if (!room || !resting) return room || resting || null;
      return { ...room, ...resting, off: [...(room.off || []), ...(resting.off || [])], on: [...(room.on || []), ...(resting.on || [])], colors: { ...room.colors, ...resting.colors } };
    }

    // What a person does right now, for both ways of drawing: its animation, role and how visible it is.
    function poseOf(m, w, now) {
      const still = world.moving.frozen(m.id, w, now);
      const coming = world.moving.arriving(w, now), walking = !!(w.path && w.path.length > 0 && !still && !coming && now >= (w.pausedUntil || 0));
      let state = w.leaving ? (walking ? 'walk' : 'idle') : L.spriteState(m, walking);
      if (still && state === 'walk') state = 'idle';
      const out = !!world.cfg.travel && world.moving.isOut(w), own = out ? L.sprite(world.theme, m).travel : null, trip = out ? { ...world.cfg.travel, ...own } : {};
      const fly = trip.move === 'fly', float = fly || trip.move === 'float'; // one flaps its wings, the other hangs in the air
      const ride = trip.move === 'ride' ? { seat: Math.min(2, Math.max(0, +(trip.seat ?? 0.2) || 0)), lift: Math.min(3, Math.max(0, +trip.lift || 0)) } : null; // sits in or on what it wears
      if ((float || ride) && state === 'walk') state = 'idle';
      const posed = state === 'sleep' && !!w.pose && !walking;
      if (posed) state = w.pose; // "eat" or "lie", from the theme's spot
      const act = globalThis.FolkActs.of(w, now); // falls to pieces, and needs both hands for it
      if (act && !posed) state = 'idle';
      let prop = act ? null : state === 'work' ? L.sprite(world.theme, m).prop : posed ? w.prop : null, carry = false;
      if (w.give) { // brings it, and halfway the hand-over the other one has it
        if (!walking && w.give.at) state = 'give';
        prop = !w.give.at || now < w.give.at + w.give.ms / 2 ? w.give.prop : null; carry = walking;
        if (!walking && !w.give.at) { state = 'give'; w.toward = null; }
      } else if (w.take && !walking && !posed && m.state !== 'alert') { state = 'give'; prop = now >= w.take.half ? w.take.prop : null; }
      const step = state === 'alert' && FolkShow.on('urgent') ? L.urgency(world.theme, m, now) : null, tired = world.moving.tiredness(m); // waits for you, longer and longer
      const k = coming ? (now - w.arrive.at) / w.arrive.ms : 1, here = coming ? Math.min(1, Math.max(0, (k - 0.3) / 0.45)) : 1, soft = 1 - (1 - here) ** 3;
      // Done workers fade, unless the world has a gate: there walking out shows they are done.
      let alpha = m.state === 'done' && !world.map.gate ? 0.45 : 1;
      if (coming) alpha *= Math.min(1, here * 2);
      if (w.enteredAt) alpha *= Math.min(1, (now - w.enteredAt) / GATE_FADE_MS);
      const going = w.exit ? Math.min(1, Math.max(0, (now - w.exit.at) / w.exit.ms)) : 0, by = going && w.exit.move;
      if (going) alpha *= by === 'fade' ? 1 - going : Math.min(1, (1 - going) * 4);
      if (by === 'spin') w.face = Math.floor(going * going * 14) % 2 ? (w.exit.face === 'left' ? 'right' : 'left') : w.exit.face;
      const dip = by === 'jump' ? (going < 0.25 ? -0.12 * Math.sin(going * 4 * Math.PI) : ((going - 0.25) / 0.75) ** 2 * 5) : by === 'rise' ? going ** 2 * 3 : by && by !== 'fade' ? Math.sin(Math.min(1, going * 2.5) * Math.PI) * 0.3 : 0;
      if (w.goneAt) alpha *= Math.max(0, 1 - (now - w.goneAt) / GATE_FADE_MS);
      const tool = state === 'work' ? globalThis.FolkEffects.tool(world.theme, prop, m.activity) : null, hop = w.hop = tool?.move === 'jump' && !still ? globalThis.FolkEffects.jump(m.id, tool, now) : null;
      return { walking, state, prop, carry, tool, hop, ride, grown: by === 'shrink' || by === 'spin' ? Math.max(0.05, 1 - Math.max(0, going - 0.25) ** 2 * 1.8) : coming && w.arrive.move === 'grow' ? 0.25 + 0.75 * soft : 1, lift: going ? dip : coming && w.arrive.move === 'drop' ? (1 - soft) * 3 : L.hop(step, m.id, now) + globalThis.FolkLife.joy(w, now), haste: state === 'work' ? 1 : L.haste(step || { haste: tired?.pace }), droop: tired ? Math.min(1, Math.max(0, +tired.droop || 0)) : 0, glance: now < (w.glance?.until || 0) ? w.glance.to : null, wear: out ? own || world.cfg.travel.wear : inRoomWear(w, posed && w.wear), float, fly, act, alpha, role: L.role(world.theme, m) };
    }

    function drawPerson(ctx, m, w, now) {
      const { walking, state, prop, wear, float, fly, act, ride, hop, alpha, role, tool, grown, lift, haste, glance } = poseOf(m, w, now);
      const look = lookOf(m, wear);
      const facing = act?.move === 'spin' ? (Math.sin(globalThis.FolkActs.spun(act)) < 0 ? 'left' : 'right') : hop?.dir && Math.abs(hop.dir[0]) > 0.2 ? (hop.dir[0] < 0 ? 'left' : 'right') : glance && Math.abs(glance[0]) > 2 ? (glance[0] < 0 ? 'left' : 'right') : walking ? w.facing : w.face || 'right';
      // A session may be drawn bigger than its helpers (the theme's `roles`), its feet on the same spot.
      const f = role.size * grown;
      w.size = role.size;
      const high = ride?.lift || 0;
      const x = Math.round(w.x + (hop?.x || 0) * T - (T * f) / 2 + (walking ? 0 : w.jitter[0])), bob = (float ? Math.sin(now / 420 + hash(m.id)) * 1.5 - 2 : high ? Math.sin(now / 520 + hash(m.id)) * 1.5 - high * T : 0) - (lift + (hop?.up || 0)) * T, y = Math.round(w.y + (hop?.y || 0) * T - (T - 1) * f + (walking ? 0 : w.jitter[1]) + bob);
      const ms = now * haste + (hash(m.id) % 1000);
      if (float && walking && world.cfg.travel.trail && FolkShow.on('trails')) drawTrail(ctx, w, y + (T * f) / 2, f, now, alpha);
      if (high || hop?.up) { ctx.globalAlpha = alpha * 0.25; ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.ellipse(w.x + (hop?.x || 0) * T, w.y + (hop?.y || 0) * T, 6 * f, 2 * f, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = alpha;
      if (role.glow && FolkShow.on('glow')) drawGlow(ctx, role.glow, w.x, y + (T * f) / 2, f);
      if (world.hovered === m.id || world.lingering === m.id) {
        ctx.fillStyle = 'rgba(255,255,255,.25)';
        ctx.beginPath(); ctx.ellipse(w.x, w.y + 1, 8 * f, 3 * f, 0, 0, Math.PI * 2); ctx.fill();
      }
      if (alpha > 0.02) {
        // The pixel folk have no frames of their own for these: eating is slow work, and lying is sleep.
        const drawn = fly ? 'walk' : { eat: 'work', lie: 'sleep', give: 'idle' }[state] || state;
        if (act && act.move !== 'spin') {
          const { picture: whole, ...where } = S.still(look, { state: drawn, facing, face: mienOf(m, w, now, drawn) });
          ctx.save(); ctx.translate(x - S.PAD * f, y - S.PAD * f); globalThis.FolkActs.flat(ctx, whole, act, { ...where, f }); ctx.restore();
        } else S.draw(ctx, look, { state: drawn, frame: state === 'eat' ? Math.floor(ms / 900) : S.frameAt(drawn, ms), facing, scale: f, x, y, prop, face: mienOf(m, w, now, drawn), ...(tool?.move && handling(tool, m.id, now)) });
        if (state === 'alert') S.overlay(ctx, 'alert', { frame: S.frameAt('alert', ms), scale: f, x, y });
        if (state === 'sleep' || state === 'lie') S.overlay(ctx, 'sleep', { frame: S.frameAt('walk', ms) >> 2, scale: f, x, y });
      }
      if (world.marks && m.color && FolkShow.on('colors') && alpha > 0.5) drawFlag(ctx, m.color, x + T * f - 3, y - 2);
      ctx.globalAlpha = 1;
      w.box = { x, y: y - 2 * f, w: T * f, h: (T + 2) * f + 1, walking };
    }

    // The pixels of its face right now; asleep it keeps its eyes closed.
    const mienOf = (m, w, now, state) => (state === 'sleep' ? null : S.facePixels(S.face(world.theme, globalThis.FolkLife.face(world.theme, m, w, now)), now));

    // How a pixel person uses its tool: which of its two working frames, and how far the tool is from the hand, in pixels.
    function handling({ move, rate }, id, now) {
      const E = globalThis.FolkEffects, n = E.beats(id, rate, now), k = n % 1;
      if (move === 'swing') return k > 0.15 && k < E.STRIKE ? { frame: 0, shift: [0, k < 0.35 ? -1 : -3] } : { frame: 1, shift: [k < 0.15 ? 0 : 1, 0] };
      if (move === 'drill') return { frame: 1, shift: [k < 0.75 ? Math.floor(now / 70) % 2 : -1, 0] };
      if (move === 'jump') return k > 0.24 && k < E.STRIKE ? { frame: 0, shift: [0, -3] } : { frame: 1, shift: [0, 0] };
      if (move === 'cast') return { frame: 0, shift: [0, k > 0.5 && k < 0.9 ? -4 : -2] };
      return { frame: Math.floor(n * (move === 'write' ? 4 : 1)), shift: [0, 0] };
    }

    // Puffs behind one that flies, getting smaller and fainter.
    function drawTrail(ctx, w, y, f, now, alpha) {
      const [hx, hy] = w.heading || [1, 0], { color = '#ffffff', length = 1.2 } = world.cfg.travel.trail;
      ctx.fillStyle = str(color, '#ffffff');
      for (let i = 0; i < 6; i++) {
        const k = ((now / 500 + i / 6) % 1), size = 3 * f * (1 - k) + 0.6, side = Math.sin(i * 4.1) * k * 3;
        ctx.globalAlpha = alpha * (1 - k) * 0.8;
        ctx.fillRect(w.x - hx * (5 * f + k * length * T) - hy * side - size / 2, y - hy * (5 * f + k * length * T) + hx * side - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
    }

    // A faint round glow behind a person, in its project's colour.
    function drawGlow(ctx, color, cx, cy, f) {
      const r = T * f;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, color + '8c');
      g.addColorStop(0.5, color + '44');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }

    // A small pennant on a pole over the person's shoulder, in its project's colour.
    function drawFlag(ctx, color, x, y) {
      ctx.fillStyle = '#1d1724';
      ctx.fillRect(x, y, 1, 8);
      ctx.fillRect(x + 1, y, 6, 5);
      ctx.fillStyle = color;
      ctx.fillRect(x + 1, y + 1, 5, 3);
    }

    // wear: a change of clothes from the theme, such as for in bed.
    function lookOf(m, wear) {
      const spec = L.dressed(L.sprite(world.theme, m), wear);
      const key = JSON.stringify([spec.parts, spec.colors, spec.shades, spec.hair, spec.creatures, spec.body, spec.height, spec.build]);
      let l = world.looks.get(m.id);
      if (!l || l.key !== key) {
        const look = S.compose(m.id, spec);
        look.also = (wear?.on || []).filter((p) => !look.layers.includes(p)); // parts that only 3D has
        look.key += look.also;
        l = { key, look }; world.looks.set(m.id, l);
      }
      return l.look;
    }

    return { drawSolid, poseOf, drawPerson, mienOf, handling, lookOf };
  }

  globalThis.FolkPeople = { create };
})();
