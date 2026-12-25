// The furniture, fences, trees and doors of a 3D world. Every single piece is drawn with the detail that its size on the screen
// asks for, pieces out of view are left out, and pieces of a kind go to the graphics card together.
import * as THREE from './vendor/three/three.module.js';
import { casterOf, GROUPS, SHADE, FAR, MIDDLE, CLOSE } from './shapes3d.js';

export const SHADOW_LAYER = 1; // what the sun sees; the camera only sees layer 0
const LEVELS = [FAR, MIDDLE, CLOSE];
const FROM = [0, 44, 100]; // pixels on the screen that one tile must have at least, for each level
const SLACK = 0.85; // a level stays until a tile is this much smaller, so it does not switch back and forth
const casterLevel = (level) => Math.max(FAR, level - 1); // a shadow has no small details, so what throws it can be coarser
const EDGE = 0.5; // tiles around the view where pieces are drawn already

// Which level fits a tile of `pixels`. detail: 1 as fine as it looks good, less for later, 0 for never the finest.
export function levelFor(pixels, before = -1, detail = 1) {
  const size = pixels * (detail || 0.5);
  for (let level = detail ? CLOSE : MIDDLE; level > FAR; level--) if (size >= FROM[level] * (before >= level ? SLACK : 1)) return level;
  return FAR;
}

// The joined shapes of every model at every level. join(id, level) makes them, as geometries by group. rough(id): it has leaves or stones,
// which can throw a coarser shadow than what is drawn.
export function createShapes(join, rough = () => false) {
  const made = LEVELS.map(() => new Map());
  const has = (id, level) => made[level].has(id);
  function make(id, level) {
    if (has(id, level)) return;
    const shapes = join(id, level);
    let round = null;
    for (const k of GROUPS) if (shapes[k]) { shapes[k].computeBoundingSphere(); const { center, radius } = shapes[k].boundingSphere; round = Math.max(round || 0, center.length() + radius); }
    made[level].set(id, { shapes, caster: level === FAR && rough(id) ? shadeOf(id) : casterOf(shapes), radius: round || 0.5 });
  }
  function shadeOf(id) {
    const shapes = join(id, SHADE), caster = casterOf(shapes);
    for (const g of Object.values(shapes)) if (g !== caster) g?.dispose();
    return caster;
  }
  // The level asked for, or the nearest one there is: a coarser one before a finer one.
  const best = (id, level) => [level, level - 1, level - 2, level + 1, level + 2].find((l) => made[l]?.has(id));
  const get = (id, level) => made[best(id, level)]?.get(id);
  function dispose() { for (const m of made) { for (const { shapes, caster } of m.values()) { for (const g of Object.values(shapes)) g?.dispose(); caster?.dispose(); } m.clear(); } }
  return { has, make, best, get, dispose };
}

export function createPieces(parent, shapes, materials) {
  const kinds = [], ball = new THREE.Sphere(), frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  const casting = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  let seenFrom = '', stale = true;

  // matrices: where each piece stands. Returns the kind: set `visible` and call touch() to hide or show all of it.
  function add(id, matrices, name, casts) {
    const kind = { id, name, casts, visible: true, changed: true, meshes: new Map(), pieces: matrices.map((m) => ({ matrix: m, at: new THREE.Vector3().setFromMatrixPosition(m), grown: scale.setFromMatrixScale(m).x, level: -1, seen: false, lit: false })) };
    kinds.push(kind);
    stale = true;
    return kind;
  }
  function touch() { stale = true; }
  function move(kind, i, to) { const p = kind.pieces[i]; p.matrix = to.clone(); p.at.setFromMatrixPosition(to); p.grown = scale.setFromMatrixScale(to).x; kind.changed = stale = true; }

  // Decides for every piece what to draw. pixels: how many a tile has at one tile from the camera. inSun(at, radius): may its shadow
  // fall in the box shadows are drawn for, toSun the way to the light. making: whether missing levels may be made now. Returns true when anything changed.
  function update({ camera, pixels, inSun, toSun, sunKey, detail, shadows, making }) {
    const from = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, pixels, sunKey, detail, shadows].join();
    if (!stale && from === seenFrom) return false;
    seenFrom = from; stale = false;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let changed = false, missing = null;
    const slant = Math.hypot(toSun.x, toSun.z) / Math.max(0.05, toSun.y); // how far a shadow reaches for each tile of height
    for (const kind of kinds) {
      const radius = shapes.get(kind.id, FAR)?.radius || 1, size = Math.min(1.5, Math.max(0.5, radius));
      for (const p of kind.pieces) {
        const round = radius * p.grown + EDGE, away = Math.max(0.1, p.at.distanceTo(camera.position));
        ball.center.copy(p.at); ball.radius = round;
        const seen = kind.visible && frustum.intersectsSphere(ball);
        ball.radius += slant * (round * 2 + Math.max(0, p.at.y)); // everywhere its shadow can lie
        const lit = shadows && kind.visible && kind.casts && inSun(p.at, round) && (seen || frustum.intersectsSphere(ball));
        const wanted = levelFor((pixels / away) * size, p.level, detail), level = seen ? wanted : Math.min(wanted, MIDDLE); // out of view only its shadow shows
        if (p.level !== level || p.seen !== seen || p.lit !== lit) { p.level = level; p.seen = seen; p.lit = lit; kind.changed = true; }
        for (const need of [seen && level, lit && casterLevel(level)]) if (need !== false && !shapes.has(kind.id, need) && (!missing || away < missing.away)) missing = { id: kind.id, level: need, away };
      }
      if (kind.changed) { fill(kind); kind.changed = false; changed = true; }
    }
    // One at a time, the nearest first, so it does not stutter.
    if (missing && making) {
      shapes.make(missing.id, missing.level);
      for (const kind of kinds) if (kind.id === missing.id) kind.changed = true;
      stale = true;
    }
    return changed;
  }

  // Puts the pieces of a kind in the meshes of their levels.
  function fill(kind) {
    for (const meshes of kind.meshes.values()) for (const m of Object.values(meshes)) m.count = 0;
    for (const p of kind.pieces) {
      if (!p.seen && !p.lit) continue;
      for (const [wanted, caster] of [p.seen && [p.level, false], p.lit && [casterLevel(p.level), true]].filter(Boolean)) {
        const level = shapes.best(kind.id, wanted);
        if (level === undefined) continue;
        if (!kind.meshes.has(level)) kind.meshes.set(level, meshesFor(kind, level));
        for (const [group, m] of Object.entries(kind.meshes.get(level))) if ((group === 'caster') === caster) m.setMatrixAt(m.count++, p.matrix);
      }
    }
    for (const meshes of kind.meshes.values()) for (const m of Object.values(meshes)) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  }
  function meshesFor(kind, level) {
    const { shapes: made, caster } = shapes.get(kind.id, level), out = {};
    const mesh = (geometry, material) => { const m = new THREE.InstancedMesh(geometry, material, kind.pieces.length); m.count = 0; m.frustumCulled = false; m.name = kind.name; parent.add(m); return m; };
    for (const k of GROUPS) if (made[k]) { out[k] = mesh(made[k], materials[k]); out[k].receiveShadow = k === 'solid' || k === 'metal'; }
    if (caster && kind.casts) { out.caster = mesh(caster, casting); out.caster.castShadow = true; out.caster.layers.set(SHADOW_LAYER); }
    return out;
  }

  function dispose() {
    for (const kind of kinds) for (const meshes of kind.meshes.values()) for (const m of Object.values(meshes)) { parent.remove(m); m.dispose(); }
    casting.dispose();
  }
  return { add, move, touch, update, dispose };
}
