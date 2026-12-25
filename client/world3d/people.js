// Puts every figure in its place, turned the right way and in the detail that fits how close it is.
import * as THREE from '../vendor/three/three.module.js';
import { MIDDLE } from '../shapes3d.js';
import { levelFor } from '../pieces3d.js';
import { T, hash } from './models.js';
import { Figure, Cutout } from './figures.js';

export function createPeople(stage) {
  const { scene, camera, looks, view, figures } = stage;

  // A standing person turns to the furniture next to it: first the side its spot faces, then behind, then in front.
  function restHeading(w) {
    if (!w.spot) return 0;
    const [x, y] = w.spot, side = w.face === 'left' ? -1 : 1;
    const busy = (dx, dy) => stage.map.at(x + dx, y + dy)?.blocked && !stage.built.seats.has(`${x + dx},${y + dy}`);
    for (const [dx, dy] of [[side, 0], [0, -1], [0, 1], [-side, 0]]) if (busy(dx, dy)) return Math.atan2(dx, dy);
    return side * 0.7;
  }

  const inView = new THREE.Frustum(), around = new THREE.Sphere();
  const lookAround = () => inView.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  function placeFigure(f, now, dt) {
    let g = figures.get(f.id);
    if (!g) { g = stage.look.figures === 'sprites' ? new Cutout() : stage.dressing.get(f.id) || new Figure(looks.people); stage.dressing.delete(f.id); figures.set(f.id, g); scene.add(g.root); g.heading = restHeading(f.w); }
    const w = f.w, [jx, jy] = f.walking || !w.jitter ? [0, 0] : w.jitter;
    const at = stage.looking.toWorld(w.x + jx + (f.hop?.x || 0) * T, w.y + jy + (f.hop?.y || 0) * T, 0);
    const next = f.walking && w.path[0];
    const goal = next ? Math.atan2(next[0] + 0.5 - at.x, next[1] + 0.5 - at.z) : f.walking ? g.heading : f.state === 'alert' ? view.angle : f.toward ? Math.atan2(f.toward[0], f.toward[1]) : f.state === 'lie' ? 0 : restHeading(w);
    const off = Math.atan2(Math.sin(goal - g.heading), Math.cos(goal - g.heading));
    g.heading += off * (1 - Math.exp(-dt * 10));
    w.turn = g.heading;
    g.root.position.copy(at);
    if (!f.walking) g.root.position.y += stage.built.beds.get((w.spot || []).join(',')) || 0; // on top of its bed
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
      const fits = levelFor((stage.looking.pixels() / Math.max(0.1, at.distanceTo(camera.position))) * f.size, g.level, FolkShow.detail());
      const level = inView.intersectsSphere(around) ? fits : Math.min(fits, MIDDLE); // out of view only its shadow shows
      // Building a person takes a moment: with the world on screen, change at most one per frame.
      if (g.wears(f.look, f.prop, level) || !g.key || stage.state !== 'ready' || !stage.dressed++) g.dress(f.look, f.prop, level);
    }
    g.move(f, (now / 1000) * (f.haste || 1) + (hash(f.id) % 100), dt, stage.built.seats.get((w.spot || []).join(',')), view.angle);
  }

  return { lookAround, placeFigure };
}
