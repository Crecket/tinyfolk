// Makes the next world while this one is on the screen, and puts it in its place.
import * as THREE from '../vendor/three/three.module.js';
import { MIDDLE } from '../shapes3d.js';
import { levelFor } from '../pieces3d.js';
import { DEFAULTS, modelsVersion } from './models.js';
import { Figure } from './figures.js';

export function createAhead(stage) {
  const { scene, looks, view, figures } = stage;

  // All that belongs to one world. inside() lets the functions here work on another one for a moment.
  const OWN = ['map', 'theme', 'look', 'built', 'pieces', 'shapes', 'oldShapes', 'keptFor', 'queue', 'queued', 'wanted', 'builtModels', 'shaken', 'reflections', 'skyKey', 'shoreMaterial'];
  const own = () => Object.fromEntries(OWN.map((name) => [name, stage[name]]));
  const putOwn = (o) => Object.assign(stage, o);
  function inside(other, work) {
    const mine = own(), { dist } = view, target = view.target.clone();
    putOwn(other.own); if (other.dist) { view.dist = other.dist; view.target.copy(other.target); stage.looking.aim(); }
    try { return work(); } finally { Object.assign(other.own, own()); putOwn(mine); if (other.dist) { view.dist = dist; view.target.copy(target); stage.looking.aim(); } }
  }
  const emptyOwn = () => ({ map: null, theme: {}, look: DEFAULTS, built: null, pieces: null, shapes: null, oldShapes: null, keptFor: '', queue: null, queued: 0, wanted: 0, builtModels: -1, shaken: new Map(), reflections: null, skyKey: '', shoreMaterial: null });

  // Makes a world ready to show, in small steps with a yield between them: how far it is, 0 to 1. show() puts it in place of this one.
  // people: [{ id, look, prop, size }], who will be in it. drop() is for when it is not wanted after all.
  function* ahead(nextMap, nextTheme, people) {
    const next = { own: { ...emptyOwn(), map: nextMap, theme: nextTheme }, dist: 0, target: new THREE.Vector3(nextMap.W / 2, 0, nextMap.H / 2), people: new Map() };
    const step = (work) => inside(next, work);
    next.drop = () => { step(discard); for (const g of next.people.values()) g.dispose(); next.people.clear(); };
    const first = !stage.built; // nothing to look at yet, so it may already stand in the scene, for its light
    let whole = false;
    try {
      while (!modelsVersion) yield 0;
      stage.looking.resize();
      next.dist = step(() => stage.looking.fitDistance(nextMap));
      while (!step(() => stage.prepare(4))) yield 0.45 * step(() => (stage.queued ? 1 - stage.queue.length / stage.queued : 1));
      step(() => { stage.readLook(); stage.builtModels = modelsVersion; });
      const raising = stage.raise();
      for (let i = 0; !step(() => raising.next()).done; i++) yield 0.45 + 0.02 * i;
      step(stage.sky.makeReflections); yield 0.6;
      step(() => { if (first) { stage.enter(); stage.sky.setDaylight(Date.now(), 0); } stage.rooms.openWalls(); stage.shade.aimSun(); stage.placePieces(); }); yield 0.62;
      while (!step(() => stage.shaders.makeShaders(stage.built))) yield 0.65;
      const parts = [...next.own.built.children];
      for (let i = 0; i < parts.length; i++) { step(() => stage.shaders.upload(parts[i])); if (i % 4 === 3) yield 0.7 + (0.15 * i) / parts.length; }
      if (next.own.look.figures !== 'sprites') for (let i = 0; i < people.length; i++) {
        const { id, look: worn, prop, size } = people[i], g = new Figure(looks.people);
        next.people.set(id, g);
        step(() => g.dress(worn, prop, Math.min(MIDDLE, levelFor((stage.looking.pixels() / view.dist) * size, -1, FolkShow.detail()))));
        yield 0.85 + (0.15 * i) / people.length;
      }
      whole = true;
      return next;
    } finally { if (!whole) next.drop(); }
  }

  function discard() {
    if (stage.built) stage.drop(stage.built);
    stage.shapes?.dispose(); if (stage.oldShapes !== stage.shapes) stage.oldShapes?.dispose();
    stage.reflections?.dispose(); stage.shoreMaterial?.dispose();
    stage.built = stage.shapes = stage.oldShapes = stage.pieces = stage.reflections = stage.shoreMaterial = null;
  }
  function show(next) {
    stage.effects.clearShown();
    discard();
    for (const g of figures.values()) { scene.remove(g.root); g.dispose(); }
    figures.clear();
    for (const g of stage.dressing.values()) g.dispose();
    putOwn(next.own); stage.dressing = next.people;
    stage.enter();
    stage.shadowKey = ''; stage.state = 'ready';
  }

  return { ahead, discard, show };
}
