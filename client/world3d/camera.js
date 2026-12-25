// The camera: where it stands, how it moves, turns and zooms, and which place in the world is where on the screen.
import * as THREE from '../vendor/three/three.module.js';
import { clamp, rad } from '../shapes3d.js';
import { T, FEET } from './models.js';

const FOV = 30;
const TILT = { start: 0.86, min: 0.12, max: 1.35 }; // camera angle from straight down, in radians
const NEAREST = 4.5; // tiles between the camera and what it looks at when zoomed in all the way: one person fills the view
const ZOOM_OUT = 1.2; // how much further away than "the whole map fits" the camera may go

export function createCamera(stage) {
  const { container, renderer, scene, camera, view } = stage;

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
    if (!w || !h || (w === stage.width && h === stage.height && ratio === renderer.getPixelRatio())) return;
    stage.width = w; stage.height = h;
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
    ray.setFromCamera(new THREE.Vector2((sx / stage.width) * 2 - 1, 1 - (sy / stage.height) * 2), camera);
    const hit = ray.ray.intersectPlane(floorPlane, new THREE.Vector3());
    return hit && hit.distanceTo(view.target) < 300 ? hit : null;
  }
  // Keeps the ground that was under one screen point under another while the camera moves.
  function keepGround(from, sx, sy) {
    aim();
    const to = groundAt(sx, sy);
    if (!from || !to || !stage.map) return;
    view.target.x = clamp(view.target.x + from.x - to.x, -5, stage.map.W + 5);
    view.target.z = clamp(view.target.z + from.z - to.z, -5, stage.map.H + 5);
    aim();
  }
  const perUnit = () => stage.height / (2 * view.dist * Math.tan(rad(FOV) / 2));
  const scale = () => perUnit() / T;
  // The same in pixels that are really drawn: of a tile at one tile from the camera, and of one where the camera looks.
  const pixels = () => perUnit() * view.dist * renderer.getPixelRatio();
  const tilePixels = () => pixels() / view.dist;
  function zoomTo(z, sx, sy) {
    if (!stage.map) return;
    const from = groundAt(sx, sy);
    view.dist = clamp(stage.height / (2 * Math.tan(rad(FOV) / 2) * T * z), NEAREST, fitDistance(stage.map) * ZOOM_OUT);
    keepGround(from, sx, sy);
  }
  function slide(x0, y0, x1, y1) { keepGround(groundAt(x0, y0), x1, y1); }
  // Walks the camera over the ground, as seen from where it looks: right and ahead are -1, 0 or 1.
  function walk(right, ahead, dt) {
    const far = (view.dist * 0.6 * dt) / Math.max(1, Math.hypot(right, ahead)), s = Math.sin(view.angle), c = Math.cos(view.angle);
    view.target.x = clamp(view.target.x + (right * c - ahead * s) * far, -5, stage.map.W + 5);
    view.target.z = clamp(view.target.z + (-right * s - ahead * c) * far, -5, stage.map.H + 5);
    aim();
  }
  // Moves what the camera looks at a part of the way to a place, in art pixels: for following a person.
  function lookTo(x, y, part) {
    view.target.x += (x / T - view.target.x) * part; view.target.z += (y / T - FEET - view.target.z) * part;
    view.up = (view.up || 0) + (stage.rooms.heightAt(x / T, y / T - FEET) - (view.up || 0)) * part; // someone on a high floor stays in the picture
    aim();
  }
  function turn(dx, dy) {
    view.angle = (view.angle - dx * 0.006) % (Math.PI * 2);
    view.tilt = clamp(view.tilt - dy * 0.005, TILT.min, TILT.max);
    aim();
  }
  // Turns around the ground under a place on the screen, by an angle: for two fingers that twist.
  function twist(by, sx, sy) { const from = groundAt(sx, sy); view.angle = (view.angle + by) % (Math.PI * 2); aim(); keepGround(from, sx, sy); }
  const toWorld = (x, y, up) => new THREE.Vector3(x / T, up / T + stage.rooms.heightAt(x / T, y / T - FEET), y / T - FEET);
  function project(x, y, up) {
    const p = toWorld(x, y, up).project(camera);
    const behind = p.z > 1, side = behind ? -1 : 1; // behind the camera everything is mirrored
    return [((p.x * side + 1) / 2) * stage.width, ((1 - p.y * side) / 2) * stage.height, behind];
  }

  return { aim, resize, fit, fitDistance, perUnit, scale, pixels, tilePixels, zoomTo, slide, walk, lookTo, turn, twist, toWorld, project };
}

export { FOV, TILT };
