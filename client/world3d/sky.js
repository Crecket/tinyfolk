// The sky and the light in 3D: the time of day, stars, clouds and what the weather does to them. FolkSky decides, this draws.
import * as THREE from '../vendor/three/three.module.js';
import { clamp } from '../shapes3d.js';
import { createReflections } from '../materials3d.js';
import { BEYOND } from './land.js';
import { DEFAULTS, hash, chance, spread } from './models.js';

const NIGHT = { sky: '#0d1530', sun: { color: '#8fb0ff', strength: 0.75 }, ambient: { sky: '#3c528f', ground: '#1a1c2c', strength: 0.55 }, lamps: 2.4 };
const DUSK = { sky: '#e0906a', sun: '#ff9a55' };

// The stars as the theme's `world3d.stars` wants them: over the land, or `below` it as well.
function starPlaces({ amount, colors, vary, below }) {
  const places = [], tints = [], tint = new THREE.Color();
  for (let i = 0; i < clamp(+amount || 0, 0, 6000); i++) {
    const [a, u] = below ? [spread(i, 1) * Math.PI * 2, spread(i, 2)] : [chance(`star${i}a`) * Math.PI * 2, chance(`star${i}u`)], up = below ? u * 2 - 1 : u ** 1.5, flat = Math.sqrt(1 - up * up), far = below ? 400 : 450;
    places.push(Math.cos(a) * flat * far, up * far + (below ? 0 : 6), Math.sin(a) * flat * far);
    tint.set(colors[hash(`star${i}c`) % colors.length]).multiplyScalar(1 - vary * chance(`star${i}v`));
    tints.push(tint.r, tint.g, tint.b);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
}

function createStars() {
  return new THREE.Points(starPlaces(DEFAULTS.stars), new THREE.PointsMaterial({ vertexColors: true, size: DEFAULTS.stars.size, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
}

// The theme's clouds of colour, far behind the stars and everything else. They only add light, so they are drawn after what stands in
// front of them, and cost nothing there. The picture is laid out around straight down, where the camera mostly looks.
const CLOUDS_FAR = 480;
function createClouds() {
  const dome = new THREE.SphereGeometry(CLOUDS_FAR, 36, 20), at = dome.attributes.position, uv = dome.attributes.uv;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)], flat = Math.hypot(x, z) || 1, off = Math.acos(-y / CLOUDS_FAR) * 1.2;
    uv.setXY(i, (x / flat) * off, (-z / flat) * off);
  }
  const mesh = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ map: new THREE.Texture(), side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  mesh.renderOrder = -1; mesh.frustumCulled = false; mesh.name = 'clouds'; mesh.visible = false;
  return mesh;
}

export function createSky(stage) {
  const { renderer, scene, camera, sun, ambient, view, tint, stars, clouds } = stage;

  // Only where the world floats: with ground there is no sky to see from above.
  function setClouds() {
    const made = stage.look.ground === false ? FolkSky.clouds(stage.theme, false, 512) : null, map = clouds.material.map;
    if (made && map.image !== made.canvas) {
      map.dispose();
      clouds.material.map = Object.assign(new THREE.CanvasTexture(made.canvas), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: THREE.SRGBColorSpace });
    }
    clouds.visible = !!made;
  }

  let starsFor = '';
  function setStars() {
    const now = JSON.stringify(stage.look.stars);
    if (now === starsFor) return;
    starsFor = now;
    if (!Array.isArray(stage.look.stars.colors) || !stage.look.stars.colors.length) stage.look.stars.colors = DEFAULTS.stars.colors;
    stars.geometry.dispose();
    stars.geometry = starPlaces(stage.look.stars); stars.material.size = +stage.look.stars.size || DEFAULTS.stars.size;
  }

  // Light, sky and lamps for the time of day. The same lamp in the sky is the sun by day and the moon by night.
  const light = { day: null, low: 0, from: new THREE.Vector3() };
  function setDaylight(now, dt) {
    const { hour, height, day, low, moving } = FolkSky.light(stage.theme, now), still = !moving;
    const ease = light.day === null ? 1 : 1 - Math.exp(-dt * 2.5); // a new choice fades in
    light.day = (light.day || 0) + (day - (light.day || 0)) * ease;
    light.low += (low - light.low) * ease;
    const across = ((((hour - 6) % 12) + 12) % 12 / 12) * Math.PI; // from one side to the other, once by day and once by night
    const goal = still ? new THREE.Vector3(...stage.look.sun.from) : new THREE.Vector3(-Math.cos(across), 0.35 + Math.sin(across) * 0.8, 0.55);
    if (light.from.lengthSq() === 0) light.from.copy(goal.normalize()); else light.from.lerp(goal.normalize(), ease).normalize();
    const night = { ...NIGHT, ...stage.look.night, sun: { ...NIGHT.sun, ...stage.look.night?.sun }, ambient: { ...NIGHT.ambient, ...stage.look.night?.ambient } };
    const mix = (target, a, b) => target.set(a).lerp(tint.set(b), light.day);
    const at = (a, b) => a + (b - a) * light.day;
    mix(scene.background, night.sky, stage.look.sky).lerp(tint.set(stage.look.dusk?.sky || DUSK.sky), light.low * 0.6);
    scene.fog.color.copy(scene.background);
    mix(sun.color, night.sun.color, stage.look.sun.color).lerp(tint.set(stage.look.dusk?.sun || DUSK.sun), light.low * 0.75);
    // While sun and moon trade places near the horizon, their light goes down so the shadows do not jump.
    sun.intensity = at(night.sun.strength, stage.look.sun.strength) * (still ? 1 : clamp(Math.abs(height) * 5, 0.05, 1));
    mix(ambient.color, night.ambient.sky, stage.look.ambient.sky); mix(ambient.groundColor, night.ambient.ground, stage.look.ambient.ground);
    ambient.intensity = at(night.ambient.strength, stage.look.ambient.strength);
    scene.environmentIntensity = (stage.look.ambient.reflect ?? 0.45) * at(0.3, 1);
    stars.material.opacity = Math.max(0, 1 - light.day * 1.6);
    if (stage.look.stars.always) stars.material.opacity = 1; // open space has them by day too
    stars.visible = stars.material.opacity > 0 && FolkShow.on('stars');
    if (stage.map?.shore) stage.shoreMaterial?.move(stage.map.shore, now, !FolkShow.on('surf'));
    stars.position.copy(view.target); clouds.position.copy(camera.position);
    if (stage.built.pools) { stage.built.pools.visible = FolkShow.on('lamps'); stage.built.pools.material.opacity = at(1, 0.45); }
    for (const { lamp, strength, phase, off } of stage.built.lamps) lamp.intensity = FolkShow.on('lamps') && !off ? strength * at(night.lamps, 1) * FolkSky.flicker(now, phase) : 0;
  }
  // The weather, on top of the time of day: less light, coloured air, and what falls. FolkSky decides, this draws.
  function setWeather(now) {
    const list = FolkSky.weather(stage.theme, now), air = FolkSky.air(list, now);
    sun.intensity *= 1 - air.dim; ambient.intensity = ambient.intensity * (1 - air.dim * 0.35) + air.flash * 3;
    if (air.color) scene.background.lerp(tint.set(air.color).multiplyScalar(0.15 + 0.85 * light.day), Math.max(air.dim, air.fog) * 0.8);
    scene.fog.color.copy(scene.background);
    scene.fog.near *= 1 - air.fog * 0.65; scene.fog.far *= 1 - air.fog * 0.5;
    stars.material.opacity *= 1 - Math.max(air.dim, air.fog); clouds.material.opacity = 1 - air.dim;
    for (const mesh of stage.effects.falling.values()) mesh.count = 0;
    const open = FolkSky.openTo(stage.map), grain = 1.3 / stage.looking.perUnit(); // never thinner than a pixel or so
    const reach = 8 * 1.5 ** Math.ceil(Math.log(clamp(view.dist * 1.3, 8, Math.hypot(stage.map.W, stage.map.H) + BEYOND) / 8) / Math.log(1.5));
    const area = { x: view.target.x - reach / 2, y: view.target.z - reach / 2, w: reach, h: reach };
    for (const w of list) if (w.kind.particles) stage.effects.drawFalling(w, area, open, now, grain);
  }

  function setLight() {
    scene.background = new THREE.Color(stage.look.sky);
    scene.fog.color.set(stage.look.sky);

    ambient.color.set(stage.look.ambient.sky); ambient.groundColor.set(stage.look.ambient.ground); ambient.intensity = stage.look.ambient.strength;
    makeReflections();
    scene.environment = stage.reflections.texture; scene.environmentIntensity = stage.look.ambient.reflect ?? 0.45;
  }

  function makeReflections() {
    if (stage.skyKey === stage.look.sky + stage.look.sun.color) return;
    stage.skyKey = stage.look.sky + stage.look.sun.color; stage.reflections?.dispose(); stage.reflections = createReflections(renderer, stage.look.sky, stage.look.sun.color);
  }

  return { setClouds, setStars, light, setDaylight, setWeather, setLight, makeReflections };
}

export { createStars, createClouds };
