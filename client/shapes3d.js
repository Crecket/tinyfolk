// Turns the shapes in models/*.json into geometry for the 3D world. The format is in .claude/skills/new-theme/SKILL.md.
import * as THREE from './vendor/three/three.module.js';

export const GRAINS = { plain: 0, wood: 1, stone: 2, cloth: 3, hair: 4, leaf: 5, skin: 6 }; // the surfaces materials3d.js can draw
export const GROUPS = ['solid', 'metal', 'glow'];

export const rad = (deg) => ((+deg || 0) * Math.PI) / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const curve2 = (points) => new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));

// A box with its edges cut off once: cheap, and enough to catch the light.
function cutBox(w, h, d, r) {
  const half = [w / 2, h / 2, d / 2], out = [], corner = (signs, axis) => signs.map((s, i) => s * (half[i] - (i === axis ? 0 : r)));
  const face = (...points) => { for (let i = 1; i < points.length - 1; i++) out.push(points[0], points[i], points[i + 1]); };
  const S = [-1, 1];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const at = (sa, sb, sc) => { const s = []; s[a] = sa; s[b] = sb; s[c] = sc; return s; };
    for (const s of S) face(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => corner(at(s, p, q), a)));
    for (const p of S) for (const q of S) face(corner(at(-1, p, q), b), corner(at(1, p, q), b), corner(at(1, p, q), c), corner(at(-1, p, q), c));
  }
  for (const x of S) for (const y of S) for (const z of S) face(corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2));
  // Every face must look outwards; the box is around the origin, so its middle tells which way that is.
  const p = out.map((v) => new THREE.Vector3(...v)), n = new THREE.Vector3(), mid = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 3) {
    n.crossVectors(p[i + 1].clone().sub(p[i]), p[i + 2].clone().sub(p[i]));
    if (n.dot(mid.copy(p[i]).add(p[i + 1]).add(p[i + 2])) < 0) [p[i + 1], p[i + 2]] = [p[i + 2], p[i + 1]];
  }
  const g = new THREE.BufferGeometry().setFromPoints(p);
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

// An outline turned around the y axis. `squash` makes it oval, `folds` lets cloth fall in folds that deepen downwards.
function lathe(s, sides, fine) {
  const points = s.hard ? s.lathe.map(([x, y]) => new THREE.Vector2(x, y)) : curve2(s.lathe).getPoints(s.lathe.length * (fine ? 6 : 3));
  for (const p of points) p.x = Math.max(0.0001, p.x);
  const g = new THREE.LatheGeometry(points, sides, Math.PI), pos = g.attributes.position;
  if (s.folds) {
    const ys = points.map((p) => p.y), top = Math.max(...ys), low = Math.min(...ys), depth = s.fold || 0.08;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(x, z);
      const k = 1 + Math.cos(a * s.folds + Math.sin(a * 2) * 0.8) * depth * ((top - y) / (top - low || 1));
      pos.setXYZ(i, x * k, y, z * k);
    }
  }
  if (s.squash) g.scale(1, 1, s.squash);
  if (s.folds || s.squash) smoothSeam(g, points.length, sides);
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
function plate(s, fine) {
  const shape = new THREE.Shape(s.smooth ? new THREE.SplineCurve([...s.plate, s.plate[0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(s.plate.length * (fine ? 5 : 3)) : s.plate.map(([x, y]) => new THREE.Vector2(x, y)));
  const thick = s.thick || 0.02, bevel = Math.min(s.bevel ?? 0.006, thick * 0.49), core = thick - bevel * 2;
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0005, core), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: s.edge ?? bevel, bevelOffset: -(s.edge ?? bevel), bevelSegments: fine ? 2 : 1, curveSegments: 6 });
  g.translate(0, 0, -core / 2);
  g.deleteAttribute('uv');
  return g;
}

// Hanging cloth: [top width, bottom width, length], bent around the wearer and falling in folds.
function sheet(s, fine) {
  const [top, bottom, length] = s.sheet, nx = fine ? 36 : 14, ny = fine ? 14 : 5, folds = s.folds ?? 5, deep = s.fold ?? 0.02, wrap = s.wrap ?? 0.09, flare = s.flare ?? 0.06;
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

// Returns { list: geometries, height }; height lifts a shape so `at` is its bottom, and is 0 for shapes drawn from their own zero.
function geometryOf(s, fine) {
  const around = (r) => s.sides || (r < 0.03 ? (fine ? 8 : 5) : r < 0.12 ? (fine ? 16 : 8) : fine ? 32 : 14);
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
    const g = s.rough ? roughen(new THREE.IcosahedronGeometry(1, fine ? 4 : 2), s.rough) : new THREE.SphereGeometry(1, r < 0.05 ? (fine ? 16 : 6) : fine ? 32 : 12, r < 0.05 ? (fine ? 10 : 4) : fine ? 22 : 9);
    return { list: [g.scale(x, y, z)], height: y * 2 };
  }
  if (s.ring) { const [r, thick] = s.ring; return { list: [new THREE.TorusGeometry(r, thick, fine ? 10 : 6, fine ? 32 : 14)], height: (r + thick) * 2 }; }
  if (s.lathe) return { list: [lathe(s, around(Math.max(...s.lathe.map((p) => p[0]))) + (s.folds ? (fine ? 40 : 10) : 0), fine)], height: 0 };
  if (s.tube) { const r = Array.isArray(s.r) ? Math.max(...s.r) : s.r || 0.02; return { list: [tube(s.tube, s.r || 0.02, s.sides || (fine ? 9 : 5), fine ? 14 : 6)], height: 0, r }; }
  if (s.plate) return { list: [plate(s, fine)], height: 0 };
  if (s.sheet) return { list: sheet(s, fine), height: 0 };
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
// fine: with the detail for close by; shapes marked `fine` are only made then. flip: the other side's arm or leg.
// A shape that makes no sense is left out.
export function join(shapes, paint, { fine = true, flip = false } = {}) {
  const parts = { solid: [], metal: [], glow: [] };
  const turn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  for (const s of Array.isArray(shapes) ? shapes : []) {
    if (!s || (s.fine && !fine)) continue;
    let made = null;
    try { made = geometryOf(s, fine); } catch (err) { console.warn('[shapes3d] left out a shape:', err.message); }
    if (!made) continue;
    const { color, grain } = paint(s.color), c = new THREE.Color(color).multiplyScalar(s.tone ?? 1);
    const kind = GRAINS[s.grain] ?? GRAINS[grain] ?? 0;
    const [tx, ty, tz] = s.turn || [0, 0, 0];
    turn.setFromEuler(new THREE.Euler(rad(tx), rad(ty), rad(tz)));
    for (const raw of made.list) {
      const g = raw.index ? raw.toNonIndexed() : raw;
      if (s.flat) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
      g.computeBoundingBox();
      const { min, max } = g.boundingBox, shade = new Float32Array(g.attributes.position.count);
      for (let i = 0; i < shade.length; i++) shade[i] = 1 - (s.fade || 0) * clamp((max.y - g.attributes.position.getY(i)) / (max.y - min.y || 1), 0, 1);
      const places = grainPlaces(g), bands = bandsOf(s, g, paint);
      for (const [x, y, z] of Array.isArray(s.each) ? s.each : [s.at || [0, 0, 0]]) for (const other of s.mirror ? [false, true] : [false]) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y + made.height / 2, z), turn, one);
        const flipped = other !== flip;
        if (flipped) m.premultiply(FLIP);
        parts[s.glow ? 'glow' : s.metal ? 'metal' : 'solid'].push({ g: g.clone().applyMatrix4(m), c, kind, shade, places, bands, flipped });
      }
    }
  }
  return Object.fromEntries(GROUPS.map((k) => [k, merge(parts[k])]));
}

function merge(list) {
  if (!list.length) return null;
  const count = list.reduce((n, p) => n + p.g.attributes.position.count, 0);
  const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 3), grainAt: new Float32Array(count * 3), grain: new Float32Array(count) };
  let at = 0;
  for (const { g, c: main, kind, shade, places, bands, flipped } of list) {
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) {
      const from = flipped ? i - (i % 3) + (2 - (i % 3)) : i, to = (at + i) * 3; // a mirrored triangle runs the other way round
      for (let a = 0; a < 3; a++) {
        out.position[to + a] = g.attributes.position.array[from * 3 + a];
        out.normal[to + a] = g.attributes.normal.array[from * 3 + a];
        out.grainAt[to + a] = places[from * 3 + a];
      }
      const c = bands?.[Math.floor(i / 3)] || main;
      out.color[to] = c.r * shade[from]; out.color[to + 1] = c.g * shade[from]; out.color[to + 2] = c.b * shade[from];
      out.grain[at + i] = kind;
    }
    at += n;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  for (const [name, array] of Object.entries(out)) g.setAttribute(name, new THREE.BufferAttribute(array, name === 'grain' ? 1 : 3));
  return g;
}

// One block for floors and walls, drawn many times at many sizes. `cut` says which way each point moves in to cut the edges,
// which the material does at the block's real size.
export function blockGeometry() {
  const g = cutBox(1, 1, 1, 0.1), pos = g.attributes.position, cut = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.array.length; i++) {
    const v = pos.array[i], side = Math.sign(v);
    cut[i] = Math.abs(v) < 0.45 ? -side : 0;
    pos.array[i] = side * 0.5;
  }
  g.setAttribute('cut', new THREE.BufferAttribute(cut, 3));
  return g;
}
