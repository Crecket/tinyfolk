// Draws a theme's world in 3D: rooms, furniture and jointed little figures, with a camera that turns all the way round.
// client/world.js decides who stands where and draws names, bubbles and cards on top; this file only paints what it is told.
// Shapes are data: models/furniture.json and models/characters.json, by the same ids as the sprites. Colours, light and
// ground come from the theme's `world3d`. A piece without a model shows its flat picture, standing up.
import * as THREE from './vendor/three/three.module.js';

const T = 16; // art pixels in a tile; one tile is one unit here
const FEET = 5 / T; // feet() in world.js puts a mate this far below the middle of its tile
const FOV = 30;
const TILT = { start: 0.86, min: 0.12, max: 1.35 }; // camera angle from straight down, in radians
const MIN_ZOOM = 0.25, MAX_ZOOM = 12; // screen pixels per art pixel, as in the flat world
const MAX_LIGHTS = 10; // every lamp makes every pixel dearer
const BEYOND = 14; // how many tiles the land goes on around the map
const BUILD_WAIT_MS = 120; // art arrives file by file; wait for a pause before building again
const SPAWN_MS = 350;
const SHADOW_MS = 60; // shadows are redrawn this often; every frame would nearly double the work
const DEFAULTS = {
  sky: '#a9c4d4', wall: 1.7, figures: 'models', tiles: {}, scatter: [],
  sun: { color: '#fff0d8', strength: 2.4, from: [-0.6, 1, 0.5] },
  ambient: { sky: '#dfe8ff', ground: '#6a6256', strength: 1.3 },
};

const models = { furniture: {}, joints: {}, parts: {} };
let modelsVersion = 0;
async function loadModels() {
  const get = (name) => fetch(`/models/${name}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .catch((err) => { console.warn(`[world3d] models/${name}.json:`, err.message); return {}; });
  const [furniture, characters] = await Promise.all([get('furniture'), get('characters')]);
  Object.assign(models, { furniture, joints: characters.joints || {}, parts: characters.parts || {} });
  modelsVersion++;
}
loadModels();

const hash = (text) => globalThis.MatesSprite.hash(text);
const chance = (text) => (hash(text) % 10000) / 10000;
const rad = (deg) => ((+deg || 0) * Math.PI) / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- shapes: { box|cyl|ball: size, at: [x, bottom, z], color, ... } to geometry ----------

// A box with softly rounded edges: the outer ring of points on each side is pulled in and its normals fan out.
function softBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), half = [w / 2, h / 2, d / 2];
  const pos = g.attributes.position, nor = g.attributes.normal, n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const out = [], off = [];
    for (let a = 0; a < 3; a++) {
      const v = pos.getComponent(i, a), inner = half[a] - r;
      const p = Math.abs(v) > 0.4 ? Math.sign(v) * half[a] : Math.abs(v) > 0.1 ? Math.sign(v) * inner : 0;
      out[a] = clamp(p, -inner, inner); off[a] = p - out[a];
    }
    n.fromArray(off).normalize();
    pos.setXYZ(i, out[0] + n.x * r, out[1] + n.y * r, out[2] + n.z * r);
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

// Small and thin shapes get less detail: their rounding would never show.
function shapeGeometry(s) {
  if (s.box) {
    const [w, h, d] = s.box, small = Math.min(w, h, d);
    if (!s.round && small < 0.2) return { geometry: new THREE.BoxGeometry(w, h, d), height: h };
    const r = Math.min(small * 0.49, s.round ?? 0.03);
    return { geometry: softBox(w, h, d, r), height: h };
  }
  if (s.cyl) { const [top, bottom, h] = s.cyl; return { geometry: new THREE.CylinderGeometry(top, bottom, h, s.sides || (Math.max(top, bottom) < 0.06 ? 6 : 12)), height: h }; }
  if (s.ball) { const [x, y, z] = s.ball, [across, down] = Math.max(x, y, z) < 0.1 ? [8, 6] : s.flat ? [10, 7] : [16, 12]; return { geometry: new THREE.SphereGeometry(1, across, down).scale(x, y, z), height: y * 2 }; }
  if (s.ring) { const [r, thick] = s.ring; return { geometry: new THREE.TorusGeometry(r, thick, 8, 20), height: (r + thick) * 2 }; }
  return null;
}

// Joins shapes into at most two geometries: one that takes light and one that glows by itself.
// color: letter -> hex. A shape that makes no sense is left out.
function join(shapes, color) {
  const parts = { solid: [], glow: [] };
  const m = new THREE.Matrix4(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  for (const s of Array.isArray(shapes) ? shapes : []) {
    let made = null;
    try { made = shapeGeometry(s); } catch {}
    if (!made) continue;
    let g = made.geometry.index ? made.geometry.toNonIndexed() : made.geometry;
    if (s.flat) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
    const places = Array.isArray(s.each) ? s.each : [s.at || [0, 0, 0]];
    const all = s.mirror ? places.flatMap(([x, y, z]) => [[x, y, z, 1], [-x, y, z, -1]]) : places;
    const c = new THREE.Color(color(s.color));
    for (const [x, y, z, side = 1] of all) {
      const [tx, ty, tz] = s.turn || [0, 0, 0];
      m.compose(new THREE.Vector3(x, y + made.height / 2, z), new THREE.Quaternion().setFromEuler(e.set(rad(tx), rad(ty) * side, rad(tz) * side)), one);
      parts[s.glow ? 'glow' : 'solid'].push({ g: g.clone().applyMatrix4(m), c });
    }
  }
  return { solid: merge(parts.solid), glow: merge(parts.glow) };
}

function merge(list) {
  if (!list.length) return null;
  const count = list.reduce((n, p) => n + p.g.attributes.position.count, 0);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  let at = 0;
  for (const { g, c } of list) {
    position.set(g.attributes.position.array, at); normal.set(g.attributes.normal.array, at);
    for (let i = 0; i < g.attributes.position.array.length; i += 3) c.toArray(colors, at + i);
    at += g.attributes.position.array.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return out;
}

const hexOf = (key, palette) => (/^#[0-9a-f]{6}$/i.test(key || '') ? key : palette[key] || '#9a8f80');

// ---------- figures ----------

const REST = { head: 0, armL: 0, armR: 0, legL: 0, legR: 0, back: 0 };
// How far each joint turns forward (minus) or back (plus), by what the mate does. t is in seconds.
const MOVES = {
  idle: (t) => ({ ...REST, head: Math.sin(t * 1.3) * 0.05, armL: Math.sin(t * 1.6) * 0.05, armR: -Math.sin(t * 1.6) * 0.05 }),
  walk: (t) => { const s = Math.sin(t * 9); return { ...REST, armL: s * 0.7, armR: -s * 0.7, legL: -s * 0.8, legR: s * 0.8, back: 0.3 + Math.abs(s) * 0.12, up: Math.abs(Math.cos(t * 9)) * 0.04 }; },
  alert: (t) => ({ ...REST, armR: -2.8 + Math.sin(t * 12) * 0.35, armL: 0.2, up: Math.max(0, Math.sin(t * 6)) * 0.12 }),
  done: (t) => ({ ...REST, armL: -2.7, armR: -2.7, up: Math.max(0, Math.sin(t * 7)) * 0.14 }),
  sleep: (t) => ({ ...REST, head: 0.35 + Math.sin(t * 1.2) * 0.06, armL: -0.5, armR: -0.5, legL: -1.45, legR: -1.45 }),
};
// While working, the held tool's `pose` picks the move; without a tool the mate talks with its hands.
const POSES = {
  swing: (t) => { const s = (t * 1.5) % 1, up = s < 0.6 ? s / 0.6 : 1 - (s - 0.6) / 0.4; return { ...REST, armR: -0.8 - up * 1.7, armL: -0.4, head: 0.15 - up * 0.1 }; },
  hold: (t) => ({ ...REST, armL: -1.15, armR: -1.15, head: 0.25 + Math.sin(t * 0.9) * 0.06 }),
  look: (t) => ({ ...REST, armR: -1.65, armL: -0.3, head: -0.05, turn: Math.sin(t * 0.8) * 0.35 }),
  write: (t) => ({ ...REST, armR: -1 + Math.sin(t * 11) * 0.12, armL: -0.7, head: 0.28 }),
  talk: (t) => ({ ...REST, armR: -0.7 + Math.sin(t * 2.6) * 0.4, armL: -0.5 + Math.sin(t * 2.1 + 2) * 0.3, head: Math.sin(t * 1.7) * 0.08 }),
};
const LEFT_RIGHT = { arm: ['armL', 'armR'], leg: ['legL', 'legR'] };
const HIP = 0.3; // seat height a sitting figure is made for

class Figure {
  constructor(materials) {
    this.materials = materials;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.key = '';
    this.heading = 0;
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.disc.position.y = 0.025;
    this.root.add(this.disc);
  }

  // Builds the joints from the mate's parts. A tool sits in the right hand.
  dress(look, prop) {
    const key = `${look.key}|${prop || ''}|${modelsVersion}`;
    if (key === this.key) return;
    this.key = key;
    this.undress();
    const shapes = {};
    const layers = look.layers.map((id) => (id.startsWith('body/') && !models.parts[id] ? 'body/base' : id));
    for (const id of layers) for (const [joint, list] of Object.entries(models.parts[id] || {})) {
      for (const j of LEFT_RIGHT[joint] || [joint]) if (Array.isArray(list)) (shapes[j] ||= []).push(...list);
    }
    const tool = models.parts[`prop/${prop}`];
    this.pose = POSES[tool?.pose] ? tool.pose : 'talk';
    if (tool) shapes.hand = tool.hand;
    this.joints = {};
    for (const [name, at] of Object.entries(models.joints)) {
      const g = this.joints[name] = new THREE.Group();
      g.position.fromArray(at);
      const { solid, glow } = join(shapes[name], (c) => hexOf(c, look.colors));
      if (solid) { const mesh = new THREE.Mesh(solid, this.materials.solid); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
      if (glow) g.add(new THREE.Mesh(glow, this.materials.glow));
      (name === 'hand' && this.joints.armR ? this.joints.armR : this.body).add(g);
    }
  }

  undress() {
    this.body.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.body.clear();
  }

  move(f, t, dt, seat) {
    const goal = f.state === 'work' ? POSES[this.pose](t) : (MOVES[f.state] || MOVES.idle)(t);
    const ease = 1 - Math.exp(-dt * 16);
    for (const name of Object.keys(REST)) {
      const j = this.joints?.[name];
      if (j) j.rotation.x += (goal[name] - j.rotation.x) * ease;
    }
    if (this.joints?.head) this.joints.head.rotation.y += ((goal.turn || 0) - this.joints.head.rotation.y) * ease;
    const sit = f.state === 'sleep' ? (seat ?? 0.09) / f.size - HIP : 0;
    this.body.position.y += ((goal.up || 0) + sit - this.body.position.y) * ease;
  }

  dispose() { this.undress(); this.disc.geometry.dispose(); this.disc.material.dispose(); }
}

// The pixel mates as they are, standing in the 3D world and always facing the camera.
class Cutout {
  constructor() {
    this.root = new THREE.Group();
    const S = globalThis.MatesSprite, full = S.SIZE + 2 * S.PAD;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = full;
    this.texture = pixelTexture(this.canvas);
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, alphaTest: 0.5 }));
    this.sprite.center.set(0.5, S.PAD / full);
    this.sprite.scale.setScalar((full / T) * 1.2);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.disc.position.y = 0.025;
    this.root.add(this.sprite, this.disc);
    this.heading = 0;
  }
  dress(look, prop) { this.look = look; this.prop = prop; }
  move(f, t, dt, seat, camera) {
    const S = globalThis.MatesSprite, frame = S.frameAt(f.state, t * 1000);
    const facing = Math.sin(this.heading - camera) < 0 ? 'left' : 'right';
    const key = [this.look.key, f.state, frame % 64, facing, this.prop].join('|');
    if (key === this.key) return;
    this.key = key;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    S.draw(ctx, this.look, { state: f.state, frame, facing, x: S.PAD, y: S.PAD, prop: this.prop });
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); this.sprite.material.dispose(); this.disc.geometry.dispose(); this.disc.material.dispose(); }
}

function pixelTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- the painter ----------

// art: { tileArt(tile), tileColors(artId, type), picture(furnitureId) } from the flat world. Throws when there is no WebGL.
function create(container, before, art) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  container.insertBefore(canvas, before);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);
  scene.fog = new THREE.Fog('#ffffff', 100, 300);
  const sun = new THREE.DirectionalLight(), ambient = new THREE.HemisphereLight();
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target, ambient);
  const materials = { solid: new THREE.MeshLambertMaterial({ vertexColors: true }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }), tile: new THREE.MeshLambertMaterial() };

  const view = { target: new THREE.Vector3(), dist: 60, angle: 0, tilt: TILT.start };
  const figures = new Map();
  let look = DEFAULTS, map = null, theme = {}, built = null, wanted = 0, builtModels = -1;
  let width = 1, height = 1, shadowAt = 0;

  // ---- building the world ----

  function build(newMap, newTheme) { map = newMap; theme = newTheme; wanted = performance.now(); }

  function rebuild() {
    wanted = 0; builtModels = modelsVersion;
    const w3 = theme.world3d && typeof theme.world3d === 'object' ? theme.world3d : {};
    look = { ...DEFAULTS, ...w3, sun: { ...DEFAULTS.sun, ...w3.sun }, ambient: { ...DEFAULTS.ambient, ...w3.ambient } };
    const asked = new URLSearchParams(location.search).get('figures'); // ?figures=sprites compares the pixel mates
    if (asked) look.figures = asked;
    if (built) drop(built);
    built = new THREE.Group();
    built.sides = []; built.lamps = []; built.seats = new Map();
    scene.add(built);
    setLight();
    addTiles();
    addFurniture();
    addLand();
    for (const [id, f] of figures) { scene.remove(f.root); f.dispose(); figures.delete(id); }
  }

  function drop(group) {
    scene.remove(group);
    group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } });
  }

  function setLight() {
    scene.background = new THREE.Color(look.sky);
    scene.fog.color.set(look.sky);
    sun.color.set(look.sun.color); sun.intensity = look.sun.strength;
    const reach = Math.hypot(map.W, map.H) / 2 + 3;
    sun.target.position.set(map.W / 2, 0, map.H / 2);
    sun.position.fromArray(look.sun.from).normalize().multiplyScalar(reach * 2).add(sun.target.position);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 });
    sun.shadow.camera.updateProjectionMatrix();
    ambient.color.set(look.ambient.sky); ambient.groundColor.set(look.ambient.ground); ambient.intensity = look.ambient.strength;
  }

  // blocks: [{ x, y, z, w, h, d, color }] as one mesh; y is the bottom.
  function addBlocks(blocks, parent = built) {
    if (!blocks.length) return null;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), materials.tile, blocks.length);
    const m = new THREE.Matrix4();
    blocks.forEach((b, i) => {
      m.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y + b.h / 2, b.z);
      mesh.setMatrixAt(i, m); mesh.setColorAt(i, b.color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // The colours of a tile's art, calmed towards their first, with a little light and dark per piece.
  function pieceColor(list, key) {
    const c = new THREE.Color(list[0]).lerp(new THREE.Color(list[hash(key) % list.length]), 0.45);
    return c.multiplyScalar(0.92 + chance(key + 'v') * 0.16);
  }

  // Floors and paths split into planks or slabs, walls into courses of blocks, as `world3d.tiles` says per tile.
  function addTiles() {
    const floor = [], base = [], upper = new Map();
    for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) {
      const t = map.tiles[y][x];
      if (t.type === 'outside') continue;
      const id = art.tileArt(t), colors = art.tileColors(id, t.type), split = look.tiles[id];
      if (t.type !== 'wall') {
        base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, w: 1, d: 1, h: 0.16, color: new THREE.Color(colors[0]).multiplyScalar(0.3) }); // dark joints
        const [nx, nz] = split || [1, 1], gap = nx * nz > 1 ? 0.025 : 0.012;
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const key = `${x},${y},${i},${j}`;
          floor.push({ x: x + (i + 0.5) / nx, z: y + (j + 0.5) / nz, y: -0.2, h: 0.2 - chance(key + 'h') * 0.012, w: 1 / nx - gap, d: 1 / nz - gap, color: pieceColor(colors, key) });
        }
        continue;
      }
      const side = sideOf(map.rooms[t.room], x, y), [n, courses] = split || [2, 4], high = look.wall / courses;
      base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, w: 0.99, d: 0.99, h: 0.5, color: pieceColor(colors, `${x},${y}`) });
      if (!upper.has(side.key)) upper.set(side.key, { ...side, blocks: [] });
      const along = side.x === 0; // the wall runs from left to right
      for (let c = 0; c < courses; c++) for (let i = 0; i < n; i++) {
        const shift = n > 1 && c % 2 ? 0.5 / n : 0, key = `${x},${y},${c},${i}`;
        const u = Math.min(1 - 0.5 / n, (i + 0.5) / n + shift * 0.5), deep = 0.94 + chance(key + 'd') * 0.08;
        upper.get(side.key).blocks.push({ x: x + (along ? u : 0.5), z: y + (along ? 0.5 : u), y: c * high, h: high - 0.02,
          w: along ? 1 / n - 0.015 : deep, d: along ? deep : 1 / n - 0.015, color: pieceColor(colors, key) });
      }
    }
    addBlocks(floor); addBlocks(base);
    for (const s of upper.values()) built.sides.push({ x: s.x, z: s.z, mesh: addBlocks(s.blocks) });
  }

  // Which way a wall tile looks out of its room; a corner looks two ways.
  function sideOf(room, x, y) {
    const sx = !room ? 0 : x === room.x0 ? -1 : x === room.x1 ? 1 : 0, sz = !room ? 0 : y === room.y0 ? -1 : y === room.y1 ? 1 : 0;
    return { x: sx, z: sz, key: `${sx},${sz}` };
  }

  // Walls between the camera and their room come down to their base, so every room stays open to look into.
  function openWalls() {
    const cx = Math.sin(view.angle), cz = Math.cos(view.angle);
    for (const s of built.sides) s.mesh.visible = !(s.x * cx > 0.2 || s.z * cz > 0.2);
  }

  function addFurniture() {
    const palette = theme.world?.palette || {};
    const groups = new Map();
    for (const f of map.furniture) {
      const key = `${f.id}|${f.layer === 'wall'}`;
      if (!groups.has(key)) groups.set(key, { id: f.id, wall: f.layer === 'wall', at: [] });
      groups.get(key).at.push(f);
    }
    const lamps = [];
    for (const { id, wall, at } of groups.values()) {
      const model = models.furniture[id];
      const middle = (f) => new THREE.Vector3(f.x + Math.ceil(f.w / T) / 2, 0, f.y + Math.ceil(f.h / T) / 2);
      const place = (f) => new THREE.Matrix4().setPosition(middle(f));
      const meshes = model ? addModel(model, palette, at.map(place)) : at.map((f) => addPicture(f, middle(f))).filter(Boolean);
      if (wall) for (const mesh of meshes) built.sides.push({ x: 0, z: -1, mesh });
      for (const f of model ? at : []) {
        if (model.light) lamps.push({ f, light: model.light, at: middle(f) });
        if (Number.isFinite(model.seat)) built.seats.set(`${f.x},${f.y}`, model.seat);
      }
    }
    const every = Math.max(1, lamps.length / MAX_LIGHTS);
    for (let i = 0; i < lamps.length; i += every) addLamp(lamps[Math.floor(i)], palette);
  }

  function addModel(model, palette, matrices) {
    const made = join(model.shapes, (c) => hexOf(c, palette));
    return ['solid', 'glow'].filter((k) => made[k]).map((k) => {
      const mesh = new THREE.InstancedMesh(made[k], materials[k], matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = mesh.receiveShadow = k === 'solid';
      built.add(mesh);
      return mesh;
    });
  }

  function addPicture(f, at) {
    const pic = art.picture(f.id);
    if (!pic) return null;
    const w = pic.width / T, h = pic.height / T;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: pixelTexture(pic), alphaTest: 0.5, side: THREE.DoubleSide }));
    if (f.layer === 'floor') { mesh.rotation.x = -Math.PI / 2; mesh.position.copy(at).setY(0.02); }
    else mesh.position.copy(at).setY(h / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    built.add(mesh);
    return mesh;
  }

  function addLamp({ f, light, at }, palette) {
    const lamp = new THREE.PointLight(hexOf(light.color, palette), light.strength || 4, light.reach || 6, 1.6);
    lamp.position.copy(at).add(new THREE.Vector3().fromArray(light.at || [0, 1, 0]));
    built.add(lamp);
    built.lamps.push({ lamp, strength: lamp.intensity, phase: f.x * 1.7 + f.y });
  }

  // The land around the rooms, with what the theme scatters over it.
  function addLand() {
    const id = art.tileArt({ type: 'outside' }), colors = art.tileColors(id, 'outside');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: colors[0] }));
    ground.position.set(map.W / 2, -0.06, map.H / 2); ground.receiveShadow = true;
    built.add(ground);
    const spots = new Map();
    for (let y = -BEYOND; y < map.H + BEYOND; y++) for (let x = -BEYOND; x < map.W + BEYOND; x++) {
      if ((map.at(x, y)?.type || 'outside') !== 'outside') continue;
      const out = Math.max(-x, x - map.W + 1, -y, y - map.H + 1, 0); // tiles past the edge of the map
      for (const s of Array.isArray(look.scatter) ? look.scatter : []) {
        const key = `${s.model}${x},${y}`;
        if (out < (s.beyond || 0) || chance(key) >= s.chance) continue;
        const size = 0.75 + chance(key + 's') * 0.5;
        const m = new THREE.Matrix4().makeRotationY(chance(key + 'r') * Math.PI * 2).scale(new THREE.Vector3(size, size, size));
        m.setPosition(x + 0.2 + chance(key + 'x') * 0.6, -0.06, y + 0.2 + chance(key + 'y') * 0.6);
        if (!spots.has(s.model)) spots.set(s.model, []);
        spots.get(s.model).push(m);
        break;
      }
    }
    for (const [name, list] of spots) if (models.furniture[name]) addModel(models.furniture[name], theme.world?.palette || {}, list);
  }

  // ---- camera ----

  function aim() {
    const flat = Math.sin(view.tilt) * view.dist;
    camera.position.set(view.target.x + Math.sin(view.angle) * flat, Math.cos(view.tilt) * view.dist, view.target.z + Math.cos(view.angle) * flat);
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    scene.fog.near = view.dist * 1.4; scene.fog.far = view.dist * 3 + 60;
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight, ratio = Math.min(2, devicePixelRatio || 1);
    if (!w || !h || (w === width && h === height && ratio === renderer.getPixelRatio())) return;
    width = w; height = h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // Moves back just far enough for the whole map to be in view from the current angle.
  function fit(m) {
    resize();
    view.target.set(m.W / 2, 0, m.H / 2);
    const corners = [[0, 0], [m.W, 0], [0, m.H], [m.W, m.H]].flatMap(([x, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 1.5, z)]);
    const seen = () => { aim(); return corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.96 && p.z < 1; }); };
    let lo = 4, hi = 400;
    for (let i = 0; i < 24; i++) { view.dist = (lo + hi) / 2; if (seen()) hi = view.dist; else lo = view.dist; }
    view.dist = hi; aim();
  }

  const ray = new THREE.Raycaster(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundAt(sx, sy) {
    ray.setFromCamera(new THREE.Vector2((sx / width) * 2 - 1, 1 - (sy / height) * 2), camera);
    const hit = ray.ray.intersectPlane(floorPlane, new THREE.Vector3());
    return hit && hit.distanceTo(view.target) < 300 ? hit : null;
  }
  // Keeps the ground that was under one screen point under another while the camera moves.
  function keepGround(from, sx, sy) {
    aim();
    const to = groundAt(sx, sy);
    if (!from || !to || !map) return;
    view.target.x = clamp(view.target.x + from.x - to.x, -5, map.W + 5);
    view.target.z = clamp(view.target.z + from.z - to.z, -5, map.H + 5);
    aim();
  }
  const perUnit = () => height / (2 * view.dist * Math.tan(rad(FOV) / 2));
  const scale = () => perUnit() / T;
  function zoomTo(z, sx, sy) {
    const from = groundAt(sx, sy);
    view.dist = height / (2 * Math.tan(rad(FOV) / 2) * T * clamp(z, MIN_ZOOM, MAX_ZOOM));
    keepGround(from, sx, sy);
  }
  function slide(x0, y0, x1, y1) { keepGround(groundAt(x0, y0), x1, y1); }
  function turn(dx, dy) {
    view.angle = (view.angle - dx * 0.006) % (Math.PI * 2);
    view.tilt = clamp(view.tilt - dy * 0.005, TILT.min, TILT.max);
    aim();
  }
  const toWorld = (x, y, up) => new THREE.Vector3(x / T, up / T, y / T - FEET);
  function project(x, y, up) {
    const p = toWorld(x, y, up).project(camera);
    return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height];
  }

  // ---- mates ----

  // A standing mate turns to the furniture next to it: first the side its spot faces, then behind, then in front.
  function restHeading(w) {
    if (!w.spot) return 0;
    const [x, y] = w.spot, side = w.face === 'left' ? -1 : 1;
    const busy = (dx, dy) => map.at(x + dx, y + dy)?.blocked && !built.seats.has(`${x + dx},${y + dy}`);
    for (const [dx, dy] of [[side, 0], [0, -1], [0, 1], [-side, 0]]) if (busy(dx, dy)) return Math.atan2(dx, dy);
    return side * 0.7;
  }

  function placeFigure(f, now, dt) {
    let g = figures.get(f.id);
    if (!g) { g = look.figures === 'sprites' ? new Cutout() : new Figure(materials); figures.set(f.id, g); scene.add(g.root); g.heading = restHeading(f.w); }
    const w = f.w, [jx, jy] = f.walking || !w.jitter ? [0, 0] : w.jitter;
    const at = toWorld(w.x + jx, w.y + jy, 0);
    const next = f.walking && w.path[0];
    const goal = next ? Math.atan2(next[0] + 0.5 - at.x, next[1] + 0.5 - at.z) : f.walking ? g.heading : f.state === 'alert' ? view.angle : restHeading(w);
    const off = Math.atan2(Math.sin(goal - g.heading), Math.cos(goal - g.heading));
    g.heading += off * (1 - Math.exp(-dt * 10));
    g.root.position.copy(at);
    if (g instanceof Figure) g.body.rotation.y = g.heading;
    const grown = clamp(f.sinceSpawn / SPAWN_MS, 0, 1) * (0.3 + 0.7 * f.alpha);
    g.root.scale.setScalar(Math.max(0.001, f.size * grown));
    g.disc.visible = !!(f.glow || f.lit || g instanceof Cutout);
    g.disc.material.color.set(f.lit ? '#ffffff' : f.glow || '#000000');
    g.disc.material.opacity = f.lit ? 0.55 : f.glow ? 0.5 : 0.25;
    g.dress(f.look, f.prop);
    g.move(f, now / 1000 + (hash(f.id) % 100), dt, built.seats.get((w.spot || []).join(',')), view.angle);
  }

  function draw(list, now, dt) {
    if (!map) return;
    resize();
    if ((wanted && performance.now() - wanted > BUILD_WAIT_MS) || (built && builtModels !== modelsVersion)) rebuild();
    if (!built) return;
    const here = new Set(list.map((f) => f.id));
    for (const [id, g] of figures) if (!here.has(id)) { scene.remove(g.root); g.dispose(); figures.delete(id); }
    for (const f of list) placeFigure(f, now, dt);
    for (const { lamp, strength, phase } of built.lamps) lamp.intensity = strength * (0.9 + 0.1 * Math.sin(now / 90 + phase) * Math.sin(now / 230 + phase * 2));
    aim();
    openWalls();
    if (now - shadowAt >= SHADOW_MS) { shadowAt = now; renderer.shadowMap.needsUpdate = true; }
    renderer.render(scene, camera);
  }

  function destroy() {
    for (const g of figures.values()) g.dispose();
    if (built) drop(built);
    for (const m of Object.values(materials)) m.dispose();
    sun.shadow.map?.dispose();
    renderer.dispose(); renderer.forceContextLoss();
    canvas.remove();
  }

  // tall: how high a mate's head is compared with its flat picture. wall: wall height in tiles, for the room signs.
  return { build, draw, fit, zoomTo, slide, turn, scale, project, destroy, cost: () => ({ ...renderer.info.render }), tall: 1.4, get wall() { return look.wall + 0.3; } };
}

globalThis.MatesWorld3D = { create };
