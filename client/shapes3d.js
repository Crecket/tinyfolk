// Turns the shapes in models/*.json into geometry for the 3D world. The format is in .claude/skills/new-theme/3d.md.
import * as THREE from './vendor/three/three.module.js';

export const GRAINS = { plain: 0, wood: 1, stone: 2, cloth: 3, hair: 4, leaf: 5, skin: 6, panel: 7, boards: 8 }; // the surfaces materials3d.js can draw
export const GROUPS = ['solid', 'metal', 'glow', 'glass'];
// How much detail shapes are made with: for a piece of a few dozen pixels, for the middle distance, and for close by.
export const FAR = 0, MIDDLE = 1, CLOSE = 2;
export const SHADE = -1; // only for the shadow of something far away: leaves and stones are rough lumps there, and small things are left out
const TOO_SMALL = 0.03; // tiles; from far away something this small is less than a pixel or so
const NO_SHADOW = 0.12; // and something this small does not show in a shadow

export const rad = (deg) => ((+deg || 0) * Math.PI) / 180;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const curve2 = (points) => new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));

// A box with its edges cut off once: cheap, and enough to catch the light.
function cutBox(w, h, d, r) {
  const half = [w / 2, h / 2, d / 2], p = [], index = [], corner = (signs, axis) => signs.map((s, i) => s * (half[i] - (i === axis ? 0 : r)));
  const face = (...points) => { const at = p.length; p.push(...points.map((v) => new THREE.Vector3(...v))); for (let i = 1; i < points.length - 1; i++) index.push(at, at + i, at + i + 1); };
  const S = [-1, 1];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const at = (sa, sb, sc) => { const s = []; s[a] = sa; s[b] = sb; s[c] = sc; return s; };
    for (const s of S) face(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => corner(at(s, p, q), a)));
    for (const p of S) for (const q of S) face(corner(at(-1, p, q), b), corner(at(1, p, q), b), corner(at(1, p, q), c), corner(at(-1, p, q), c));
  }
  for (const x of S) for (const y of S) for (const z of S) face(corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2));
  // Every face must look outwards; the box is around the origin, so its middle tells which way that is.
  const n = new THREE.Vector3(), mid = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [p[index[i]], p[index[i + 1]], p[index[i + 2]]];
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    if (n.dot(mid.copy(a).add(b).add(c)) < 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }
  const g = new THREE.BufferGeometry().setFromPoints(p).setIndex(index);
  g.computeVertexNormals();
  return g;
}

// A box with softly rounded edges: the outer ring of points on each side is pulled in and its normals fan out.
function softBox(w, h, d, r, fine) {
  const n = fine ? 8 : 4, g = new THREE.BoxGeometry(1, 1, 1, n, n, n), half = [w / 2, h / 2, d / 2];
  const pos = g.attributes.position, nor = g.attributes.normal, v = new THREE.Vector3();
  const rings = fine ? 3 : 1; // rows of points that make the rounding
  for (let i = 0; i < pos.count; i++) {
    const out = [], off = [];
    for (let a = 0; a < 3; a++) {
      const step = Math.round(pos.getComponent(i, a) * n), inner = half[a] - r, past = Math.abs(step) - (n / 2 - rings);
      out[a] = past >= 0 ? Math.sign(step) * inner : 0;
      off[a] = past > 0 ? Math.sign(step) * Math.tan((past / rings) * (Math.PI / 4)) : 0;
    }
    v.fromArray(off).normalize();
    pos.setXYZ(i, out[0] + v.x * r, out[1] + v.y * r, out[2] + v.z * r);
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

// A strand along a curve that can get thinner, with closed, rounded ends.
function tube(points, radius, sides, steps) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const list = Array.isArray(radius) ? radius : [radius, radius];
  const g = new THREE.TubeGeometry(path, steps, 1, sides, false), pos = g.attributes.position;
  const centre = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, k = t * (list.length - 1), j = Math.min(list.length - 2, Math.floor(k));
    const r = (list[j] + (list[j + 1] - list[j]) * (k - j)) * (i === 0 || i === steps ? 0.02 : i === 1 || i === steps - 1 ? 0.85 : 1);
    path.getPointAt(t, centre);
    for (let s = 0; s <= sides; s++) {
      const at = i * (sides + 1) + s;
      v.fromBufferAttribute(pos, at).sub(centre).setLength(r).add(centre);
      pos.setXYZ(at, v.x, v.y, v.z);
    }
  }
  return g;
}

// An outline turned around the y axis. `squash` makes it oval, `folds` lets cloth fall in folds that deepen downwards,
// and `open` leaves out that many degrees at the front. rows: rings of points for each point of the outline.
function lathe(s, sides, rows) {
  const points = s.hard ? s.lathe.map(([x, y]) => new THREE.Vector2(x, y)) : curve2(s.lathe).getPoints(Math.ceil(s.lathe.length * rows));
  for (const p of points) p.x = Math.max(0.0001, p.x);
  const gap = rad(s.open), g = new THREE.LatheGeometry(points, sides, gap ? gap / 2 : Math.PI, Math.PI * 2 - gap), pos = g.attributes.position;
  if (s.folds) {
    const ys = points.map((p) => p.y), top = Math.max(...ys), low = Math.min(...ys), depth = s.fold || 0.08;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(x, z);
      const k = 1 + Math.cos(a * s.folds + Math.sin(a * 2) * 0.8) * depth * ((top - y) / (top - low || 1));
      pos.setXYZ(i, x * k, y, z * k);
    }
  }
  if (s.squash) g.scale(1, 1, s.squash);
  if (gap) g.computeVertexNormals();
  else if (s.folds || s.squash) smoothSeam(g, points.length, sides);
  return g;
}

// New normals for a changed lathe, the same on both sides of the line where it closes.
function smoothSeam(g, rows, sides) {
  g.computeVertexNormals();
  const n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    const last = sides * rows + i;
    a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, last)).normalize();
    n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(last, a.x, a.y, a.z);
  }
}

// A flat outline with thickness and cut edges: blades, shields, feathers.
function plate(s, points, bevels = 1) {
  const shape = new THREE.Shape(s.smooth ? new THREE.SplineCurve([...s.plate, s.plate[0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(s.plate.length * points) : s.plate.map(([x, y]) => new THREE.Vector2(x, y)));
  const thick = s.thick || 0.02, bevel = Math.min(s.bevel ?? 0.006, thick * 0.49), core = thick - bevel * 2;
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0005, core), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: s.edge ?? bevel, bevelOffset: -(s.edge ?? bevel), bevelSegments: bevels, curveSegments: 6 });
  g.translate(0, 0, -core / 2);
  g.deleteAttribute('uv');
  return g;
}

// Hanging cloth: [top width, bottom width, length], bent around the wearer and falling in folds.
function sheet(s, nx, ny) {
  const [top, bottom, length] = s.sheet, folds = s.folds ?? 5, deep = s.fold ?? 0.02, wrap = s.wrap ?? 0.09, flare = s.flare ?? 0.06;
  const g = new THREE.PlaneGeometry(1, 1, nx, ny), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2, t = 0.5 - pos.getY(i), w = (top + (bottom - top) * Math.pow(t, 0.8)) / 2;
    const wave = Math.cos(u * folds * Math.PI * 0.5 + 0.6) * deep * (0.25 + t);
    pos.setXYZ(i, u * w, -t * length - Math.cos(u * folds * Math.PI * 0.5) * deep * 0.3 * t, u * u * wrap * (1 - t * 0.45) - flare * t * t - wave);
  }
  g.computeVertexNormals();
  const back = g.clone(), index = back.index, n = back.attributes.normal; // the plane looks forward; this is the outside
  for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  back.translate(0, 0, -0.008);
  return [g, back];
}

// Pushes points in and out a little, by where they are, so trees and rocks are not perfect balls.
function roughen(g, amount) {
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = Math.sin(v.x * 11 + v.y * 7) * Math.sin(v.y * 13 + v.z * 5) * Math.sin(v.z * 12 + v.x * 6);
    v.multiplyScalar(1 + (k + Math.sin(v.x * 23 + v.z * 19 + v.y * 21) * 0.4) * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// The same shapes with as few faces as they can do with from far away. Folds, rounded edges and cut edges are finer than a pixel there.
function farGeometryOf(s, shade) {
  const around = (r) => Math.min(s.sides || 99, r < 0.03 ? 4 : r < 0.12 ? 6 : r < 0.6 ? 10 : 18);
  if (s.box) {
    const [w, h, d] = s.box, small = Math.min(w, h, d), big = Math.max(w, h, d);
    return { list: [s.round && big > 0.12 ? cutBox(w, h, d, Math.min(small * 0.3, s.round)) : new THREE.BoxGeometry(w, h, d)], height: h };
  }
  if (s.cyl) { const [top, bottom, h] = s.cyl; return { list: [new THREE.CylinderGeometry(top < 0.08 && top < bottom / 4 ? 0 : top, bottom, h, around(Math.max(top, bottom)))], height: h }; } // a point has no lid
  if (s.ball) {
    const [x, y, z] = s.ball, r = Math.max(x, y, z);
    const g = s.rough ? roughen(new THREE.IcosahedronGeometry(1, (r < 0.6 ? 0 : r < 0.9 ? 1 : 2) - (shade && r >= 0.6 ? 1 : 0)), s.rough) : r < 0.05 ? new THREE.SphereGeometry(1, 5, 3) : r < 0.25 ? new THREE.SphereGeometry(1, Math.min(7, s.sides || 7), 5) : new THREE.SphereGeometry(1, around(r), 7);
    return { list: [g.scale(x, y, z)], height: y * 2 };
  }
  if (s.ring) { const [r, thick] = s.ring; return { list: [new THREE.TorusGeometry(r, thick, 4, 9)], height: (r + thick) * 2 }; }
  if (s.lathe) return { list: [lathe({ ...s, folds: 0 }, around(Math.max(...s.lathe.map((p) => p[0]))) + (s.folds ? 2 : 0), s.bands ? 3 : 1.5)], height: 0 };
  if (s.tube) return { list: [tube(s.tube, s.r || 0.02, 3, 4)], height: 0 };
  if (s.plate) return { list: [plate({ ...s, bevel: 0 }, 2)], height: 0 };
  if (s.sheet) return { list: sheet({ ...s, fold: 0 }, 6, 3), height: 0 };
  return null;
}

// A model may come from a stranger, and one number in it can ask for billions of points. Ours stay far below all of these.
const MOST = { sides: 96, lathe: 200, tube: 200, plate: 400, bands: 50, each: 500, shapes: 1000, points: 6e5 };
function limited(s) {
  const out = { ...s, sides: s.sides > 0 ? clamp(Math.round(s.sides), 3, MOST.sides) : undefined };
  for (const k of ['lathe', 'tube', 'plate', 'bands', 'each', 'r']) if (Array.isArray(s[k])) out[k] = s[k].slice(0, MOST[k] || MOST.tube);
  return out;
}

// Returns { list: geometries, height }; height lifts a shape so `at` is its bottom, and is 0 for shapes drawn from their own zero.
function geometryOf(s, detail) {
  if (detail <= FAR) return farGeometryOf(s, detail === SHADE);
  const fine = detail === CLOSE;
  const around = (r) => s.sides || (r < 0.03 ? (fine ? 8 : 5) : r < 0.12 ? (fine ? 12 : 8) : fine ? (r < 0.25 ? 22 : 32) : r < 0.25 ? 12 : 14); // a head is some 50 pixels wide when this level starts
  if (s.box) {
    const [w, h, d] = s.box, small = Math.min(w, h, d);
    return { list: [s.round ? softBox(w, h, d, Math.min(small * 0.49, s.round), fine) : cutBox(w, h, d, Math.min(0.018, small * 0.2))], height: h };
  }
  if (s.cyl) {
    const [top, bottom, h] = s.cyl, r = Math.max(top, bottom), cut = Math.min(0.015, h * 0.2, r * 0.3), n = around(r);
    if (r < 0.04 || s.flat) return { list: [new THREE.CylinderGeometry(top, bottom, h, n, 1, r < 0.04 && top * bottom === 0)], height: h };
    const edge = [[0, 0], [bottom - cut, 0], [bottom, cut], [top, h - cut], [Math.max(0, top - cut), h], [0, h]].map(([x, y]) => new THREE.Vector2(Math.max(0, x), y));
    const g = new THREE.LatheGeometry(edge, n).translate(0, -h / 2, 0);
    return { list: [g], height: h };
  }
  if (s.ball) {
    const [x, y, z] = s.ball, r = Math.max(x, y, z);
    const g = s.rough ? roughen(new THREE.IcosahedronGeometry(1, fine ? 4 : 2), s.rough) : s.sides ? new THREE.SphereGeometry(1, s.sides, Math.ceil(s.sides * 0.6)) : new THREE.SphereGeometry(1, r < 0.02 ? (fine ? 8 : 6) : r < 0.05 ? (fine ? 12 : 6) : fine ? (r < 0.25 ? 22 : 32) : 12, r < 0.05 ? (fine ? (r < 0.02 ? 5 : 8) : 4) : fine ? (r < 0.25 ? 14 : 22) : 9);
    return { list: [g.scale(x, y, z)], height: y * 2 };
  }
  if (s.ring) { const [r, thick] = s.ring; return { list: [new THREE.TorusGeometry(r, thick, fine ? 10 : 6, fine ? 32 : 14)], height: (r + thick) * 2 }; }
  if (s.lathe) return { list: [lathe(s, around(Math.max(...s.lathe.map((p) => p[0]))) + (s.folds ? (fine ? 22 : 10) : 0), fine ? 3 : 2)], height: 0 };
  if (s.tube) { const r = Array.isArray(s.r) ? Math.max(...s.r) : s.r || 0.02; return { list: [tube(s.tube, s.r || 0.02, s.sides || (fine ? 9 : 5), fine ? 14 : 6)], height: 0, r }; }
  if (s.plate) return { list: [fine ? plate(s, 5, 2) : plate(s, 3)], height: 0 };
  if (s.sheet) return { list: fine ? sheet(s, 36, 14) : sheet(s, 14, 5), height: 0 };
  return null;
}

// Where a surface's grain runs: along the longest side, which the materials take as x.
function grainPlaces(g) {
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3()).toArray(), long = size.indexOf(Math.max(...size));
  const pos = g.attributes.position, out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) for (let a = 0; a < 3; a++) out[i * 3 + a] = pos.getComponent(i, (a + long) % 3);
  return out;
}

// `bands` paints strips of a shape in another colour: [[from y, to y, colour], ...], such as the hem of a robe.
// Returns a colour per triangle, or nothing where the shape keeps its own.
function bandsOf(s, g, paint) {
  if (!Array.isArray(s.bands)) return null;
  const list = s.bands.map(([from, to, color]) => ({ from, to, c: new THREE.Color(paint(color).color) }));
  const pos = g.attributes.position, out = [];
  for (let i = 0; i < pos.count; i += 3) {
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    out.push(list.find((b) => y >= b.from && y <= b.to)?.c || null);
  }
  return out;
}

const FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);

// Joins shapes into at most one geometry per group. paint(letter) gives { color, grain } for a letter.
// detail: SHADE, FAR, MIDDLE or CLOSE; shapes marked `fine` are only made for close by. flip: the other side's arm or leg.
// A shape that makes no sense is left out.
export function join(shapes, paint, { detail = CLOSE, flip = false } = {}) {
  const parts = Object.fromEntries(GROUPS.map((k) => [k, []]));
  const turn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let points = 0;
  for (const given of Array.isArray(shapes) ? shapes.slice(0, MOST.shapes) : []) {
    if (!given || (given.fine && detail !== CLOSE)) continue;
    const s = limited(given);
    let made = null;
    try { made = geometryOf(s, detail); } catch (err) { console.warn('[shapes3d] left out a shape:', err.message); }
    if (!made) continue;
    const { color, grain } = paint(s.color), c = new THREE.Color(color).multiplyScalar(s.tone ?? 1);
    const kind = GRAINS[s.grain] ?? GRAINS[grain] ?? 0;
    const [tx, ty, tz] = s.turn || [0, 0, 0];
    turn.setFromEuler(new THREE.Euler(rad(tx), rad(ty), rad(tz)));
    for (const raw of made.list) {
      const g = raw.index && (s.flat || s.bands) ? raw.toNonIndexed() : raw; // corners are shared unless each face has its own look
      if (s.flat) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
      g.computeBoundingBox();
      const { min, max } = g.boundingBox;
      if (detail <= FAR && Math.max(max.x - min.x, max.y - min.y, max.z - min.z) < (detail === SHADE ? NO_SHADOW : TOO_SMALL)) continue;
      points += g.attributes.position.count * (Array.isArray(s.each) ? s.each.length : 1) * (s.mirror ? 2 : 1);
      if (points > MOST.points) { console.warn('[shapes3d] left out the rest of a model with too many points'); return Object.fromEntries(GROUPS.map((k) => [k, merge(parts[k])])); }
      const shade = new Float32Array(g.attributes.position.count);
      for (let i = 0; i < shade.length; i++) shade[i] = 1 - (s.fade || 0) * clamp((max.y - g.attributes.position.getY(i)) / (max.y - min.y || 1), 0, 1);
      const places = grainPlaces(g), bands = bandsOf(s, g, paint);
      for (const [x, y, z] of Array.isArray(s.each) ? s.each : [s.at || [0, 0, 0]]) for (const other of s.mirror ? [false, true] : [false]) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y + made.height / 2, z), turn, one);
        const flipped = other !== flip;
        if (flipped) m.premultiply(FLIP);
        parts[s.glow ? 'glow' : s.glass ? 'glass' : s.metal ? 'metal' : 'solid'].push({ g: g.clone().applyMatrix4(m), c, kind, shade, places, bands, flipped });
      }
    }
  }
  return Object.fromEntries(GROUPS.map((k) => [k, merge(parts[k])]));
}

function merge(list) {
  if (!list.length) return null;
  const count = list.reduce((n, p) => n + p.g.attributes.position.count, 0), corners = list.reduce((n, p) => n + (p.g.index || p.g.attributes.position).count, 0);
  const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), grainAt: new Float32Array(count * 3), grain: new Float32Array(count) };
  const index = count > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let at = 0, next = 0;
  for (const { g, c: main, kind, shade, places, bands, flipped } of list) {
    const n = g.attributes.position.count, own = g.index?.array, size = own ? own.length : n;
    out.position.set(g.attributes.position.array, at * 3); out.normal.set(g.attributes.normal.array, at * 3); out.grainAt.set(places, at * 3);
    for (let i = 0; i < n; i++) {
      const to = (at + i) * 3, c = bands?.[Math.floor(i / 3)] || main;
      out.color[to] = c.r * shade[i]; out.color[to + 1] = c.g * shade[i]; out.color[to + 2] = c.b * shade[i];
      out.grain[at + i] = kind;
    }
    for (let i = 0; i < size; i++) {
      const from = flipped ? i - (i % 3) + (2 - (i % 3)) : i; // a mirrored triangle runs the other way round
      index[next++] = at + (own ? own[from] : from);
    }
    at += n;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  for (const [name, array] of Object.entries(out)) g.setAttribute(name, new THREE.BufferAttribute(array, name === 'grain' ? 1 : 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// What a set of joined shapes throws its shadow with: only the places of everything solid in it, in one geometry.
export function casterOf({ solid, metal }) {
  if (!solid && !metal) return null;
  const list = [solid, metal].filter(Boolean), g = new THREE.BufferGeometry();
  const names = ['position', 'skinIndex', 'skinWeight'].filter((k) => list[0].attributes[k]);
  if (list.length === 1) { for (const k of names) g.setAttribute(k, list[0].attributes[k]); g.setIndex(list[0].index); return g; } // shares them, so it costs nothing
  return joinIndexed(list, names);
}

// Puts geometries that have the same attributes behind each other in one.
function joinIndexed(list, names) {
  const g = new THREE.BufferGeometry(), count = list.reduce((n, p) => n + p.attributes.position.count, 0);
  for (const name of names) {
    const { itemSize, normalized, array } = list[0].attributes[name], all = new array.constructor(count * itemSize);
    let at = 0;
    for (const p of list) { all.set(p.attributes[name].array, at); at += p.attributes[name].array.length; }
    g.setAttribute(name, new THREE.BufferAttribute(all, itemSize, normalized));
  }
  const index = new (count > 65535 ? Uint32Array : Uint16Array)(list.reduce((n, p) => n + p.index.count, 0));
  let at = 0, first = 0;
  for (const p of list) { for (const i of p.index.array) index[at++] = first + i; first += p.attributes.position.count; }
  return g.setIndex(new THREE.BufferAttribute(index, 1));
}

// The same for geometries whose triangles share no corners.
export function joinLoose(list) {
  const g = new THREE.BufferGeometry();
  for (const [name, { itemSize }] of Object.entries(list[0].attributes)) {
    const all = new Float32Array(list.reduce((n, p) => n + p.attributes[name].array.length, 0));
    let at = 0;
    for (const p of list) { all.set(p.attributes[name].array, at); at += p.attributes[name].array.length; }
    g.setAttribute(name, new THREE.BufferAttribute(all, itemSize));
  }
  return g;
}

// One body out of what sits on each joint: every point follows the joint it was made for. joints: [joined shapes], in the order of
// the skeleton's bones. Returns geometries by group, as join does.
export function rig(joints) {
  return Object.fromEntries(GROUPS.map((k) => {
    const list = [];
    joints.forEach((made, bone) => {
      const g = made[k];
      if (!g) return;
      const n = g.attributes.position.count, bones = new Uint8Array(n * 4), weights = new Uint8Array(n * 4);
      for (let i = 0; i < n * 4; i += 4) { bones[i] = bone; weights[i] = 255; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
      list.push(g);
    });
    return [k, list.length ? joinIndexed(list, Object.keys(list[0].attributes)) : null];
  }));
}

// One block for floors and walls, drawn many times at many sizes. `cut` says which way each point moves in to cut the edges,
// which the material does at the block's real size. laid: it lies in the ground, so nobody sees its underside. far: only what shows from
// far away, which is the top of a laid block with its cut edges, and a plain box for others.
export function blockGeometry({ far = false, laid = false } = {}) {
  const from = far && !laid ? new THREE.BoxGeometry(1, 1, 1) : cutBox(1, 1, 1, 0.1), { position, normal } = from.attributes, places = [], normals = [], cut = [], at = new Map(), index = [];
  for (const i of from.index.array) {
    if (laid && normal.getY(i) < (far ? 0.1 : -0.1)) continue;
    if (!at.has(i)) {
      at.set(i, at.size);
      for (let a = 0; a < 3; a++) {
        const v = position.getComponent(i, a), side = Math.sign(v);
        places.push(side * 0.5); normals.push(normal.getComponent(i, a)); cut.push(Math.abs(v) < 0.45 ? -side : 0);
      }
    }
    index.push(at.get(i));
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list] of [['position', places], ['normal', normals], ['cut', cut]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  return g.setIndex(index);
}

// ---------- the walls of a room with a drawn outline ----------

// Collects flat faces; each is turned to look the way it is told.
function createFaces() {
  const out = { position: [], normal: [], color: [], grainAt: [], grain: [] };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  function add(points, towards, { color, grain }) {
    n.crossVectors(a.fromArray(points[1]).sub(b.fromArray(points[0])), new THREE.Vector3().fromArray(points[2]).sub(b)).normalize();
    if (!n.lengthSq()) return;
    if (n.dot(a.fromArray(towards)) < 0) { points = [...points].reverse(); n.negate(); }
    const flat = Math.abs(n.y) > 0.9, side = Math.abs(n.x) > Math.abs(n.z);
    for (let i = 1; i < points.length - 1; i++) for (const p of [points[0], points[i], points[i + 1]]) {
      out.position.push(...p); out.normal.push(n.x, n.y, n.z); out.color.push(color.r, color.g, color.b);
      out.grainAt.push(flat || !side ? p[0] : p[2], flat ? p[2] : p[1], 0); out.grain.push(GRAINS[grain] ?? 0);
    }
  }
  function geometry() {
    if (!out.position.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(out)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'grain' ? 1 : 3));
    return g;
  }
  return { add, geometry };
}

const SIDES4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const BULGE = 0.1; // how far a hull's skin stands out from its tiles, which leaves room for a cut-off rim

// One outline tile seen from above: its corners, the sides that look outside, and which way it faces. A corner tile with two
// sides outside is cut off slantwise, as in 2D.
function outlineTile(x, y, kind, square) {
  const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]; // corner i and i + 1 make side i of SIDES4
  const free = SIDES4.map(([dx, dy]) => kind(x + dx, y + dy) === 'outside');
  const cut = !square && kind(x, y) === 'wall' && free.filter(Boolean).length === 2 && free[0] !== free[2] ? (free[0] ? (free[1] ? 1 : 0) : free[1] ? 2 : 3) : -1;
  const around = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy, kind(x + dx, y + dy)]));
  const face = [0, 1].map((axis) => around.reduce((sum, [dx, dy, k]) => sum + [dx, dy][axis] * (k === 'outside' ? 1 : k === 'wall' ? 0 : -1), 0));
  const angle = Math.round(Math.atan2(face[1], face[0]) / (Math.PI / 4)) * (Math.PI / 4);
  const edges = free.flatMap((on, i) => (on && cut < 0 ? [{ from: corners[i], to: corners[(i + 1) % 4], out: SIDES4[i] }] : []));
  if (cut >= 0) {
    const [px, py] = [corners[(cut + 3) % 4], corners[(cut + 1) % 4]], middle = corners[cut];
    edges.push({ from: px, to: py, out: [(middle[0] - x - 0.5) * Math.SQRT2, (middle[1] - y - 0.5) * Math.SQRT2] });
  }
  return { x, y, kind: kind(x, y), shape: corners.filter((_, i) => i !== cut), corners, free, edges, dir: [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))] };
}

// Which way each corner of the outline moves when the skin goes in or out, so the pieces keep meeting there.
function cornerMoves(tiles) {
  const normals = new Map();
  for (const t of tiles) for (const e of t.edges) for (const p of [e.from, e.to]) { const k = p.join(); if (!normals.has(k)) normals.set(k, []); normals.get(k).push(e.out); }
  return new Map([...normals].map(([k, list]) => {
    const x = list.reduce((s, n) => s + n[0], 0), y = list.reduce((s, n) => s + n[1], 0), long = Math.hypot(x, y) || 1;
    const lean = Math.max(0.5, (x * list[0][0] + y * list[0][1]) / long);
    return [k, [x / long / lean, y / long / lean]];
  }));
}

// kind(x, y) says what is on a tile: 'outside', 'wall', 'door' or 'floor'. tiles: the [x, y] of the room.
// size: { low, high, keel, slope, square }: `square` keeps the outer corners, walls stay up to `low` when they come down for the camera, and the hull goes `keel` below the
// floor, leaning in by `slope`. paint: { side, trim, under, inner, light }, each { color, grain }.
// Returns the part that always shows and the upper parts by the way they face: [{ x, z, solid, glow }].
export function hullGeometry(tiles, kind, { low, high, keel, slope, square }, paint) {
  const list = tiles.map(([x, y]) => outlineTile(x, y, kind, square)), moves = cornerMoves(list);
  const base = { solid: createFaces(), glow: createFaces() }, uppers = new Map();
  const wallAt = new Map(list.filter((t) => t.kind === 'wall').map((t) => [`${t.x},${t.y}`, t]));
  const upperOf = (t) => { const k = t.dir.join(); if (!uppers.has(k)) uppers.set(k, { x: t.dir[0], z: t.dir[1], solid: createFaces(), glow: createFaces() }); return uppers.get(k); };
  const at = (p, y, off) => { const [mx, mz] = moves.get(p.join()) || [0, 0]; return [p[0] + mx * off, y, p[1] + mz * off]; };
  const skin = (faces, e, profile, look, up = 0) => { for (let i = 1; i < profile.length; i++) { const [[y0, o0], [y1, o1]] = [profile[i - 1], profile[i]]; faces.add([at(e.from, y0, o0), at(e.to, y0, o0), at(e.to, y1, o1), at(e.from, y1, o1)], [e.out[0], up, e.out[1]], look); } };
  const upright = (faces, p, q, y0, y1, out, look, off = 0) => { const [ox, oz] = [out[0] * off, out[1] * off]; faces.add([[p[0] + ox, y0, p[1] + oz], [q[0] + ox, y0, q[1] + oz], [q[0] + ox, y1, q[1] + oz], [p[0] + ox, y1, p[1] + oz]], [out[0], 0, out[1]], look); };
  for (const t of list) {
    const wall = t.kind === 'wall', top = wall ? low : 0, upper = wall && upperOf(t);
    for (const e of t.edges) {
      skin(base.solid, e, [[-keel, -slope], [-0.3, BULGE]], paint.under);
      skin(base.solid, e, [[-0.3, BULGE], [top, BULGE]], paint.side);
      skin(base.solid, e, [[top, BULGE], [top, 0]], paint.trim, 9);
      if (!wall) continue;
      if (paint.light) skin(base.glow, e, [[0.02, BULGE + 0.006], [0.07, BULGE + 0.006]], paint.light);
      skin(upper.solid, e, [[low, BULGE], [high - BULGE, BULGE]], paint.side);
      skin(upper.solid, e, [[high - BULGE, BULGE], [high, 0]], paint.trim, 1);
    }
    if (!wall) continue;
    for (const [faces, y] of [[base.solid, low], [upper.solid, high]]) faces.add(t.shape.map(([x, z]) => [x, y, z]), [0, 1, 0], paint.trim);
    SIDES4.forEach((out, i) => {
      if (t.free[i]) return;
      const p = t.corners[i], q = t.corners[(i + 1) % 4], next = wallAt.get(`${t.x + out[0]},${t.y + out[1]}`);
      if (next) { if (next.dir.join() !== t.dir.join()) upright(upper.solid, p, q, low, high, out, paint.inner); return; } // shows when only one of the two is down
      upright(base.solid, p, q, -0.05, low, out, paint.inner);
      upright(upper.solid, p, q, low, high, out, paint.inner);
      if (paint.light) upright(upper.glow, p, q, high - 0.16, high - 0.11, out, paint.light, 0.006);
    });
  }
  return [base, ...uppers.values()].map(({ x, z, solid, glow }) => ({ x, z, solid: solid.geometry(), glow: glow.geometry() }));
}
