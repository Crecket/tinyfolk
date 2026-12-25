// The people: a Figure is built from the shapes of its look and moves its joints, a Cutout is its flat picture standing up.
import * as THREE from '../vendor/three/three.module.js';
import { join, rig, casterOf, GROUPS, FAR } from '../shapes3d.js';
import { SHADOW_LAYER } from '../pieces3d.js';
import { Face } from '../face3d.js';
import { T, models, modelsVersion, hash, painter } from './models.js';
import { REST, wave, MOVES, GAITS, BEATS, POSES } from './moves.js';

const SIDES = ['arm', 'fore', 'leg', 'shin', 'brow']; // joints that come in a left and a right
const SEAT = 0.05; // how far a sitting figure's hips are above the seat
const MAX_JETS = 4;
const FLOOR_SEAT = 0.03; // sitting on the ground
// The pieces of a body that falls apart, parents first. order: which comes back when, low: how high its joint lies above the floor,
// lies: how it is turned there (forward, round, and whether round is a matter of chance).
const PIECES = {
  torso: { order: 0.4, low: 0.13, lies: [-1.45, 0.5, false] }, head: { order: 1, low: 0.0, lies: [0, 0.35, false] },
  armL: { order: 0.6, low: 0.045, lies: [1.5, 0, true] }, foreL: { order: 0.72, low: 0.045, lies: [1.5, 0, true] }, armR: { order: 0.64, low: 0.045, lies: [1.5, 0, true] }, foreR: { order: 0.76, low: 0.045, lies: [1.5, 0, true] },
  legL: { order: 0.12, low: 0.06, lies: [1.5, 0, true] }, shinL: { order: 0, low: 0.06, lies: [1.5, 0, true] }, legR: { order: 0.16, low: 0.06, lies: [1.5, 0, true] }, shinR: { order: 0.04, low: 0.06, lies: [1.5, 0, true] },
};
const ONE = new THREE.Vector3(1, 1, 1);

// A part's shapes for each joint. A part can be `like` another, and take over only some of its joints.
function shapesOf(id, seen = []) {
  const part = models.parts[id];
  if (!part || seen.includes(id)) return {};
  const { like, ...own } = part;
  return like ? { ...shapesOf(like, [...seen, id]), ...own } : own;
}

// What a part says about the whole of whoever wears it: `gait` or `face`. Undefined when it says nothing.
function ownOf(id, key, seen = []) {
  const part = models.parts[id];
  return !part || seen.includes(id) ? undefined : part[key] !== undefined ? part[key] : ownOf(part.like, key, [...seen, id]);
}

// Hair under a hat: strands that end above the brim are left out, the others start below it.
function underHat(list, brim) {
  if (brim === Infinity) return list;
  return list.filter((s) => !s.tube || s.tube.at(-1)[1] < brim)
    .map((s) => (s.tube ? { ...s, tube: s.tube.map(([x, y, z]) => [x, Math.min(y, brim), z]) } : s));
}

const HEAD = new Set(['head', 'eyes', 'brow']);

class Figure {
  constructor(materials) {
    this.materials = materials;
    this.root = new THREE.Group(); this.root.name = 'people';
    this.body = new THREE.Group(); this.body.rotation.order = 'YXZ'; // turn first, then lean
    this.root.add(this.body);
    this.key = '';
    this.level = FAR;
    this.bodies = new Map(); // level -> the meshes of what it wears now
    this.heading = 0;
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.46, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.disc.position.y = 0.025;
    this.root.add(this.disc);
    this.jet = new THREE.InstancedMesh(new THREE.ConeGeometry(0.045, 0.5, 10).rotateX(Math.PI).translate(0, -0.25, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }), MAX_JETS);
    this.jet.rotation.order = 'YXZ'; this.jet.frustumCulled = false; this.jet.visible = false;
    this.root.add(this.jet);
  }

  // Builds the joints from the person's parts, with the detail of `level`. A tool sits in the right hand.
  dress(look, prop, level) {
    if (this.wears(look, prop, level)) return;
    if (this.key !== this.keyFor(look, prop)) this.outfit(look, prop);
    if (!this.bodies.has(level)) this.bodies.set(level, this.bodyOf(level));
    this.level = level;
    for (const [l, meshes] of this.bodies) for (const mesh of meshes) mesh.visible = l === level;
    if (this.face) this.face.group.visible = level !== FAR; // too small to see from there
  }

  // One body for all joints together: every point follows its own joint, so a person is a few draw calls at most.
  bodyOf(level) {
    const skeleton = this.skeleton ||= new THREE.Skeleton(this.worn.map((w) => w.joint), this.worn.map(() => new THREE.Matrix4()));
    const made = rig(this.worn.map((w) => join(w.shapes, this.paint, { detail: level, flip: w.flip }))), caster = casterOf(rig(this.worn.map((w) => join(w.shapes, this.paint, { detail: level - 1, flip: w.flip })))); // a shadow has no small details
    const list = GROUPS.filter((k) => made[k]).map((k) => { const mesh = new THREE.SkinnedMesh(made[k], this.materials[k]); mesh.receiveShadow = k === 'solid' || k === 'metal'; return mesh; });
    if (caster) { const mesh = new THREE.SkinnedMesh(caster, this.materials.solid); mesh.castShadow = true; mesh.layers.set(SHADOW_LAYER); list.push(mesh); }
    for (const mesh of list) { mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.3); this.root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4()); }
    return list;
  }

  outfit(look, prop) {
    this.key = this.keyFor(look, prop);
    this.body.scale.set(look.build || 1, look.height || 1, look.build || 1); // some are a little taller or broader than others
    const before = this.joints || {};
    this.undress();
    const shapes = {};
    const worn = [...look.layers, ...(look.also || [])];
    const brim = Math.min(...worn.map((id) => models.parts[id]?.brim ?? Infinity));
    const layers = worn.map((id) => (id.startsWith('body/') && !models.parts[id] ? 'body/base' : id));
    const creature = layers.some((id) => id.startsWith('creature/') && models.parts[id]);
    for (const id of layers) for (const [joint, list] of Object.entries(shapesOf(id))) {
      if (creature && id.startsWith('body/') && HEAD.has(joint)) continue; // it brings a head of its own
      if (Array.isArray(list)) (shapes[joint] ||= []).push(...(id.startsWith('hair/') ? underHat(list, brim) : list));
    }
    const tool = models.parts[`prop/${prop}`];
    this.pose = POSES[tool?.pose] ? tool.pose : 'talk';
    if (tool) shapes.hand = tool.hand;
    const eyes = models.eyes[hash(look.id + 'eyes') % (models.eyes.length || 1)];
    const paint = painter({ ...look.colors, I: look.colors.I || eyes || '#5a4630' }, models.grain);
    this.paint = look.shades ? (key) => { const p = paint(key); return { ...p, color: globalThis.FolkSprite.inShades(p.color, look.shades) }; } : paint; // models have colours of their own too
    this.joints = {}; this.worn = []; // worn: what sits on each joint
    for (const [name, def] of Object.entries(models.joints)) {
      const sided = SIDES.includes(name);
      for (const side of sided ? ['L', 'R'] : ['']) {
        const g = this.joints[name + side] = new THREE.Group(), [x, y, z] = def.at;
        g.position.set(side === 'R' ? -x : x, y, z);
        const old = before[name + side];
        if (old) { g.rotation.copy(old.rotation); g.scale.copy(old.scale); }
        this.worn.push({ joint: g, shapes: shapes[name], flip: side === 'R' });
        (this.joints[def.in + side] || this.joints[def.in] || this.body).add(g);
      }
    }
    const own = (key) => worn.map((id) => ownOf(id, key)).findLast((v) => v !== undefined);
    this.face = this.joints.head && shapes.brow ? new Face(this.joints, this.paint, this.materials, own('face')) : null;
    this.gait = GAITS[own('gait')] || null;
    this.whole = null;
    this.placeJets(worn.flatMap((id) => shapesOf(id).jet || []));
    this.hip = models.joints.leg?.at[1] || 0.35;
  }

  // The flames of one that flies come out of the nozzles its parts name in `jet`, counted from the joint of the back.
  placeJets(nozzles) {
    const list = (nozzles.length ? nozzles : [[0, -0.2, -0.1]]).slice(0, MAX_JETS), middle = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const n of list) middle.add(new THREE.Vector3(...n).divideScalar(list.length));
    list.forEach((n, i) => this.jet.setMatrixAt(i, m.makeTranslation(...new THREE.Vector3(...n).sub(middle))));
    this.jet.count = list.length; this.jet.instanceMatrix.needsUpdate = true;
    const { torso, back } = models.joints;
    this.nozzle = middle.add(new THREE.Vector3(...(torso?.at || [0, 0.34, 0]))).add(new THREE.Vector3(...(back?.at || [0, 0.265, -0.1])));
  }

  keyFor(look, prop) { return `${look.key}|${prop || ''}|${modelsVersion}`; }
  wears(look, prop, level) { return this.level === level && this.bodies.has(level) && this.key === this.keyFor(look, prop); }

  undress() {
    for (const mesh of [...this.bodies.values()].flat()) { mesh.geometry.dispose(); this.root.remove(mesh); }
    this.bodies.clear();
    this.skeleton?.dispose(); this.skeleton = null;
    this.face?.dispose(); this.face = null;
    this.body.clear();
  }

  move(f, t, dt, seat) {
    const pose = POSES[f.tool?.move] ? f.tool.move : this.pose;
    this.putTogether();
    const gait = this.gait, goal = f.ride && f.state === 'idle' ? MOVES.ride(t) : f.state === 'work' ? POSES[pose](BEATS.has(pose) ? t * (f.tool?.rate || FolkEffects.MOVES[pose]) : t) : (gait?.[f.state] || MOVES[f.state] || MOVES.idle)(t);
    if (f.carry) Object.assign(goal, { armL: -0.6, armR: -0.6, foreL: -1, foreR: -1 }); // walks with it in both hands
    if (f.state === 'sleep' && seat === undefined) goal.shinL = goal.shinR = 0.08; // legs out on the ground
    const ease = 1 - Math.exp(-dt * 16), j = this.joints;
    const lying = f.state === 'lie', tall = this.body.scale.y;
    const to = (joint, axis, value) => { if (joint) joint.rotation[axis] += (value - joint.rotation[axis]) * ease; };
    if (f.droop && f.state !== 'lie') { goal.head = (goal.head || 0) + 0.45 * f.droop; goal.torso = (goal.torso || 0) + 0.16 * f.droop; } // tired: hangs its head
    for (const name of Object.keys(REST)) to(j[name], 'x', goal[name]);
    to(j.head, 'y', goal.turn || 0);
    to(j.torso, 'y', goal.twist || 0);
    to(j.torso, 'z', goal.sway || 0);
    to(j.armL, 'z', 0.13 + (goal.spread || 0)); to(j.armR, 'z', -0.13 - (goal.spread || 0));
    const asleep = f.state === 'sleep' || lying;
    if (this.face) this.face.move(f.face, t, ease, asleep);
    else if (j.eyes) j.eyes.scale.y = asleep || t % 3.7 < 0.13 ? 0.08 : 1;
    this.body.rotation.x += ((lying ? -Math.PI / 2 : f.float && f.walking && f.state !== 'fly' ? 0.6 : 0) - this.body.rotation.x) * ease; // one that flies leans into it
    const sit = f.state === 'sleep' || f.state === 'eat' ? (seat ?? FLOOR_SEAT) / f.size + SEAT - this.hip * tall : f.ride ? f.ride.seat + SEAT - this.hip * tall + f.ride.lift + (f.ride.lift ? wave(t, 1.9, 0.05) : 0) : 0;
    // In bed the head goes on the pillow, however long the person is.
    const hangs = gait?.lift && !lying && !f.float && !f.act ? gait.lift + wave(t, 1.7, 0.035) : 0;
    this.body.position.y += ((lying ? 0.1 : 0) + hangs + (f.float ? 0.45 + wave(t, 2.4, 0.06) : 0) + (goal.up || 0) + sit - this.body.position.y) * ease;
    this.body.position.z += ((lying ? 1.08 * tall - 0.36 / f.size : 0) - this.body.position.z) * ease;
    if (f.act) this.takeApart(f.act);
    this.jet.position.copy(this.nozzle).multiply(this.body.scale).applyEuler(this.body.rotation).add(this.body.position); this.jet.rotation.x = this.body.rotation.x;
  }

  // A stunt from FolkActs, on top of how it stands. What it moves is put back before the next frame.
  takeApart(act) {
    const A = globalThis.FolkActs, { x, y } = this.body.scale;
    this.whole = { scale: this.body.scale.clone(), y: this.body.position.y, joints: [] };
    if (act.move === 'melt') { const { tall, wide } = A.puddle(act); this.body.scale.set(x * wide, y * tall, x * wide); this.body.position.y *= tall; return; }
    if (act.move === 'spin') { this.whole.turn = this.body.rotation.y; this.body.rotation.y += A.spun(act); return; }
    const keep = (joint) => this.whole.joints.push({ joint, at: joint.position.clone(), turn: joint.quaternion.clone() });
    if (act.move === 'pop') { const head = this.joints.head, { up, turn } = A.headOff(act); if (head) { keep(head); head.position.y += up; head.rotation.y += turn; } return; }
    const floor = -this.body.position.y / y, spaces = new Map([[this.body, new THREE.Matrix4()]]);
    this.body.rotation.z = A.shiver(act) * 0.05;
    Object.entries(PIECES).forEach(([name, { order, low, lies }], i) => {
      const joint = this.joints[name];
      if (!joint) return;
      keep(joint); joint.updateMatrix();
      const parent = spaces.get(joint.parent) || spaces.get(this.body), { down, away, up } = A.piece(act, order, i), round = (i * 2.4 + act.seed) % (Math.PI * 2), far = (0.14 + 0.3 * ((i * 0.37 + act.seed) % 1)) * away;
      const now3 = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
      new THREE.Matrix4().multiplyMatrices(this.whole.bodies?.get(joint.parent) || new THREE.Matrix4(), joint.matrix).decompose(now3, turn, size);
      (this.whole.bodies ||= new Map()).set(joint, new THREE.Matrix4().compose(now3, turn, ONE)); // where it would be if it were whole
      const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(lies[0], lies[2] ? round : lies[1], 0, 'YXZ'));
      const at = new THREE.Vector3(now3.x + (Math.cos(round) * far - now3.x * 0.4 * away), now3.y + (floor + low - now3.y) * down + up, now3.z + (Math.sin(round) * far - now3.z * 0.4 * away));
      const world = new THREE.Matrix4().compose(at, turn.slerp(lying, Math.min(1, down * 1.15)), ONE);
      spaces.set(joint, world);
      new THREE.Matrix4().copy(parent).invert().multiply(world).decompose(joint.position, joint.quaternion, size);
    });
  }
  putTogether() {
    if (!this.whole) return;
    const { scale, joints, turn } = this.whole;
    this.body.scale.copy(scale); this.body.rotation.z = 0; if (turn !== undefined) this.body.rotation.y = turn;
    for (const { joint, at, turn: q } of joints) { joint.position.copy(at); joint.quaternion.copy(q); }
    this.whole = null;
  }

  dispose() { this.undress(); this.jet.dispose(); for (const o of [this.disc, this.jet]) { o.geometry.dispose(); o.material.dispose(); } }
}

// The pixel folk as they are, standing in the 3D world and always facing the camera.
class Cutout {
  constructor() {
    this.root = new THREE.Group();
    const S = globalThis.FolkSprite, full = S.SIZE + 2 * S.PAD;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = full;
    this.texture = pixelTexture(this.canvas);
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, alphaTest: 0.5 }));
    this.sprite.center.set(0.5, S.PAD / full);
    this.sprite.scale.setScalar((full / T) * 1.2);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.disc.position.y = 0.025;
    this.root.add(this.sprite, this.disc);
    this.heading = 0;
  }
  dress(look, prop) { this.look = look; this.prop = prop; }
  move(f, t, dt, seat, camera) {
    const S = globalThis.FolkSprite, frame = S.frameAt(f.state, t * 1000);
    const facing = Math.sin(this.heading - camera) < 0 ? 'left' : 'right';
    const key = [this.look.key, f.state, frame % 64, facing, this.prop].join('|');
    if (key === this.key) return;
    this.key = key;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    S.draw(ctx, this.look, { state: f.state, frame, facing, x: S.PAD, y: S.PAD, prop: this.prop });
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); this.sprite.material.dispose(); this.disc.geometry.dispose(); this.disc.material.dispose(); }
}
function pixelTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export { pixelTexture, Cutout, Figure };
