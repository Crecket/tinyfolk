// Builds what stands still in the rooms: floors, walls, hulls, doors, furniture, lamps and fences.
import * as THREE from '../vendor/three/three.module.js';
import { clamp, joinLoose, blockGeometry, hullGeometry, GRAINS, FAR, MIDDLE } from '../shapes3d.js';
import { levelFor, SHADOW_LAYER } from '../pieces3d.js';
import { T, models, hash, chance, hexOf, meshesOf, casts } from './models.js';
import { pixelTexture } from './figures.js';

const MAX_LIGHTS = 10; // every lamp makes every pixel dearer. There are always this many, some of them dark: another number needs other shaders
const CHUNK = 12; // floors and walls are drawn in squares of this many tiles, to leave out those out of view
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -50, 0); // of a piece that another one stands in for
const LOW_WALL = 0.3; // what stays of a wall that comes down for the camera

function softSpot() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  c.width = c.height = 64;
  for (const [at, how] of [[0, 1], [0.25, 0.72], [0.5, 0.34], [0.75, 0.09], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${how})`);
  g.fillStyle = fade; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createRooms(stage) {
  const { art, camera, materials, view } = stage;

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
      stage.built.add(mesh);
      const raised = laid && list.some((b) => b.y + b.h > 0.05);
      if (laid) { casts(mesh); mesh.castShadow = raised; stage.built.chunks.push({ mesh, made, raised, level: MIDDLE }); return mesh; }
      // Walls keep their cut edges, which show from anywhere; plain blocks throw the same shadow.
      const caster = new THREE.InstancedMesh(made[FAR], materials.tile, list.length);
      caster.instanceMatrix = mesh.instanceMatrix; caster.boundingSphere = mesh.boundingSphere; caster.name = name; caster.castShadow = true; caster.layers.set(SHADOW_LAYER);
      stage.built.add(caster);
      return [mesh, caster];
    });
  }
  // From far away floors are only their tops. They only throw a shadow when they lie higher than the land: in their joints it shows nothing.
  function sharpenBlocks() {
    let changed = false;
    for (const c of stage.built.chunks) {
      const { center, radius } = c.mesh.boundingSphere, away = Math.max(1, center.distanceTo(camera.position) - radius), level = Math.min(MIDDLE, levelFor(stage.looking.pixels() / away, c.level, FolkShow.detail()));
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

  // How high the floor is: a room's `rise`, plus the `top` of a flat piece people walk over, such as a rug, a key or a book.
  function topsOf() {
    const tops = new Map();
    for (const f of stage.map.furniture) {
      const top = f.layer === 'floor' && +models.furniture[f.id]?.top;
      if (top) for (let j = 0; j < Math.ceil(f.h / T); j++) for (let i = 0; i < Math.ceil(f.w / T); i++) { const key = `${f.x + i},${f.y + j}`; tops.set(key, Math.max(top, tops.get(key) || 0)); }
    }
    return tops;
  }
  const riseAt = (x, y) => { const t = stage.map.at(x, y), rise = (t?.room && stage.map.rooms[t.room]?.rise) || 0; return t?.type === 'door' || t?.type === 'gate' ? rise / 2 : t?.type === 'wall' && t.edge ? 0 : rise; }; // a doorway is a step up
  const tileHeight = (x, y) => riseAt(x, y) + (stage.built?.tops.get(`${x},${y}`) || 0);
  // The same in between: from one height to the next goes over part of a tile, so people climb and do not jump.
  const heightAt = (x, y) => { const o = 0.3; return !stage.map ? 0 : (tileHeight(Math.floor(x - o), Math.floor(y - o)) + tileHeight(Math.floor(x + o), Math.floor(y - o)) + tileHeight(Math.floor(x - o), Math.floor(y + o)) + tileHeight(Math.floor(x + o), Math.floor(y + o))) / 4; };

  // Floors and paths split into planks or slabs, walls into courses of blocks, as `world3d.tiles` says per tile.
  function addTiles() {
    const floor = [], base = [], feet = [], open = [], upper = new Map();
    for (let y = 0; y < stage.map.H; y++) for (let x = 0; x < stage.map.W; x++) {
      const t = stage.map.tiles[y][x];
      if (t.type === 'outside') continue;
      if (isHull(t)) continue;
      if ((t.edge || typeof stage.look.ground === 'string') && stage.look.ground !== false && art.tileArt(t) === art.tileArt({ type: 'outside' })) continue; // the land goes on under it
      const up = riseAt(x, y);
      const id = art.tileArt(t), colors = art.tileColors(id, t.type, stage.map.rooms[t.room]?.palette), split = stage.look.tiles[id], grain = split?.[2] || 'stone';
      if (split && !(split[0] > 0 && split[1] > 0)) { // [0, 0, ...] is ground without joints
        const color = pieceColor(colors, `${x},${y}`, split[3] ?? 0);
        if (up || !hasHull(stage.map.rooms[t.room])) base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, h: 0.19 + up, w: 1, d: 1, grain, color }); // with a hull around it nobody sees its sides
        open.push({ x, y, up, grain, color });
        continue;
      }
      if (split?.[3] === 'inlay' && t.type !== 'wall') { // a flat floor of coloured pieces, each as in the 2D tile
        const [nx, nz] = split;
        if (up || !hasHull(stage.map.rooms[t.room])) base.push({ x: x + 0.5, z: y + 0.5, y: -0.2, h: 0.19 + up, w: 1, d: 1, grain, color: new THREE.Color(colors[0]) });
        const pieces = Array.from({ length: nx }, (_, i) => Array.from({ length: nz }, (_, j) => art.tileColors(id, t.type, stage.map.rooms[t.room]?.palette, [i, j, nx, nz])));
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
      const side = sideOf(stage.map.rooms[t.room], x, y), [n, whole] = split || [2, 4], high = stage.look.wall / whole;
      const courses = t.inner ? Math.max(1, Math.round(whole * 0.55)) : whole; // walls inside a room stay low, to look over
      feet.push({ x: x + 0.5, z: y + 0.5, y: -0.2, w: 0.99, d: 0.99, h: 0.5 + up, grain, color: pieceColor(colors, `${x},${y}`) });
      if (!upper.has(side.key)) upper.set(side.key, { ...side, blocks: [] });
      const along = t.inner ? stage.map.at(x - 1, y)?.type === 'wall' || stage.map.at(x + 1, y)?.type === 'wall' : side.x === 0; // the wall runs from left to right
      for (let c = 0; c < courses; c++) for (let i = 0; i < n; i++) {
        const shift = n > 1 && c % 2 ? 0.5 / n : 0, key = `${x},${y},${c},${i}`;
        const u = Math.min(1 - 0.5 / n, (i + 0.5) / n + shift * 0.5), deep = 0.94 + chance(key + 'd') * 0.08;
        upper.get(side.key).blocks.push({ x: x + (along ? u : 0.5), z: y + (along ? 0.5 : u), y: up + c * high, h: high - 0.02,
          w: along ? 1 / n - 0.015 : deep, d: along ? deep : 1 / n - 0.015, grain, color: pieceColor(colors, key) });
      }
    }
    addBlocks([...floor, ...base], 'floors', true); addBlocks(feet, 'walls', false); addOpenGround(open);
    for (const s of upper.values()) for (const mesh of addBlocks(s.blocks, 'walls', false)) stage.built.sides.push({ x: s.x, z: s.z, mesh });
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
    stage.built.add(mesh);
  }

  // Rooms with a drawn outline get smooth walls that follow it, slanted corners and all, and a hull below the floor.
  const hasHull = (room) => !!room?.plan && !(room.edge && typeof stage.look.ground === 'string'); // an outdoor place on a table top or a raft lies on it
  const isHull = (t) => t.type === 'wall' && !t.inner && !t.edge && !!stage.map.rooms[t.room]?.plan;
  function addHulls() {
    const { keel, slope, trim, under, inner, light: strip } = stage.look.hull, facing = new Map(); // what faces the same way comes down together, in every room
    for (const room of Object.values(stage.map.rooms)) {
      if (!hasHull(room) || (stage.map.shore && room.edge?.ground === stage.map.shore.tile)) continue; // that one lies on the land
      const tiles = [];
      for (let y = room.y0; y <= room.y1; y++) for (let x = room.x0; x <= room.x1; x++) if (stage.map.at(x, y)?.room === room.id) tiles.push([x, y]);
      const kind = (x, y) => { const t = stage.map.at(x, y); return t?.room !== room.id ? 'outside' : isHull(t) ? 'wall' : t.type === 'door' ? 'door' : 'floor'; };
      const id = room.wall, grain = stage.look.tiles[id]?.[2] || 'stone', main = art.tileColors(id, 'wall', room.palette)[0];
      const paint = (key) => ({ color: new THREE.Color(key ? hexOf(key, room.palette) : main), grain });
      const parts = hullGeometry(tiles, kind, { low: Math.min(LOW_WALL, stage.look.wall), high: stage.look.wall, keel: +keel || 0, slope: +slope || 0, square: room.square },
        { side: paint(), trim: paint(trim), under: paint(under), inner: paint(inner), light: strip && paint(strip) });
      for (const { x, z, ...made } of parts) for (const [group, g] of Object.entries(made)) {
        const key = `${x},${z},${group}`;
        if (!facing.has(key)) facing.set(key, { x, z, group, list: [] });
        if (g) facing.get(key).list.push(room.rise ? g.translate(0, room.rise, 0) : g);
      }
    }
    for (const { x, z, group, list } of facing.values()) if (list.length) for (const mesh of meshesOf({ [group]: joinLoose(list) }, materials)) {
      mesh.name = 'walls'; stage.built.add(mesh);
      if (x || z) stage.built.sides.push({ x, z, mesh });
    }
  }

  // `world3d.door` names a model that stands on every door, its front to the outside.
  function addDoors() {
    if (!models.furniture[stage.look.door]) return;
    const places = [];
    for (let y = 0; y < stage.map.H; y++) for (let x = 0; x < stage.map.W; x++) {
      if (stage.map.tiles[y][x].type !== 'door' || stage.map.rooms[stage.map.tiles[y][x].room]?.edge) continue;
      const [dx, dy] = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([i, j]) => stage.map.at(x + i, y + j)?.room !== stage.map.tiles[y][x].room) || [0, 1];
      places.push(new THREE.Matrix4().makeRotationY(Math.atan2(dx, dy)).setPosition(x + 0.5, 0, y + 0.5));
    }
    if (places.length) addModel(stage.look.door, places);
  }

  // Which way a wall tile looks out of its room; a corner looks two ways.
  function sideOf(room, x, y) {
    const sx = !room ? 0 : x === room.x0 ? -1 : x === room.x1 ? 1 : 0, sz = !room ? 0 : y === room.y0 ? -1 : y === room.y1 ? 1 : 0;
    return { x: sx, z: sz, key: `${sx},${sz}` };
  }

  // Walls between the camera and their room come down to their base, so every room stays open to look into.
  function openWalls() {
    const cx = Math.sin(view.angle), cz = Math.cos(view.angle);
    for (const s of stage.built.sides) {
      const show = !(s.x * cx > 0.2 || s.z * cz > 0.2);
      if (s.mesh.visible !== show) { s.mesh.visible = show; stage.pieces.touch(); }
    }
  }

  function addFurniture() {
    const palette = art.palette();
    const groups = new Map();
    for (const f of stage.map.furniture) {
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
      if (model) at.forEach((f, i) => stage.shaken.set(f, { kind: meshes[0], i, at: middle(f), on: false }));
      if (wall) for (const mesh of meshes) stage.built.sides.push({ x: 0, z: -1, mesh });
      const others = model ? new Set([...FolkTally.rulesOf(stage.theme).map((r) => r.turns[id]), ...FolkEffects.turns(stage.theme).map(([from, to]) => from === id && to)].filter((to) => to !== id && models.furniture[to])) : [];
      const swaps = others.size ? at.map((f, i) => { const now = { kind: meshes[0], pool: own.get(f), light: model.light }; return { f, i, at: place(f), arts: new Map([[id, now]]), now }; }) : [];
      stage.built.swaps.push(...swaps);
      for (const to of others) {
        const other = addModel(to, at.map(() => NOWHERE.clone()));
        if (wall) stage.built.sides.push({ x: 0, z: -1, mesh: other });
        at.forEach((f, i) => {
          const pool = models.furniture[to].pool && { pool: models.furniture[to].pool, at: middle(f), off: true };
          if (pool) pools.push(pool);
          swaps[i].arts.set(to, { kind: other, pool, light: models.furniture[to].light });
        });
      }
      for (const f of model ? at : []) {
        if (model.light) lamps.push({ f, light: model.light, at: middle(f) });
        if (Number.isFinite(model.bed)) stage.built.beds.set(`${f.x},${f.y}`, model.bed);
        if (Number.isFinite(model.seat)) for (let j = 0; j < Math.ceil(f.h / T); j++) for (let i = 0; i < Math.ceil(f.w / T); i++) stage.built.seats.set(`${f.x + i},${f.y + j}`, model.seat); // people may sit anywhere in a big one
      }
    }
    const every = Math.max(1, lamps.length / MAX_LIGHTS);
    for (let i = 0; i < lamps.length; i += every) addLamp(lamps[Math.floor(i)], palette);
    for (let i = stage.built.lamps.length; i < MAX_LIGHTS; i++) stage.built.add(new THREE.PointLight('#000000', 0, 1, 1.6));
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
    stage.built.add(mesh); stage.built.pools = mesh;
  }

  // Fences, hedges and the like around outdoor places. They are low, so they stay when walls come down.
  // A piece that runs down without a model of its own is the one along, turned.
  const edgeModel = (e) => (e.down && !models.furniture[e.id] ? e.along : e.id);
  function addEdges() {
    const groups = new Map(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    for (const e of stage.map.edges) {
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
    for (let j = 0; j < Math.ceil(f.h / T); j++) for (let i = 0; i < Math.ceil(f.w / T); i++) if ((stage.map.at(f.x + i, f.y + j)?.type || 'outside') === 'outside') return true;
    return false;
  }

  const addModel = (id, matrices, name = 'furniture') => stage.pieces.add(id, matrices, `${name}/${id}`, models.furniture[id].shadow !== false);

  function addPicture(f, at) {
    const pic = art.picture(f.id);
    if (!pic) return null;
    const w = pic.width / T, h = pic.height / T;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: pixelTexture(pic), alphaTest: 0.5, side: THREE.DoubleSide }));
    if (f.layer === 'floor') { mesh.rotation.x = -Math.PI / 2; mesh.position.copy(at).setY(0.02); }
    else mesh.position.copy(at).setY(h / 2);
    mesh.receiveShadow = true; casts(mesh);
    stage.built.add(mesh);
    return mesh;
  }

  function addLamp({ f, light, at }, palette) {
    const lamp = new THREE.PointLight(hexOf(light.color, palette), light.strength || 4, light.reach || 6, 1.6);
    lamp.position.copy(at).add(new THREE.Vector3().fromArray(light.at || [0, 1, 0]));
    stage.built.add(lamp);
    stage.built.lamps.push({ lamp, f, colour: lamp.color.clone(), strength: lamp.intensity, phase: f.x * 1.7 + f.y });
  }

  return { sharpenBlocks, topsOf, heightAt, addTiles, addHulls, addDoors, openWalls, addFurniture, edgeModel, addEdges, addModel };
}

export { NOWHERE };
