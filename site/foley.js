import { layer as L, scene } from '../src/studio/foleyLab/scenes.js'

// Work in the picture's frame numbers. The map pins every contact while
// allowing the editor to vary pitch, level and texture on subsequent takes.
function events(label, type, frames, duration, gain, opts = {}, fps = 24) {
  const { weights = [], ...params } = opts
  const first = frames[0],
    length = frames.at(-1) - first
  return L(label, type, first / fps, duration, gain, {
    ...params,
    count: frames.length,
    span: length / fps,
    map: frames.map((n, i) => [(n - first) / (length || 1), weights[i] ?? 1]),
  })
}
function project(title, description, seconds, seed, master, layers, fps = 24) {
  return {
    ...scene(),
    title,
    description,
    film: '',
    offset: 0,
    frame: 0,
    seconds,
    fps,
    master,
    seed,
    serial: layers.length,
    layers: layers.map((l, i) => ({ ...l, id: 'layer' + (i + 1) })),
  }
}

function vanta() {
  return project('Vanta 35', 'Silver & spring', 20, 3502, 5, [
    L('Lens approach', 'velour', 0.05, 1.89, -7, { sweep: 0.72, pitch: -6 }),
    L('Helicoid', 'helical', 34 / 24, 35 / 24, -4, { pan: -0.17, pitch: -3 }),
    events('Dial detents', 'click', [69, 73, 76, 78, 80, 82, 84, 86, 88, 90, 92, 95, 99], 0.077, -2, {
      weights: [0.58, 0.67, 0.88, 0.92, 0.95, 0.93, 0.88, 1, 0.9, 0.82, 0.72, 0.79, 1],
      pan: 0.27,
      pitch: -4,
      jitter: 0.12,
    }),
    events('Dial stops', 'flange', [68, 99], 0.19, -5, { weights: [0.51, 1], pitch: 4, pan: 0.18 }),
    events('Leaf travel', 'iris', [103, 114, 257, 267], 0.33, -2, {
      weights: [1, 0.7, 0.84, 0.58],
      pitch: -5,
      pan: -0.12,
    }),
    events('F-stop', 'escapement', [111, 129, 257, 274], 0.081, 1, { pitch: -7, pan: -0.08 }),
    events('Reveal', 'velour', [119, 256, 392], 1.19, -6, {
      pitch: -9,
      sweep: -0.6,
      weights: [0.85, 0.93, 0.66],
    }),
    events('Body resonance', 'thump', [137, 267, 411], 0.62, -11, { pitch: 4, weights: [0.55, 1, 0.54] }),
    L('Fine focus', 'helical', 137 / 24, 69 / 24, -10, { pitch: -6, sweep: 0.32 }),
    L('Barrel return', 'helical', 10, 86 / 24, -9, { pitch: -9, sweep: -0.25 }),
    events('Half press', 'click', [252, 257], 0.12, 1, { pan: 0.11, pitch: -8, weights: [1, 0.75] }),
    L('Leaf shutter', 'leaf', 266 / 24, 0.435, 1, { lock: true, jitter: 0 }),
    L('Spring reset', 'flange', 274 / 24, 0.24, -4, { pitch: 5, pan: 0.09 }),
    L('Ratchet', 'click', 274 / 24, 0.068, -6, {
      count: 6,
      span: 0.271,
      curve: 0.38,
      jitter: 0.23,
      pitch: 2,
    }),
    L('Last glint', 'velour', 16.82, 1.57, -13, { pitch: 5, sweep: 0.82 }),
  ])
}

function meridian() {
  const alternating = [[], []]
  for (let f = 2; f < 384; f += 4) {
    if ((f >= 192 && f < 240) || (f - 2) % 12 === 0) alternating[((f - 2) / 4) % 2].push(f)
  }
  return project('Meridian 36', 'Balance & case', 16, 3607, 6, [
    ...alternating.map((a, i) =>
      events(i ? 'Exit pallet' : 'Entry pallet', 'escapement', a, 0.099, 3, {
        weights: a.map((f) => (f >= 192 && f < 240 ? 1 : f < 65 ? 0.71 : f > 351 ? 0.23 : 0.44)),
        pan: i ? 0.105 : -0.105,
        pitch: i ? -2 : 1,
        jitter: 0.065,
        lock: true,
      }),
    ),
    events('Crown knurl', 'click', [59, 62, 64, 66, 68, 70, 72, 75, 79], 0.066, -4, {
      pitch: 4,
      pan: 0.35,
      jitter: 0.12,
    }),
    L('Crown bearing', 'helical', 2.24, 1.2, -6, { pitch: 1, pan: 0.23 }),
    events('Light sweep', 'velour', [1, 82, 172, 279], 1.36, -8, {
      sweep: 0.61,
      pitch: -4,
      weights: [0.62, 0.7, 1, 0.9],
    }),
    events('Case catches', 'flange', [136, 139, 142], 0.172, -4, {
      pitch: 3,
      pan: -0.13,
      weights: [1, 0.83, 0.57],
    }),
    events('Sliding fits', 'helical', [136, 139, 142], 1.91, -12, { sweep: -0.32, pitch: -7, jitter: 0.4 }),
    events('Raise', 'bowWave', [132, 236], 1.91, -8, { sweep: 0.48, pitch: 1, weights: [0.74, 1] }),
    events('Jewels settle', 'click', [182, 185, 188], 0.104, -1, { pan: 0.14, pitch: 4 }),
    L('Train', 'iris', 8, 1.98, -12, { pitch: 3, pan: 0.08 }),
    events('Spring recoil', 'leaf', [240, 243, 246], 0.22, -11, { pitch: 6, pan: 0.12 }),
    L('Slide home', 'helical', 10, 1.71, -6, { pitch: -5, sweep: 0.32 }),
    events('Seat bezel', 'flange', [276, 279, 282], 0.26, -1, { pitch: -3, weights: [0.53, 0.69, 1] }),
    L('Sealed', 'thump', 282 / 24, 0.74, -9, { pitch: 5 }),
    L('Brushed steel', 'velour', 13.16, 2.12, -12, { sweep: -0.65, pitch: -7 }),
  ])
}

function stillwater() {
  const down = [56, 118, 177, 241, 299, 362],
    up = [24, 87, 147, 208, 270, 329]
  const near = [0.85, 1, 0.94, 0.13, 0.18, 0.56],
    lift = [0.61, 0.92, 1, 0.96, 0.12, 0.59]
  return project('Stillwater', 'Ash & water', 16, 1208, 5, [
    L('Lake air', 'wind', 0, 15.96, -10, {
      pitch: 1,
      pan: 0.29,
      density: 0.34,
      env: [0.41, 0.65, 0.63, 0.48, 0.57, 0.69, 1, 0.71, 0],
    }),
    L('Below the keel', 'undertow', 0, 16, -9, {
      pitch: 6,
      env: [0.58, 0.72, 0.81, 1, 0.77, 0.36, 0.25, 0.54, 0.09],
    }),
    L('Hull wash', 'spray', 0, 1.26, -14, {
      count: 11,
      span: 14.38,
      pan: -0.36,
      jitter: 0.36,
      pitch: -7,
      env: [0.58, 0.72, 0.81, 1, 0.77, 0.36, 0.15, 0.54, 0.05],
    }),
    events('Blade entry', 'paddle', down, 0.56, -3, { weights: near, pan: -0.23, jitter: 0.27 }),
    events('Air pocket', 'splash', down, 0.68, -4, {
      weights: near,
      pan: -0.18,
      pitch: -4,
      density: 0.72,
      roughness: 0.15,
    }),
    events('Bow curl', 'spray', down, 0.29, -16, { weights: near, pan: -0.22, jitter: 0.29 }),
    events('Pull', 'bowWave', [0, ...down], 0.87, -6, { weights: [0.58, ...near], pitch: 6, sweep: 0.33 }),
    events(
      'Rib tension',
      'wood',
      down.map((n) => n + 5),
      0.42,
      -15,
      { weights: near, pan: 0.16, pitch: 6 },
    ),
    events('Blade lift', 'trickle', up, 0.92, 1, { pan: 0.16, weights: lift, jitter: 0.26 }),
    events(
      'Last beads',
      'drops',
      up.map((n) => n + 14),
      0.53,
      -14,
      { weights: lift, pan: 0.25, jitter: 0.32 },
    ),
    events('Strain', 'helical', [35, 98, 161, 215, 341], 0.32, -17, { pitch: -12, jitter: 0.47 }),
    L('Near wings', 'feather', 230 / 24, 0.23, -2, {
      count: 10,
      span: 9 / 3.13,
      jitter: 0.09,
      pan: 0.18,
      pitch: -4,
      env: [0.32, 0.65, 0.82, 1, 0.96, 0.91, 0.78, 0.48, 0.11],
    }),
    L('Far wings', 'feather', 9.52, 0.189, -6, {
      count: 11,
      span: 3.07,
      jitter: 0.26,
      pan: -0.44,
      pitch: 2,
      env: [0.21, 0.77, 1, 0.82, 0.86, 0.81, 0.71, 0.42, 0.08],
    }),
    L('Sky', 'velour', 9.13, 3.98, -11, { pitch: -6, sweep: -0.68 }),
  ])
}

function aurelia() {
  const bells = [32, 96, 160, 224, 288, 352]
  return project('Aurelia', 'Moon jelly', 16, 6412, 4, [
    L('Thermocline', 'undertow', 0, 16, -6, {
      pitch: 5,
      env: [0.25, 0.82, 0.91, 0.79, 0.73, 0.79, 0.95, 0.64, 0.03],
    }),
    events(
      'Bell pressure',
      'bowWave',
      bells.map((n) => n - 19),
      2.09,
      -4,
      { weights: [0.38, 0.89, 1, 0.87, 0.81, 0.49], pitch: 4, sweep: 0.31, jitter: 0.14 },
    ),
    events('Trailing lace', 'silt', bells, 1.2, -8, {
      weights: [0.57, 0.94, 0.83, 1, 0.82, 0.38],
      pan: -0.29,
      pitch: -3,
      jitter: 0.3,
    }),
    events('Pearls', 'drops', [67, 129, 196, 262, 324], 1.08, -13, { pitch: 5, pan: 0.3, jitter: 0.37 }),
    L('Near tentacles', 'silt', 3.21, 3.72, -7, {
      sweep: -0.71,
      pitch: 3,
      env: [0.1, 0.52, 0.74, 0.84, 1, 0.73, 0.51, 0.45, 0.07],
    }),
    L('Upwelling', 'velour', 7.9, 4.02, -11, { pitch: -10, sweep: 0.56 }),
    L('Far colony', 'bowWave', 1.82, 2.72, -10, {
      count: 3,
      span: 8.98,
      jitter: 0.41,
      pan: -0.58,
      pitch: -3,
    }),
    L('Ascent', 'silt', 12.35, 3.61, -9, {
      pitch: 7,
      sweep: 0.43,
      env: [0.31, 0.69, 0.78, 1, 0.83, 0.49, 0.27, 0.15, 0],
    }),
  ])
}

function pelagic() {
  return project('Pelagic', 'Wake & gills', 16, 8431, 5, [
    L('Open ocean', 'undertow', 0, 16, -3, {
      pitch: -3,
      env: [0.22, 0.75, 0.9, 1, 0.78, 0.89, 0.69, 0.78, 0.08],
    }),
    L('Surface noise', 'spray', 0.08, 3.84, -11, {
      pitch: -11,
      sweep: 0.39,
      env: [0.1, 0.72, 0.8, 1, 0.75, 0.68, 0.45, 0.3, 0],
    }),
    events('Shoal scatter', 'silt', [6, 48, 75, 265, 302, 334], 1.04, -7, {
      pitch: 2,
      pan: 0.41,
      jitter: 0.29,
      weights: [0.6, 0.84, 1, 0.73, 0.66, 0.38],
    }),
    events('Darts', 'feather', [39, 47, 51, 79, 84, 267, 270, 312, 333], 0.29, -10, {
      sweep: -0.85,
      pitch: -10,
      jitter: 0.48,
    }),
    L('Pass by', 'bowWave', 2.91, 3.42, 1, { pitch: -2, sweep: 0.86 }),
    L('Eye', 'velour', 3.39, 1.33, -7, { pitch: -10, sweep: 0.84 }),
    events('Gill slits', 'feather', [123, 128, 132, 136, 141], 0.38, -7, {
      weights: [0.45, 0.74, 1, 0.82, 0.51],
      pitch: -12,
      pan: 0.17,
    }),
    L('Vortex', 'silt', 5.59, 1.45, -4, { pitch: -9, sweep: 0.83 }),
    L('Head on', 'bowWave', 6.32, 2.55, 0, { pitch: -7 }),
    events('Caudal drive', 'bowWave', [206, 226, 248, 276, 310, 340], 1.09, -2, {
      pitch: 1,
      weights: [0.95, 1, 0.88, 0.59, 0.51, 0.23],
      sweep: -0.64,
    }),
    L('Tail spray', 'silt', 8.89, 2.29, -3, { pitch: -8, sweep: -0.71 }),
    L('Slipstream', 'velour', 9.48, 1.82, -8, { pitch: -12, sweep: -0.85 }),
    L('Return to blue', 'undertow', 10.44, 5.56, -6, {
      pitch: 5,
      pan: -0.24,
      env: [0.04, 0.81, 1, 0.78, 0.65, 0.57, 0.44, 0.23, 0.01],
    }),
  ])
}

function reel() {
  const cuts = (...args) => events(...args, 30)
  return project(
    'Showreel',
    'Match Cut',
    24.8,
    1206,
    6,
    [
      cuts(
        'Pallets',
        'escapement',
        [2, 8, 14, 20, 26, 335, 341, 347, 353, 407, 411, 415, 419, 423, 427, 431],
        0.088,
        1,
        { pitch: -3, jitter: 0.15 },
      ),
      cuts('Glass sweep', 'velour', [12, 42, 101, 159, 267, 312, 386, 461, 537, 581, 640], 0.99, -5, {
        pitch: -4,
        sweep: 0.73,
        weights: [0.77, 0.95, 0.61, 0.64, 0.63, 0.74, 1, 0.79, 0.56, 0.95, 0.92],
      }),
      cuts('Focus pull', 'helical', [30, 330, 600], 0.83, -5, { pitch: -1, sweep: -0.24 }),
      cuts('Snap fits', 'flange', [60, 120, 360, 364, 368, 405, 450, 454, 458, 600, 660], 0.21, -3, {
        weights: [1, 0.76, 0.77, 0.56, 0.4, 0.67, 0.48, 0.6, 0.87, 0.81, 0.44],
        pitch: -2,
      }),
      cuts('Cut weight', 'thump', [0, 60, 180, 240, 360, 450, 600, 660], 0.61, -9, {
        weights: [0.79, 0.86, 0.5, 0.9, 0.72, 0.8, 0.96, 0.37],
        pitch: 4,
        jitter: 0.07,
      }),
      cuts('Iris', 'iris', [120, 435, 616], 0.29, -2, { pitch: -4 }),
      cuts('Moon jelly', 'silt', [150, 181, 211], 0.97, -5, { sweep: -0.42, pitch: 3 }),
      cuts('Displacement', 'bowWave', [157, 193, 225, 268, 299], 1.32, -2, {
        weights: [0.48, 0.55, 0.91, 1, 0.6],
        pitch: -3,
        sweep: -0.66,
      }),
      L('Deep water', 'undertow', 7.66, 3.39, -3, { pitch: -1 }),
      cuts('Crown', 'click', [331, 334, 337, 339, 341, 343, 345, 347, 350, 354, 435, 449], 0.07, -3, {
        pitch: -5,
      }),
      L('Leaf shutter', 'leaf', 443 / 30, 0.37, -1, { lock: true, jitter: 0 }),
      cuts('Paddle', 'paddle', [486, 585], 0.63, 0, { pan: -0.18, weights: [1, 0.64] }),
      cuts('Runoff', 'trickle', [517, 555], 0.8, 0, { pan: 0.27, weights: [1, 0.59] }),
      cuts('Geese', 'feather', [525, 533, 541, 549], 0.19, -1, { pitch: -3, pan: 0.22 }),
      L('Final wind', 'helical', 20.8, 1.19, -5, { pitch: 3, sweep: -0.35 }),
      L('OpenWeld', 'seal', 22, 2.76, -2, { send: 0.27, lock: true, jitter: 0 }),
    ],
    30,
  )
}
export const foley = { vanta, meridian, stillwater, aurelia, pelagic, reel }
