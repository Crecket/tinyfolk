// Draws a theme's world in 3D: rooms, furniture and jointed little figures, with a camera that turns all the way round.
// client/world.js decides who stands where and draws names, bubbles and cards on top; this only paints what it is told.
// Shapes are data: models/furniture.json and models/characters.json, by the same ids as the sprites. Colours, light and
// ground come from the theme's `world3d`. A piece without a model shows its flat picture, standing up.
// The files in client/world3d/ do the work. Each gets `stage`: what they share, such as the scene, the camera, the theme and the map.
import * as THREE from './vendor/three/three.module.js';
import { join, MIDDLE } from './shapes3d.js';
import { createShapes, createPieces, levelFor, SHADOW_LAYER } from './pieces3d.js';
import { createMaterials } from './materials3d.js';
import { FOV, TILT, createCamera } from './world3d/camera.js';
import { DEFAULTS, models, modelsVersion, painter } from './world3d/models.js';
import { Cutout } from './world3d/figures.js';
import { createStars, createClouds, createSky } from './world3d/sky.js';
import { createEffects } from './world3d/effects.js';
import { createShadows } from './world3d/shadows.js';
import { createRooms } from './world3d/rooms.js';
import { createLand } from './world3d/land.js';
import { createPeople } from './world3d/people.js';
import { createCloseUp } from './world3d/close-up.js';
import { createShaders } from './world3d/shaders.js';
import { createAhead } from './world3d/ahead.js';

const MOST_SPLIT = 10; // pieces a floor tile is split into, each way: a theme may come from a stranger
const BUILD_WAIT_MS = 120; // art arrives file by file; wait for a pause before building again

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
  const view = { target: new THREE.Vector3(), dist: 60, angle: 0, tilt: TILT.start };
  const tint = new THREE.Color(); // to mix colours with
  const stars = createStars(), clouds = createClouds();
  stars.name = 'stars'; scene.add(stars, clouds);
  const figures = new Map(); // id -> the Figure or Cutout of everyone in the world

  const stage = {
    container, art, renderer, canvas, scene, camera, sun, ambient, looks, materials, view, tint, stars, clouds, figures,
    state: 'waiting', // waiting, building, compiling, compiled, ready
    width: 1, height: 1,
    dressed: 0, // how many people got other shapes in this frame
    dressing: new Map(), // people who are dressed for the next world already
    shadowKey: '', // what the shadows were last drawn for
    // What belongs to one world. ahead.js puts those of the next world in their place for a moment, to work on it.
    map: null, theme: {}, look: DEFAULTS, built: null,
    shapes: null, oldShapes: null, pieces: null, // the furniture's joined shapes, kept while the theme's palette and the models stay the same
    keptFor: '', queue: null, queued: 0, wanted: 0, builtModels: -1,
    shaken: new Map(), // furniture -> which piece it is, so an effect can shake one
    reflections: null, skyKey: '', shoreMaterial: null,
  };
  const looking = stage.looking = createCamera(stage);
  const sky = stage.sky = createSky(stage);
  const effects = stage.effects = createEffects(stage);
  const shade = stage.shade = createShadows(stage);
  const rooms = stage.rooms = createRooms(stage);
  const land = stage.land = createLand(stage);
  const folk = stage.folk = createPeople(stage);
  const closeup = stage.closeup = createCloseUp(stage);
  const shaders = stage.shaders = createShaders(stage);
  const ahead = stage.ahead = createAhead(stage);
  Object.assign(stage, { prepare, readLook, raise, enter, drop, placePieces });

  // ---- building the world ----

  function build(newMap, newTheme) { stage.map = newMap; stage.theme = newTheme; stage.wanted = performance.now(); stage.queue = null; }

  // Joins the furniture's shapes for `ms` milliseconds, so the page stays smooth. Returns true when all are done.
  // Only the detail that fits the view now; the rest is made when somebody comes closer.
  function prepare(ms = 10) {
    const palette = art.palette(), grain = stage.theme.world3d?.grain || {};
    const now = JSON.stringify([palette, grain, modelsVersion]);
    if (now !== stage.keptFor) {
      stage.keptFor = now; stage.queue = null;
      if (stage.oldShapes) stage.shapes?.dispose(); else stage.oldShapes = stage.shapes; // the world on the screen still draws the old ones
      const paint = painter({ ...palette }, grain);
      stage.shapes = createShapes((id, level) => join(models.furniture[id].shapes, paint, { detail: level, flip: models.furniture[id].flip === true }), (id) => models.furniture[id].shapes?.some?.((s) => s?.rough));
    }
    if (!stage.queue) {
      const scattered = land.scatterList().map((s) => s.id), level = levelFor(looking.pixels() / view.dist, -1, FolkShow.detail());
      const wanted = new Map([...stage.map.furniture.map((f) => f.id), ...stage.map.edges.map(rooms.edgeModel), ...scattered, stage.theme.world3d?.door, stage.theme.world3d?.ground, ...land.aroundList().map((a) => a.model)].map((id) => [id, level]));
      stage.queue = [...wanted, ...[...FolkEffects.pieces(stage.theme), ...FolkPets.pieces(stage.theme), ...FolkTraffic.pieces(stage.theme), ...FolkTally.pieces(stage.theme)].map((id) => [id, MIDDLE])].filter(([id, l]) => models.furniture[id] && !stage.shapes.has(id, l));
      stage.queued = stage.queue.length;
    }
    const until = performance.now() + ms;
    while (stage.queue.length && performance.now() < until) stage.shapes.make(...stage.queue.shift());
    return !stage.queue.length;
  }

  function readLook() {
    const w3 = stage.theme.world3d && typeof stage.theme.world3d === 'object' ? stage.theme.world3d : {};
    stage.look = { ...DEFAULTS, ...w3, sun: { ...DEFAULTS.sun, ...w3.sun }, ambient: { ...DEFAULTS.ambient, ...w3.ambient }, hull: { ...DEFAULTS.hull, ...w3.hull }, stars: { ...DEFAULTS.stars, ...w3.stars } };
    const pieces = (n) => (Number.isFinite(n) ? Math.min(MOST_SPLIT, Math.max(0, Math.round(n))) : 0);
    stage.look.tiles = Object.fromEntries(Object.entries(stage.look.tiles || {}).filter(([, t]) => Array.isArray(t)).map(([id, [across, down, ...rest]]) => [id, [pieces(across), pieces(down), ...rest]]));
    const asked = new URLSearchParams(location.search).get('figures'); // ?figures=sprites compares the pixel folk
    if (asked) stage.look.figures = asked;
  }

  // Everything that stands still, in a group that is not in the scene yet. A yield after each part.
  function* raise() {
    stage.built = new THREE.Group();
    stage.pieces = createPieces(stage.built, stage.shapes, looks.pieces);
    stage.built.sides = []; stage.built.swaps = []; stage.built.chunks = []; stage.built.lamps = []; stage.built.pools = null; stage.built.seats = new Map(); stage.built.beds = new Map(); stage.built.tops = rooms.topsOf();
    for (const add of [rooms.addTiles, rooms.addHulls, rooms.addDoors, rooms.addFurniture, rooms.addEdges, land.addLand, land.addAround]) { add(); yield; }
  }

  function rebuild() {
    stage.wanted = 0; stage.builtModels = modelsVersion;
    readLook();
    if (stage.built) drop(stage.built);
    if (stage.oldShapes !== stage.shapes) stage.oldShapes?.dispose();
    stage.oldShapes = null;
    effects.clearShown(); stage.shaken.clear();
    for (const step = raise(); !step.next().done;);
    enter();
    for (const [id, f] of figures) if ((f instanceof Cutout) !== (stage.look.figures === 'sprites')) { scene.remove(f.root); f.dispose(); figures.delete(id); }
  }
  function enter() { scene.add(stage.built); sky.setLight(); sky.setStars(); sky.setClouds(); }

  function drop(group) {
    scene.remove(group);
    stage.pieces.dispose();
    for (const c of group.chunks) for (const g of c.made) g.dispose();
    group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } });
  }

  function placePieces() {
    return stage.pieces.update({ camera, pixels: looking.pixels(), inSun: shade.inSun, toSun: sky.light.from, sunKey: shade.aimed.key, detail: FolkShow.detail(), shadows: FolkShow.shadowSize() > 0, making: !stage.wanted });
  }

  // After sleep, or a restart of the driver, the browser gives the graphics card back empty. Three.js sends the shapes again; what was
  // drawn on the card itself, the reflections and the shadows, is made again here.
  canvas.addEventListener('webglcontextrestored', () => {
    stage.skyKey = stage.shadowKey = '';
    sun.shadow.map?.dispose(); sun.shadow.map = null;
    if (stage.built) sky.setLight();
  });

  // ---- every frame ----

  function draw(list, now, dt, fx, looks) {
    if (!stage.map) return;
    looking.resize();
    if (stage.built && stage.builtModels !== modelsVersion && !stage.wanted) build(stage.map, stage.theme);
    // The first time, everything must be there before anything shows; later changes swap in when they are done.
    if (stage.wanted && modelsVersion && art.settled() && performance.now() - stage.wanted > BUILD_WAIT_MS) { if (stage.state === 'waiting') stage.state = 'building'; if (prepare()) rebuild(); }
    if (!stage.built) return;
    const here = new Set(list.map((f) => f.id));
    for (const [id, g] of figures) if (!here.has(id)) { scene.remove(g.root); g.dispose(); figures.delete(id); }
    stage.dressed = 0;
    folk.lookAround();
    for (const f of list) folk.placeFigure(f, now, dt);
    if (stage.state === 'building') { stage.state = 'compiling'; looking.aim(); rooms.openWalls(); sky.setDaylight(now, dt); shade.aimSun(); placePieces(); return; }
    if (stage.state === 'compiling') { if (shaders.makeShaders()) stage.state = 'compiled'; return; }
    looking.aim();
    rooms.openWalls();
    sky.setDaylight(now, dt);
    sky.setWeather(now);
    if (looks) effects.swap(looks);
    if (fx) effects.setEffects(fx);
    shade.aimSun();
    const shadows = FolkShow.shadowSize() > 0;
    if (sun.castShadow !== shadows) { sun.castShadow = shadows; stage.shadowKey = ''; }
    const changed = [rooms.sharpenBlocks(), placePieces(), stage.dressed > 0].some(Boolean);
    if (shadows) shade.renewShadows(changed, list.length > 0 || fx?.pieces.length > 0, performance.now());
    closeup.drawCloseUp(list, now);
    renderer.render(scene, camera);
    stage.state = 'ready';
  }

  const progress = () => ({ waiting: 0.1, building: 0.2 + 0.6 * (stage.queued ? 1 - (stage.queue?.length || 0) / stage.queued : 0), compiling: 0.9, compiled: 0.95, ready: 1 })[stage.state];

  function destroy() {
    for (const g of figures.values()) g.dispose();
    for (const g of stage.dressing.values()) g.dispose();
    closeup.releaseStudio();
    ahead.discard();
    shaders.releaseCorner();
    for (const m of Object.values(looks).flatMap((set) => Object.values(set))) m.dispose();
    stars.geometry.dispose(); stars.material.dispose();
    clouds.geometry.dispose(); clouds.material.map.dispose(); clouds.material.dispose();
    effects.releaseEffects();
    sun.shadow.map?.dispose();
    renderer.dispose(); renderer.forceContextLoss();
    canvas.remove();
  }

  // tall: how high a person's head is compared with its flat picture. wall: wall height in tiles, for the room signs.
  return { canvas, build, draw, ahead: ahead.ahead, show: ahead.show, closeUp: closeup.closeUp, fit: looking.fit, zoomTo: looking.zoomTo, slide: looking.slide, walk: looking.walk, turn: looking.turn, twist: looking.twist, look: looking.lookTo, progress, gl: renderer.getContext(), memory: () => ({ ...renderer.info.memory, programs: renderer.info.programs?.length || 0 }), ready: () => stage.state === 'ready', upToDate: () => stage.state === 'ready' && !stage.wanted, camera, heightAt: rooms.heightAt, inside: { scene, sun, renderer, view, studio: closeup.studio }, scale: looking.scale, project: looking.project, destroy, cost: () => ({ ...renderer.info.render }), tall: 1.4, get wall() { return stage.look.wall + 0.3; } };
}

globalThis.FolkWorld3D = { create };
