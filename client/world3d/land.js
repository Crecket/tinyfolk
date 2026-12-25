// Builds what is around the rooms: the ground, the coast, what is scattered over it and the large things at its edges.
import * as THREE from '../vendor/three/three.module.js';
import { clamp, GRAINS } from '../shapes3d.js';
import { createShoreMaterial } from '../materials3d.js';
import { models } from './models.js';

const BEYOND = 14; // how many tiles the land goes on around the map

export function createLand(stage) {
  const { art, materials } = stage;

  // `world.scatter` shows in 2D too, `world3d.scatter` only here.
  const scatterList = () => [stage.theme.world?.scatter, stage.theme.world3d?.scatter].flatMap((l) => (Array.isArray(l) ? l : [])).map((s) => ({ ...s, id: s?.id || s?.model }));

  const dropOf = () => clamp(+stage.look.drop || 0, 0, 20); // how far the land lies below the floors
  // The land around the rooms, with what the theme scatters over it. With `ground: false` there is only the sky.
  function addLand() {
    const land = typeof stage.look.ground === 'string' && models.furniture[stage.look.ground]; // a model in the middle of the map: a table top, a raft
    if (land) stage.rooms.addModel(stage.look.ground, [new THREE.Matrix4().setPosition(stage.map.W / 2, 0, stage.map.H / 2)], 'land'); else if (stage.look.ground !== false) addGround();
    if (stage.map.shore) addShore(!land && stage.look.ground !== false);
    const spots = new Map(), up = new THREE.Vector3(0, 1, 0);
    for (const { id, x, y, size, turn } of globalThis.FolkWorld.scatterOf(stage.map, scatterList(), BEYOND, (i, j, out) => !land || (!out && !stage.map.at(i, j).blocked))) {
      if (!spots.has(id)) spots.set(id, []);
      spots.get(id).push(new THREE.Matrix4().compose(new THREE.Vector3(x, land ? 0 : -0.06 - dropOf() + (stage.map.shore?.height(stage.map.shore.at(x, y)) || 0), y), new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(size, size, size)));
    }
    for (const [name, list] of spots) if (models.furniture[name]) stage.rooms.addModel(name, list, 'scatter');
  }

  // The coast of `world.shore`: one sheet with the land and the water around it, fine near the coast and coarse further out. Land lies a little
  // lower than the floors and slopes down into the water. Without ground, for a world that floats, there is only the land.
  function addShore(sea) {
    const { shore } = stage.map, place = [], grain = [], grainAt = [], out = [], way = [], index = [], points = new Map(), M = Math.ceil(Math.min(shore.far, shore.reach + shore.lean + 4)), PER = shore.lean ? 3 : 2;
    const kind = GRAINS[stage.look.tiles[shore.tile]?.[2]] ?? GRAINS.stone;
    const point = (x, z) => {
      const key = `${x},${z}`;
      if (!points.has(key)) { const s = shore.at(x, z); points.set(key, out.length); out.push(s); way.push(shore.path?.(x, z) ?? 99); place.push(x, s < 0 ? Math.max(-0.05, -0.015 - Math.max(0, 0.7 + s) * 0.05) : -0.05 + shore.height(s), z); grain.push(kind); grainAt.push(x * 0.45, 0, z * 0.45); }
      return points.get(key);
    };
    const quad = (x, z, size) => { const [a, b, c, d] = [point(x, z), point(x, z + size), point(x + size, z + size), point(x + size, z)]; index.push(a, b, c, a, c, d); };
    for (let y = -M; y < stage.map.H + M; y++) for (let x = -M; x < stage.map.W + M; x++) {
      const t = stage.map.at(x, y), s = shore.at(x + 0.5, y + 0.5);
      if (t?.type === 'floor' || s > (sea ? shore.reach + shore.lean + 0.8 : 0.8 + shore.lean)) continue; // under a floor, or out at sea
      const n = Math.abs(s) < 1.2 + shore.lean ? PER : Math.abs(shore.path?.(x + 0.5, y + 0.5) ?? 9) < 0.8 ? 2 : 1;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) quad(x + i / n, y + j / n, 1 / n);
    }
    if (!index.length) return;
    const sheet = new THREE.BufferGeometry().setIndex(index);
    for (const [name, list, n] of [['position', place, 3], ['normal', place.map((_, i) => +(i % 3 === 1)), 3], ['grain', grain, 1], ['grainAt', grainAt, 3], ['sea', out, 1], ['path', way, 1]]) sheet.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    if (shore.lean) sheet.computeVertexNormals(); // so the light falls on the cliffs
    stage.shoreMaterial ||= createShoreMaterial();
    stage.shoreMaterial.paint(shore, art.tileColors(shore.tile, 'floor')[0], art.tileColors(art.tileArt({ type: 'outside' }), 'outside')[0], sea && (shore.water.length > 0 || !!shore.foam), shore.paths && art.tileColors(shore.paths.tile, 'floor')[0]);
    const mesh = new THREE.Mesh(sheet, stage.shoreMaterial);
    mesh.receiveShadow = true; mesh.name = 'shore';
    stage.built.add(mesh);
  }

  // Large things around the map, such as the wall behind a table: `world3d.around`. One with a `side` goes away when the camera looks from there.
  const aroundList = () => (Array.isArray(stage.theme.world3d?.around) ? stage.theme.world3d.around : []).filter((a) => models.furniture[a?.model] && Array.isArray(a.at));
  function addAround() {
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const { model, at, side, turn } of aroundList()) {
      const mesh = stage.rooms.addModel(model, [new THREE.Matrix4().compose(new THREE.Vector3(+at[0] || 0, +at[2] || 0, +at[1] || 0), new THREE.Quaternion().setFromAxisAngle(up, (+turn || 0) * Math.PI / 180), one)], 'around');
      const [x, z] = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[side] || [0, 0];
      if (x || z) stage.built.sides.push({ x, z, mesh });
    }
  }

  function addGround() {
    const id = art.tileArt({ type: 'outside' }), colors = art.tileColors(id, 'outside');
    const plane = new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), base = new THREE.Color(colors[0]);
    plane.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => base.toArray()), 3));
    plane.setAttribute('grain', new THREE.Float32BufferAttribute([0, 1, 2, 3].map(() => GRAINS[stage.look.tiles[id]?.[2]] ?? GRAINS.leaf), 1));
    plane.setAttribute('grainAt', new THREE.Float32BufferAttribute([...plane.attributes.position.array].map((v) => v * 0.45), 3));
    const ground = new THREE.Mesh(plane, materials.solid);
    ground.position.set(stage.map.W / 2, (stage.map.shore ? -0.25 - stage.map.shore.drop : -0.06) - dropOf(), stage.map.H / 2); // well below a coast, or the two flicker from far away
    ground.receiveShadow = true; ground.name = 'ground';
    ground.userData.home = ground.position.clone(); stage.built.ground = ground;
    stage.built.add(ground);
  }

  return { scatterList, dropOf, addLand, aroundList, addAround };
}

export { BEYOND };
