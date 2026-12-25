// The close-up of one person, for the box of the one that is followed. It has its own figure, light and backdrop, so walls, other people
// and the night are never in the way. It is drawn in a corner of the same picture just before the world is, and copied from there.
import * as THREE from '../vendor/three/three.module.js';
import { CLOSE } from '../shapes3d.js';
import { hash } from './models.js';
import { Figure } from './figures.js';

export function createCloseUp(stage) {
  const { renderer, canvas, looks } = stage;

  const CLOSE_UP_MS = 1000 / 30;
  const studio = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(24, 1, 0.1, 20), figure: null, id: null, canvas: null, asked: 0, drawn: 0, height: 0.75, ready: false };
  studio.scene.background = new THREE.Color();
  const key = new THREE.DirectionalLight('#fff4e2', 2.4), fill = new THREE.HemisphereLight('#ffffff', '#6a6472', 1.5);
  key.position.set(1.5, 2.5, 3);
  studio.scene.add(key, fill);

  const releaseStudio = () => studio.figure?.dispose();

  // Asked for every frame it is wanted; true once `canvas` shows this person.
  function closeUp(id, canvas) {
    if (stage.look.figures === 'sprites') return false;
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
    studio.scene.environment = stage.reflections?.texture || null; studio.scene.environmentIntensity = 0.45;
    studio.scene.background.set([stage.theme.ui?.closeUp, stage.theme.colors?.station].find((c) => /^#[0-9a-f]{6}$/i.test(c || '')) || '#3a3f4a');
    const ratio = renderer.getPixelRatio(), size = Math.floor(Math.min(studio.canvas.width, canvas.width, canvas.height)), css = size / ratio;
    renderer.setScissorTest(true); renderer.setViewport(0, 0, css, css); renderer.setScissor(0, 0, css, css);
    renderer.render(studio.scene, studio.camera);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, stage.width, stage.height);
    const c = studio.canvas.getContext('2d');
    c.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, studio.canvas.width, studio.canvas.height);
    studio.ready = true;
  }

  return { studio, releaseStudio, closeUp, drawCloseUp };
}
