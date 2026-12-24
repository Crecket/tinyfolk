// The part of a 3D face that changes: mouth, brows, eyelids, tears and blush, from the numbers in sprites/faces.json (or a theme's own `faces`).
import * as THREE from './vendor/three/three.module.js';
import { join, GROUPS } from './shapes3d.js';

const NEUTRAL = { mouth: { curve: 0.5 } }, PLAIN = { out: 0, color: null, inside: null, glow: false }; // `face` of a head that is not shaped like a person's
const MOUTH_Y = 0.1, CHEEK = 0.078, TEAR_MS = 900;
const CHEEKS = [[0.018, 0.07], [0.055, 0.122], [0.115, 0.158], [0.195, 0.176], [0.275, 0.172]]; // how wide the head is at a height, as in body/base

const num = (v, or, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or);
const mix = (a, b, k) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;

// Where the skin is, straight ahead of a point on the face. out: how far a head sticks out past that of body/base.
let out = 0;
function skin(x, y) {
  const i = Math.max(1, Math.min(CHEEKS.length - 1, CHEEKS.findIndex(([h]) => h > y)));
  const [[y0, r0], [y1, r1]] = [CHEEKS[i - 1], CHEEKS[i]], r = r0 + (r1 - r0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
  return Math.sqrt(Math.max(0, r * r - x * x)) * 0.965 + out;
}

function mouthShapes({ curve, open, width, side } = {}, { color, inside, glow }) {
  const bend = num(curve, 0.5, -2, 2), gap = num(open, 0, 0, 1.5), wide = 0.043 * num(width, 1, 0.3, 2), off = 0.02 * num(side, 0, -1, 1);
  const at = (t, extra = 0) => { const x = off + t * wide, y = MOUTH_Y + bend * 0.018 * (t * t - 0.5) + extra; return [x, y, skin(x, y) + 0.001]; };
  const line = { tube: [-1, -0.5, 0, 0.5, 1].map((t) => at(t)), r: color ? [0.006, 0.013, 0.006] : [0.004, 0.0085, 0.004], color: color || 's', tone: color ? 1 : 0.5, glow };
  if (!gap) return [line];
  const y = MOUTH_Y - bend * 0.006 - gap * 0.004;
  return [line, { ball: [wide * 0.86, 0.027 * gap, 0.008], at: [off, y, skin(off, y)], color: inside || '#4a1822', glow: glow && !!inside }, ...(color ? [] : [{ ball: [wide * 0.5, 0.012 * gap, 0.007], at: [off, y - 0.012 * gap, skin(off, y) + 0.003], color: '#d06a72' }])];
}
const arcShapes = ({ color, glow }) => [{ tube: [[0.041, 0.15, 0], [0.056, 0.168, 0], [0.072, 0.173, 0], [0.088, 0.167, 0], [0.102, 0.148, 0]].map(([x, y]) => [x, y, skin(x, y) + 0.004]), r: color ? [0.006, 0.013, 0.006] : [0.004, 0.008, 0.004], mirror: true, color: color || '#2a1c1a', glow }];
const blushShapes = (paint) => { const tone = mix(paint('S').color, '#f0606a', 0.38); return [{ ball: [0.026, 0.016, 0.005], at: [0.1, 0.108, skin(0.1, 0.108) + 0.001], turn: [0, 38, 0], mirror: true, color: tone }]; };
const tearShapes = () => [{ ball: [0.013, 0.02, 0.01], color: '#9bd8ff', glow: true }];

export class Face {
  // joints: the figure's, just built. paint: its colours. own: the `face` of its parts, for a head of another shape or with a mouth of light.
  constructor(joints, paint, materials, own) {
    Object.assign(this, { own: { ...PLAIN, ...own }, joints, paint, materials, shown: null, group: new THREE.Group(), tears: [], arc: false, open: 1 });
    joints.head.add(this.group);
    this.show(NEUTRAL);
  }

  make(shapes) {
    const made = join(shapes, this.paint), g = new THREE.Group();
    for (const k of GROUPS) if (made[k]) g.add(new THREE.Mesh(made[k], this.materials[k]));
    this.group.add(g);
    return g;
  }

  dispose() {
    this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.group.clear();
  }

  show(def) {
    if (def === this.shown) return;
    this.shown = def;
    this.dispose();
    out = num(this.own.out, 0, -0.1, 0.3);
    this.arc = def.eyes?.shape === 'arc';
    if (this.own.mouth !== false) this.make(mouthShapes(def.mouth, this.own)); // a beak or a snout has its own
    this.arcs = this.arc ? this.make(arcShapes(this.own)) : null;
    if (def.blush && !this.own.color && this.own.mouth !== false) this.make(blushShapes(this.paint));
    this.tears = def.tears ? [0, 1, 2, 3].map(() => this.make(tearShapes())) : [];
  }

  // t in seconds, ease from 0 to 1. asleep: the eyes are closed, whatever the face.
  move(def, t, ease, asleep) {
    this.show(def || NEUTRAL);
    out = num(this.own.out, 0, -0.1, 0.3);
    const { eyes = {}, brows = {} } = this.shown, { eyes: lids, browL, browR } = this.joints, blink = t % 3.7 < 0.13;
    this.open += (num(eyes.open, 1, 0.05, 1.4) - this.open) * ease;
    if (lids) { if (this.arc && !asleep) lids.scale.setScalar(1e-4); else lids.scale.set(1, asleep || blink ? 0.08 : this.open, 1); } // a joint cannot be hidden, only made tiny
    if (this.arcs) this.arcs.visible = !asleep;
    const tilt = num(brows.tilt, 0, -2, 2) * 0.32, up = num(brows.up, 0, -2, 3) * 0.012, lift = num(brows.lift, 0, -2, 3) * 0.012;
    for (const [b, way] of [[browL, -1], [browR, 1]]) {
      if (!b) continue;
      b.userData.y ??= b.position.y;
      b.rotation.z += (way * tilt - b.rotation.z) * ease;
      b.position.y += (b.userData.y + up + (way < 0 ? lift : 0) - b.position.y) * ease;
    }
    this.tears.forEach((tear, i) => {
      const k = ((t * 1000) / TEAR_MS + i * 0.5 + (i % 2) * 0.23) % 1, x = (i % 2 ? -1 : 1) * CHEEK, y = 0.125 - k * 0.09;
      tear.position.set(x, y, skin(x, y) + 0.004); tear.scale.setScalar(Math.min(1, k * 5, (1 - k) * 4));
    });
  }
}
