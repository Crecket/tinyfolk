// The surfaces of the 3D world. Wood, stone, cloth, hair, leaves, skin and hull panels are worked out in the shader, so there are no
// picture files and close-ups stay sharp. The kinds are GRAINS in shapes3d.js.
import * as THREE from './vendor/three/three.module.js';

const NOISE = `
  varying vec3 vGrainAt; varying float vGrain;
  float rnd(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(rnd(i), rnd(i + vec3(1,0,0)), f.x), mix(rnd(i + vec3(0,1,0)), rnd(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(rnd(i + vec3(0,0,1)), rnd(i + vec3(1,0,1)), f.x), mix(rnd(i + vec3(0,1,1)), rnd(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // Fades a pattern out where it would be finer than a pixel, so it does not flicker from far away.
  float seen(vec3 p) { vec3 w = fwidth(p); return 1. - smoothstep(.35, 1., max(w.x, max(w.y, w.z))); }
  float layer(vec3 p) { float s = seen(p); return s > .01 ? (noise3(p) - .5) * s : 0.; }
  // x: lighter or darker, y: height in tiles, z: change in roughness.
  vec3 grainOf(vec3 p, float kind) {
    if (kind < .5) return vec3(0.);
    if (kind < 1.5) { float a = layer(p * vec3(2.5, 26., 26.)), b = layer(p * vec3(7., 90., 90.)); return vec3(a * .42 + b * .22, a * .004 + b * .0015, a * .1); }
    if (kind < 2.5) { float a = layer(p * 5.), b = layer(p * 17.), c = layer(p * 60.); return vec3(a * .22 + b * .2 + c * .16, a * .012 + b * .006 + c * .0015, 0.); }
    if (kind < 3.5) { vec3 q = p * 420.; float weave = sin(q.x * 2.) * sin(q.y * 2.) * seen(q * .7); return vec3(layer(p * 11.) * .14 + layer(p * 38.) * .06 + weave * .05, weave * .00012, 0.); }
    if (kind < 4.5) { float a = layer(p * vec3(6., 60., 60.)), b = layer(p * vec3(12., 170., 170.)); return vec3(a * .36 + b * .28, a * .002 + b * .001, -a * .3); }
    if (kind < 5.5) { float a = layer(p * 7.), b = layer(p * 26.); return vec3(a * .4 + b * .45, a * .02 + b * .016, 0.); }
    if (kind < 6.5) return vec3(layer(p * 9.) * .05, 0., layer(p * 40.) * .15);
    if (kind > 7.5) { // a floor of long boards in one sheet, each a little lighter or darker, with narrow gaps
      vec2 b = p.xz * vec2(.9, 7.4); b.x += rnd(vec3(floor(b.y), 2., 9.)); vec2 g = min(fract(b), 1. - fract(b)) * vec2(8.2, 1.), f = fwidth(b) * vec2(8.2, 1.) + .01;
      float gap = (1. - smoothstep(.02, .03 + max(f.x, f.y), min(g.x, g.y))) * seen(vec3(b * .8, 0.)), board = rnd(vec3(floor(b), 6.)) - .5, a = layer(p * vec3(6., 60., 60.));
      return vec3(board * .2 * seen(vec3(b * .5, 0.)) + a * .3 - gap * .42, -gap * .004 + a * .002, a * .1);
    }
    vec2 q = p.xy * vec2(.4, 1.); q.x += rnd(vec3(floor(q.y), 5., 1.)); // long painted plates, with seams between them
    vec2 e = min(fract(q), 1. - fract(q)) * vec2(2.5, 1.), w = fwidth(p.xy) + .004;
    float seam = (1. - smoothstep(.008, .008 + max(w.x, w.y), min(e.x, e.y))) * seen(p * 6.), plate = rnd(vec3(floor(q), 3.)) - .5;
    return vec3(plate * .09 * seen(p * 2.) - seam * .3, -seam * .003, -.38 + plate * .1);
  }
`;

function addGrain(material, blocks) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float grain; varying vec3 vGrainAt; varying float vGrain;
        ${blocks ? 'attribute vec3 cut;' : 'attribute vec3 grainAt;'}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        ${blocks ? 'vec3 blockSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); objectNormal *= blockSize;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${blocks ? `vec3 size3 = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          transformed += cut * min(.022, .25 * min(size3.x, min(size3.y, size3.z))) / size3;
          vec3 g3 = transformed * size3; vGrainAt = (size3.z > size3.x ? g3.zxy : g3) + fract(instanceMatrix[3].xyz * 7.31) * 9.;` : 'vGrainAt = grainAt;'}
        vGrain = grain;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n vec3 grained = grainOf(vGrainAt, vGrain); diffuseColor.rgb *= 1. + grained.x;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + grained.z, .05, 1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px);
        float det = dot(px, rx) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(grained.y) * rx + dFdy(grained.y) * ry));`);
  };
  material.customProgramCacheKey = () => (blocks ? 'grain-blocks' : 'grain');
  return material;
}

export function createMaterials() {
  return {
    solid: addGrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }), false),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, transparent: true, opacity: 0.28, depthWrite: false }),
    tile: addGrain(new THREE.MeshStandardMaterial({ roughness: 0.85 }), true),
  };
}

// Ground with a coast: land, then bands of water that go over into each other, with foam that comes and goes and ripples further out. The mesh
// says per point how far from the coast it is (`sea`, below 0 on land); the colours come from `shore`, see FolkShore.settings.
export function createShoreMaterial() {
  const color = () => new THREE.Color(), uniforms = {
    land: { value: color() }, wet: { value: color() }, deep: { value: color() }, foam: { value: color() }, ripple: { value: color() },
    bands: { value: [0, 1, 2, 3].map(color) }, ends: { value: new THREE.Vector4() }, amounts: { value: new THREE.Vector4() }, // foam, ripples, wet
    clock: { value: new THREE.Vector4() }, // when the foam is where, how far the ripples went, where the water starts below a cliff, and how much it shines
    cliff: { value: color() }, path: { value: color() }, billows: { value: 0 },
  };
  const material = addGrain(new THREE.MeshStandardMaterial({ roughness: 0.8 }), false), grain = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    grain(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n attribute float sea, path; varying float vSea, vPath; varying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSea = sea; vPath = path; vGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n uniform vec3 land, wet, deep, foam, ripple, cliff, path, bands[4]; uniform vec4 ends, amounts, clock; uniform float billows; varying float vSea, vPath; varying vec2 vGround;')
      .replace('#include <roughnessmap_fragment>', `
        float soft = fwidth(vSea) + .015, n2 = noise3(vec3(vGround * 2.3, 7.));
        float s = vSea + (n2 - .5) * .16, dry = 1. - smoothstep(-soft, soft, s);
        float rock = clock.z > 0. ? (1. - smoothstep(-soft, soft + .12, s - clock.z)) * (1. - dry) : 0.; s = dry > .5 ? s : s - clock.z;
        if (amounts.w > .5 && s > 0.) discard;
        float drift = billows > 0. && dry < 1. && s < ends.w + billows ? (noise3(vec3(vGround * vec2(.16, .3) + vec2(clock.y * .12, 0.), clock.y * .1)) * .7 + noise3(vec3(vGround * vec2(.5, .9) + vec2(clock.y * .2, 0.), 5. + clock.y * .16)) * .3 - .5) * 2. * billows : 0.;
        vec3 water = bands[0]; float from = 0.;
        for (int i = 0; i < 4; i++) { vec3 next = i < 3 ? bands[i + 1] : deep; float mid = ends[i], half_ = (mid - from) * .5; water = mix(water, next, smoothstep(mid - half_ * 1.8, mid, s + drift)); from = mid; }
        if (amounts.y > 0.) { // noise is what costs time here, so none where it does not show
          vec2 r = vGround * vec2(.8, 3.6) + vec2(clock.y, sin(clock.y * .7) * .3); float crest = noise3(vec3(r, clock.y * .35)) - .5, w = fwidth(crest) + .02;
          water = mix(water, ripple, (1. - smoothstep(w * .4, w * 1.6, abs(crest))) * smoothstep(.45, .7, noise3(vec3(vGround * vec2(.35, .8), 3. + clock.y * .2))) * smoothstep(.5, 1.6, s) * amounts.y * (1. - smoothstep(.12, .5, w)) * (1. - smoothstep(ends.w * .75, ends.w, s)));
        }
        if (rock > 0.) water = mix(water, cliff * (.72 + .56 * noise3(vec3(vGround * 3.1, vSea * 5.))), rock);
        diffuseColor.rgb = mix(water, mix(mix(path, land, smoothstep(-.06, .06, vPath + (n2 - .5) * .25)), wet, smoothstep(-.34, -.16, s) * amounts.z) * (1. + grained.x), dry);
        grained.yz *= max(dry, rock);
        if (amounts.x > 0.) {
          float out_ = .1 + .3 * (.5 - .5 * cos((clock.x + noise3(vec3(vGround * .9, 1.)) * .4) * 6.2832)), wide = .13 * n2 + .01;
          diffuseColor.rgb = mix(diffuseColor.rgb, foam, (1. - smoothstep(wide - soft, wide + soft, abs(s - out_))) * amounts.x);
        }
        #include <roughnessmap_fragment>
        roughnessFactor = mix(mix(mix(roughnessFactor, .42, clock.w * (1. - rock)), roughnessFactor, smoothstep(ends.w * .6, ends.w, s)), roughnessFactor, dry);`);
  };
  material.customProgramCacheKey = () => 'shore';
  // shore: what FolkShore worked out. land and deep: the colours of its tile and of the outside.
  material.paint = (shore, land, deep, sea, path) => {
    const base = uniforms.deep.value.set(deep), bands = shore.water, last = bands.at(-1);
    uniforms.land.value.set(land); uniforms.wet.value.set(shore.wet || land); uniforms.foam.value.set(shore.foam?.color || land); uniforms.ripple.value.set(shore.ripples?.color || deep);
    for (let i = 0; i < 4; i++) { const b = bands[i]; uniforms.bands.value[i].copy(base); if (b) uniforms.bands.value[i].lerp(new THREE.Color(b.color), b.strength); uniforms.ends.value.setComponent(i, b?.to ?? (last?.to || 1) + 0.01 * i); }
    uniforms.path.value.set(path || land); uniforms.billows.value = shore.billows;
    uniforms.cliff.value.set(shore.cliff || land); uniforms.clock.value.z = shore.lean; uniforms.clock.value.w = shore.shine;
    uniforms.amounts.value.set(shore.foam ? 0.92 : 0, shore.ripples?.strength || 0, shore.wet ? 1 : 0, sea ? 0 : 1);
  };
  material.move = (shore, now, still) => { uniforms.clock.value.x = still ? 0.3 : (now / 1000 / (shore.foam?.seconds || 6)) % 1000; uniforms.clock.value.y = still ? 0 : (now / 1000 % 3600) * 0.12; };
  return material;
}

// A simple sky with a warm sun and dark ground, for metal to reflect.
export function createReflections(renderer, sky, sun) {
  const scene = new THREE.Scene(), made = [];
  const add = (geometry, color, strength, at) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.fromArray(at); mesh.lookAt(0, 0, 0); scene.add(mesh); made.push(geometry, material);
  };
  add(new THREE.SphereGeometry(20, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), sky, 0.7, [0, 0, 0]);
  add(new THREE.SphereGeometry(20, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#4a3d30', 0.5, [0, 0, 0]);
  add(new THREE.PlaneGeometry(9, 9), sun, 7, [-8, 12, 9]);
  add(new THREE.PlaneGeometry(4, 14), '#ffffff', 2.5, [14, 5, 4]);
  add(new THREE.PlaneGeometry(12, 3), '#ffffff', 1.6, [0, 6, -14]);
  const maker = new THREE.PMREMGenerator(renderer), target = maker.fromScene(scene, 0.03);
  maker.dispose();
  for (const m of made) m.dispose();
  return target;
}
