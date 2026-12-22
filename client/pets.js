// Little animals or robots that live in the world, from the theme's `pets`: they stroll about, take naps and visit people.
// This decides where each one is, for 2D and 3D alike. They are drawn as loose pieces, from the same art as furniture.
(() => {
  const MOVE_IN_MS = 400, TURN_MS = 160, MAX_PETS = 12;
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const list = (v) => (v === undefined || v === null ? [] : [v].flat());
  const num = (v, or, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
  const range = (v, or, min, max) => { const [a = or[0], b = a] = list(v ?? or).map((n) => num(n, or[0], min, max)); return [Math.min(a, b), Math.max(a, b)]; };
  const within = ([a, b]) => a + (b - a) * Math.random();
  const any = (all) => all[Math.floor(Math.random() * all.length)];
  const kindsOf = (theme) => Object.entries(isObject(theme.pets?.kinds) ? theme.pets.kinds : {}).filter(([, k]) => isObject(k) && list(k.piece).some((p) => typeof p === 'string'));
  // Every piece of art the pets need.
  const pieces = (theme) => [...new Set(kindsOf(theme).flatMap(([, k]) => [...list(k.piece), k.asleep]).filter((p) => typeof p === 'string'))];

  // findPath: from world.js. life: for how someone feels about a visit.
  function create({ findPath, life }) {
    let pets = [], key = '', map = null, floors = {};

    // Which pets there are: `count` of them, picked by chance from the kinds, each kind at most `max` times.
    function choose(theme) {
      const pool = kindsOf(theme).flatMap(([id, k]) => Array(Math.round(num(k.max, 1, 0, MAX_PETS))).fill([id, k]));
      const count = Math.round(within(range(theme.pets?.count, [2, 2], 0, MAX_PETS)));
      const out = [];
      while (pool.length && out.length < count) { const [[id, k]] = pool.splice(Math.floor(Math.random() * pool.length), 1); out.push({ key: `pet-${out.length}`, id, k, seed: Math.random() * 1000 }); }
      return out;
    }

    // The free floor of every room.
    function look(newMap) {
      map = newMap; floors = {};
      map.tiles.forEach((row, y) => row.forEach((t, x) => { if (t?.type === 'floor' && t.room && map.walkable(x, y)) (floors[t.room] ||= []).push([x, y]); }));
    }
    const homes = (pet) => { const own = list(pet.k.rooms).filter((id) => floors[id]); return own.length ? own : list(pet.k.rooms).length ? [] : Object.keys(floors); };
    const roomAt = (pet) => map.at(Math.floor(pet.x), Math.floor(pet.y))?.room;

    function place(pet) {
      const home = any(homes(pet)), tile = home && any(floors[home]);
      if (!tile) { pet.x = undefined; return; }
      Object.assign(pet, { x: tile[0] + 0.5, y: tile[1] + 0.5, path: null, asleep: false, visit: null, until: 0, dir: [1, 0] });
    }

    const go = (pet, tile) => { pet.path = findPath(map, [Math.floor(pet.x), Math.floor(pet.y)], tile); pet.asleep = false; };

    // What it does next: visit someone, stroll or nap.
    function decide(pet, people, now) {
      const { k } = pet, here = roomAt(pet), away = Math.random() < num(k.roams, 0.2, 0, 1), rooms = homes(pet).filter((id) => away || id === here);
      pet.visit = null;
      if (Math.random() < num(k.visits, 0.35, 0, 1)) {
        const wanted = people.filter((p) => p.still && (k.likes !== 'resting' || p.rests) && rooms.includes(map.at(...p.tile)?.room));
        const person = any(wanted), beside = person && any([[1, 0], [-1, 0], [0, 1]].map(([dx, dy]) => [person.tile[0] + dx, person.tile[1] + dy]).filter((t) => map.walkable(...t)));
        if (beside) { pet.visit = person.id; go(pet, beside); return; }
      }
      if (Math.random() < num(k.naps, 0.25, 0, 1)) { pet.asleep = true; pet.until = now + within(range(k.nap, [20, 60], 1, 3600)) * 1000; return; }
      const near = (floors[any(rooms)] || []).filter(([x, y]) => away || Math.hypot(x - pet.x, y - pet.y) < 5);
      if (near.length) go(pet, any(near));
    }

    // At the end of a walk: it waits a moment, and who it came for is pleased.
    function arrive(pet, theme, people, now) {
      const { k } = pet, person = pet.visit && people.find((p) => p.id === pet.visit && p.still);
      pet.path = null;
      pet.until = now + within(range(person ? k.stay : k.pause, person ? [6, 15] : [1, 6], 0.2, 3600)) * 1000;
      if (!person) return;
      pet.dir = [person.tile[0] + 0.5 - pet.x || 0.01, person.tile[1] + 0.5 - pet.y];
      if (isObject(k.pleases)) life.cheer(theme, person.w, k.pleases, now, [pet.x * 16 - person.w.x, pet.y * 16 - person.w.y]);
    }

    function update(theme, newMap, drawn, now, dt) {
      const wanted = JSON.stringify(theme.pets ?? null);
      if (wanted !== key) { key = wanted; pets = choose(theme); map = null; }
      if (!pets.length || !MatesShow.on('pets')) return;
      if (map !== newMap) { look(newMap); for (const p of pets) if (p.x === undefined || !homes(p).includes(roomAt(p)) || !map.walkable(Math.floor(p.x), Math.floor(p.y))) { place(p); p.since = now; } else p.path = null; }
      const people = drawn.filter(({ w, m }) => w.x !== undefined && !w.leaving && m).map(({ m, w }) => ({ id: m.id, w, tile: [Math.floor(w.x / 16), Math.floor(w.y / 16)], still: !w.path?.length, rests: m.state === 'sleepy' }));
      for (const pet of pets) {
        if (pet.x === undefined) continue;
        if (!pet.path?.length) { if (now >= pet.until) decide(pet, people, now); if (!pet.path?.length) { if (now >= pet.until) pet.until = now + 1000; continue; } }
        let left = num(pet.k.speed, 1.4, 0.1, 10) * dt;
        while (left > 0 && pet.path.length) {
          const [tx, ty] = pet.path[0], dx = tx + 0.5 - pet.x, dy = ty + 0.5 - pet.y, far = Math.hypot(dx, dy);
          if (far > 0.001) pet.dir = [dx, dy];
          if (far <= left) { pet.x = tx + 0.5; pet.y = ty + 0.5; pet.path.shift(); left -= far; } else { pet.x += (dx / far) * left; pet.y += (dy / far) * left; left = 0; }
        }
        if (!pet.path.length) arrive(pet, theme, people, now);
      }
    }

    // Where they are now, as pieces for the painters.
    function shapes(now) {
      if (!MatesShow.on('pets')) return [];
      return pets.filter((p) => p.x !== undefined).map((p) => {
        const { k } = p, walks = !!p.path?.length, t = now / 1000 + p.seed, floats = num(k.floats, 0, 0, 5), art = list(k.piece);
        if (Math.abs(p.dir[0]) > 0.05) p.flip = p.dir[0] < 0;
        const want = Math.atan2(p.dir[0], p.dir[1]), off = Math.atan2(Math.sin(want - (p.turn ?? want)), Math.cos(want - (p.turn ?? want)));
        p.turn = (p.turn ?? want) + off * Math.min(1, (now - (p.drawnAt || now)) / TURN_MS); p.drawnAt = now;
        const up = p.asleep ? 0 : floats ? floats + Math.sin(t * 2.2) * 0.06 : walks ? Math.abs(Math.sin(t * num(k.speed, 1.4, 0.1, 10) * 5)) * num(k.hop, 0.05, 0, 1) : 0;
        const frame = p.asleep || !walks ? 0 : 1 + Math.floor((now * num(k.speed, 1.4, 0.1, 10)) / 220);
        return { key: p.key, id: p.asleep && typeof k.asleep === 'string' ? k.asleep : art[0], x: p.x, y: p.y, up, turn: p.turn, flip: !!p.flip, spin: 0, size: num(k.size, 1, 0.2, 4), alpha: Math.min(1, (now - (p.since || 0)) / MOVE_IN_MS), still: true, frame };
      });
    }

    return { update, shapes, clear() { key = ''; pets = []; map = null; }, all: () => pets };
  }

  globalThis.MatesPets = { create, pieces };
})();
