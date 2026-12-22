// The labels over a world: room signs, name tags, bubbles and the arrows to workers that need you.
// Plain script that sets globalThis.MatesLabels. Every label goes through one placing step, in order of importance, so none covers another.
// A label that does not fit moves a little, then takes a smaller form (a name becomes a dot, a sign its emoji), then waits until there is room.
// Theme fields: `labels` in .claude/skills/new-theme/SKILL.md.
(function () {
  'use strict';

  const L = () => globalThis.MatesLook;
  const T = 16; // tile size in pixels, as in world.js

  // ---------- placing ----------

  const RANK = { needsYou: 0, followed: 1, sign: 2, session: 3, say: 4, helper: 5, feeling: 6, activity: 7 };
  const TOUCH = 1; // free pixels a label needs to stay where it is
  const SLACK = 5; // free pixels it needs to go somewhere new, so it does not have to leave again at once
  const AHEAD = [0, 0.3, 0.6, 0.9, 1.2]; // seconds from now at which a new place must be free, at the speed everything moves now
  const LOOK_MS = 250; // how often a label that moved or shrank looks for something better
  const SURE_MS = 500; // how long the better place must stay free
  const HIDE_MS = 1000; // how long a label that had no room stays away at least
  const REST_MS = 1500; // how long a label that had to change keeps its new place

  const near = (a, b, gap) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
  const grid = (dxs, dys) => dys.flatMap((dy) => dxs.map((dx) => [dx, dy])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const both = (steps) => [0, ...steps.flatMap((n) => [n, -n])];
  const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

  // Where a label may go, as steps from its own place, the nearest first. A third value of true counts from under the feet.
  const under = grid(both([30, 60, 90]), [0, 12, 24]).map(([dx, dy]) => [dx, dy, true]);
  const SPOTS = {
    sign: grid(both([14, 28, 42]), [0, -10, -20, 10]),
    emoji: grid(both(range(12, 72, 12)), range(-24, 48, 12)), // of a sign: always somewhere, since it opens the room's info
    name: grid(both([12, 24, 36]), [0, 8, 16]),
    dot: [...grid(both([6, 12, 18]), [0, 7, 14]), ...grid([14, -14, 22, -22], [-8, -16, -24]), ...grid(both([10, 20]), [22, 30, 38])], // under the feet, beside the body, further down
    bubble: [...grid(both([30, 60, 90]), [0, -12, -24, -36, -48, -60]), ...under],
    icon: grid(both([10, 20]), [0, -10, -20]),
  };
  const ANYWHERE = grid(both(range(20, 400, 20)), both(range(20, 400, 20))); // for labels that must always show in full

  // Keeps each label's last choice, by its key. place() sets `box` and `form` (an index, or -1 when there is no room) on every label.
  // A label: { key, rank, forms: [{ x, y, w, h, spots, under }], must, keepIn, walking, brief }. A brief label is over soon, so it does not grow back on a walker.
  function placer() {
    const kept = new Map();
    let pass = 0, scale = 0, closer = false; // closer: the view is zooming in

    function boxAt(label, form, spot, view) {
      const f = label.forms[form], [dx, dy, below] = spot < f.spots.length ? f.spots[spot] : ANYWHERE[spot - f.spots.length];
      let x = f.x + dx, y = (below ? f.under : f.y) + dy;
      if (label.keepIn) {
        x = Math.max(2, Math.min(view.w - f.w - 2, x));
        y = Math.max(2, Math.min(view.h - f.h - 2, y));
      }
      return { x: Math.round(x), y: Math.round(y), w: Math.ceil(f.w), h: Math.ceil(f.h), below: !!below, speed: label.speed };
    }

    const isFree = (box, placed, gap, self) => placed.every((p) => p === self || !near(p, box, gap));
    const later = (box, speed, s) => ({ x: box.x + speed[0] * s, y: box.y + speed[1] * s, w: box.w, h: box.h });
    const staysFree = (box, placed, self) => isFree(box, placed, SLACK, self)
      && placed.every((p) => p === self || (p.speed[0] === box.speed[0] && p.speed[1] === box.speed[1]) || AHEAD.every((s) => !near(later(p, p.speed, s), later(box, box.speed, s), SLACK)));

    // How fast a label's own place moves over the screen, in pixels a second, evened out over a few frames.
    function measure(label, state, now) {
      const { x, w, y, h } = label.forms[label.forms.length - 1], at = [x + w / 2, y + h / 2], dt = (now - state?.seen) / 1000;
      label.at = at;
      label.speed = !state || !(dt < 0.5) ? [0, 0] : dt > 0 ? at.map((v, i) => state.speed[i] + ((v - state.at[i]) / dt - state.speed[i]) * Math.min(1, dt * 8)).map((v) => (Math.abs(v) < 1 ? 0 : v)) : state.speed;
    }

    // The spots of a form a label may go to, given what it is now. A walker does not hop from place to place: it stays under
    // the feet or takes its smallest form, passes behind what is in the way, and out of nothing it starts small.
    function spotsOf(label, form, state) {
      const { spots } = label.forms[form], all = [...spots.keys()], small = form === label.forms.length - 1;
      if (label.must) return [...all, ...ANYWHERE.map((_, i) => spots.length + i)];
      if (!label.walking) return all;
      if (!small) return state?.form < 0 ? [] : [0];
      return state?.form === form ? [state.spot] : all;
    }

    // The first free choice, the fullest form first.
    function search(label, placed, view, free, state) {
      for (let form = 0; form < label.forms.length; form++) {
        for (const spot of spotsOf(label, form, state)) {
          const box = boxAt(label, form, spot, view);
          if (free(box, placed, label.box)) return { form, spot, box };
        }
      }
      return null;
    }

    // The same, but only what is better than now. In the same form only its own place is worth another move.
    function searchBetter(label, placed, view, state) {
      if (state.form < 0) return search(label, placed, view, staysFree, state);
      for (let form = 0; form <= state.form; form++) {
        const spots = form === state.form ? (state.spot === 0 ? [] : [0]) : spotsOf(label, form, state);
        for (const spot of spots) {
          const box = boxAt(label, form, spot, view);
          if (staysFree(box, placed, label.box)) return { form, spot, box };
        }
      }
      return null;
    }

    function take(label, state, choice, placed, now) {
      if (label.box) placed.splice(placed.indexOf(label.box), 1);
      const { form, spot, box } = choice || { form: -1, spot: 0, box: null };
      Object.assign(state, { form, spot, better: null, next: now + (box ? REST_MS : HIDE_MS) });
      Object.assign(label, { form, spot, box });
      if (box) placed.push(box);
    }

    function keep(label, state, placed, view) {
      label.form = -1; label.spot = 0; label.box = null;
      if (!state) return false;
      if (state.form < 0) return !label.must; // still waiting for room
      if (state.form >= label.forms.length) return false;
      const box = boxAt(label, state.form, state.spot, view);
      if (!isFree(box, placed, TOUCH)) return false;
      Object.assign(label, { form: state.form, spot: state.spot, box });
      placed.push(box);
      return true;
    }

    function improve(label, state, placed, view, now) {
      if ((state.form === 0 && state.spot === 0) || (!closer && (now < state.next || (label.brief && label.walking)))) return;
      state.next = now + LOOK_MS;
      const better = searchBetter(label, placed, view, state);
      if (!better) { state.better = null; return; }
      if (!closer && state.form >= 0 && state.better?.form !== better.form) { state.better = { form: better.form, since: now }; return; }
      if (closer || state.form < 0 || now - state.better.since >= SURE_MS) take(label, state, better, placed, now);
    }

    function settle(label, placed, view, now) {
      const last = kept.get(label.key), state = { ...last };
      const choice = search(label, placed, view, staysFree, last) || search(label, placed, view, (box, all) => isFree(box, all, TOUCH), last)
        || (label.must ? { form: 0, spot: 0, box: boxAt(label, 0, 0, view) } : null); // more of them than the window can hold
      kept.set(label.key, state);
      take(label, state, choice, placed, now);
    }

    // view: { w, h, scale }, the size of the window and how far it is zoomed in.
    function place(labels, view, now) {
      const placed = [];
      pass++;
      closer = view.scale > scale * 1.002; scale = view.scale;
      for (const l of labels) measure(l, kept.get(l.key), now);
      // Of equals the one that stands still goes first, so a passer-by does not push labels around.
      labels.sort((a, b) => a.rank - b.rank || !!a.walking - !!b.walking);
      for (let i = 0; i < labels.length;) {
        let end = i;
        while (end < labels.length && labels[end].rank === labels[i].rank) end++;
        const equals = labels.slice(i, end);
        const lost = equals.filter((l) => !keep(l, kept.get(l.key), placed, view));
        for (const l of lost) settle(l, placed, view, now);
        for (const l of equals) improve(l, kept.get(l.key), placed, view, now);
        i = end;
      }
      for (const l of labels) Object.assign(kept.get(l.key), { pass, seen: now, at: l.at, speed: l.speed });
      for (const [key, state] of kept) if (state.pass !== pass) kept.delete(key);
      return labels;
    }

    return { place };
  }

  // ---------- looks ----------

  const LOOKS = { bg: 'rgba(20,16,12,.82)', text: '#f3ead2', dot: 8, dotColor: '#b8ad92', signBg: 'rgba(20,16,12,.78)', signText: '#f3ead2', alert: '#e0453a' };

  function looksOf(theme) {
    const own = theme.labels && typeof theme.labels === 'object' ? theme.labels : {};
    const looks = { ...LOOKS };
    for (const key of Object.keys(LOOKS)) if (typeof own[key] === 'string' && typeof LOOKS[key] === 'string' && own[key]) looks[key] = own[key];
    if (Number.isFinite(+own.dot) && own.dot !== null) looks.dot = Math.min(16, Math.max(4, +own.dot));
    return looks;
  }

  const FONT = { sign: '600 12px system-ui, sans-serif', name: '600 11px system-ui, sans-serif', bubble: '12px system-ui, sans-serif' };
  const widths = new Map();
  function widthOf(ctx, font, text) {
    const key = font + text;
    if (!widths.has(key)) {
      if (widths.size > 2000) widths.clear();
      ctx.font = FONT[font];
      widths.set(key, ctx.measureText(text).width);
    }
    return widths.get(key);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // A soft edge that swells, around the bubble of someone who has waited long.
  function glow(ctx, color, x, y, w, h, now) {
    const k = 0.5 + 0.5 * Math.sin(now / 260);
    ctx.save(); ctx.globalAlpha = 0.18 + 0.27 * k; ctx.strokeStyle = color; ctx.lineWidth = 5 + 5 * k;
    roundRect(ctx, x, y, w, h, 6); ctx.stroke(); ctx.restore();
  }

  function write(ctx, font, color, text, x, y, align = 'center') {
    ctx.font = FONT[font]; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  // The mood of a bubble, with the bubble's own colours for what neither the theme nor the default sets.
  function moodOf(theme, m, b, alert) {
    if (!MatesShow.on('moods')) return m.state === 'alert' ? { color: alert, border: alert, bg: b.bg, text: b.text } : { bg: b.bg, text: b.text, border: b.border };
    return L().mood(theme, m, { ...b, alert });
  }

  // ---------- what the labels say ----------

  const SAY_WIDTH = 26, RESTING_SAYS_MS = 10 * 60e3;

  // What a worker keeps saying, as lines, or null: a session its summary, a finished helper its result and what it used.
  function sayLines(m, mood, now) {
    if (m.state === 'alert') return null;
    const used = MatesNotes.onScreen(m.tokens);
    if (m.state === 'done') return m.said && MatesShow.on('results') ? [...wrap(m.said), used].filter(Boolean) : used || mood.say ? [[mood.say || 'Done', used].filter(Boolean).join(', ')] : null;
    if (!m.summary || !MatesShow.on('summaries') || (m.state === 'sleepy' && now - m.summary.at > RESTING_SAYS_MS)) return m.state === 'sleepy' && mood.say && m.turn && now - m.turn.at < mood.ms ? wrap(mood.say) : null;
    return wrap(m.summary.text);
  }

  function wrap(text) {
    const lines = [''];
    for (const word of text.split(' ')) {
      const last = lines.length - 1;
      if (lines[last] && lines[last].length + word.length >= SAY_WIDTH) lines.push(word);
      else lines[last] += (lines[last] ? ' ' : '') + word;
    }
    return lines;
  }

  // The tag under a worker: its name and the number picked in the filter menu, each only when shown.
  const tagText = (m) => [MatesShow.on('names') && m.name, MatesNotes.onScreen(m.tokens, m).replace(' tokens', '')].filter(Boolean).join('  ');

  // ---------- one world's labels ----------

  // toScreen and headUp are the world's own, so the labels work the same over the flat and the 3D world.
  function create({ toScreen, headUp }) {
    const { place } = placer();
    let placed = [], signs = [], arrows = [], lookTheme = null, looks = LOOKS;

    // scene: { theme, bubble, drawn, rooms, wallUp, openRoom, following, marks, hasCard(id, w), view: { w, h, scale }, now }
    function draw(ctx, scene) {
      if (scene.theme !== lookTheme) { lookTheme = scene.theme; looks = looksOf(scene.theme); }
      const labels = [...signLabels(ctx, scene)];
      for (const it of scene.drawn) {
        const arrow = arrowLabel(ctx, scene, it);
        if (arrow) { if (MatesShow.on('arrows')) labels.push(arrow); continue; }
        // The hover card shows all of this. The labels keep their places, so the ones around them stay put.
        const hidden = scene.hasCard(it.m.id, it.w);
        for (const label of [bubbleLabel(ctx, scene, it), nameLabel(ctx, scene, it), feelingLabel(ctx, scene, it)]) if (label) labels.push(Object.assign(label, { hidden }));
      }
      placed = place(labels.filter((l) => l.must || touches(l.forms[0], scene.view)), scene.view, scene.now);
      for (let i = placed.length - 1; i >= 0; i--) if (placed[i].box && !placed[i].hidden) placed[i].draw(ctx, placed[i].box, placed[i].forms[placed[i].form]);
      ctx.globalAlpha = 1; ctx.lineWidth = 1;
      signs = placed.filter((l) => l.sign && l.box).map((l) => ({ id: l.sign, ...l.box }));
      arrows = placed.filter((l) => l.arrow).map((l) => ({ id: l.arrow, ...l.pill(l.box) }));
    }

    const touches = (f, view) => f.x < view.w && f.y < view.h && f.x + f.w > 0 && f.y + f.h > 0;

    function rankOf({ m }, scene, usual) {
      return m.state === 'alert' ? RANK.needsYou : scene.following === m.id ? RANK.followed : usual;
    }

    // A room's sign on its top wall: emoji and name. A click on it opens what happens there. Small it is only the emoji.
    function signLabels(ctx, { rooms, wallUp, openRoom }) {
      if (!MatesShow.on('rooms')) return [];
      return rooms.map((r) => {
        const [cx, cy] = toScreen(((r.x0 + r.x1 + 1) / 2) * T, r.y0 * T + T / 2, wallUp);
        const text = `${r.emoji ? r.emoji + ' ' : ''}${r.label}`, short = r.emoji || [...String(r.label)][0] || 'i';
        const form = (say, more, spots) => { const w = widthOf(ctx, 'sign', say) + more; return { say, x: cx - w / 2, y: cy - 9, w, h: 18, spots }; };
        return { key: `sign/${r.id}`, sign: r.id, rank: RANK.sign, forms: [form(text, 14, SPOTS.sign), form(short, 10, SPOTS.emoji)], draw(ctx, b, f) {
          ctx.fillStyle = looks.signBg; roundRect(ctx, b.x, b.y, b.w, b.h, 4); ctx.fill();
          if (openRoom === r.id) { ctx.strokeStyle = looks.signText; ctx.lineWidth = 1; ctx.stroke(); }
          write(ctx, 'sign', looks.signText, f.say, b.x + b.w / 2, b.y + 10);
        } };
      });
    }

    // The name under a worker, with a stripe in the project colour. Smaller: without its number, then a dot in that colour.
    function nameLabel(ctx, scene, it) {
      const { m, w } = it, { banner } = L().role(scene.theme, m), text = tagText(m);
      if (!text || !w.box || (w.goneAt && !banner)) return null;
      const [sx, sy] = toScreen(w.x, w.y), color = m.color && MatesShow.on('colors') ? m.color : null;
      const stripe = color && (banner || scene.marks) ? 4 : 0;
      const tag = (say) => { const tw = widthOf(ctx, 'name', say) + 10 + stripe; return { say, x: sx - tw / 2, y: sy + 3, w: tw, h: 15, spots: SPOTS.name }; };
      const forms = [tag(text)], must = m.state === 'alert';
      if (!must) {
        if (MatesShow.on('names') && text !== m.name) forms.push(tag(m.name));
        forms.push({ x: sx - looks.dot / 2, y: sy + 3, w: looks.dot, h: looks.dot, spots: SPOTS.dot });
      }
      return { key: `name/${m.id}`, rank: rankOf(it, scene, banner ? RANK.session : RANK.helper), must, keepIn: must, walking: w.box.walking, forms, draw(ctx, b, f) {
        ctx.globalAlpha = w.goneAt ? 0.5 : 1;
        if (!f.say) {
          ctx.fillStyle = color || looks.dotColor; ctx.strokeStyle = looks.bg; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else {
          ctx.fillStyle = looks.bg; roundRect(ctx, b.x, b.y, b.w, b.h, 3); ctx.fill();
          if (stripe) { ctx.fillStyle = color; ctx.fillRect(b.x, b.y, stripe, b.h); }
          write(ctx, 'name', looks.text, f.say, b.x + stripe + (b.w - stripe) / 2, b.y + b.h / 2 + 1);
        }
        ctx.globalAlpha = 1;
      } };
    }

    // A bubble over the head: needs-you until handled, a summary or result for as long as it holds, else new activity for a few seconds.
    // Small it is only an emoji. The box includes the pointer.
    const POINTER = 5;
    function bubbleLabel(ctx, scene, it) {
      const { m, w } = it, { theme, bubble: b, now } = scene, alert = m.state === 'alert', mood = moodOf(theme, m, b, looks.alert), say = sayLines(m, mood, now), age = now - (w.bubbleAt || -1e12);
      if (say && w.goneAt) return null;
      if (!alert && !say && (!MatesShow.on('activity') || m.state === 'sleepy' || age > b.ms + b.fade)) return null; // sleepy shows the floating z instead
      const [hx, hy] = toScreen(w.x, w.y, headUp(w) + 3), sy = toScreen(w.x, w.y)[1];
      const marked = mood.icon ? L().MARK + 5 : 0;
      const form = (lines, more, spots) => {
        const bw = Math.max(...lines.map((l) => widthOf(ctx, 'bubble', l))) + more + marked - (marked && !lines[0] ? 5 : 0), h = lines.length * 15 + 5 + POINTER;
        return { lines, x: hx - bw / 2, y: hy - h - 1, under: sy + 19, w: bw, h, spots };
      };
      let text = L().doing(theme, m);
      if (text.length > b.max) text = text.slice(0, b.max - 1) + '…';
      const forms = [form(say || [text], 12, SPOTS.bubble)];
      if (!alert) forms.push(form([marked ? '' : L().activity(theme, m).emoji || L().face(theme, m) || '…'], 10, SPOTS.icon));
      const alpha = alert || say ? 1 : Math.min(1, Math.max(0, (b.ms + b.fade - age) / (b.fade || 1)));
      return { key: `${alert ? 'alert' : say ? 'say' : 'activity'}/${m.id}`, rank: rankOf(it, scene, say ? RANK.say : RANK.activity), must: alert, brief: !say, keepIn: true, walking: w.box?.walking, forms, draw(ctx, r, f) {
        const top = r.below ? r.y + POINTER : r.y, h = r.h - POINTER;
        ctx.globalAlpha = alpha;
        if (alert && MatesShow.on('urgent') && L().urgency(theme, m, now)?.pulse) glow(ctx, mood.border, r.x, top, r.w, h, now);
        ctx.fillStyle = mood.bg; ctx.strokeStyle = mood.border; ctx.lineWidth = mood.color ? 2 : 1;
        roundRect(ctx, r.x, top, r.w, h, 6); ctx.fill(); ctx.stroke();
        const tx = Math.min(r.x + r.w - 6, Math.max(r.x + 6, hx)), base = r.below ? top : top + h, tip = r.below ? r.y : r.y + r.h;
        ctx.beginPath(); ctx.moveTo(tx - 4, base); ctx.lineTo(tx, tip); ctx.lineTo(tx + 4, base); ctx.fill();
        if (marked) L().drawMark(ctx, mood, r.x + (f.lines[0] ? 5 + L().MARK / 2 : r.w / 2), top + h / 2);
        f.lines.forEach((l, i) => write(ctx, 'bubble', mood.text, l, r.x + (r.w + marked) / 2, top + 11 + i * 15));
        ctx.globalAlpha = 1;
      } };
    }

    // What someone feels or says to another, for a moment: a small sign beside the head that pops up and floats away.
    function feelingLabel(ctx, { bubble: b, now, view }, { m, w }) {
      const s = w.sign;
      if (!s || now < s.at || now > s.until || w.goneAt) return null;
      const size = Math.min(26, Math.max(13, view.scale * 7)), [hx, hy] = toScreen(w.x, w.y, headUp(w)), k = (now - s.at) / (s.until - s.at);
      ctx.font = `${Math.round(size)}px system-ui, sans-serif`;
      const tw = ctx.measureText(s.text).width, bw = Math.max(tw, size) + 8, h = size + 8, side = m.state === 'alert' ? -1 : 1;
      const form = { x: hx + side * (size * 0.6 + bw / 2) - bw / 2, y: hy - h * 0.7, w: bw, h, spots: SPOTS.icon };
      return { key: `feeling/${m.id}`, rank: RANK.feeling, brief: true, walking: w.box?.walking, forms: [form], draw(ctx, r) {
        const pop = Math.min(1, k * 9), grow = pop < 1 ? pop * (2.2 - 1.2 * pop) : 1, cx = r.x + r.w / 2, cy = r.y + r.h / 2 - k * size * 0.5;
        ctx.save(); ctx.globalAlpha = Math.min(1, (1 - k) * 5); ctx.translate(cx, cy); ctx.scale(grow, grow);
        ctx.fillStyle = b.bg; ctx.strokeStyle = b.border; ctx.lineWidth = 1;
        roundRect(ctx, -r.w / 2, -r.h / 2, r.w, r.h, r.h / 2); ctx.fill(); ctx.stroke();
        ctx.font = `${Math.round(size)}px system-ui, sans-serif`; ctx.fillStyle = b.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(s.text, 0, size * 0.06);
        ctx.restore();
      } };
    }

    // An arrow at the edge of the view to a worker that needs you and is out of sight. A click goes there. The box includes the point.
    function arrowLabel(ctx, { bubble, view }, { m, w }) {
      if (m.state !== 'alert') return null;
      const [x, y, behind] = toScreen(w.x, w.y, headUp(w) / 2);
      if (!behind && x > 0 && y > 0 && x < view.w && y < view.h) return null;
      const dx = x - view.w / 2 || 1, dy = y - view.h / 2 || 1, tw = Math.ceil(widthOf(ctx, 'sign', m.name)) + 18, h = 22;
      const k = Math.min((view.w / 2 - tw / 2 - 16) / Math.abs(dx), (view.h / 2 - h / 2 - 16) / Math.abs(dy));
      const angle = Math.atan2(dy, dx), cos = Math.cos(angle), sin = Math.sin(angle);
      const out = Math.min((tw / 2 + 2) / Math.abs(cos), (h / 2 + 2) / Math.abs(sin)), px = cos * (out + 10), py = sin * (out + 10);
      const left = Math.max(tw / 2, -px), right = Math.max(tw / 2, px), up = Math.max(h / 2, -py), down = Math.max(h / 2, py);
      const inward = dy > 0 ? -1 : 1, spots = range(0, 20, 1).map((i) => [0, inward * i * (h + 6)]);
      const form = { x: view.w / 2 + dx * k - left, y: view.h / 2 + dy * k - up, w: left + right, h: up + down, spots };
      const pill = (b) => ({ x: b.x + left - tw / 2, y: b.y + up - h / 2, w: tw, h });
      return { key: `arrow/${m.id}`, arrow: m.id, rank: RANK.needsYou, must: true, keepIn: true, forms: [form], pill, draw(ctx, b) {
        const r = pill(b), cx = r.x + tw / 2, cy = r.y + h / 2;
        ctx.fillStyle = looks.alert;
        ctx.save(); ctx.translate(cx + cos * out, cy + sin * out); ctx.rotate(angle);
        ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-2, -7); ctx.lineTo(-2, 7); ctx.fill(); ctx.restore();
        ctx.fillStyle = bubble.bg; ctx.strokeStyle = looks.alert; ctx.lineWidth = 2;
        roundRect(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill(); ctx.stroke();
        write(ctx, 'sign', bubble.text, m.name, cx, cy + 1);
      } };
    }

    const at = (list, x, y) => list.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    return {
      draw,
      sign: (id) => signs.find((s) => s.id === id),
      signAt: (x, y) => at(signs, x, y),
      arrowAt: (x, y) => at(arrows, x, y),
      arrows: () => arrows,
      // For tests: where every label is, and in which form and spot (0 is in full and in its own place, form -1 has no room).
      debug: () => placed.map(({ key, rank, form, spot, forms, walking, box, hidden }) => ({ key, rank, form, spot, forms: forms.length, walking: !!walking, hidden: !!hidden, x: box?.x, y: box?.y, w: box?.w, h: box?.h })),
    };
  }

  globalThis.MatesLabels = { create, placer };
})();
