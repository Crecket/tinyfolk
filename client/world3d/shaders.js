// Gets shaders and shapes onto the graphics card a few milliseconds at a time, before the first frame that needs them.
import * as THREE from '../vendor/three/three.module.js';
import { GROUPS } from '../shapes3d.js';

const SHADER_WAIT_MS = 15000; // then the world opens anyway, even if it has to wait for one while it draws

export function createShaders(stage) {
  const { renderer, scene, camera, looks } = stage;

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
  const releaseCorner = () => { plain.dispose(); corner?.dispose(); };

  // Everything that needs a shader, once for each way of drawing: what is in the world now, and what only shows up later. Without
  // the later ones, the picture would stop for a moment at the first spark, the first rain or the first person with a glass.
  function shadersToMake(world) {
    const later = new THREE.Group(), shape = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) shape.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(3), 3)); // without them it would be another shader
    for (const k of GROUPS) later.add(new THREE.SkinnedMesh(shape, looks.people[k]), new THREE.Mesh(shape, looks.loose[k]), new THREE.InstancedMesh(shape, looks.pieces[k], 1));
    later.add(stage.effects.makeRing(), stage.effects.makeBeam(), stage.effects.makeFalling(true, 1));
    stage.effects.dotMesh('dot');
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

  return { upload, releaseCorner, makeShaders };
}
