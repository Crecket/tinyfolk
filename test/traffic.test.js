// Things that follow a route and scenery that slides past: where they are at a moment, for 2D and 3D alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/sprite.js';

let shown = true, calm = false;
globalThis.FolkShow = { on: () => shown };
globalThis.FolkEffects = { calm: () => calm };
await import('../client/common.js');
await import('../client/traffic.js');
const { wayOf, farAt, spotAt, create, passing, slid, pieces } = globalThis.FolkTraffic;
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
const map = { W: 40, H: 30 };

test('it follows its route at its speed, and waits where it has to', () => {
  const way = wayOf({ speed: 2, route: [[0, 0], [10, 0], { at: [20, 0], wait: 5 }, [20, 10]] });
  near(farAt(way, 2.5), 5);
  near(spotAt(way, 15).x, 15);
  const stop = way.parts[2].time;
  near(farAt(way, stop), 20); near(farAt(way, stop + 5), 20);
  assert.ok(farAt(way, stop + 8) > 20);
  near(farAt(way, way.time), 30);
});

test('it goes up and down along its route', () => near(spotAt(wayOf({ route: [[0, 0, 0], [6, 0, 8]] }), 5).up, 4));

test('a loop stays full, and wagons follow at their distance', () => {
  const theme = { traffic: { belt: { piece: 'bag', loop: true, count: 4, speed: 1, route: [[0, 0], [10, 0], [10, 5], [0, 5]] }, train: { piece: 'engine', first: 0, every: 100, speed: 5, route: [[0, 9], [50, 9]], behind: [{ piece: 'wagon', by: 3 }] } } };
  const t = create();
  t.update(theme, 1000); t.shapes(theme, 1000);
  const at = t.shapes(theme, 5000), of = (id) => at.filter((p) => p.id === id);
  assert.equal(of('bag').length, 4);
  near(of('engine')[0].x - of('wagon')[0].x, 3);
  assert.deepEqual(pieces(theme), ['bag', 'engine', 'wagon']);
});

test('the landscape slides on, and a place keeps what stands on it', () => {
  const theme = { world: { passing: { speed: 4, toward: 'left', ground: true, lines: [{ pieces: ['tree', 'hut'], at: [-9, -5], gap: 5 }] } } };
  const now = 1.7e12, a = passing(theme, map, now), b = passing(theme, map, now + 1000), one = a.find((p) => p.x > 10), same = b.find((p) => p.id === one.id && Math.abs(p.x - (one.x - 4)) < 0.01);
  assert.ok(same); near(same.y, one.y);
  near(slid(theme, now + 1000).by - slid(theme, now).by, 4);
});

test('scenes take turns for near and far lines at the same moment', () => {
  const theme = { world: { passing: { speed: 10, scenes: ['wood', 'town'], stretch: 200, lines: [{ pieces: ['tree'], scene: 'wood', gap: 4 }, { pieces: ['hill'], scene: 'wood', gap: 4, pace: 0.25 }, { pieces: ['house'], scene: 'town', gap: 4 }] } } };
  const seen = new Set();
  for (let s = 0; s < 40; s += 5) { const ids = new Set(passing(theme, map, 1.7e12 + s * 1000).map((p) => p.id)); seen.add([...ids].sort().join()); }
  assert.ok([...seen].some((s) => s === 'house') || [...seen].some((s) => s === 'hill,tree'), [...seen].join(' / '));
  assert.ok([...seen].some((s) => s.includes('tree')) && [...seen].some((s) => s.includes('house')));
});

test('switched off, traffic is gone and the landscape stands still; a broken theme shows nothing', () => {
  const theme = { traffic: { a: { piece: 'bag', loop: true, route: [[0, 0], [9, 0]] } }, world: { passing: { lines: [{ pieces: ['tree'] }] } } }, t = create();
  t.update(theme, 1); shown = false;
  assert.deepEqual(t.shapes(theme, 2), []);
  assert.deepEqual(passing(theme, map, 1e6), passing(theme, map, 9e6));
  shown = true;
  for (const bad of [{ traffic: 5, world: { passing: 3 } }, { traffic: { x: { piece: 'a', route: [[1], 'b'] }, y: null, z: { piece: 'a', route: [[1, 1], [1, 1]] } }, world: { passing: { lines: [null, {}, { pieces: 4 }] } } }]) {
    const u = create(); u.update(bad, 1);
    assert.deepEqual(u.shapes(bad, 2), []); assert.deepEqual(passing(bad, map, 3), []);
  }
});

test('each journey picks its own way, places, speed and size', () => {
  const { journeyOf } = globalThis.FolkTraffic, always = (v) => () => v;
  const k = { piece: ['a', 'b'], mix: true, speed: [2, 6], size: [1, 3], back: 0.5, routes: [[[[0, 10], 0], [20, 0]], { route: [[0, 5], [20, 5]], chance: 3 }] };
  const low = journeyOf(k, always(0)), high = journeyOf(k, always(0.99));
  assert.equal(low.way.parts[0].a.x, 20); near(low.way.parts[0].from, 2); near(low.size, 1); assert.equal(low.art, 'a'); // turned round
  assert.equal(high.way.parts[0].a.y, 5); assert.ok(high.way.parts[0].from > 5.9 && high.size > 2.9); assert.equal(high.art, 'b');
  assert.equal(journeyOf({ piece: 'a', route: [[0, 0], [9, 0]] }).art, null);
});

test('a smooth way goes through its places without corners, and still stops where it waits', () => {
  const k = { speed: 4, smooth: true, route: [[0, 0], { at: [20, 0], wait: 3 }, [20, 20]] }, way = wayOf(k);
  assert.ok(way.parts.length > 10 && way.parts.some((p) => p.a.wait === 3 && p.a.x === 20 && p.a.y === 0));
  for (let i = 1; i < way.parts.length; i++) { const [p, q] = [way.parts[i - 1], way.parts[i]], turn = Math.abs(Math.atan2(q.b.y - q.a.y, q.b.x - q.a.x) - Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x)); assert.ok(turn < 0.5, `a corner of ${turn}`); near(p.to, q.from); }
  const strays = wayOf({ speed: 4, wander: 5, route: [[0, 0], [60, 0]] }, () => 0.9);
  assert.ok(Math.max(...strays.parts.map((p) => Math.abs(p.a.y))) > 2 && Math.max(...strays.parts.map((p) => Math.abs(p.a.y))) < 6.5);
});

test('the ones that follow move like the first, but not in step, unless they are something else', () => {
  const theme = { traffic: { pack: { piece: 'wolf', poses: ['wolf', 'wolf-2'], beat: 200, first: 0, every: 900, speed: 1, route: [[0, 9], [90, 9]], behind: [{ piece: 'wolf', by: 2 }, { piece: 'wolf', by: 4 }, { piece: 'wolf', by: 6 }, { piece: 'cart', by: 8 }] } } }, t = create(), seen = [new Set(), new Set(), new Set(), new Set(), new Set()], changes = seen.map(() => new Set());
  t.update(theme, 1000); t.shapes(theme, 1000);
  const last = [];
  for (let now = 21000; now < 22000; now += 10) t.shapes(theme, now).forEach((p, i) => { seen[i].add(p.id); near(p.y, 9); if (last[i] && last[i] !== p.id) changes[i].add(now % 200); last[i] = p.id; });
  assert.deepEqual(seen.map((s) => s.size), [2, 2, 2, 2, 1]);
  assert.ok(new Set(changes.slice(0, 4).map((c) => [...c].join())).size > 1, 'all of them move in step');
});

test('a pack strays from the line within its limit, without jumps, and its leader does not', () => {
  const theme = { traffic: { pack: { piece: 'wolf', first: 0, every: 900, speed: 2, stray: 1.5, route: [[0, 9], [90, 9]], behind: [{ piece: 'wolf', by: 3 }, { piece: 'wolf', by: 6 }, { piece: 'cart', by: 9, stray: 0 }] } } }, t = create();
  t.update(theme, 1000); t.shapes(theme, 1000);
  let before = null;
  for (let now = 15000; now < 25000; now += 50) {
    const at = t.shapes(theme, now);
    assert.equal(at.length, 4);
    near(at[0].y, 9); near(at[3].y, 9); near(at[0].x - at[3].x, 9);
    assert.ok(at[1].y !== at[2].y && [at[1], at[2]].every((p) => Math.abs(p.y - 9) > 0.1 && Math.abs(p.y - 9) <= 1.5), 'too far, or in a row');
    if (before) at.forEach((p, i) => assert.ok(Math.hypot(p.x - before[i].x, p.y - before[i].y) < 0.2, 'it jumps'));
    before = at;
  }
});

test('chance decides for each journey who comes along', () => {
  const { journeyOf } = globalThis.FolkTraffic, k = { piece: 'crow', route: [[0, 0], [9, 0]], behind: [{ piece: 'crow', by: 1, chance: 0.5 }, { piece: 'crow', by: 2 }, null, { piece: 'crow', by: 3, chance: 0 }] };
  assert.deepEqual([...journeyOf(k, () => 0.4).along], [0, 1]);
  assert.deepEqual([...journeyOf(k, () => 0.6).along], [1]);
});
