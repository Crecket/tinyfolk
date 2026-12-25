// How a figure moves: how far every joint turns at a moment, for each thing someone can be doing.

const REST = { torso: 0, head: 0, armL: 0, armR: 0, foreL: -0.18, foreR: -0.18, legL: 0, legR: 0, shinL: 0, shinR: 0, back: 0.04 };
const wave = (t, speed, size, shift = 0) => Math.sin(t * speed + shift) * size;
// How far each joint turns: minus is forward for arms and legs, plus is forward for the torso and head, and a knee bends with plus.
// t is in seconds. up lifts the whole person, turn looks aside, sway leans from side to side.
const MOVES = {
  idle: (t) => ({ ...REST, torso: wave(t, 1.5, 0.015), head: wave(t, 1.3, 0.04), armL: wave(t, 1.5, 0.05), armR: wave(t, 1.5, 0.05, 1), turn: wave(t, 0.43, 0.35) * Math.max(0, wave(t, 0.19, 1)), sway: wave(t, 0.7, 0.02), back: 0.05 + wave(t, 1.1, 0.025) }),
  walk: (t) => {
    const s = Math.sin(t * 9), c = Math.cos(t * 9);
    return { ...REST, torso: 0.07, armL: s * 0.6, armR: -s * 0.6, foreL: -0.55 + s * 0.2, foreR: -0.55 - s * 0.2, legL: -s * 0.62, legR: s * 0.62,
      shinL: 0.12 + Math.max(0, c) * 0.95, shinR: 0.12 + Math.max(0, -c) * 0.95, back: 0.3 + Math.abs(s) * 0.1, up: Math.abs(c) * 0.03, sway: s * 0.035 };
  },
  // Sitting in or on what takes it along, with both hands in front.
  ride: (t) => ({ ...REST, torso: 0.02 + wave(t, 17, 0.006), head: -0.04 + wave(t, 1.7, 0.03), armL: -0.85 + wave(t, 2.1, 0.06), armR: -0.85 - wave(t, 2.1, 0.06), foreL: -0.55, foreR: -0.55, legL: -1.45, legR: -1.45, shinL: 0.5, shinR: 0.5, turn: wave(t, 0.6, 0.18) }),
  alert: (t) => ({ ...REST, armR: -2.75, foreR: -0.3 + wave(t, 11, 0.45), armL: 0.15, head: -0.12, legL: 0, up: Math.max(0, wave(t, 6, 0.09)) }),
  done: (t) => ({ ...REST, armL: -2.6, armR: -2.6, foreL: -0.35 + wave(t, 7, 0.2), foreR: -0.35 + wave(t, 7, 0.2, 1), head: -0.15, up: Math.max(0, wave(t, 7, 0.11)) }),
  // Sitting at a table: a long drink, then a few bites.
  eat: (t) => {
    const k = (t % 7) / 7, bump = (from, to) => (k < from || k > to ? 0 : Math.sin(((k - from) / (to - from)) * Math.PI) ** 0.6);
    const drink = bump(0.05, 0.32), bite = Math.max(bump(0.45, 0.58), bump(0.66, 0.79));
    return { ...REST, torso: 0.06 - drink * 0.08, armR: -0.5 - drink * 0.65, foreR: -1.05 - drink * 0.95, armL: -0.55 - bite * 0.45, foreL: -0.8 - bite * 1.25, head: 0.1 - drink * 0.3 + bite * 0.1 + (k > 0.8 ? wave(t, 9, 0.03) : 0), turn: k > 0.8 ? 0.3 : 0, legL: -1.5, legR: -1.5, shinL: 1.4, shinR: 1.4 };
  },
  // Holding something out, or taking it.
  give: (t) => ({ ...REST, torso: 0.1, armL: -0.95, armR: -0.95, foreL: -0.5 + wave(t, 2, 0.05), foreR: -0.5 + wave(t, 2, 0.05), head: 0.12 }),
  lie: (t) => ({ ...REST, torso: wave(t, 1.1, 0.012), head: 0.12, armL: -0.55, armR: -0.55, foreL: -1.0, foreR: -1.0, turn: 0.25 * Math.sign(wave(t, 0.09, 1)) }),
  // Wings that beat, for one that travels with `move: "fly"`.
  fly: (t) => { const s = Math.sin(t * 13); return { ...REST, torso: 0.22, head: -0.2, armL: 0, armR: 0, foreL: 0, foreR: 0, spread: 0.95 + s * 0.75, legL: 0.25, legR: 0.25, up: -s * 0.05, back: 0.1 }; },
  sleep: (t) => ({ ...REST, torso: 0.12 + wave(t, 1.2, 0.02), head: 0.42 + wave(t, 1.2, 0.05), armL: -0.35, armR: -0.35, foreL: -0.7, foreR: -0.7, legL: -1.5, legR: -1.5, shinL: 1.4, shinR: 1.4 }),
};
// While working, the move comes from the theme's `tools`, or else from the held tool's `pose`; without a tool the person talks with its
// hands. A move with a beat gets t in its own turns (see FolkEffects.beats), so effects can fall on the strike.
// How one with a body of its own kind goes about, from the `gait` of its body: `glide` hangs above the floor and has no legs to walk
// with, `stiff` walks with its arms straight ahead. Each changes the moves it names.
const GAITS = {
  glide: { lift: 0.1, walk: (t) => ({ ...REST, torso: 0.2, head: -0.12, armL: -1.15 + wave(t, 2.6, 0.12), armR: -1.15 + wave(t, 2.6, 0.12, 1.2), foreL: -0.35, foreR: -0.35, back: 0.35, sway: wave(t, 2.1, 0.06) }) },
  stiff: { lift: 0, walk: (t) => ({ ...MOVES.walk(t * 0.72), torso: 0.02, armL: -1.5 + wave(t, 4, 0.06), armR: -1.42 + wave(t, 4, 0.06, 1.5), foreL: -0.08, foreR: -0.08, sway: wave(t, 6.5, 0.09) }) },
};
const BEATS = new Set(['swing', 'drill', 'cast', 'jump']);
const POSES = {
  swing: (t) => {
    const k = t % 1, up = k < 0.62 ? Math.sin((k / 0.62) * Math.PI * 0.5) : Math.max(0, 1 - ((k - 0.62) / 0.16) ** 2);
    return { ...REST, torso: 0.2 - up * 0.24, armR: -0.6 - up * 1.6, foreR: -0.35 - up * 0.85, armL: -0.45, foreL: -0.8, head: 0.12, legL: -0.18, legR: 0.14, shinL: 0.14, turn: 0.1 };
  },
  // Pushes the tool forward and shakes with it, then takes it back.
  drill: (t) => {
    const k = t % 1, on = k < 0.75 ? 1 : 0, shake = on * Math.sin(t * 190) * 0.025;
    return { ...REST, torso: 0.16 + on * 0.06, armR: -0.75 - on * 0.2 + shake, foreR: -0.75 + on * 0.25, armL: -0.8 + shake, foreL: -0.95, head: 0.2, legL: -0.2, legR: 0.16, shinL: 0.16 };
  },
  // Lifts the tool high and holds it there for a moment.
  cast: (t) => {
    const k = t % 1, up = Math.sin(Math.min(1, k / 0.7) * Math.PI * 0.5) * (k > 0.9 ? (1 - k) * 10 : 1);
    return { ...REST, torso: -0.05 * up, armR: -0.9 - up * 1.15, foreR: -0.5, armL: -0.3 - up * 0.6, foreL: -0.6, head: -0.15 * up, sway: Math.sin(t * 6) * 0.02 };
  },
  // Bends the knees, is in the air with arms and knees up, and bends them again where it lands. FolkEffects.jump moves it.
  jump: (t) => {
    const k = t % 1, L = FolkEffects.STRIKE, air = k > 0.24 && k < L ? Math.sin(((k - 0.24) / (L - 0.24)) * Math.PI) : 0, crouch = air ? 0 : k <= 0.24 ? Math.sin((k / 0.24) * Math.PI) : Math.max(0, 1 - (k - L) / 0.16);
    return { ...REST, torso: 0.05 + crouch * 0.25, armL: -0.3 - air * 2.1, armR: -0.3 - air * 2.1, foreL: -0.5, foreR: -0.5, legL: -crouch * 0.7 - air * 0.75, legR: -crouch * 0.7 - air * 0.45, shinL: crouch * 1.3 + air * 1.2, shinR: crouch * 1.3 + air * 0.9, head: crouch * 0.12 - air * 0.12, up: -crouch * 0.07 };
  },
  hold: (t) => ({ ...REST, armL: -0.45, armR: -0.45, foreL: -1.15, foreR: -1.15, head: 0.3 + wave(t, 0.9, 0.05), turn: wave(t, 1.4, 0.09), sway: wave(t, 0.6, 0.02) }),
  look: (t) => ({ ...REST, armR: -1.5, foreR: -0.9, armL: -0.25, foreL: -0.9, head: -0.03, twist: wave(t, 0.7, 0.4) }),
  write: (t) => ({ ...REST, torso: 0.14, armR: -0.5 + wave(t, 2.3, 0.05), foreR: -0.85 + wave(t, 13, 0.07), armL: -0.45, foreL: -0.75, head: 0.3, turn: -0.1 + wave(t, 2.3, 0.05) }),
  talk: (t) => ({ ...REST, armR: -0.4 + wave(t, 2.6, 0.2), foreR: -1.05 + wave(t, 2.6, 0.35, 0.6), armL: -0.3 + wave(t, 2.1, 0.15, 2), foreL: -0.8 + wave(t, 2.1, 0.3, 2.5), head: wave(t, 1.7, 0.07), turn: wave(t, 0.8, 0.22), sway: wave(t, 1.1, 0.025) }),
};

export { REST, wave, MOVES, GAITS, BEATS, POSES };
