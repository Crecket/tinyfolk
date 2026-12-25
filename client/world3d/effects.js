// What comes and goes in 3D: sparks, rings, beams, loose pieces, what slides past, rain and snow, and furniture that shakes or changes.
// FolkEffects, FolkSky and FolkTraffic say where everything is, this draws it.
import * as THREE from '../vendor/three/three.module.js';
import { rad, MIDDLE } from '../shapes3d.js';
import { levelFor } from '../pieces3d.js';
import { NOWHERE } from './rooms.js';
import { models, hexOf, meshesOf } from './models.js';

const GROUND_LOOP = 480; // tiles the ground slides before it starts over, well within its edges
const EFFECT_LIGHTS = 3; // lamps kept ready for effects; adding one later would stop the picture for a moment

export function createEffects(stage) {
  const { scene, materials, view, tint } = stage;

  const falling = new Map(); // one instanced mesh per kind on screen

  const dotMeshes = new Map(), shown = new Map(), rings = [], beams = [], lamps = [];
  for (let i = 0; i < EFFECT_LIGHTS; i++) { const l = new THREE.PointLight('#ffffff', 0, 3, 1.6); lamps.push(l); scene.add(l); }
  const glowing = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const makeRing = () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), glowing()), new THREE.Mesh(new THREE.CircleGeometry(0.92, 40), glowing())); return g; };
  const makeBeam = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true), glowing()); m.material.blending = THREE.AdditiveBlending; return m; };
  function setEffects(fx) {
    drawDots(fx.dots.filter((d) => !d.streak), 'dot'); drawDots(fx.dots.filter((d) => d.streak), 'streak');
    pool(rings, fx.rings, makeRing, (g, r) => {
      const [edge, fill] = g.children, inner = 1 - Math.min(0.9, (r.width * 2) / Math.max(0.05, r.size));
      if (Math.abs((edge.userData.inner || 0) - inner) > 0.02) { edge.geometry.dispose(); edge.geometry = new THREE.RingGeometry(inner, 1, 48); edge.userData.inner = inner; }
      g.position.set(r.x, Math.max(0.03, r.up), r.y); g.scale.set((r.size / 2) * (r.upright ? 0.75 : 1), r.size / 2, 1);
      if (r.upright) { g.rotation.set(0, view.angle, 0); g.position.x -= Math.sin(view.angle) * 0.25; g.position.z -= Math.cos(view.angle) * 0.25; } else g.rotation.set(-Math.PI / 2, 0, 0); // an upright one looks at the camera, from behind who steps out
      edge.material.color.set(r.color); edge.material.opacity = r.alpha;
      fill.visible = !!r.fill; if (r.fill) { fill.material.color.set(r.fill); fill.material.opacity = r.alpha * 0.55; }
    });
    pool(beams, fx.beams, makeBeam, (m, b) => {
      m.position.set(b.x, (b.base || 0) + b.height / 2, b.y); m.scale.set(b.width, b.height, b.width); m.material.color.set(b.color); m.material.opacity = b.alpha;
    });
    lamps.forEach((l, i) => { const o = fx.lights[i]; l.intensity = o ? o.strength * 5 : 0; if (o) { l.color.set(o.color); l.distance = o.reach * 1.6; l.position.set(o.x, o.up + 0.3, o.y); } });
    drawShown(fx.pieces);
    drawPassing(fx.passing || []);
    if (fx.slid?.ground && stage.built?.ground) { const { home } = stage.built.ground.userData, by = fx.slid.by % GROUND_LOOP; stage.built.ground.position.set(home.x + fx.slid.way[0] * by, home.y, home.z + fx.slid.way[1] * by); }
    shake(fx.shakes);
  }
  // As many objects as there are things to show; the rest waits out of sight.
  function pool(have, list, make, set) {
    while (have.length < list.length) { const o = make(); have.push(o); scene.add(o); }
    have.forEach((o, i) => { o.visible = i < list.length; if (o.visible) set(o, list[i]); });
  }
  const heading = new THREE.Vector3();
  function dotMesh(shape) {
    let mesh = dotMeshes.get(shape);
    if (mesh) return mesh;
    mesh = new THREE.InstancedMesh(shape === 'dot' ? new THREE.IcosahedronGeometry(0.5, 1) : new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), FolkEffects.MAX_DOTS);
    mesh.setColorAt(0, tint); mesh.count = 0;
    mesh.frustumCulled = false; dotMeshes.set(shape, mesh); scene.add(mesh);
    return mesh;
  }
  function drawDots(list, shape) {
    if (!list.length && !dotMeshes.has(shape)) return;
    const mesh = dotMesh(shape);
    const thin = 1.3 / stage.looking.perUnit();
    list.forEach((d, i) => {
      const size = Math.max(thin, d.size) * Math.min(1, d.alpha * 1.5); // they shrink away instead of fading
      if (shape === 'streak') turned.setFromUnitVectors(upright, heading.set(d.vx, d.vup, d.vy).normalize()); else turned.identity();
      mesh.setMatrixAt(i, spot.compose(place.set(d.x, d.up, d.y), turned, sized.set(size, shape === 'streak' ? d.length : size, size)));
      mesh.setColorAt(i, tint.set(d.color).multiplyScalar(d.glow ? 1.6 : 0.35 + 0.65 * stage.sky.light.day));
    });
    mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  function drawShown(list) {
    const here = new Set(list.map((p) => `${p.key}|${p.id}`));
    for (const [key, g] of shown) g.visible = here.has(key);
    for (const [key, g] of shown) if (!g.visible && shown.size > 40) { scene.remove(g); shown.delete(key); }
    for (const p of list) {
      const key = `${p.key}|${p.id}`;
      let g = shown.get(key);
      if (!g) { // a bird that flaps is two pieces in turn, so both stay
        const made = stage.shapes.get(p.id, MIDDLE)?.shapes;
        if (!made) continue;
        g = new THREE.Group(); g.rotation.order = 'YXZ';
        for (const mesh of meshesOf(made, materials)) g.add(mesh);
        shown.set(key, g); scene.add(g);
      }
      g.position.set(p.x, p.land ? p.up - stage.land.dropOf() : p.up, p.y); g.rotation.set(rad(p.spin), p.turn, 0); g.scale.setScalar(p.size * Math.max(0.01, p.alpha));
    }
  }
  // The landscape that slides past: many of the same, so each kind goes to the graphics card at once.
  const passers = new Map(), facingUp = new THREE.Vector3(0, 1, 0);
  let passLevel = -1;
  function drawPassing(list) {
    const kinds = new Map(), wanted = Math.min(MIDDLE, levelFor(stage.looking.pixels() / view.dist, passLevel, FolkShow.detail()));
    passLevel = wanted;
    for (const p of list) if (kinds.has(p.id)) kinds.get(p.id).push(p); else kinds.set(p.id, [p]);
    for (const [id, meshes] of passers) if (!kinds.has(id)) for (const m of meshes) m.visible = false;
    for (const [id, all] of kinds) {
      let meshes = passers.get(id);
      if (!meshes || meshes[0]?.userData.room < all.length || meshes[0]?.userData.level !== wanted) {
        if (stage.shapes.has(id, MIDDLE)) stage.shapes.make(id, wanted);
        const made = stage.shapes.get(id, wanted)?.shapes, room = Math.ceil(all.length * 1.5) + 4;
        if (!made) continue;
        for (const m of meshes || []) { scene.remove(m); m.dispose(); }
        meshes = meshesOf(made, materials).map((one) => { const m = new THREE.InstancedMesh(one.geometry, one.material, room); m.castShadow = one.castShadow && models.furniture[id].shadow !== false; m.receiveShadow = one.receiveShadow; m.layers.mask = one.layers.mask; m.frustumCulled = false; m.userData.room = room; m.userData.level = wanted; m.name = `passing/${id}`; scene.add(m); return m; });
        passers.set(id, meshes);
      }
      all.forEach((p, i) => { spot.compose(place.set(p.x, p.up - stage.land.dropOf(), p.y), turned.setFromAxisAngle(facingUp, p.turn), sized.setScalar(p.size * Math.max(0.01, p.alpha))); for (const m of meshes) m.setMatrixAt(i, spot); });
      for (const m of meshes) { m.visible = true; m.count = all.length; m.instanceMatrix.needsUpdate = true; }
    }
  }
  function clearShown() { for (const g of shown.values()) scene.remove(g); shown.clear(); for (const m of [...passers.values()].flat()) { scene.remove(m); m.dispose(); } passers.clear(); } // their geometry belongs to `shapes`
  function shake(list) {
    for (const [f, s] of stage.shaken) {
      const by = list.get(f) || 0;
      if (!by && !s.on) continue;
      s.on = !!by;
      spot.makeRotationZ(by * 1.5).setPosition(s.at); // it rocks on its foot
      stage.pieces.move(s.kind, s.i, spot);
    }
  }

  const along = new THREE.Vector3(), upright = new THREE.Vector3(0, 1, 0), turned = new THREE.Quaternion(), place = new THREE.Vector3(), sized = new THREE.Vector3(), spot = new THREE.Matrix4();
  const makeFalling = (streak, most) => new THREE.InstancedMesh(streak ? new THREE.BoxGeometry(1, 1, 1) : new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), most);
  function drawFalling(w, area, open, now, grain) {
    const streak = (w.kind.particles.shape || 'streak') === 'streak', key = `${w.id}|${streak}`;
    let mesh = falling.get(key);
    if (!mesh) {
      mesh = makeFalling(streak, FolkSky.MAX);
      mesh.frustumCulled = false;
      falling.set(key, mesh); scene.add(mesh);
    }
    let n = 0;
    FolkSky.particles([w], area, open, now, (x, y, up, alpha, p, fall) => {
      if (!n) {
        mesh.material.color.set(p.color).multiplyScalar(0.4 + 0.6 * stage.sky.light.day); mesh.material.opacity = p.opacity;
        along.set(+p.drift?.[0] || 0, -fall, +p.drift?.[1] || 0).normalize(); if (along.lengthSq()) turned.setFromUnitVectors(upright, along); else turned.identity();
      }
      const size = Math.max(grain, p.size) * (alpha / (p.opacity || 1));
      mesh.setMatrixAt(n++, spot.compose(place.set(x, up, y), turned, sized.set(size, streak ? p.length : size, size)));
    });
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
  }

  function releaseEffects() {
    clearShown();
    for (const o of [...rings.flatMap((g) => g.children), ...beams]) { o.geometry.dispose(); o.material.dispose(); }
    for (const mesh of [...falling.values(), ...dotMeshes.values()]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
  }

  // Pieces that look different for a while: looks(f) says which art a piece has now, and only that model is in its place.
  function swap(looks) {
    for (const s of stage.built.swaps) {
      const now = s.arts.get(looks(s.f)) || s.arts.get(s.f.id);
      if (now === s.now) continue;
      for (const [art, at] of [[s.now, NOWHERE], [now, s.at]]) { stage.pieces.move(art.kind, s.i, at); art.pool?.show?.(art === now); }
      s.now = now;
      const own = stage.built.lamps.find((l) => l.f === s.f); // its lamp takes the colour of what shows now, or goes out with it
      if (own) { own.off = !now.light; if (now === s.arts.get(s.f.id)) own.lamp.color.copy(own.colour); else if (now.light?.color) own.lamp.color.set(hexOf(now.light.color, stage.theme.world?.palette)); }
      const other = stage.shaken.get(s.f); if (other) other.kind = now.kind; // an effect shakes the one that shows
    }
  }

  return { falling, makeRing, makeBeam, setEffects, dotMesh, clearShown, makeFalling, drawFalling, releaseEffects, swap };
}
