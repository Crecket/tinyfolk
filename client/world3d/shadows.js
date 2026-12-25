// The shadows: which part of the world they are drawn for, and when they are drawn again.
import * as THREE from '../vendor/three/three.module.js';

const SHADOW_MS = 1000 / 30; // from far away the shadows of people who move are drawn again this often

export function createShadows(stage) {
  const { renderer, sun, view } = stage;

  // Shadows cover what is in view, so they get sharper from close by. Their area grows in steps and moves by whole shadow
  // pixels, or every edge would shimmer while the camera moves.
  const across = new THREE.Vector3(), upward = new THREE.Vector3(), aimed = { key: '', reach: 0 };
  function aimSun() {
    const size = FolkShow.shadowSize() || sun.shadow.mapSize.x;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    const all = Math.hypot(stage.map.W, stage.map.H) / 2 + 3, needed = Math.max(3, view.dist * 0.62 * Math.max(1, stage.width / stage.height * 0.7));
    const reach = Math.min(all, 3 * 1.5 ** Math.ceil(Math.log(needed / 3) / Math.log(1.5)));
    if (reach < all) sun.target.position.copy(view.target); else sun.target.position.set(stage.map.W / 2, 0, stage.map.H / 2);
    across.set(0, 1, 0).cross(stage.sky.light.from).normalize(); upward.crossVectors(stage.sky.light.from, across);
    const pixel = (reach * 2) / size, target = sun.target.position;
    for (const axis of [across, upward]) { const at = target.dot(axis); target.addScaledVector(axis, Math.round(at / pixel) * pixel - at); }
    sun.position.copy(stage.sky.light.from).multiplyScalar(all * 2).add(sun.target.position);
    sun.shadow.normalBias = 0.008 + reach * 0.0007;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: all * 4 });
    sun.shadow.camera.updateProjectionMatrix();
    aimed.reach = reach; aimed.key = [...sun.position, ...target, reach, size].map((v) => v.toFixed(3)).join();
  }
  // Whether a ball around a place is in the box that the shadows are drawn for.
  const inSun = (at, radius) => { const t = sun.target.position; return [across, upward].every((axis) => Math.abs(at.dot(axis) - t.dot(axis)) < aimed.reach + radius); };

  // Shadows are only drawn again when they can have changed: the light, the view, a wall or a piece, and people who move.
  let shadowsAt = 0;
  function renewShadows(changed, moving, now) {
    const key = `${aimed.key}|${stage.built.id}|${stage.built.sides.map((s) => +s.mesh.visible).join('')}`, wait = stage.looking.tilePixels() > 100 ? 0 : SHADOW_MS - 4; // from close by, a shadow must stay with its feet
    if (key === stage.shadowKey && !changed && !(moving && now - shadowsAt >= wait)) return;
    stage.shadowKey = key; shadowsAt = now;
    renderer.shadowMap.needsUpdate = true;
  }

  return { aimed, aimSun, inSun, renewShadows };
}
