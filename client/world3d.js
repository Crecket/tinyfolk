// Draws a theme's world in 3D: rooms, furniture and jointed little figures, with a camera that turns all the way round.
// client/world.js decides who stands where and draws names, bubbles and cards on top; this file only paints what it is told.
// Shapes are data: models/furniture.json and models/characters.json, by the same ids as the sprites. Colours, light and
// ground come from the theme's `world3d`. A piece without a model shows its flat picture, standing up.
import * as THREE from './vendor/three/three.module.js';
import { join, rig, casterOf, joinLoose, blockGeometry, hullGeometry, rad, GRAINS, GROUPS, FAR, MIDDLE, CLOSE } from './shapes3d.js';
import { createShapes, createPieces, levelFor, SHADOW_LAYER } from './pieces3d.js';
import { createMaterials, createReflections, createShoreMaterial } from './materials3d.js';
import { Face } from './face3d.js';

const T = 16; // art pixels in a tile; one tile is one unit here
const FEET = 5 / T; // feet() in world.js puts a person this far below the middle of its tile
const FOV = 30;
const TILT = { start: 0.86, min: 0.12, max: 1.35 }; // camera angle from straight down, in radians
const NEAREST = 4.5; // tiles between the camera and what it looks at when zoomed in all the way: one person fills the view
const ZOOM_OUT = 1.2; // how much further away than "the whole map fits" the camera may go
const MAX_LIGHTS = 10; // every lamp makes every pixel dearer. There are always this many, some of them dark: another number needs other shaders
const BEYOND = 14; // how many tiles the land goes on around the map
const BUILD_WAIT_MS = 120; // art arrives file by file; wait for a pause before building again
const GROUND_LOOP = 480; // tiles the ground slides before it starts over, well within its edges
const EFFECT_LIGHTS = 3; // lamps kept ready for effects; adding one later would stop the picture for a moment
const SHADER_WAIT_MS = 15000; // then the world opens anyway, even if it has to wait for one while it draws
const SHADOW_MS = 1000 / 30; // from far away the shadows of people who move are drawn again this often
const CHUNK = 12; // floors and walls are drawn in squares of this many tiles, to leave out those out of view
const DEFAULTS = {
  sky: '#a9c4d4', wall: 1.7, figures: 'models', tiles: {}, grain: {}, scatter: [],
  sun: { color: '#fff0d8', strength: 2.4, from: [-0.6, 1, 0.5] },
  ambient: { sky: '#dfe8ff', ground: '#6a6256', strength: 1.3 },
  ground: true, door: '',
  hull: { keel: 0.2, slope: 0 },
  stars: { amount: 700, size: 1.6, colors: ['#dfe8ff'], vary: 0, always: false, below: false },
};
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -50, 0); // of a piece that another one stands in for
const LOW_WALL = 0.3; // what stays of a wall that comes down for the camera

const NIGHT = { sky: '#0d1530', sun: { color: '#8fb0ff', strength: 0.75 }, ambient: { sky: '#3c528f', ground: '#1a1c2c', strength: 0.55 }, lamps: 2.4 };
const DUSK = { sky: '#e0906a', sun: '#ff9a55' };

const models = { furniture: {}, joints: {}, parts: {}, grain: {}, eyes: [] };
let modelsVersion = 0;
async function loadModels() {
  const get = (name) => fetch(`/models/${name}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .catch((err) => { console.warn(`[world3d] models/${name}.json:`, err.message); return {}; });
  const [furniture, characters] = await Promise.all([get('furniture'), get('characters')]);
  for (const [id, m] of Object.entries(furniture)) if (furniture[m?.like]) furniture[id] = { ...furniture[m.like], ...m };
  Object.assign(models, { furniture, joints: characters.joints || {}, parts: characters.parts || {}, grain: characters.grain || {}, eyes: characters.eyes || [] });
  modelsVersion++;
}
loadModels();

const hash = (text) => globalThis.FolkSprite.hash(text);
const chance = (text) => (hash(text) % 10000) / 10000;
const spread = (i, k) => Math.abs(Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1; // evener than chance() for a long row of numbers
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const hexOf = (key, palette) => (/^#[0-9a-f]{6}$/i.test(key || '') ? key : palette[key] || '#9a8f80');
// What a colour letter stands for: its colour, and the surface that a { wood: "wvu", stone: "st" } list gives it.
const painter = (palette, grain) => (key) => ({ color: hexOf(key, palette), grain: Object.keys(grain).find((k) => key && String(grain[k]).includes(key)) });

// A group's meshes for one set of joined shapes.
const meshesOf = (made, materials) => GROUPS.filter((k) => made[k]).map((k) => {
  const mesh = new THREE.Mesh(made[k], materials[k]);
  mesh.receiveShadow = k !== 'glow' && k !== 'glass';
  if (mesh.receiveShadow) casts(mesh);
  return mesh;
});
function casts(mesh) { mesh.castShadow = true; mesh.layers.enable(SHADOW_LAYER); }

// ---------- figures ----------

const REST = { torso: 0, head: 0, armL: 0, armR: 0, foreL: -0.18, foreR: -0.18, legL: 0, legR: 0, shinL: 0, shinR: 0, back: 0.04 };
const wave = (t, speed, size, shift = 0) => Math.sin(t * speed + shift) * size;
// How far each joint turns: minus is forward for arms and legs, plus is forward for the torso and head, and a knee bends with plus.
// t is in seconds. up lifts the whole person, turn looks aside, sway leans from side to side.
const MOVES = {
  idle: (t) => ({ ...REST, torso: wave(t, 1.5, 0.015), head: wave(t, 1.3, 0.04), armL: wave(t, 1.5, 0.05), armR: wave(t, 1.5, 0.05, 1), turn: wave(t, 0.43, 0.35) * Math.max(0, wave(t, 0.19, 1)), sway: wave(t, 0.7, 0.02), back: 0.05 + wave(t, 1.1, 0.025) }),
  walk: (t) => {
    const s = Math.sin(t * 9), c = Math.cos(t * 9);
    return { ...REST, torso: 0.07, armL: s * 0.6, armR: -s * 0.6, foreL: -0.55 + s * 0.2, foreR: -0.55 - s * 0.2, legL: -s * 0.62, legR: s * 0.62,
      shinL: 0.12 + Math.max(0, c) * 0.95, shinR: 0.12 + Math.max(0, -c) * 0.95, back: 0.3 + Math.abs(s) * 0.1, up: Math.abs(c) * 0.03, sway: s * 0.035 };
  },
  // Sitting in or on what takes it along, with both hands in front.
  ride: (t) => ({ ...REST, torso: 0.02 + wave(t, 17, 0.006), head: -0.04 + wave(t, 1.7, 0.03), armL: -0.85 + wave(t, 2.1, 0.06), armR: -0.85 - wave(t, 2.1, 0.06), foreL: -0.55, foreR: -0.55, legL: -1.45, legR: -1.45, shinL: 0.5, shinR: 0.5, turn: wave(t, 0.6, 0.18) }),
  alert: (t) => ({ ...REST, armR: -2.75, foreR: -0.3 + wave(t, 11, 0.45), armL: 0.15, head: -0.12, legL: 0, up: Math.max(0, wave(t, 6, 0.09)) }),
  done: (t) => ({ ...REST, armL: -2.6, armR: -2.6, foreL: -0.35 + wave(t, 7, 0.2), foreR: -0.35 + wave(t, 7, 0.2, 1), head: -0.15, up: Math.max(0, wave(t, 7, 0.11)) }),
  // Sitting at a table: a long drink, then a few bites.
  eat: (t) => {
    const k = (t % 7) / 7, bump = (from, to) => (k < from || k > to ? 0 : Math.sin(((k - from) / (to - from)) * Math.PI) ** 0.6);
    const drink = bump(0.05, 0.32), bite = Math.max(bump(0.45, 0.58), bump(0.66, 0.79));
    return { ...REST, torso: 0.06 - drink * 0.08, armR: -0.5 - drink * 0.65, foreR: -1.05 - drink * 0.95, armL: -0.55 - bite * 0.45, foreL: -0.8 - bite * 1.25, head: 0.1 - drink * 0.3 + bite * 0.1 + (k > 0.8 ? wave(t, 9, 0.03) : 0), turn: k > 0.8 ? 0.3 : 0, legL: -1.5, legR: -1.5, shinL: 1.4, shinR: 1.4 };
  },
  // Holding something out, or taking it.
  give: (t) => ({ ...REST, torso: 0.1, armL: -0.95, armR: -0.95, foreL: -0.5 + wave(t, 2, 0.05), foreR: -0.5 + wave(t, 2, 0.05), head: 0.12 }),
  lie: (t) => ({ ...REST, torso: wave(t, 1.1, 0.012), head: 0.12, armL: -0.55, armR: -0.55, foreL: -1.0, foreR: -1.0, turn: 0.25 * Math.sign(wave(t, 0.09, 1)) }),
  // Wings that beat, for one that travels with `move: "fly"`.
  fly: (t) => { const s = Math.sin(t * 13); return { ...REST, torso: 0.22, head: -0.2, armL: 0, armR: 0, foreL: 0, foreR: 0, spread: 0.95 + s * 0.75, legL: 0.25, legR: 0.25, up: -s * 0.05, back: 0.1 }; },
  sleep: (t) => ({ ...REST, torso: 0.12 + wave(t, 1.2, 0.02), head: 0.42 + wave(t, 1.2, 0.05), armL: -0.35, armR: -0.35, foreL: -0.7, foreR: -0.7, legL: -1.5, legR: -1.5, shinL: 1.4, shinR: 1.4 }),
};
// While working, the move comes from the theme's `tools`, or else from the held tool's `pose`; without a tool the person talks with its
// hands. A move with a beat gets t in its own turns (see FolkEffects.beats), so effects can fall on the strike.
// How one with a body of its own kind goes about, from the `gait` of its body: `glide` hangs above the floor and has no legs to walk
// with, `stiff` walks with its arms straight ahead. Each changes the moves it names.
const GAITS = {
  glide: { lift: 0.1, walk: (t) => ({ ...REST, torso: 0.2, head: -0.12, armL: -1.15 + wave(t, 2.6, 0.12), armR: -1.15 + wave(t, 2.6, 0.12, 1.2), foreL: -0.35, foreR: -0.35, back: 0.35, sway: wave(t, 2.1, 0.06) }) },
  stiff: { lift: 0, walk: (t) => ({ ...MOVES.walk(t * 0.72), torso: 0.02, armL: -1.5 + wave(t, 4, 0.06), armR: -1.42 + wave(t, 4, 0.06, 1.5), foreL: -0.08, foreR: -0.08, sway: wave(t, 6.5, 0.09) }) },
};
const BEATS = new Set(['swing', 'drill', 'cast', 'jump']);
const POSES = {
  swing: (t) => {
    const k = t % 1, up = k < 0.62 ? Math.sin((k / 0.62) * Math.PI * 0.5) : Math.max(0, 1 - ((k - 0.62) / 0.16) ** 2);
    return { ...REST, torso: 0.2 - up * 0.24, armR: -0.6 - up * 1.6, foreR: -0.35 - up * 0.85, armL: -0.45, foreL: -0.8, head: 0.12, legL: -0.18, legR: 0.14, shinL: 0.14, turn: 0.1 };
  },
  // Pushes the tool forward and shakes with it, then takes it back.
  drill: (t) => {
    const k = t % 1, on = k < 0.75 ? 1 : 0, shake = on * Math.sin(t * 190) * 0.025;
    return { ...REST, torso: 0.16 + on * 0.06, armR: -0.75 - on * 0.2 + shake, foreR: -0.75 + on * 0.25, armL: -0.8 + shake, foreL: -0.95, head: 0.2, legL: -0.2, legR: 0.16, shinL: 0.16 };
  },
  // Lifts the tool high and holds it there for a moment.
  cast: (t) => {
    const k = t % 1, up = Math.sin(Math.min(1, k / 0.7) * Math.PI * 0.5) * (k > 0.9 ? (1 - k) * 10 : 1);
    return { ...REST, torso: -0.05 * up, armR: -0.9 - up * 1.15, foreR: -0.5, armL: -0.3 - up * 0.6, foreL: -0.6, head: -0.15 * up, sway: Math.sin(t * 6) * 0.02 };
  },
  // Bends the knees, is in the air with arms and knees up, and bends them again where it lands. FolkEffects.jump moves it.
  jump: (t) => {
    const k = t % 1, L = FolkEffects.STRIKE, air = k > 0.24 && k < L ? Math.sin(((k - 0.24) / (L - 0.24)) * Math.PI) : 0, crouch = air ? 0 : k <= 0.24 ? Math.sin((k / 0.24) * Math.PI) : Math.max(0, 1 - (k - L) / 0.16);
    return { ...REST, torso: 0.05 + crouch * 0.25, armL: -0.3 - air * 2.1, armR: -0.3 - air * 2.1, foreL: -0.5, foreR: -0.5, legL: -crouch * 0.7 - air * 0.75, legR: -crouch * 0.7 - air * 0.45, shinL: crouch * 1.3 + air * 1.2, shinR: crouch * 1.3 + air * 0.9, head: crouch * 0.12 - air * 0.12, up: -crouch * 0.07 };
  },
  hold: (t) => ({ ...REST, armL: -0.45, armR: -0.45, foreL: -1.15, foreR: -1.15, head: 0.3 + wave(t, 0.9, 0.05), turn: wave(t, 1.4, 0.09), sway: wave(t, 0.6, 0.02) }),
  look: (t) => ({ ...REST, armR: -1.5, foreR: -0.9, armL: -0.25, foreL: -0.9, head: -0.03, twist: wave(t, 0.7, 0.4) }),
  write: (t) => ({ ...REST, torso: 0.14, armR: -0.5 + wave(t, 2.3, 0.05), foreR: -0.85 + wave(t, 13, 0.07), armL: -0.45, foreL: -0.75, head: 0.3, turn: -0.1 + wave(t, 2.3, 0.05) }),
  talk: (t) => ({ ...REST, armR: -0.4 + wave(t, 2.6, 0.2), foreR: -1.05 + wave(t, 2.6, 0.35, 0.6), armL: -0.3 + wave(t, 2.1, 0.15, 2), foreL: -0.8 + wave(t, 2.1, 0.3, 2.5), head: wave(t, 1.7, 0.07), turn: wave(t, 0.8, 0.22), sway: wave(t, 1.1, 0.025) }),
};
const SIDES = ['arm', 'fore', 'leg', 'shin', 'brow']; // joints that come in a left and a right
const SEAT = 0.05; // how far a sitting figure's hips are above the seat
const MAX_JETS = 4;
const FLOOR_SEAT = 0.03; // sitting on the ground
// The pieces of a body that falls apart, parents first. order: which comes back when, low: how high its joint lies above the floor,
// lies: how it is turned there (forward, round, and whether round is a matter of chance).
const PIECES = {
  torso: { order: 0.4, low: 0.13, lies: [-1.45, 0.5, false] }, head: { order: 1, low: 0.0, lies: [0, 0.35, false] },
  armL: { order: 0.6, low: 0.045, lies: [1.5, 0, true] }, foreL: { order: 0.72, low: 0.045, lies: [1.5, 0, true] }, armR: { order: 0.64, low: 0.045, lies: [1.5, 0, true] }, foreR: { order: 0.76, low: 0.045, lies: [1.5, 0, true] },
  legL: { order: 0.12, low: 0.06, lies: [1.5, 0, true] }, shinL: { order: 0, low: 0.06, lies: [1.5, 0, true] }, legR: { order: 0.16, low: 0.06, lies: [1.5, 0, true] }, shinR: { order: 0.04, low: 0.06, lies: [1.5, 0, true] },
};
const ONE = new THREE.Vector3(1, 1, 1);

// A part's shapes for each joint. A part can be `like` another, and take over only some of its joints.
function shapesOf(id, seen = []) {
  const part = models.parts[id];
  if (!part || seen.includes(id)) return {};
  const { like, ...own } = part;
  return like ? { ...shapesOf(like, [...seen, id]), ...own } : own;
}

// What a part says about the whole of whoever wears it: `gait` or `face`. Undefined when it says nothing.
function ownOf(id, key, seen = []) {
  const part = models.parts[id];
  return !part || seen.includes(id) ? undefined : part[key] !== undefined ? part[key] : ownOf(part.like, key, [...seen, id]);
}

// Hair under a hat: strands that end above the brim are left out, the others start below it.
function underHat(list, brim) {
  if (brim === Infinity) return list;
  return list.filter((s) => !s.tube || s.tube.at(-1)[1] < brim)
    .map((s) => (s.tube ? { ...s, tube: s.tube.map(([x, y, z]) => [x, Math.min(y, brim), z]) } : s));
}

const HEAD = new Set(['head', 'eyes', 'brow']);

class Figure {
  constructor(materials) {
    this.materials = materials;
    this.root = new THREE.Group(); this.root.name = 'people';
    this.body = new THREE.Group(); this.body.rotation.order = 'YXZ'; // turn first, then lean
    this.root.add(this.body);
    this.key = '';
    this.level = FAR;
    this.bodies = new Map(); // level -> the meshes of what it wears now
    this.heading = 0;
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.46, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.disc.position.y = 0.025;
    this.root.add(this.disc);
    this.jet = new THREE.InstancedMesh(new THREE.ConeGeometry(0.045, 0.5, 10).rotateX(Math.PI).translate(0, -0.25, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }), MAX_JETS);
    this.jet.rotation.order = 'YXZ'; this.jet.frustumCulled = false; this.jet.visible = false;
    this.root.add(this.jet);
  }

  // Builds the joints from the person's parts, with the detail of `level`. A tool sits in the right hand.
  dress(look, prop, level) {
    if (this.wears(look, prop, level)) return;
    if (this.key !== this.keyFor(look, prop)) this.outfit(look, prop);
    if (!this.bodies.has(level)) this.bodies.set(level, this.bodyOf(level));
    this.level = level;
    for (const [l, meshes] of this.bodies) for (const mesh of meshes) mesh.visible = l === level;
    if (this.face) this.face.group.visible = level !== FAR; // too small to see from there
  }

  // One body for all joints together: every point follows its own joint, so a person is a few draw calls at most.
  bodyOf(level) {
    const skeleton = this.skeleton ||= new THREE.Skeleton(this.worn.map((w) => w.joint), this.worn.map(() => new THREE.Matrix4()));
    const made = rig(this.worn.map((w) => join(w.shapes, this.paint, { detail: level, flip: w.flip }))), caster = casterOf(rig(this.worn.map((w) => join(w.shapes, this.paint, { detail: level - 1, flip: w.flip })))); // a shadow has no small details
    const list = GROUPS.filter((k) => made[k]).map((k) => { const mesh = new THREE.SkinnedMesh(made[k], this.materials[k]); mesh.receiveShadow = k === 'solid' || k === 'metal'; return mesh; });
    if (caster) { const mesh = new THREE.SkinnedMesh(caster, this.materials.solid); mesh.castShadow = true; mesh.layers.set(SHADOW_LAYER); list.push(mesh); }
    for (const mesh of list) { mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.3); this.root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4()); }
    return list;
  }

  outfit(look, prop) {
    this.key = this.keyFor(look, prop);
    this.body.scale.set(look.build || 1, look.height || 1, look.build || 1); // some are a little taller or broader than others
    const before = this.joints || {};
    this.undress();
    const shapes = {};
    const worn = [...look.layers, ...(look.also || [])];
    const brim = Math.min(...worn.map((id) => models.parts[id]?.brim ?? Infinity));
    const layers = worn.map((id) => (id.startsWith('body/') && !models.parts[id] ? 'body/base' : id));
    const creature = layers.some((id) => id.startsWith('creature/') && models.parts[id]);
    for (const id of layers) for (const [joint, list] of Object.entries(shapesOf(id))) {
      if (creature && id.startsWith('body/') && HEAD.has(joint)) continue; // it brings a head of its own
      if (Array.isArray(list)) (shapes[joint] ||= []).push(...(id.startsWith('hair/') ? underHat(list, brim) : list));
    }
    const tool = models.parts[`prop/${prop}`];
    this.pose = POSES[tool?.pose] ? tool.pose : 'talk';
    if (tool) shapes.hand = tool.hand;
    const eyes = models.eyes[hash(look.id + 'eyes') % (models.eyes.length || 1)];
    const paint = painter({ ...look.colors, I: look.colors.I || eyes || '#5a4630' }, models.grain);
    this.paint = look.shades ? (key) => { const p = paint(key); return { ...p, color: globalThis.FolkSprite.inShades(p.color, look.shades) }; } : paint; // models have colours of their own too
    this.joints = {}; this.worn = []; // worn: what sits on each joint
    for (const [name, def] of Object.entries(models.joints)) {
      const sided = SIDES.includes(name);
      for (const side of sided ? ['L', 'R'] : ['']) {
        const g = this.joints[name + side] = new THREE.Group(), [x, y, z] = def.at;
        g.position.set(side === 'R' ? -x : x, y, z);
        const old = before[name + side];
        if (old) { g.rotation.copy(old.rotation); g.scale.copy(old.scale); }
        this.worn.push({ joint: g, shapes: shapes[name], flip: side === 'R' });
        (this.joints[def.in + side] || this.joints[def.in] || this.body).add(g);
      }
    }
    const own = (key) => worn.map((id) => ownOf(id, key)).findLast((v) => v !== undefined);
    this.face = this.joints.head && shapes.brow ? new Face(this.joints, this.paint, this.materials, own('face')) : null;
    this.gait = GAITS[own('gait')] || null;
    this.whole = null;
    this.placeJets(worn.flatMap((id) => shapesOf(id).jet || []));
    this.hip = models.joints.leg?.at[1] || 0.35;
  }

  // The flames of one that flies come out of the nozzles its parts name in `jet`, counted from the joint of the back.
  placeJets(nozzles) {
    const list = (nozzles.length ? nozzles : [[0, -0.2, -0.1]]).slice(0, MAX_JETS), middle = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const n of list) middle.add(new THREE.Vector3(...n).divideScalar(list.length));
    list.forEach((n, i) => this.jet.setMatrixAt(i, m.makeTranslation(...new THREE.Vector3(...n).sub(middle))));
    this.jet.count = list.length; this.jet.instanceMatrix.needsUpdate = true;
    const { torso, back } = models.joints;
    this.nozzle = middle.add(new THREE.Vector3(...(torso?.at || [0, 0.34, 0]))).add(new THREE.Vector3(...(back?.at || [0, 0.265, -0.1])));
  }

  keyFor(look, prop) { return `${look.key}|${prop || ''}|${modelsVersion}`; }
  wears(look, prop, level) { return this.level === level && this.bodies.has(level) && this.key === this.keyFor(look, prop); }

  undress() {
    for (const mesh of [...this.bodies.values()].flat()) { mesh.geometry.dispose(); this.root.remove(mesh); }
    this.bodies.clear();
    this.skeleton?.dispose(); this.skeleton = null;
    this.face?.dispose(); this.face = null;
    this.body.clear();
  }

  move(f, t, dt, seat) {
    const pose = POSES[f.tool?.move] ? f.tool.move : this.pose;
    this.putTogether();
    const gait = this.gait, goal = f.ride && f.state === 'idle' ? MOVES.ride(t) : f.state === 'work' ? POSES[pose](BEATS.has(pose) ? t * (f.tool?.rate || FolkEffects.MOVES[pose]) : t) : (gait?.[f.state] || MOVES[f.state] || MOVES.idle)(t);
    if (f.carry) Object.assign(goal, { armL: -0.6, armR: -0.6, foreL: -1, foreR: -1 }); // walks with it in both hands
    if (f.state === 'sleep' && seat === undefined) goal.shinL = goal.shinR = 0.08; // legs out on the ground
    const ease = 1 - Math.exp(-dt * 16), j = this.joints;
    const lying = f.state === 'lie', tall = this.body.scale.y;
    const to = (joint, axis, value) => { if (joint) joint.rotation[axis] += (value - joint.rotation[axis]) * ease; };
    if (f.droop && f.state !== 'lie') { goal.head = (goal.head || 0) + 0.45 * f.droop; goal.torso = (goal.torso || 0) + 0.16 * f.droop; } // tired: hangs its head
    for (const name of Object.keys(REST)) to(j[name], 'x', goal[name]);
    to(j.head, 'y', goal.turn || 0);
    to(j.torso, 'y', goal.twist || 0);
    to(j.torso, 'z', goal.sway || 0);
    to(j.armL, 'z', 0.13 + (goal.spread || 0)); to(j.armR, 'z', -0.13 - (goal.spread || 0));
    const asleep = f.state === 'sleep' || lying;
    if (this.face) this.face.move(f.face, t, ease, asleep);
    else if (j.eyes) j.eyes.scale.y = asleep || t % 3.7 < 0.13 ? 0.08 : 1;
    this.body.rotation.x += ((lying ? -Math.PI / 2 : f.float && f.walking && f.state !== 'fly' ? 0.6 : 0) - this.body.rotation.x) * ease; // one that flies leans into it
    const sit = f.state === 'sleep' || f.state === 'eat' ? (seat ?? FLOOR_SEAT) / f.size + SEAT - this.hip * tall : f.ride ? f.ride.seat + SEAT - this.hip * tall + f.ride.lift + (f.ride.lift ? wave(t, 1.9, 0.05) : 0) : 0;
    // In bed the head goes on the pillow, however long the person is.
    const hangs = gait?.lift && !lying && !f.float && !f.act ? gait.lift + wave(t, 1.7, 0.035) : 0;
    this.body.position.y += ((lying ? 0.1 : 0) + hangs + (f.float ? 0.45 + wave(t, 2.4, 0.06) : 0) + (goal.up || 0) + sit - this.body.position.y) * ease;
    this.body.position.z += ((lying ? 1.08 * tall - 0.36 / f.size : 0) - this.body.position.z) * ease;
    if (f.act) this.takeApart(f.act);
    this.jet.position.copy(this.nozzle).multiply(this.body.scale).applyEuler(this.body.rotation).add(this.body.position); this.jet.rotation.x = this.body.rotation.x;
  }

  // A stunt from FolkActs, on top of how it stands. What it moves is put back before the next frame.
  takeApart(act) {
    const A = globalThis.FolkActs, { x, y } = this.body.scale;
    this.whole = { scale: this.body.scale.clone(), y: this.body.position.y, joints: [] };
    if (act.move === 'melt') { const { tall, wide } = A.puddle(act); this.body.scale.set(x * wide, y * tall, x * wide); this.body.position.y *= tall; return; }
    if (act.move === 'spin') { this.whole.turn = this.body.rotation.y; this.body.rotation.y += A.spun(act); return; }
    const keep = (joint) => this.whole.joints.push({ joint, at: joint.position.clone(), turn: joint.quaternion.clone() });
    if (act.move === 'pop') { const head = this.joints.head, { up, turn } = A.headOff(act); if (head) { keep(head); head.position.y += up; head.rotation.y += turn; } return; }
    const floor = -this.body.position.y / y, spaces = new Map([[this.body, new THREE.Matrix4()]]);
    this.body.rotation.z = A.shiver(act) * 0.05;
    Object.entries(PIECES).forEach(([name, { order, low, lies }], i) => {
      const joint = this.joints[name];
      if (!joint) return;
      keep(joint); joint.updateMatrix();
      const parent = spaces.get(joint.parent) || spaces.get(this.body), { down, away, up } = A.piece(act, order, i), round = (i * 2.4 + act.seed) % (Math.PI * 2), far = (0.14 + 0.3 * ((i * 0.37 + act.seed) % 1)) * away;
      const now3 = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
      new THREE.Matrix4().multiplyMatrices(this.whole.bodies?.get(joint.parent) || new THREE.Matrix4(), joint.matrix).decompose(now3, turn, size);
      (this.whole.bodies ||= new Map()).set(joint, new THREE.Matrix4().compose(now3, turn, ONE)); // where it would be if it were whole
      const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(lies[0], lies[2] ? round : lies[1], 0, 'YXZ'));
      const at = new THREE.Vector3(now3.x + (Math.cos(round) * far - now3.x * 0.4 * away), now3.y + (floor + low - now3.y) * down + up, now3.z + (Math.sin(round) * far - now3.z * 0.4 * away));
      const world = new THREE.Matrix4().compose(at, turn.slerp(lying, Math.min(1, down * 1.15)), ONE);
      spaces.set(joint, world);
      new THREE.Matrix4().copy(parent).invert().multiply(world).decompose(joint.position, joint.quaternion, size);
    });
  }
  putTogether() {
    if (!this.whole) return;
    const { scale, joints, turn } = this.whole;
    this.body.scale.copy(scale); this.body.rotation.z = 0; if (turn !== undefined) this.body.rotation.y = turn;
    for (const { joint, at, turn: q } of joints) { joint.position.copy(at); joint.quaternion.copy(q); }
    this.whole = null;
  }

  dispose() { this.undress(); this.jet.dispose(); for (const o of [this.disc, this.jet]) { o.geometry.dispose(); o.material.dispose(); } }
}

// The pixel folk as they are, standing in the 3D world and always facing the camera.
class Cutout {
  constructor() {
    this.root = new THREE.Group();
    const S = globalThis.FolkSprite, full = S.SIZE + 2 * S.PAD;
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
    const S = globalThis.FolkSprite, frame = S.frameAt(f.state, t * 1000);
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

function softSpot() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  c.width = c.height = 64;
  for (const [at, how] of [[0, 1], [0.25, 0.72], [0.5, 0.34], [0.75, 0.09], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${how})`);
  g.fillStyle = fade; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function pixelTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The stars as the theme's `world3d.stars` wants them: over the land, or `below` it as well.
function starPlaces({ amount, colors, vary, below }) {
  const places = [], tints = [], tint = new THREE.Color();
  for (let i = 0; i < clamp(+amount || 0, 0, 6000); i++) {
    const [a, u] = below ? [spread(i, 1) * Math.PI * 2, spread(i, 2)] : [chance(`star${i}a`) * Math.PI * 2, chance(`star${i}u`)], up = below ? u * 2 - 1 : u ** 1.5, flat = Math.sqrt(1 - up * up), far = below ? 400 : 450;
    places.push(Math.cos(a) * flat * far, up * far + (below ? 0 : 6), Math.sin(a) * flat * far);
    tint.set(colors[hash(`star${i}c`) % colors.length]).multiplyScalar(1 - vary * chance(`star${i}v`));
    tints.push(tint.r, tint.g, tint.b);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
}

function createStars() {
  return new THREE.Points(starPlaces(DEFAULTS.stars), new THREE.PointsMaterial({ vertexColors: true, size: DEFAULTS.stars.size, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
}

// The theme's clouds of colour, far behind the stars and everything else. They only add light, so they are drawn after what stands in
// front of them, and cost nothing there. The picture is laid out around straight down, where the camera mostly looks.
const CLOUDS_FAR = 480;
function createClouds() {
  const dome = new THREE.SphereGeometry(CLOUDS_FAR, 36, 20), at = dome.attributes.position, uv = dome.attributes.uv;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)], flat = Math.hypot(x, z) || 1, off = Math.acos(-y / CLOUDS_FAR) * 1.2;
    uv.setXY(i, (x / flat) * off, (-z / flat) * off);
  }
  const mesh = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ map: new THREE.Texture(), side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  mesh.renderOrder = -1; mesh.frustumCulled = false; mesh.name = 'clouds'; mesh.visible = false;
  return mesh;
}

// ---------- the painter ----------

// art: { tileArt(tile), tileColors(artId, type), palette(), picture(furnitureId) } from the flat world. Throws when there is no WebGL.
function create(container, before, art) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  container.insertBefore(canvas, before);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.2, 600);
  scene.fog = new THREE.Fog('#ffffff', 100, 300);
  const sun = new THREE.DirectionalLight(), ambient = new THREE.HemisphereLight();
  sun.castShadow = true; sun.shadow.bias = -0.0003; sun.shadow.camera.layers.set(SHADOW_LAYER);
  renderer.shadowMap.autoUpdate = false; // draw() says when they changed
  scene.add(sun, sun.target, ambient);
  // A set for each way of drawing: three.js looks a material up again every time it goes from one way to another.
  const looks = { pieces: createMaterials(), loose: createMaterials(), people: createMaterials(), studio: createMaterials() }, materials = looks.loose;
  let reflections = null;

  const view = { target: new THREE.Vector3(), dist: 60, angle: 0, tilt: TILT.start };
  const tint = new THREE.Color(), stars = createStars();
  const clouds = createClouds();
  stars.name = 'stars'; scene.add(stars, clouds);
  const figures = new Map();
  let shapes = null, oldShapes = null, pieces = null; // the furniture's joined shapes, kept while the theme's palette and the models stay the same
  let keptFor = '', queue = null, queued = 0, state = 'waiting', skyKey = ''; // state: waiting, building, compiling, ready
  let shaken = new Map(); // furniture -> which piece it is, so an effect can shake one
  let look = DEFAULTS, map = null, theme = {}, built = null, wanted = 0, builtModels = -1;
  let width = 1, height = 1, dressed = 0;

  // ---- building the world ----

  function build(newMap, newTheme) { map = newMap; theme = newTheme; wanted = performance.now(); queue = null; }

  // Joins the furniture's shapes for `ms` milliseconds, so the page stays smooth. Returns true when all are done.
  // Only the detail that fits the view now; the rest is made when somebody comes closer.
  function prepare(ms = 10) {
    const palette = art.palette(), grain = theme.world3d?.grain || {};
    const now = JSON.stringify([palette, grain, modelsVersion]);
    if (now !== keptFor) {
      keptFor = now; queue = null;
      if (oldShapes) shapes?.dispose(); else oldShapes = shapes; // the world on the screen still draws the old ones
      const paint = painter({ ...palette }, grain);
      shapes = createShapes((id, level) => join(models.furniture[id].shapes, paint, { detail: level, flip: models.furniture[id].flip === true }), (id) => models.furniture[id].shapes?.some?.((s) => s?.rough));
    }
    if (!queue) {
      const scattered = scatterList().map((s) => s.id), level = levelFor(pixels() / view.dist, -1, FolkShow.detail());
      const wanted = new Map([...map.furniture.map((f) => f.id), ...map.edges.map(edgeModel), ...scattered, theme.world3d?.door, theme.world3d?.ground, ...aroundList().map((a) => a.model)].map((id) => [id, level]));
      queue = [...wanted, ...[...FolkEffects.pieces(theme), ...FolkPets.pieces(theme), ...FolkTraffic.pieces(theme), ...FolkTally.pieces(theme)].map((id) => [id, MIDDLE])].filter(([id, l]) => models.furniture[id] && !shapes.has(id, l));
      queued = queue.length;
    }
    const until = performance.now() + ms;
    while (queue.length && performance.now() < until) shapes.make(...queue.shift());
    return !queue.length;
  }

  function readLook() {
    const w3 = theme.world3d && typeof theme.world3d === 'object' ? theme.world3d : {};
    look = { ...DEFAULTS, ...w3, sun: { ...DEFAULTS.sun, ...w3.sun }, ambient: { ...DEFAULTS.ambient, ...w3.ambient }, hull: { ...DEFAULTS.hull, ...w3.hull }, stars: { ...DEFAULTS.stars, ...w3.stars } };
    const asked = new URLSearchParams(location.search).get('figures'); // ?figures=sprites compares the pixel folk
    if (asked) look.figures = asked;
  }

  // Everything that stands still, in a group that is not in the scene yet. A yield after each part.
  function* raise() {
    built = new THREE.Group();
    pieces = createPieces(built, shapes, looks.pieces);
    built.sides = []; built.swaps = []; built.chunks = []; built.lamps = []; built.pools = null; built.seats = new Map(); built.beds = new Map(); built.tops = topsOf();
    for (const add of [addTiles, addHulls, addDoors, addFurniture, addEdges, addLand, addAround]) { add(); yield; }
  }

  function rebuild() {
    wanted = 0; builtModels = modelsVersion;
    readLook();
    if (built) drop(built);
    if (oldShapes !== shapes) oldShapes?.dispose();
    oldShapes = null;
    clearShown(); shaken.clear();
    for (const step = raise(); !step.next().done;);
    enter();
    for (const [id, f] of figures) if ((f instanceof Cutout) !== (look.figures === 'sprites')) { scene.remove(f.root); f.dispose(); figures.delete(id); }
  }
  function enter() { scene.add(built); setLight(); setStars(); setClouds(); }

  // ---- the next world, made while this one is on the screen ----

  // All that belongs to one world. inside() lets the functions here work on another one for a moment.
  const own = () => ({ map, theme, look, built, pieces, shapes, oldShapes, keptFor, queue, queued, wanted, builtModels, shaken, reflections, skyKey, shoreMaterial });
  const putOwn = (o) => { ({ map, theme, look, built, pieces, shapes, oldShapes, keptFor, queue, queued, wanted, builtModels, shaken, reflections, skyKey, shoreMaterial } = o); };
  function inside(other, work) {
    const mine = own(), { dist } = view, target = view.target.clone();
    putOwn(other.own); if (other.dist) { view.dist = other.dist; view.target.copy(other.target); aim(); }
    try { return work(); } finally { Object.assign(other.own, own()); putOwn(mine); if (other.dist) { view.dist = dist; view.target.copy(target); aim(); } }
  }
  const emptyOwn = () => ({ map: null, theme: {}, look: DEFAULTS, built: null, pieces: null, shapes: null, oldShapes: null, keptFor: '', queue: null, queued: 0, wanted: 0, builtModels: -1, shaken: new Map(), reflections: null, skyKey: '', shoreMaterial: null });

  // Makes a world ready to show, in small steps with a yield between them: how far it is, 0 to 1. show() puts it in place of this one.
  // people: [{ id, look, prop, size }], who will be in it. drop() is for when it is not wanted after all.
  let dressing = new Map(); // people who are dressed for it already
  function* ahead(nextMap, nextTheme, people) {
    const next = { own: { ...emptyOwn(), map: nextMap, theme: nextTheme }, dist: 0, target: new THREE.Vector3(nextMap.W / 2, 0, nextMap.H / 2), people: new Map() };
    const step = (work) => inside(next, work);
    next.drop = () => { step(discard); for (const g of next.people.values()) g.dispose(); next.people.clear(); };
    const first = !built; // nothing to look at yet, so it may already stand in the scene, for its light
    let whole = false;
    try {
      while (!modelsVersion) yield 0;
      resize();
      next.dist = step(() => fitDistance(nextMap));
      while (!step(() => prepare(4))) yield 0.45 * step(() => (queued ? 1 - queue.length / queued : 1));
      step(() => { readLook(); builtModels = modelsVersion; });
      const raising = raise();
      for (let i = 0; !step(() => raising.next()).done; i++) yield 0.45 + 0.02 * i;
      step(makeReflections); yield 0.6;
      step(() => { if (first) { enter(); setDaylight(Date.now(), 0); } openWalls(); aimSun(); placePieces(); }); yield 0.62;
      while (!step(() => makeShaders(built))) yield 0.65;
      const parts = [...next.own.built.children];
      for (let i = 0; i < parts.length; i++) { step(() => upload(parts[i])); if (i % 4 === 3) yield 0.7 + (0.15 * i) / parts.length; }
      if (next.own.look.figures !== 'sprites') for (let i = 0; i < people.length; i++) {
        const { id, look: worn, prop, size } = people[i], g = new Figure(looks.people);
        next.people.set(id, g);
        step(() => g.dress(worn, prop, Math.min(MIDDLE, levelFor((pixels() / view.dist) * size, -1, FolkShow.detail()))));
        yield 0.85 + (0.15 * i) / people.length;
      }
      whole = true;
      return next;
    } finally { if (!whole) next.drop(); }
  }
  // Puts what a mesh is made of on the graphics card, which would otherwise all happen in the first frame that shows it.
  const alone = new THREE.Scene(), plain = new THREE.MeshBasicMaterial();
  let corner = null; // a very small picture to draw it in
  alone.overrideMaterial = plain;
  function upload(mesh) {
    if (!mesh.isMesh || !mesh.visible) return;
    corner ||= new THREE.WebGLRenderTarget(1, 1);
    const eye = camera.clone(), shadows = renderer.shadowMap.needsUpdate, culled = mesh.frustumCulled, home = mesh.parent;
    mesh.frustumCulled = false; // also what is out of view
    eye.layers.enableAll();
    alone.children = [mesh];
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(corner); renderer.render(alone, eye); renderer.setRenderTarget(null);
    renderer.shadowMap.needsUpdate = shadows; alone.children = []; mesh.frustumCulled = culled; mesh.parent = home;
  }
  function discard() {
    if (built) drop(built);
    shapes?.dispose(); if (oldShapes !== shapes) oldShapes?.dispose();
    reflections?.dispose(); shoreMaterial?.dispose();
    built = shapes = oldShapes = pieces = reflections = shoreMaterial = null;
  }
  function show(next) {
    clearShown();
    discard();
    for (const g of figures.values()) { scene.remove(g.root); g.dispose(); }
    figures.clear();
    for (const g of dressing.values()) g.dispose();
    putOwn(next.own); dressing = next.people;
    enter();
    shadowKey = ''; state = 'ready';
  }

  // Only where the world floats: with ground there is no sky to see from above.
  function setClouds() {
    const made = look.ground === false ? FolkSky.clouds(theme, false, 512) : null, map = clouds.material.map;
    if (made && map.image !== made.canvas) {
      map.dispose();
      clouds.material.map = Object.assign(new THREE.CanvasTexture(made.canvas), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace });
    }
    clouds.visible = !!made;
  }

  let starsFor = '';
  function setStars() {
    const now = JSON.stringify(look.stars);
    if (now === starsFor) return;
    starsFor = now;
    if (!Array.isArray(look.stars.colors) || !look.stars.colors.length) look.stars.colors = DEFAULTS.stars.colors;
    stars.geometry.dispose();
    stars.geometry = starPlaces(look.stars); stars.material.size = +look.stars.size || DEFAULTS.stars.size;
  }

  // Light, sky and lamps for the time of day. The same lamp in the sky is the sun by day and the moon by night.
  const light = { day: null, low: 0, from: new THREE.Vector3() };
  function setDaylight(now, dt) {
    const { hour, height, day, low, moving } = FolkSky.light(theme, now), still = !moving;
    const ease = light.day === null ? 1 : 1 - Math.exp(-dt * 2.5); // a new choice fades in
    light.day = (light.day || 0) + (day - (light.day || 0)) * ease;
    light.low += (low - light.low) * ease;
    const across = ((((hour - 6) % 12) + 12) % 12 / 12) * Math.PI; // from one side to the other, once by day and once by night
    const goal = still ? new THREE.Vector3(...look.sun.from) : new THREE.Vector3(-Math.cos(across), 0.35 + Math.sin(across) * 0.8, 0.55);
    if (light.from.lengthSq() === 0) light.from.copy(goal.normalize()); else light.from.lerp(goal.normalize(), ease).normalize();
    const night = { ...NIGHT, ...look.night, sun: { ...NIGHT.sun, ...look.night?.sun }, ambient: { ...NIGHT.ambient, ...look.night?.ambient } };
    const mix = (target, a, b) => target.set(a).lerp(tint.set(b), light.day);
    const at = (a, b) => a + (b - a) * light.day;
    mix(scene.background, night.sky, look.sky).lerp(tint.set(look.dusk?.sky || DUSK.sky), light.low * 0.6);
    scene.fog.color.copy(scene.background);
    mix(sun.color, night.sun.color, look.sun.color).lerp(tint.set(look.dusk?.sun || DUSK.sun), light.low * 0.75);
    // While sun and moon trade places near the horizon, their light goes down so the shadows do not jump.
    sun.intensity = at(night.sun.strength, look.sun.strength) * (still ? 1 : clamp(Math.abs(height) * 5, 0.05, 1));
    mix(ambient.color, night.ambient.sky, look.ambient.sky); mix(ambient.groundColor, night.ambient.ground, look.ambient.ground);
    ambient.intensity = at(night.ambient.strength, look.ambient.strength);
    scene.environmentIntensity = (look.ambient.reflect ?? 0.45) * at(0.3, 1);
    stars.material.opacity = Math.max(0, 1 - light.day * 1.6);
    if (look.stars.always) stars.material.opacity = 1; // open space has them by day too
    stars.visible = stars.material.opacity > 0 && FolkShow.on('stars');
    if (map?.shore) shoreMaterial?.move(map.shore, now, !FolkShow.on('surf'));
    stars.position.copy(view.target); clouds.position.copy(camera.position);
    if (built.pools) { built.pools.visible = FolkShow.on('lamps'); built.pools.material.opacity = at(1, 0.45); }
    for (const { lamp, strength, phase, off } of built.lamps) lamp.intensity = FolkShow.on('lamps') && !off ? strength * at(night.lamps, 1) * FolkSky.flicker(now, phase) : 0;
  }

  // The weather, on top of the time of day: less light, coloured air, and what falls. FolkSky decides, this draws.
  const falling = new Map(); // one instanced mesh per kind on screen
  function setWeather(now) {
    const list = FolkSky.weather(theme, now), air = FolkSky.air(list, now);
    sun.intensity *= 1 - air.dim; ambient.intensity = ambient.intensity * (1 - air.dim * 0.35) + air.flash * 3;
    if (air.color) scene.background.lerp(tint.set(air.color).multiplyScalar(0.15 + 0.85 * light.day), Math.max(air.dim, air.fog) * 0.8);
    scene.fog.color.copy(scene.background);
    scene.fog.near *= 1 - air.fog * 0.65; scene.fog.far *= 1 - air.fog * 0.5;
    stars.material.opacity *= 1 - Math.max(air.dim, air.fog); clouds.material.opacity = 1 - air.dim;
    for (const mesh of falling.values()) mesh.count = 0;
    const open = FolkSky.openTo(map), grain = 1.3 / perUnit(); // never thinner than a pixel or so
    const reach = 8 * 1.5 ** Math.ceil(Math.log(clamp(view.dist * 1.3, 8, Math.hypot(map.W, map.H) + BEYOND) / 8) / Math.log(1.5));
    const area = { x: view.target.x - reach / 2, y: view.target.z - reach / 2, w: reach, h: reach };
    for (const w of list) if (w.kind.particles) drawFalling(w, area, open, now, grain);
  }
  // ---- effects: FolkEffects says where everything is, this draws it ----

  const dotMeshes = new Map(), shown = new Map(), rings = [], beams = [], lamps = [];
  for (let i = 0; i < EFFECT_LIGHTS; i++) { const l = new THREE.PointLight('#ffffff', 0, 3, 1.6); lamps.push(l); scene.add(l); }
  const glowing = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const makeRing = () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), glowing()), new THREE.Mesh(new THREE.CircleGeometry(0.92, 40), glowing())); return g; };
  const makeBeam = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true), glowing()); m.material.blending = THREE.AdditiveBlending; return m; };
  function setEffects(fx) {
    drawDots(fx.dots.filter((d) => !d.streak), 'dot'); drawDots(fx.dots.filter((d) => d.streak), 'streak');
    pool(rings, fx.rings, makeRing, (g, r) => {
      const [edge, fill] = g.children, inner = 1 - Math.min(0.9, (r.width * 2) / Math.max(0.05, r.size));
      if (Math.abs((edge.userData.inner || 0) - inner) > 0.02) { edge.geometry.dispose(); edge.geometry = new THREE.RingGeometry(inner, 1, 48); edge.userData.inner = inner; }
      g.position.set(r.x, Math.max(0.03, r.up), r.y); g.scale.set((r.size / 2) * (r.upright ? 0.75 : 1), r.size / 2, 1);
      if (r.upright) { g.rotation.set(0, view.angle, 0); g.position.x -= Math.sin(view.angle) * 0.25; g.position.z -= Math.cos(view.angle) * 0.25; } else g.rotation.set(-Math.PI / 2, 0, 0); // an upright one looks at the camera, from behind who steps out
      edge.material.color.set(r.color); edge.material.opacity = r.alpha;
      fill.visible = !!r.fill; if (r.fill) { fill.material.color.set(r.fill); fill.material.opacity = r.alpha * 0.55; }
    });
    pool(beams, fx.beams, makeBeam, (m, b) => {
      m.position.set(b.x, (b.base || 0) + b.height / 2, b.y); m.scale.set(b.width, b.height, b.width); m.material.color.set(b.color); m.material.opacity = b.alpha;
    });
    lamps.forEach((l, i) => { const o = fx.lights[i]; l.intensity = o ? o.strength * 5 : 0; if (o) { l.color.set(o.color); l.distance = o.reach * 1.6; l.position.set(o.x, o.up + 0.3, o.y); } });
    drawShown(fx.pieces);
    drawPassing(fx.passing || []);
    if (fx.slid?.ground && built?.ground) { const { home } = built.ground.userData, by = fx.slid.by % GROUND_LOOP; built.ground.position.set(home.x + fx.slid.way[0] * by, home.y, home.z + fx.slid.way[1] * by); }
    shake(fx.shakes);
  }
  // As many objects as there are things to show; the rest waits out of sight.
  function pool(have, list, make, set) {
    while (have.length < list.length) { const o = make(); have.push(o); scene.add(o); }
    have.forEach((o, i) => { o.visible = i < list.length; if (o.visible) set(o, list[i]); });
  }
  const heading = new THREE.Vector3();
  function dotMesh(shape) {
    let mesh = dotMeshes.get(shape);
    if (mesh) return mesh;
    mesh = new THREE.InstancedMesh(shape === 'dot' ? new THREE.IcosahedronGeometry(0.5, 1) : new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), FolkEffects.MAX_DOTS);
    mesh.setColorAt(0, tint); mesh.count = 0;
    mesh.frustumCulled = false; dotMeshes.set(shape, mesh); scene.add(mesh);
    return mesh;
  }
  function drawDots(list, shape) {
    if (!list.length && !dotMeshes.has(shape)) return;
    const mesh = dotMesh(shape);
    const thin = 1.3 / perUnit();
    list.forEach((d, i) => {
      const size = Math.max(thin, d.size) * Math.min(1, d.alpha * 1.5); // they shrink away instead of fading
      if (shape === 'streak') turned.setFromUnitVectors(upright, heading.set(d.vx, d.vup, d.vy).normalize()); else turned.identity();
      mesh.setMatrixAt(i, spot.compose(place.set(d.x, d.up, d.y), turned, sized.set(size, shape === 'streak' ? d.length : size, size)));
      mesh.setColorAt(i, tint.set(d.color).multiplyScalar(d.glow ? 1.6 : 0.35 + 0.65 * light.day));
    });
    mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  function drawShown(list) {
    const here = new Set(list.map((p) => `${p.key}|${p.id}`));
    for (const [key, g] of shown) g.visible = here.has(key);
    for (const [key, g] of shown) if (!g.visible && shown.size > 40) { scene.remove(g); shown.delete(key); }
    for (const p of list) {
      const key = `${p.key}|${p.id}`;
      let g = shown.get(key);
      if (!g) { // a bird that flaps is two pieces in turn, so both stay
        const made = shapes.get(p.id, MIDDLE)?.shapes;
        if (!made) continue;
        g = new THREE.Group(); g.rotation.order = 'YXZ';
        for (const mesh of meshesOf(made, materials)) g.add(mesh);
        shown.set(key, g); scene.add(g);
      }
      g.position.set(p.x, p.land ? p.up - dropOf() : p.up, p.y); g.rotation.set(rad(p.spin), p.turn, 0); g.scale.setScalar(p.size * Math.max(0.01, p.alpha));
    }
  }
  // The landscape that slides past: many of the same, so each kind goes to the graphics card at once.
  const passers = new Map(), facingUp = new THREE.Vector3(0, 1, 0);
  let passLevel = -1;
  function drawPassing(list) {
    const kinds = new Map(), wanted = Math.min(MIDDLE, levelFor(pixels() / view.dist, passLevel, FolkShow.detail()));
    passLevel = wanted;
    for (const p of list) if (kinds.has(p.id)) kinds.get(p.id).push(p); else kinds.set(p.id, [p]);
    for (const [id, meshes] of passers) if (!kinds.has(id)) for (const m of meshes) m.visible = false;
    for (const [id, all] of kinds) {
      let meshes = passers.get(id);
      if (!meshes || meshes[0]?.userData.room < all.length || meshes[0]?.userData.level !== wanted) {
        if (shapes.has(id, MIDDLE)) shapes.make(id, wanted);
        const made = shapes.get(id, wanted)?.shapes, room = Math.ceil(all.length * 1.5) + 4;
        if (!made) continue;
        for (const m of meshes || []) { scene.remove(m); m.dispose(); }
        meshes = meshesOf(made, materials).map((one) => { const m = new THREE.InstancedMesh(one.geometry, one.material, room); m.castShadow = one.castShadow && models.furniture[id].shadow !== false; m.receiveShadow = one.receiveShadow; m.layers.mask = one.layers.mask; m.frustumCulled = false; m.userData.room = room; m.userData.level = wanted; m.name = `passing/${id}`; scene.add(m); return m; });
        passers.set(id, meshes);
      }
      all.forEach((p, i) => { spot.compose(place.set(p.x, p.up - dropOf(), p.y), turned.setFromAxisAngle(facingUp, p.turn), sized.setScalar(p.size * Math.max(0.01, p.alpha))); for (const m of meshes) m.setMatrixAt(i, spot); });
      for (const m of meshes) { m.visible = true; m.count = all.length; m.instanceMatrix.needsUpdate = true; }
    }
  }
  function clearShown() { for (const g of shown.values()) scene.remove(g); shown.clear(); for (const m of [...passers.values()].flat()) { scene.remove(m); m.dispose(); } passers.clear(); } // their geometry belongs to `shapes`
  function shake(list) {
    for (const [f, s] of shaken) {
      const by = list.get(f) || 0;
      if (!by && !s.on) continue;
      s.on = !!by;
      spot.makeRotationZ(by * 1.5).setPosition(s.at); // it rocks on its foot
      pieces.move(s.kind, s.i, spot);
    }
  }

  const along = new THREE.Vector3(), upright = new THREE.Vector3(0, 1, 0), turned = new THREE.Quaternion(), place = new THREE.Vector3(), sized = new THREE.Vector3(), spot = new THREE.Matrix4();
  const makeFalling = (streak, most) => new THREE.InstancedMesh(streak ? new THREE.BoxGeometry(1, 1, 1) : new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), most);
  function drawFalling(w, area, open, now, grain) {
    const streak = (w.kind.particles.shape || 'streak') === 'streak', key = `${w.id}|${streak}`;
    let mesh = falling.get(key);
    if (!mesh) {
      mesh = makeFalling(streak, FolkSky.MAX);
      mesh.frustumCulled = false;
      falling.set(key, mesh); scene.add(mesh);
    }
    let n = 0;
    FolkSky.particles([w], area, open, now, (x, y, up, alpha, p, fall) => {
      if (!n) {
        mesh.material.color.set(p.color).multiplyScalar(0.4 + 0.6 * light.day); mesh.material.opacity = p.opacity;
        along.set(+p.drift?.[0] || 0, -fall, +p.drift?.[1] || 0).normalize(); if (along.lengthSq()) turned.setFromUnitVectors(upright, along); else turned.identity();
      }
      const size = Math.max(grain, p.size) * (alpha / (p.opacity || 1));
      mesh.setMatrixAt(n++, spot.compose(place.set(x, up, y), turned, sized.set(size, streak ? p.length : size, size)));
    });
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
  }

  // Pieces that look different for a while: looks(f) says which art a piece has now, and only that model is in its place.
  function swap(looks) {
    for (const s of built.swaps) {
      const now = s.arts.get(looks(s.f)) || s.arts.get(s.f.id);
      if (now === s.now) continue;
      for (const [art, at] of [[s.now, NOWHERE], [now, s.at]]) { pieces.move(art.kind, s.i, at); art.pool?.show?.(art === now); }
      s.now = now;
      const own = built.lamps.find((l) => l.f === s.f); // its lamp takes the colour of what shows now, or goes out with it
      if (own) { own.off = !now.light; if (now === s.arts.get(s.f.id)) own.lamp.color.copy(own.colour); else if (now.light?.color) own.lamp.color.set(hexOf(now.light.color, theme.world?.palette)); }
      const other = shaken.get(s.f); if (other) other.kind = now.kind; // an effect shakes the one that shows
    }
  }

  function drop(group) {
    scene.remove(group);
    pieces.dispose();
    for (const c of group.chunks) for (const g of c.made) g.dispose();
    group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } });
  }

  function setLight() {
    scene.background = new THREE.Color(look.sky);
    scene.fog.color.set(look.sky);

    ambient.color.set(look.ambient.sky); ambient.groundColor.set(look.ambient.ground); ambient.intensity = look.ambient.strength;
    makeReflections();
    scene.environment = reflections.texture; scene.environmentIntensity = look.ambient.reflect ?? 0.45;
  }

  function makeReflections() {
    if (skyKey === look.sky + look.sun.color) return;
    skyKey = look.sky + look.sun.color; reflections?.dispose(); reflections = createReflections(renderer, look.sky, look.sun.color);
  }

  // Shadows cover what is in view, so they get sharper from close by. Their area grows in steps and moves by whole shadow
  // pixels, or every edge would shimmer while the camera moves.
  const across = new THREE.Vector3(), upward = new THREE.Vector3(), aimed = { key: '', reach: 0 };
  function aimSun() {
    const size = FolkShow.shadowSize() || sun.shadow.mapSize.x;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    const all = Math.hypot(map.W, map.H) / 2 + 3, needed = Math.max(3, view.dist * 0.62 * Math.max(1, width / height * 0.7));
    const reach = Math.min(all, 3 * 1.5 ** Math.ceil(Math.log(needed / 3) / Math.log(1.5)));
    if (reach < all) sun.target.position.copy(view.target); else sun.target.position.set(map.W / 2, 0, map.H / 2);
    across.set(0, 1, 0).cross(light.from).normalize(); upward.crossVectors(light.from, across);
    const pixel = (reach * 2) / size, target = sun.target.position;
    for (const axis of [across, upward]) { const at = target.dot(axis); target.addScaledVector(axis, Math.round(at / pixel) * pixel - at); }
    sun.position.copy(light.from).multiplyScalar(all * 2).add(sun.target.position);
    sun.shadow.normalBias = 0.008 + reach * 0.0007;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: all * 4 });
    sun.shadow.camera.updateProjectionMatrix();
    aimed.reach = reach; aimed.key = [...sun.position, ...target, reach, size].map((v) => v.toFixed(3)).join();
  }
  // Whether a ball around a place is in the box that the shadows are drawn for.
  const inSun = (at, radius) => { const t = sun.target.position; return [across, upward].every((axis) => Math.abs(at.dot(axis) - t.dot(axis)) < aimed.reach + radius); };

  // Shadows are only drawn again when they can have changed: the light, the view, a wall or a piece, and people who move.
  let shadowKey = '', shadowsAt = 0;
  function renewShadows(changed, moving, now) {
    const key = `${aimed.key}|${built.id}|${built.sides.map((s) => +s.mesh.visible).join('')}`, wait = tilePixels() > 100 ? 0 : SHADOW_MS - 4; // from close by, a shadow must stay with its feet
    if (key === shadowKey && !changed && !(moving && now - shadowsAt >= wait)) return;
    shadowKey = key; shadowsAt = now;
    renderer.shadowMap.needsUpdate = true;
  }

  // blocks: [{ x, y, z, w, h, d, color, grain }], a mesh for each square of the map; y is the bottom. laid: they lie in the ground.
  function addBlocks(blocks, name, laid) {
    const squares = new Map();
    for (const b of blocks) { const key = `${Math.floor(b.x / CHUNK)},${Math.floor(b.z / CHUNK)}`; if (!squares.has(key)) squares.set(key, []); squares.get(key).push(b); }
    return [...squares.values()].flatMap((list) => {
      const grains = new THREE.InstancedBufferAttribute(new Float32Array(list.map((b) => GRAINS[b.grain] ?? 0)), 1);
      const made = [true, false].map((far) => blockGeometry({ far, laid }).setAttribute('grain', grains));
      const mesh = new THREE.InstancedMesh(made[MIDDLE], materials.tile, list.length), m = new THREE.Matrix4();
      list.forEach((b, i) => {
        m.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y + b.h / 2, b.z);
        mesh.setMatrixAt(i, m); mesh.setColorAt(i, b.color);
      });
      mesh.receiveShadow = true; mesh.name = name;
      mesh.computeBoundingSphere();
      built.add(mesh);
      const raised = laid && list.some((b) => b.y + b.h > 0.05);
      if (laid) { casts(mesh); mesh.castShadow = raised; built.chunks.push({ mesh, made, raised, level: MIDDLE }); return mesh; }
      // Walls keep their cut edges, which show from anywhere; plain blocks throw the same shadow.
      const caster = new THREE.InstancedMesh(made[FAR], materials.tile, list.length);
      caster.instanceMatrix = mesh.instanceMatrix; caster.boundingSphere = mesh.boundingSphere; caster.name = name; caster.castShadow = true; caster.layers.set(SHADOW_LAYER);
      built.add(caster);
      return [mesh, caster];
    });
  }
  // From far away floors are only their tops. They only throw a shadow when they lie higher than the land: in their joints it shows nothing.
  function sharpenBlocks() {
    let changed = false;
    for (const c of built.chunks) {
      const { center, radius } = c.mesh.boundingSphere, away = Math.max(1, center.distanceTo(camera.position) - radius), level = Math.min(MIDDLE, levelFor(pixels() / away, c.level, FolkShow.detail()));
      if (level === c.level) continue;
      c.level = level; c.mesh.geometry = c.made[level]; c.mesh.castShadow = level > FAR && c.raised;
      changed = true;
    }
    return changed;
  }

  // The colours of a tile's art, calmed towards their first, with a little light and dark per piece.
  function pieceColor(list, key, variety = 0.45) {
    const c = new THREE.Color(list[0]).lerp(new THREE.Color(list[hash(key) % list.length]), variety);
    return c.multiplyScalar(1 + (chance(key + 'v') - 0.5) * 0.16 * Math.min(1, variety / 0.45));
  }

  // ---- raised places ----

  // How high the floor is: a room's `rise`, plus the `top` of a flat piece people walk over, such as a rug, a key or a book.
  function topsOf() {
    const tops = new Map();
    for (const f of map.furniture) {
      const top = f.layer === 'floor' && +models.furniture[f.id]?.top;
      if (top) for (let j = 0; j < Math.ceil(f.h / T); j++) for (let i = 0; i < Math.ceil(f.w / T); i++) { const key = `${f.x + i},${f.y + j}`; tops.set(key, Math.max(top, tops.get(key) || 0)); }
    }
    return tops;
  }
  const riseAt = (x, y) => { const t = map.at(x, y), rise = (t?.room && map.rooms[t.room]?.rise) || 0; return t?.type === 'door' || t?.type === 'gate' ? rise / 2 : t?.type === 'wall' && t.edge ? 0 : rise; }; // a doorway is a step up
  const tileHeight = (x, y) => riseAt(x, y) + (built?.tops.get(`${x},${y}`) || 0);
  // The same in between: from one height to the next goes over part of a tile, so people climb and do not jump.
  const heightAt = (x, y) => { const o = 0.3; return !map ? 0 : (tileHeight(Math.floor(x - o), Math.floor(y - o)) + tileHeight(Math.floor(x + o), Math.floor(y - o)) + tileHeight(Math.floor(x - o), Math.floor(y + o)) + tileHeight(Math.floor(x + o), Math.floor(y + o))) / 4; };

  // Floors and paths split into planks or slabs, walls into courses of blocks, as `world3d.tiles` says per tile.
  function addTiles() {
    const floor = [], base = [], feet = [], open = [], upper = new Map();
    for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) {
      const t = map.tiles[y][x];
      if (t.type === 'outside') continue;
      if (isHull(t)) continue;
      if ((t.edge || typeof look.ground === 'string') && look.ground !== false && art.tileArt(t) === art.tileArt({ type: 'outside' })) continue; // the land goes on under it
      const up = riseAt(x, y);
      const id = art.tileArt(t), colors = art.tileColors(id, t.type, map.rooms[t.room]?.palette), split = look.tiles[id], grain = split?.[2] || 'stone';
      if (split && !(split[0] > 0 && split[1] > 0)) { // [0, 0, ...] is ground without joints
        const color = pieceColor(colors, `${x},${y}`, split[3] ?? 0);
        if (up || !hasHull(map.rooms[t.room])) base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, h: 0.19 + up, w: 1, d: 1, grain, color }); // with a hull around it nobody sees its sides
        open.push({ x, y, up, grain, color });
        continue;
      }
      if (split?.[3] === 'inlay' && t.type !== 'wall') { // a flat floor of coloured pieces, each as in the 2D tile
        const [nx, nz] = split;
        if (up || !hasHull(map.rooms[t.room])) base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, h: 0.19 + up, w: 1, d: 1, grain, color: new THREE.Color(colors[0]) });
        const pieces = Array.from({ length: nx }, (_, i) => Array.from({ length: nz }, (_, j) => art.tileColors(id, t.type, map.rooms[t.room]?.palette, [i, j, nx, nz])));
        open.push({ x, y, up: up - 0.01, grain, color: new THREE.Color(colors[0]) }); // behind the seams
        for (const { i, j, w, d } of sameTogether(pieces)) open.push({ x: x + i / nx, y: y + j / nz, w: w / nx, d: d / nz, up, grain, color: pieceColor(pieces[i][j], `${x},${y},${i},${j}`, 0.12) });
        continue;
      }
      if (t.type !== 'wall' || t.edge) {
        base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, w: 1.06, d: 1.06, h: 0.16 + up, color: new THREE.Color(colors[0]).multiplyScalar(0.3), grain }); // dark joints
        const [nx, nz] = split || [1, 1], gap = nx * nz > 1 ? 0.025 : 0.012;
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const key = `${x},${y},${i},${j}`;
          floor.push({ x: x + (i + 0.5) / nx, z: y + (j + 0.5) / nz, y: up - 0.2, h: 0.2 - chance(key + 'h') * 0.012, w: 1 / nx - gap, d: 1 / nz - gap, grain, color: pieceColor(colors, key, split?.[3]) });
        }
        continue;
      }
      const side = sideOf(map.rooms[t.room], x, y), [n, whole] = split || [2, 4], high = look.wall / whole;
      const courses = t.inner ? Math.max(1, Math.round(whole * 0.55)) : whole; // walls inside a room stay low, to look over
      feet.push({ x: x + 0.5, z: y + 0.5, y: -0.2, w: 0.99, d: 0.99, h: 0.5 + up, grain, color: pieceColor(colors, `${x},${y}`) });
      if (!upper.has(side.key)) upper.set(side.key, { ...side, blocks: [] });
      const along = t.inner ? map.at(x - 1, y)?.type === 'wall' || map.at(x + 1, y)?.type === 'wall' : side.x === 0; // the wall runs from left to right
      for (let c = 0; c < courses; c++) for (let i = 0; i < n; i++) {
        const shift = n > 1 && c % 2 ? 0.5 / n : 0, key = `${x},${y},${c},${i}`;
        const u = Math.min(1 - 0.5 / n, (i + 0.5) / n + shift * 0.5), deep = 0.94 + chance(key + 'd') * 0.08;
        upper.get(side.key).blocks.push({ x: x + (along ? u : 0.5), z: y + (along ? 0.5 : u), y: up + c * high, h: high - 0.02,
          w: along ? 1 / n - 0.015 : deep, d: along ? deep : 1 / n - 0.015, grain, color: pieceColor(colors, key) });
      }
    }
    addBlocks([...floor, ...base], 'floors', true); addBlocks(feet, 'walls', false); addOpenGround(open);
    for (const s of upper.values()) for (const mesh of addBlocks(s.blocks, 'walls', false)) built.sides.push({ x: s.x, z: s.z, mesh });
  }

  // Pieces of an inlaid tile that lie next to each other in the same colours, as one: { i, j, w, d } in pieces.
  function sameTogether(pieces) {
    const keys = pieces.map((row) => row.map(String)), list = [];
    for (let i = 0; i < keys.length; i++) for (let j = 0; j < keys[i].length; j++) {
      const key = keys[i][j];
      if (key === null) continue;
      let d = 1, w = 1;
      while (keys[i][j + d] === key) d++;
      while (keys[i + w]?.slice(j, j + d).every((k) => k === key)) w++;
      for (let a = i; a < i + w; a++) keys[a].fill(null, j, j + d);
      list.push({ i, j, w, d });
    }
    return list;
  }
  // Grass, sand and other ground that goes on from tile to tile, in one sheet.
  function addOpenGround(tiles) {
    if (!tiles.length) return;
    const places = [], normals = [], colors = [], grains = [], grainAt = [];
    for (const t of tiles) for (const [i, j] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
      const w = i * (t.w || 1), d = j * (t.d || 1);
      places.push(t.x + w, t.up || 0, t.y + d); normals.push(0, 1, 0); colors.push(t.color.r, t.color.g, t.color.b);
      grains.push(GRAINS[t.grain] ?? 0); if (t.grain === 'panel') grainAt.push((t.x + w) * 1.1, (t.y + d) * 0.5, 0); else grainAt.push((t.x + w) * 0.45, 0, (t.y + d) * 0.45);
    }
    const sheet = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', places, 3], ['normal', normals, 3], ['color', colors, 3], ['grain', grains, 1], ['grainAt', grainAt, 3]]) sheet.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    const mesh = new THREE.Mesh(sheet, materials.solid);
    mesh.receiveShadow = true; mesh.name = 'ground';
    built.add(mesh);
  }

  // Rooms with a drawn outline get smooth walls that follow it, slanted corners and all, and a hull below the floor.
  const hasHull = (room) => !!room?.plan && !(room.edge && typeof look.ground === 'string'); // an outdoor place on a table top or a raft lies on it
  const isHull = (t) => t.type === 'wall' && !t.inner && !t.edge && !!map.rooms[t.room]?.plan;
  function addHulls() {
    const { keel, slope, trim, under, inner, light: strip } = look.hull, facing = new Map(); // what faces the same way comes down together, in every room
    for (const room of Object.values(map.rooms)) {
      if (!hasHull(room) || (map.shore && room.edge?.ground === map.shore.tile)) continue; // that one lies on the land
      const tiles = [];
      for (let y = room.y0; y <= room.y1; y++) for (let x = room.x0; x <= room.x1; x++) if (map.at(x, y)?.room === room.id) tiles.push([x, y]);
      const kind = (x, y) => { const t = map.at(x, y); return t?.room !== room.id ? 'outside' : isHull(t) ? 'wall' : t.type === 'door' ? 'door' : 'floor'; };
      const id = room.wall, grain = look.tiles[id]?.[2] || 'stone', main = art.tileColors(id, 'wall', room.palette)[0];
      const paint = (key) => ({ color: new THREE.Color(key ? hexOf(key, room.palette) : main), grain });
      const parts = hullGeometry(tiles, kind, { low: Math.min(LOW_WALL, look.wall), high: look.wall, keel: +keel || 0, slope: +slope || 0, square: room.square },
        { side: paint(), trim: paint(trim), under: paint(under), inner: paint(inner), light: strip && paint(strip) });
      for (const { x, z, ...made } of parts) for (const [group, g] of Object.entries(made)) {
        const key = `${x},${z},${group}`;
        if (!facing.has(key)) facing.set(key, { x, z, group, list: [] });
        if (g) facing.get(key).list.push(room.rise ? g.translate(0, room.rise, 0) : g);
      }
    }
    for (const { x, z, group, list } of facing.values()) if (list.length) for (const mesh of meshesOf({ [group]: joinLoose(list) }, materials)) {
      mesh.name = 'walls'; built.add(mesh);
      if (x || z) built.sides.push({ x, z, mesh });
    }
  }

  // `world3d.door` names a model that stands on every door, its front to the outside.
  function addDoors() {
    if (!models.furniture[look.door]) return;
    const places = [];
    for (let y = 0; y < map.H; y++) for (let x = 0; x < map.W; x++) {
      if (map.tiles[y][x].type !== 'door' || map.rooms[map.tiles[y][x].room]?.edge) continue;
      const [dx, dy] = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([i, j]) => map.at(x + i, y + j)?.room !== map.tiles[y][x].room) || [0, 1];
      places.push(new THREE.Matrix4().makeRotationY(Math.atan2(dx, dy)).setPosition(x + 0.5, 0, y + 0.5));
    }
    if (places.length) addModel(look.door, places);
  }

  // Which way a wall tile looks out of its room; a corner looks two ways.
  function sideOf(room, x, y) {
    const sx = !room ? 0 : x === room.x0 ? -1 : x === room.x1 ? 1 : 0, sz = !room ? 0 : y === room.y0 ? -1 : y === room.y1 ? 1 : 0;
    return { x: sx, z: sz, key: `${sx},${sz}` };
  }

  // Walls between the camera and their room come down to their base, so every room stays open to look into.
  function openWalls() {
    const cx = Math.sin(view.angle), cz = Math.cos(view.angle);
    for (const s of built.sides) {
      const show = !(s.x * cx > 0.2 || s.z * cz > 0.2);
      if (s.mesh.visible !== show) { s.mesh.visible = show; pieces.touch(); }
    }
  }

  function addFurniture() {
    const palette = art.palette();
    const groups = new Map();
    for (const f of map.furniture) {
      const wall = f.layer === 'wall' && (models.furniture[f.id]?.falls === true || !reachesOut(f)), key = `${f.id}|${wall}`;
      if (!groups.has(key)) groups.set(key, { id: f.id, wall, at: [] });
      groups.get(key).at.push(f);
    }
    const lamps = [], pools = [];
    for (const { id, wall, at } of groups.values()) {
      const model = models.furniture[id];
      const middle = (f) => { const x = f.x + Math.ceil(f.w / T) / 2, z = f.y + Math.ceil(f.h / T) / 2; return new THREE.Vector3(x, f.layer === 'floor' ? riseAt(Math.floor(x), Math.floor(z)) : tileHeight(Math.floor(x), Math.floor(z)), z); };
      const place = (f) => new THREE.Matrix4().setPosition(middle(f));
      const own = new Map(model?.pool ? at.map((f) => [f, { pool: model.pool, at: middle(f) }]) : []);
      pools.push(...own.values());
      const meshes = model ? [addModel(id, at.map(place))] : at.map((f) => addPicture(f, middle(f))).filter(Boolean);
      if (model) at.forEach((f, i) => shaken.set(f, { kind: meshes[0], i, at: middle(f), on: false }));
      if (wall) for (const mesh of meshes) built.sides.push({ x: 0, z: -1, mesh });
      const others = model ? new Set([...FolkTally.rulesOf(theme).map((r) => r.turns[id]), ...FolkEffects.turns(theme).map(([from, to]) => from === id && to)].filter((to) => to !== id && models.furniture[to])) : [];
      const swaps = others.size ? at.map((f, i) => { const now = { kind: meshes[0], pool: own.get(f), light: model.light }; return { f, i, at: place(f), arts: new Map([[id, now]]), now }; }) : [];
      built.swaps.push(...swaps);
      for (const to of others) {
        const other = addModel(to, at.map(() => NOWHERE.clone()));
        if (wall) built.sides.push({ x: 0, z: -1, mesh: other });
        at.forEach((f, i) => {
          const pool = models.furniture[to].pool && { pool: models.furniture[to].pool, at: middle(f), off: true };
          if (pool) pools.push(pool);
          swaps[i].arts.set(to, { kind: other, pool, light: models.furniture[to].light });
        });
      }
      for (const f of model ? at : []) {
        if (model.light) lamps.push({ f, light: model.light, at: middle(f) });
        if (Number.isFinite(model.bed)) built.beds.set(`${f.x},${f.y}`, model.bed);
        if (Number.isFinite(model.seat)) for (let j = 0; j < Math.ceil(f.h / T); j++) for (let i = 0; i < Math.ceil(f.w / T); i++) built.seats.set(`${f.x + i},${f.y + j}`, model.seat); // people may sit anywhere in a big one
      }
    }
    const every = Math.max(1, lamps.length / MAX_LIGHTS);
    for (let i = 0; i < lamps.length; i += every) addLamp(lamps[Math.floor(i)], palette);
    for (let i = built.lamps.length; i < MAX_LIGHTS; i++) built.add(new THREE.PointLight('#000000', 0, 1, 1.6));
    if (pools.length) addPools(pools, palette);
  }

  // Soft patches of light on the floor, for the many small lamps that are not worth a real one. All of them are drawn in one go.
  function addPools(pools, palette) {
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), one = new THREE.Matrix4();
    const mesh = new THREE.InstancedMesh(flat, new THREE.MeshBasicMaterial({ map: softSpot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), pools.length);
    pools.forEach((p, i) => {
      const { pool, at, off } = p;
      const r = clamp(+pool.reach || 1.2, 0.1, 6), [x, y, z] = Array.isArray(pool.at) ? pool.at : [0, 0.04, 0];
      one.makeScale(r, 1, r).setPosition(at.x + x, at.y + y, at.z + z);
      p.show = (on) => { mesh.setMatrixAt(i, on ? place : NOWHERE); mesh.instanceMatrix.needsUpdate = true; };
      const place = one.clone();
      p.show(!off);
      mesh.setColorAt(i, new THREE.Color(hexOf(pool.color, palette)).multiplyScalar(clamp(pool.strength ?? 0.5, 0, 1)));
    });
    mesh.name = 'pools'; mesh.renderOrder = 1; mesh.frustumCulled = false; // some of them come and go
    built.add(mesh); built.pools = mesh;
  }

  // Fences, hedges and the like around outdoor places. They are low, so they stay when walls come down.
  // A piece that runs down without a model of its own is the one along, turned.
  const edgeModel = (e) => (e.down && !models.furniture[e.id] ? e.along : e.id);
  function addEdges() {
    const groups = new Map(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    for (const e of map.edges) {
      const move = e.half * 0.25, at = new THREE.Vector3(e.x + 0.5 + (e.down ? 0 : move), 0, e.y + 0.5 + (e.down ? move : 0));
      const turn = new THREE.Quaternion().setFromAxisAngle(up, e.down && edgeModel(e) === e.along ? -Math.PI / 2 : 0), size = !e.half ? one : e.down && edgeModel(e) !== e.along ? new THREE.Vector3(1, 1, 0.5) : new THREE.Vector3(0.5, 1, 1), id = edgeModel(e);
      if (models.furniture[id]) { if (!groups.has(id)) groups.set(id, []); groups.get(id).push(new THREE.Matrix4().compose(at, turn, size)); continue; }
      const mesh = addPicture({ id: e.id }, at);
      if (mesh) { mesh.quaternion.copy(turn); mesh.scale.copy(size); }
    }
    for (const [id, places] of groups) addModel(id, places);
  }

  // Engines and solar panels are on the outside of a room; they stay when the wall behind them comes down.
  function reachesOut(f) {
    for (let j = 0; j < Math.ceil(f.h / T); j++) for (let i = 0; i < Math.ceil(f.w / T); i++) if ((map.at(f.x + i, f.y + j)?.type || 'outside') === 'outside') return true;
    return false;
  }

  const addModel = (id, matrices, name = 'furniture') => pieces.add(id, matrices, `${name}/${id}`, models.furniture[id].shadow !== false);

  function addPicture(f, at) {
    const pic = art.picture(f.id);
    if (!pic) return null;
    const w = pic.width / T, h = pic.height / T;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: pixelTexture(pic), alphaTest: 0.5, side: THREE.DoubleSide }));
    if (f.layer === 'floor') { mesh.rotation.x = -Math.PI / 2; mesh.position.copy(at).setY(0.02); }
    else mesh.position.copy(at).setY(h / 2);
    mesh.receiveShadow = true; casts(mesh);
    built.add(mesh);
    return mesh;
  }

  function addLamp({ f, light, at }, palette) {
    const lamp = new THREE.PointLight(hexOf(light.color, palette), light.strength || 4, light.reach || 6, 1.6);
    lamp.position.copy(at).add(new THREE.Vector3().fromArray(light.at || [0, 1, 0]));
    built.add(lamp);
    built.lamps.push({ lamp, f, colour: lamp.color.clone(), strength: lamp.intensity, phase: f.x * 1.7 + f.y });
  }

  // `world.scatter` shows in 2D too, `world3d.scatter` only here.
  const scatterList = () => [theme.world?.scatter, theme.world3d?.scatter].flatMap((l) => (Array.isArray(l) ? l : [])).map((s) => ({ ...s, id: s?.id || s?.model }));

  const dropOf = () => clamp(+look.drop || 0, 0, 20); // how far the land lies below the floors
  // The land around the rooms, with what the theme scatters over it. With `ground: false` there is only the sky.
  function addLand() {
    const land = typeof look.ground === 'string' && models.furniture[look.ground]; // a model in the middle of the map: a table top, a raft
    if (land) addModel(look.ground, [new THREE.Matrix4().setPosition(map.W / 2, 0, map.H / 2)], 'land'); else if (look.ground !== false) addGround();
    if (map.shore) addShore(!land && look.ground !== false);
    const spots = new Map(), up = new THREE.Vector3(0, 1, 0);
    for (const { id, x, y, size, turn } of globalThis.FolkWorld.scatterOf(map, scatterList(), BEYOND, (i, j, out) => !land || (!out && !map.at(i, j).blocked))) {
      if (!spots.has(id)) spots.set(id, []);
      spots.get(id).push(new THREE.Matrix4().compose(new THREE.Vector3(x, land ? 0 : -0.06 - dropOf() + (map.shore?.height(map.shore.at(x, y)) || 0), y), new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(size, size, size)));
    }
    for (const [name, list] of spots) if (models.furniture[name]) addModel(name, list, 'scatter');
  }

  // The coast of `world.shore`: one sheet with the land and the water around it, fine near the coast and coarse further out. Land lies a little
  // lower than the floors and slopes down into the water. Without ground, for a world that floats, there is only the land.
  let shoreMaterial = null;
  function addShore(sea) {
    const { shore } = map, place = [], grain = [], grainAt = [], out = [], way = [], index = [], points = new Map(), M = Math.ceil(Math.min(shore.far, shore.reach + shore.lean + 4)), PER = shore.lean ? 3 : 2;
    const kind = GRAINS[look.tiles[shore.tile]?.[2]] ?? GRAINS.stone;
    const point = (x, z) => {
      const key = `${x},${z}`;
      if (!points.has(key)) { const s = shore.at(x, z); points.set(key, out.length); out.push(s); way.push(shore.path?.(x, z) ?? 99); place.push(x, s < 0 ? Math.max(-0.05, -0.015 - Math.max(0, 0.7 + s) * 0.05) : -0.05 + shore.height(s), z); grain.push(kind); grainAt.push(x * 0.45, 0, z * 0.45); }
      return points.get(key);
    };
    const quad = (x, z, size) => { const [a, b, c, d] = [point(x, z), point(x, z + size), point(x + size, z + size), point(x + size, z)]; index.push(a, b, c, a, c, d); };
    for (let y = -M; y < map.H + M; y++) for (let x = -M; x < map.W + M; x++) {
      const t = map.at(x, y), s = shore.at(x + 0.5, y + 0.5);
      if (t?.type === 'floor' || s > (sea ? shore.reach + shore.lean + 0.8 : 0.8 + shore.lean)) continue; // under a floor, or out at sea
      const n = Math.abs(s) < 1.2 + shore.lean ? PER : Math.abs(shore.path?.(x + 0.5, y + 0.5) ?? 9) < 0.8 ? 2 : 1;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) quad(x + i / n, y + j / n, 1 / n);
    }
    if (!index.length) return;
    const sheet = new THREE.BufferGeometry().setIndex(index);
    for (const [name, list, n] of [['position', place, 3], ['normal', place.map((_, i) => +(i % 3 === 1)), 3], ['grain', grain, 1], ['grainAt', grainAt, 3], ['sea', out, 1], ['path', way, 1]]) sheet.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    if (shore.lean) sheet.computeVertexNormals(); // so the light falls on the cliffs
    shoreMaterial ||= createShoreMaterial();
    shoreMaterial.paint(shore, art.tileColors(shore.tile, 'floor')[0], art.tileColors(art.tileArt({ type: 'outside' }), 'outside')[0], sea && (shore.water.length > 0 || !!shore.foam), shore.paths && art.tileColors(shore.paths.tile, 'floor')[0]);
    const mesh = new THREE.Mesh(sheet, shoreMaterial);
    mesh.receiveShadow = true; mesh.name = 'shore';
    built.add(mesh);
  }

  // Large things around the map, such as the wall behind a table: `world3d.around`. One with a `side` goes away when the camera looks from there.
  const aroundList = () => (Array.isArray(theme.world3d?.around) ? theme.world3d.around : []).filter((a) => models.furniture[a?.model] && Array.isArray(a.at));
  function addAround() {
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const { model, at, side, turn } of aroundList()) {
      const mesh = addModel(model, [new THREE.Matrix4().compose(new THREE.Vector3(+at[0] || 0, +at[2] || 0, +at[1] || 0), new THREE.Quaternion().setFromAxisAngle(up, (+turn || 0) * Math.PI / 180), one)], 'around');
      const [x, z] = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[side] || [0, 0];
      if (x || z) built.sides.push({ x, z, mesh });
    }
  }

  function addGround() {
    const id = art.tileArt({ type: 'outside' }), colors = art.tileColors(id, 'outside');
    const plane = new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), base = new THREE.Color(colors[0]);
    plane.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => base.toArray()), 3));
    plane.setAttribute('grain', new THREE.Float32BufferAttribute([0, 1, 2, 3].map(() => GRAINS[look.tiles[id]?.[2]] ?? GRAINS.leaf), 1));
    plane.setAttribute('grainAt', new THREE.Float32BufferAttribute([...plane.attributes.position.array].map((v) => v * 0.45), 3));
    const ground = new THREE.Mesh(plane, materials.solid);
    ground.position.set(map.W / 2, (map.shore ? -0.25 - map.shore.drop : -0.06) - dropOf(), map.H / 2); // well below a coast, or the two flicker from far away
    ground.receiveShadow = true; ground.name = 'ground';
    ground.userData.home = ground.position.clone(); built.ground = ground;
    built.add(ground);
  }

  // ---- camera ----

  function aim() {
    const flat = Math.sin(view.tilt) * view.dist;
    camera.position.set(view.target.x + Math.sin(view.angle) * flat, Math.cos(view.tilt) * view.dist, view.target.z + Math.cos(view.angle) * flat);
    const lift = clamp((scale() - 4) / 10, 0, 1) * 0.5 + clamp(scale() - 1, 0, 1) * (view.up || 0); // from close by, look at folk instead of at their feet
    camera.position.y += lift;
    camera.lookAt(view.target.x, lift, view.target.z);
    camera.updateMatrixWorld();
    scene.fog.near = view.dist * 1.4; scene.fog.far = view.dist * 3 + 60;
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight, ratio = Math.min(2, devicePixelRatio || 1) * FolkShow.sharpness();
    if (!w || !h || (w === width && h === height && ratio === renderer.getPixelRatio())) return;
    width = w; height = h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // Moves back just far enough for the whole map to be in view from the current angle.
  function fit(m) {
    resize();
    view.dist = fitDistance(m);
    view.target.set(m.W / 2, 0, m.H / 2);
    aim();
  }
  function fitDistance(m) {
    const { dist } = view, target = view.target.clone();
    view.target.set(m.W / 2, 0, m.H / 2);
    const corners = [[0, 0], [m.W, 0], [0, m.H], [m.W, m.H]].flatMap(([x, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 1.5, z)]);
    const seen = () => { aim(); return corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.96 && p.z < 1; }); };
    let lo = 4, hi = 400;
    for (let i = 0; i < 24; i++) { view.dist = (lo + hi) / 2; if (seen()) hi = view.dist; else lo = view.dist; }
    view.dist = dist; view.target.copy(target); aim();
    return hi;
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
  // The same in pixels that are really drawn: of a tile at one tile from the camera, and of one where the camera looks.
  const pixels = () => perUnit() * view.dist * renderer.getPixelRatio();
  const tilePixels = () => pixels() / view.dist;
  function zoomTo(z, sx, sy) {
    if (!map) return;
    const from = groundAt(sx, sy);
    view.dist = clamp(height / (2 * Math.tan(rad(FOV) / 2) * T * z), NEAREST, fitDistance(map) * ZOOM_OUT);
    keepGround(from, sx, sy);
  }
  function slide(x0, y0, x1, y1) { keepGround(groundAt(x0, y0), x1, y1); }
  // Walks the camera over the ground, as seen from where it looks: right and ahead are -1, 0 or 1.
  function walk(right, ahead, dt) {
    const far = (view.dist * 0.6 * dt) / Math.max(1, Math.hypot(right, ahead)), s = Math.sin(view.angle), c = Math.cos(view.angle);
    view.target.x = clamp(view.target.x + (right * c - ahead * s) * far, -5, map.W + 5);
    view.target.z = clamp(view.target.z + (-right * s - ahead * c) * far, -5, map.H + 5);
    aim();
  }
  // Moves what the camera looks at a part of the way to a place, in art pixels: for following a person.
  function lookTo(x, y, part) {
    view.target.x += (x / T - view.target.x) * part; view.target.z += (y / T - FEET - view.target.z) * part;
    view.up = (view.up || 0) + (heightAt(x / T, y / T - FEET) - (view.up || 0)) * part; // someone on a high floor stays in the picture
    aim();
  }
  function turn(dx, dy) {
    view.angle = (view.angle - dx * 0.006) % (Math.PI * 2);
    view.tilt = clamp(view.tilt - dy * 0.005, TILT.min, TILT.max);
    aim();
  }
  // Turns around the ground under a place on the screen, by an angle: for two fingers that twist.
  function twist(by, sx, sy) { const from = groundAt(sx, sy); view.angle = (view.angle + by) % (Math.PI * 2); aim(); keepGround(from, sx, sy); }
  const toWorld = (x, y, up) => new THREE.Vector3(x / T, up / T + heightAt(x / T, y / T - FEET), y / T - FEET);
  function project(x, y, up) {
    const p = toWorld(x, y, up).project(camera);
    const behind = p.z > 1, side = behind ? -1 : 1; // behind the camera everything is mirrored
    return [((p.x * side + 1) / 2) * width, ((1 - p.y * side) / 2) * height, behind];
  }

  // ---- folk ----

  // A standing person turns to the furniture next to it: first the side its spot faces, then behind, then in front.
  function restHeading(w) {
    if (!w.spot) return 0;
    const [x, y] = w.spot, side = w.face === 'left' ? -1 : 1;
    const busy = (dx, dy) => map.at(x + dx, y + dy)?.blocked && !built.seats.has(`${x + dx},${y + dy}`);
    for (const [dx, dy] of [[side, 0], [0, -1], [0, 1], [-side, 0]]) if (busy(dx, dy)) return Math.atan2(dx, dy);
    return side * 0.7;
  }

  const inView = new THREE.Frustum(), around = new THREE.Sphere();
  function placeFigure(f, now, dt) {
    let g = figures.get(f.id);
    if (!g) { g = look.figures === 'sprites' ? new Cutout() : dressing.get(f.id) || new Figure(looks.people); dressing.delete(f.id); figures.set(f.id, g); scene.add(g.root); g.heading = restHeading(f.w); }
    const w = f.w, [jx, jy] = f.walking || !w.jitter ? [0, 0] : w.jitter;
    const at = toWorld(w.x + jx + (f.hop?.x || 0) * T, w.y + jy + (f.hop?.y || 0) * T, 0);
    const next = f.walking && w.path[0];
    const goal = next ? Math.atan2(next[0] + 0.5 - at.x, next[1] + 0.5 - at.z) : f.walking ? g.heading : f.state === 'alert' ? view.angle : f.toward ? Math.atan2(f.toward[0], f.toward[1]) : f.state === 'lie' ? 0 : restHeading(w);
    const off = Math.atan2(Math.sin(goal - g.heading), Math.cos(goal - g.heading));
    g.heading += off * (1 - Math.exp(-dt * 10));
    w.turn = g.heading;
    g.root.position.copy(at);
    if (!f.walking) g.root.position.y += built.beds.get((w.spot || []).join(',')) || 0; // on top of its bed
    g.root.position.y += (f.lift || 0) + (f.hop?.up || 0);
    if (g instanceof Figure) {
      g.body.rotation.y = g.heading;
      g.jet.visible = !!f.trail; g.jet.rotation.y = g.heading;
      if (f.trail) { g.jet.material.color.set(f.trail); g.jet.scale.setScalar(0.85 + 0.15 * Math.sin(now / 40)); }
    }
    const grown = (f.grown ?? 1) * (0.3 + 0.7 * f.alpha) * (f.alpha > 0.01 ? 1 : 0);
    g.root.scale.setScalar(Math.max(0.001, f.size * grown));
    g.disc.visible = f.state !== 'lie' && !!(f.glow || f.lit || g instanceof Cutout);
    g.disc.material.color.set(f.lit ? '#ffffff' : f.glow || '#000000');
    g.disc.material.opacity = f.lit ? 0.8 : f.glow ? 0.7 : 0.25;
    if (g instanceof Cutout) g.dress(f.look, f.prop);
    else {
      around.center.copy(at).setY(0.6); around.radius = 2;
      const fits = levelFor((pixels() / Math.max(0.1, at.distanceTo(camera.position))) * f.size, g.level, FolkShow.detail());
      const level = inView.intersectsSphere(around) ? fits : Math.min(fits, MIDDLE); // out of view only its shadow shows
      // Building a person takes a moment: with the world on screen, change at most one per frame.
      if (g.wears(f.look, f.prop, level) || !g.key || state !== 'ready' || !dressed++) g.dress(f.look, f.prop, level);
    }
    g.move(f, (now / 1000) * (f.haste || 1) + (hash(f.id) % 100), dt, built.seats.get((w.spot || []).join(',')), view.angle);
  }

  // ---------- the close-up of one person ----------

  // It has its own figure, light and backdrop, so walls, other people and the night are never in the way. It is drawn in a corner
  // of the same picture just before the world is, and copied from there.
  const CLOSE_UP_MS = 1000 / 30;
  const studio = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(24, 1, 0.1, 20), figure: null, id: null, canvas: null, asked: 0, drawn: 0, height: 0.75, ready: false };
  studio.scene.background = new THREE.Color();
  const key = new THREE.DirectionalLight('#fff4e2', 2.4), fill = new THREE.HemisphereLight('#ffffff', '#6a6472', 1.5);
  key.position.set(1.5, 2.5, 3);
  studio.scene.add(key, fill);

  // Asked for every frame it is wanted; true once `canvas` shows this person.
  function closeUp(id, canvas) {
    if (look.figures === 'sprites') return false;
    if (studio.id !== id) { studio.id = id; studio.ready = false; studio.drawn = 0; }
    studio.canvas = canvas; studio.asked = performance.now();
    return studio.ready;
  }
  function drawCloseUp(list, now) {
    const f = studio.canvas && performance.now() - studio.asked < 500 && list.find((x) => x.id === studio.id);
    if (!f || now - studio.drawn < CLOSE_UP_MS) return;
    const first = !studio.drawn, dt = first ? 1 : Math.min(0.1, (now - studio.drawn) / 1000), new3d = !studio.figure;
    studio.drawn = now;
    const g = studio.figure ||= new Figure(looks.studio);
    if (new3d) { g.disc.visible = false; studio.scene.add(g.root); }
    g.dress(f.look, f.prop, CLOSE);
    const state = f.state === 'lie' ? 'sleep' : f.state; // lying down there would be only feet to see
    g.move({ ...f, state, size: 1, float: false }, (now / 1000) * (f.haste || 1) + (hash(f.id) % 100), dt);
    g.body.rotation.y = 0.4;
    g.root.updateMatrixWorld(true);
    const head = g.joints.head?.getWorldPosition(new THREE.Vector3()).y ?? 0.65;
    studio.height += (head - studio.height) * (first ? 1 : 1 - Math.exp(-dt * 5));
    studio.camera.position.set(0, studio.height + 0.22, 1.9); studio.camera.lookAt(0, studio.height + 0.13, 0);
    studio.scene.environment = reflections?.texture || null; studio.scene.environmentIntensity = 0.45;
    studio.scene.background.set([theme.ui?.closeUp, theme.colors?.station].find((c) => /^#[0-9a-f]{6}$/i.test(c || '')) || '#3a3f4a');
    const ratio = renderer.getPixelRatio(), size = Math.floor(Math.min(studio.canvas.width, canvas.width, canvas.height)), css = size / ratio;
    renderer.setScissorTest(true); renderer.setViewport(0, 0, css, css); renderer.setScissor(0, 0, css, css);
    renderer.render(studio.scene, studio.camera);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, width, height);
    const c = studio.canvas.getContext('2d');
    c.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, studio.canvas.width, studio.canvas.height);
    studio.ready = true;
  }

  // ---- getting the shaders ready ----

  // Everything that needs a shader, once for each way of drawing: what is in the world now, and what only shows up later. Without
  // the later ones, the picture would stop for a moment at the first spark, the first rain or the first person with a glass.
  function shadersToMake(world) {
    const later = new THREE.Group(), shape = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) shape.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(3), 3)); // without them it would be another shader
    for (const k of GROUPS) later.add(new THREE.SkinnedMesh(shape, looks.people[k]), new THREE.Mesh(shape, looks.loose[k]), new THREE.InstancedMesh(shape, looks.pieces[k], 1));
    later.add(makeRing(), makeBeam(), makeFalling(true, 1));
    dotMesh('dot');
    const found = new Map();
    for (const from of [world, later]) from.traverse((o) => {
      if (!o.isMesh && !o.isPoints) return;
      const m = o.material, own = m.type === 'MeshStandardMaterial' ? m.uuid : `${m.type}${m.transparent}${m.side}${m.vertexColors}${!!m.map}${m.fog}`; // small ones that are alike share theirs
      const key = `${own}|${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}`;
      if (!found.has(key)) found.set(key, o);
    });
    return [...found.values()];
  }
  let making = null, makingFor = null, makingSince = 0;
  const asked = new WeakSet();
  // A few milliseconds of it per frame. Returns true when all of them are ready: Three's own compileAsync only looks at the last one
  // of each material, and the first frame then waits for the others.
  function makeShaders(world = scene) {
    if (!making || makingFor !== world) { makingFor = world; making = shadersToMake(world); makingSince = performance.now(); }
    const until = performance.now() + 6;
    while (making.length && performance.now() < until) renderer.compile(making.shift(), camera, scene);
    if (making.length || (!renderer.info.programs.every((p) => p.isReady()) && performance.now() - makingSince < SHADER_WAIT_MS)) return false;
    for (const p of renderer.info.programs) { // what goes into each; asking later, between frames, can take long
      if (asked.has(p)) continue;
      if (performance.now() > until) return false;
      p.getUniforms(); p.getAttributes(); asked.add(p);
    }
    making = null;
    return true;
  }

  const placePieces = () => pieces.update({ camera, pixels: pixels(), inSun, toSun: light.from, sunKey: aimed.key, detail: FolkShow.detail(), shadows: FolkShow.shadowSize() > 0, making: !wanted });

  function draw(list, now, dt, fx, looks) {
    if (!map) return;
    resize();
    if (built && builtModels !== modelsVersion && !wanted) build(map, theme);
    // The first time, everything must be there before anything shows; later changes swap in when they are done.
    if (wanted && modelsVersion && art.settled() && performance.now() - wanted > BUILD_WAIT_MS) { if (state === 'waiting') state = 'building'; if (prepare()) rebuild(); }
    if (!built) return;
    const here = new Set(list.map((f) => f.id));
    for (const [id, g] of figures) if (!here.has(id)) { scene.remove(g.root); g.dispose(); figures.delete(id); }
    dressed = 0;
    inView.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const f of list) placeFigure(f, now, dt);
    if (state === 'building') { state = 'compiling'; aim(); openWalls(); setDaylight(now, dt); aimSun(); placePieces(); return; }
    if (state === 'compiling') { if (makeShaders()) state = 'compiled'; return; }
    aim();
    openWalls();
    setDaylight(now, dt);
    setWeather(now);
    if (looks) swap(looks);
    if (fx) setEffects(fx);
    aimSun();
    const shadows = FolkShow.shadowSize() > 0;
    if (sun.castShadow !== shadows) { sun.castShadow = shadows; shadowKey = ''; }
    const changed = [sharpenBlocks(), placePieces(), dressed > 0].some(Boolean);
    if (shadows) renewShadows(changed, list.length > 0 || fx?.pieces.length > 0, performance.now());
    drawCloseUp(list, now);
    renderer.render(scene, camera);
    state = 'ready';
  }

  const progress = () => ({ waiting: 0.1, building: 0.2 + 0.6 * (queued ? 1 - (queue?.length || 0) / queued : 0), compiling: 0.9, compiled: 0.95, ready: 1 })[state];

  function destroy() {
    for (const g of figures.values()) g.dispose();
    for (const g of dressing.values()) g.dispose();
    studio.figure?.dispose();
    discard();
    plain.dispose(); corner?.dispose();
    for (const m of Object.values(looks).flatMap((set) => Object.values(set))) m.dispose();
    stars.geometry.dispose(); stars.material.dispose();
    clouds.geometry.dispose(); clouds.material.map.dispose(); clouds.material.dispose();
    clearShown();
    for (const o of [...rings.flatMap((g) => g.children), ...beams]) { o.geometry.dispose(); o.material.dispose(); }
    for (const mesh of [...falling.values(), ...dotMeshes.values()]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
    sun.shadow.map?.dispose();
    renderer.dispose(); renderer.forceContextLoss();
    canvas.remove();
  }

  // tall: how high a person's head is compared with its flat picture. wall: wall height in tiles, for the room signs.
  return { canvas, build, draw, ahead, show, closeUp, fit, zoomTo, slide, walk, turn, twist, look: lookTo, progress, gl: renderer.getContext(), memory: () => ({ ...renderer.info.memory, programs: renderer.info.programs?.length || 0 }), ready: () => state === 'ready', upToDate: () => state === 'ready' && !wanted, camera, heightAt, inside: { scene, sun, renderer, view, studio }, scale, project, destroy, cost: () => ({ ...renderer.info.render }), tall: 1.4, get wall() { return look.wall + 0.3; } };
}

globalThis.FolkWorld3D = { create };
