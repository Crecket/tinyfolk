// The 3D shapes from models/, the measures that all of 3D shares, and small helpers to turn colours and shapes into meshes.
import * as THREE from '../vendor/three/three.module.js';
import { GROUPS } from '../shapes3d.js';
import { SHADOW_LAYER } from '../pieces3d.js';

const T = 16; // art pixels in a tile; one tile is one unit here
const FEET = 5 / T; // feet() in world/paths.js puts a person this far below the middle of its tile
const DEFAULTS = {
  sky: '#a9c4d4', wall: 1.7, figures: 'models', tiles: {}, grain: {}, scatter: [],
  sun: { color: '#fff0d8', strength: 2.4, from: [-0.6, 1, 0.5] },
  ambient: { sky: '#dfe8ff', ground: '#6a6256', strength: 1.3 },
  ground: true, door: '',
  hull: { keel: 0.2, slope: 0 },
  stars: { amount: 700, size: 1.6, colors: ['#dfe8ff'], vary: 0, always: false, below: false },
};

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

export { T, models, hash, chance, hexOf, meshesOf, casts, modelsVersion, painter, DEFAULTS, spread, FEET };
