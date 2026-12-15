// A patch is a stack of oscillators, resonances and grain clouds. Curves run
// over the lifetime of a voice. Grain envelopes run independently of the cloud.
const tau = Math.PI * 2,
  { sin, exp } = Math
export const sources = ['sine', 'noise', 'fm', 'partials', 'pulse']
export const curves = { hz: [1, 20000], cutoff: [15, 20000], amp: [0, 3], pan: [-1, 1], index: [0, 12] }
const ranges = {
  offset: [0, 0.9999],
  length: [0.001, 1],
  db: [-90, 12],
  attack: [0, 60],
  release: [0, 60],
  decay: [0, 500],
  ratio: [0.001, 40],
  q: [0.35, 32],
  drive: [0, 10],
  flutter: [0, 200],
  depth: [0, 1],
  drift: [0, 0.5],
  count: [1, 400],
  grain: [0.001, 6],
  scatter: [0, 1],
  spread: [0, 1],
  cents: [0, 3600],
}
export const basicPatch = [{ source: 'sine', hz: [480, 360, 240], decay: 6, db: -9 }]
export function validatePatch(layers = basicPatch) {
  if (!Array.isArray(layers) || !layers.length || layers.length > 24) throw Error('Set 1–24 patch layers')
  let events = 0
  for (const x of layers) {
    if (!sources.includes(x?.source)) throw Error('Choose a patch source')
    for (const [key, v] of Object.entries(x)) {
      if (key === 'source') continue
      if (Object.hasOwn(curves, key)) {
        const [min, max] = curves[key],
          a = Array.isArray(v) ? v : [v]
        if (!a.length || a.length > 64 || a.some((n) => !Number.isFinite(n) || n < min || n > max))
          throw Error('Invalid ' + key + ' curve')
      } else if (Object.hasOwn(ranges, key)) {
        const [min, max] = ranges[key]
        if (!Number.isFinite(v) || v < min || v > max) throw Error('Invalid layer ' + key)
      } else if (key === 'filter') {
        if (!['low', 'band', 'high'].includes(v)) throw Error('Choose low, band or high')
      } else if (key === 'partials') {
        if (
          !Array.isArray(v) ||
          !v.length ||
          v.length > 12 ||
          !v.every(
            (a) =>
              Array.isArray(a) &&
              a.length === 3 &&
              a.every(Number.isFinite) &&
              a[0] > 0 &&
              a[0] <= 100 &&
              Math.abs(a[1]) <= 2 &&
              a[2] >= 0 &&
              a[2] <= 500,
          )
        )
          throw Error('Use [ratio, level, decay] partials')
      } else throw Error('Unknown layer parameter ' + key)
    }
    if (x.count !== undefined && !Number.isInteger(x.count)) throw Error('Use an integer grain count')
    events += x.count ?? 1
  }
  if (events > 800) throw Error('Use at most 800 grains per patch')
}
const curve = (v) => {
  if (!Array.isArray(v)) return () => v
  return (u) => {
    const k = u * (v.length - 1),
      i = k | 0
    return v[i] + (k - i) * ((v[i + 1] ?? v[i]) - v[i])
  }
}
export function playPatch(layers = basicPatch, at, dur, tune, rand, voice, rate) {
  for (const x of layers) {
    const offset = (x.offset ?? 0) * dur,
      span = Math.min(dur - offset, (x.length ?? 1) * dur)
    const count = x.count ?? 1,
      size = Math.min(span, x.grain ?? (count === 1 ? span : (span * 1.5) / count))
    const hz = curve(x.hz ?? 220),
      cut = curve(x.cutoff ?? 12000),
      amp = curve(x.amp ?? 1),
      pan = curve(x.pan ?? 0),
      index = curve(x.index ?? 1)
    const isNoise = x.source === 'noise',
      filtered = isNoise || x.cutoff != null || x.filter != null,
      damping = 1 / (x.q ?? 0.707)
    const level = 10 ** ((x.db ?? -12) / 20)
    for (let j = 0; j < count; j++) {
      const scatter = x.scatter ?? 0.7,
        progress = count === 1 ? 0 : (j + (rand() + 0.5) * scatter) / count
      const start = (span - size) * progress,
        side = rand() * 2 * (x.spread ?? 0)
      const pitch = tune * 2 ** ((rand() * (x.cents ?? 0) * 2) / 1200)
      const drift = rand() * 6.28,
        pulse = rand() * 6.28
      let phase = 0,
        z1 = 0,
        z2 = 0
      const partials =
        x.source === 'partials'
          ? (
              x.partials ?? [
                [1, 1, 4],
                [2.02, 0.4, 7],
                [3.09, 0.25, 9],
              ]
            ).map(([r, a, d]) => ({ r, a, k: exp(-d / rate) }))
          : null
      voice(
        at + offset + start,
        size,
        level * (count === 1 ? 1 : 0.86 + rand() * 0.43),
        0,
        (t, u) => {
          const f = Math.min(20000, hz(u) * pitch * (1 + (x.drift ?? 0) * sin(19 * t + drift)))
          phase += (tau * f) / rate
          let y
          if (isNoise) y = rand() * 3
          else if (partials) {
            y = 0
            for (const m of partials) {
              if (m.r * f < 21600) y += m.a * sin(m.r * phase)
              m.a *= m.k
            }
          } else if (x.source === 'fm' || x.source === 'pulse') {
            const ratio = x.ratio ?? (x.source === 'pulse' ? 1 : 2)
            const mod = Math.min(index(u), Math.max(0, (20800 / f - 1) / ratio - 1))
            y = sin(phase + mod * sin(phase * ratio))
            if (x.source === 'pulse') y *= 0.65 + 0.35 * sin(phase * 0.5)
          } else y = sin(phase)
          if (filtered) {
            // Topology-preserving state variable filter. Carry state across cutoff bends.
            const g = Math.tan((Math.PI * Math.min(20400, cut(u) * pitch)) / rate)
            const b = (z1 + g * (y - z2)) / (1 + g * (g + damping)),
              l = z2 + g * b
            z1 = 2 * b - z1
            z2 = 2 * l - z2
            y = x.filter === 'high' ? y - damping * b - l : x.filter === 'band' ? b : l
          }
          if (x.drive) y = Math.tanh(y * x.drive)
          const wobble = x.flutter ? 1 - (x.depth ?? 0.5) * (0.5 + 0.5 * sin(tau * x.flutter * t + pulse)) : 1
          return y * wobble * exp(-(x.decay ?? 0) * t) * amp(u)
        },
        x.attack ?? 0.001,
        x.release ?? Math.min(0.04, size * 0.25),
        (u) => side + pan((start + u * size) / span),
      )
    }
  }
}
const band = (cutoff, db, extra = {}) => ({ source: 'noise', filter: 'band', cutoff, db, ...extra })
const tone = (hz, db, extra = {}) => ({ source: 'sine', hz, db, ...extra })
const bell = (hz, db, partials, extra = {}) => ({ source: 'partials', hz, db, partials, ...extra })
const swell = [0, 0.12, 0.55, 1, 0.47, 0.15, 0]
export const designs = {
  shutter: {
    name: 'Leaf shutter',
    duration: 0.39,
    layers: [
      band([7800, 2200], 3, { decay: 128, attack: 0.0001 }),
      bell(
        607,
        -6,
        [
          [1, 0.7, 81],
          [1.8, 0.66, 94],
          [4.1, 0.5, 75],
          [6.7, 0.19, 72],
        ],
        { attack: 0.0002 },
      ),
      band(850, 1, { decay: 48, offset: 0.044 }),
      tone([184, 100, 83], -10, { decay: 56, offset: 0.068 }),
      band([4100, 1360], 0, { decay: 89, offset: 0.24 }),
      bell(
        428,
        -8,
        [
          [1, 0.64, 61],
          [2.16, 0.68, 96],
          [7.83, 0.26, 72],
        ],
        { offset: 0.246 },
      ),
      band([1700, 950], -6, { count: 6, grain: 0.013, offset: 0.34, length: 0.28, spread: 0.21 }),
    ],
  },
  shore: {
    name: 'Lake shore',
    duration: 6,
    layers: [
      band([228, 444, 210, 490, 190], -8, { amp: swell, pan: [-0.7, 0.1, 0.66] }),
      band([710, 1184, 660, 942], -15, { count: 119, grain: 0.17, attack: 0.035, spread: 0.9, amp: swell }),
      tone([660, 790, 520], -33, { grain: 0.034, count: 78, cents: 1600, spread: 1, amp: swell, decay: 120 }),
      band(3700, -23, { count: 170, grain: 0.069, spread: 0.82, amp: swell }),
    ],
  },
  transit: {
    name: 'Turbine flyby',
    duration: 3.2,
    layers: [
      {
        source: 'pulse',
        hz: [75, 99, 122, 137, 76, 63, 55],
        index: [0.3, 1, 3, 1.6, 0.7],
        ratio: 3.03,
        cutoff: [480, 1600, 5200, 700, 260],
        drive: 1.9,
        pan: [-0.95, -0.7, 0, 0.8, 0.97],
        amp: swell,
        db: -10,
        drift: 0.008,
      },
      band([180, 330, 980, 2400, 320, 120], -4, {
        pan: [-1, -0.75, -0.1, 0.9, 1],
        amp: swell,
        flutter: 27,
        depth: 0.28,
      }),
      tone([742, 1199, 1690, 871, 603], -28, { pan: [-0.8, 0, 0.8], amp: swell, drift: 0.003 }),
      band([87, 170, 80], 0, { amp: [0, 0.2, 1, 0.82, 0], q: 1.5, pan: [-0.5, 0.7] }),
    ],
  },
  lagoon: {
    name: 'Underwater bubbles',
    duration: 2.8,
    layers: [
      tone([260, 460, 510], -13, {
        grain: 0.12,
        count: 27,
        cents: 2000,
        spread: 0.93,
        decay: 32,
        attack: 0.0015,
      }),
      tone([116, 220, 260], -14, { grain: 0.19, count: 10, cents: 900, decay: 21, spread: 0.5 }),
      band([460, 1260, 290], -9, { grain: 0.14, count: 38, cents: 1200, spread: 1, amp: [0, 1, 0.3, 0] }),
    ],
  },
  ceramic: {
    name: 'Porcelain & brass',
    duration: 1.9,
    layers: [
      bell(
        844,
        -9,
        [
          [1, 1, 4],
          [1.581, 0.42, 5],
          [2.72, 0.29, 8],
          [4.165, 0.25, 18],
          [6.21, 0.17, 30],
        ],
        { cents: 24 },
      ),
      band(3520, -9, { decay: 104, attack: 0.0001 }),
      bell(
        1206,
        -14,
        [
          [1, 0.8, 4],
          [1.496, 0.35, 7],
          [3.04, 0.4, 9],
          [5.86, 0.15, 18],
        ],
        { offset: 0.105, pan: 0.35, cents: 45 },
      ),
      band(1740, -10, { decay: 81, offset: 0.105 }),
    ],
  },
  gravel: {
    name: 'Heel on gravel',
    duration: 0.65,
    layers: [
      tone([125, 59, 40], -7, { decay: 21, length: 0.35, drive: 1.4 }),
      band([180, 75], 2, { length: 0.43, decay: 16, q: 1.62 }),
      band([4800, 1450], -11, {
        length: 0.39,
        grain: 0.028,
        count: 37,
        cents: 1550,
        spread: 0.33,
        decay: 69,
      }),
      band([914, 3350, 780], -10, {
        offset: 0.23,
        length: 0.68,
        grain: 0.064,
        count: 38,
        spread: 0.57,
        cents: 1210,
        decay: 43,
      }),
      bell(
        236,
        -16,
        [
          [1, 1, 35],
          [1.71, 0.5, 72],
          [3.9, 0.3, 75],
        ],
        { offset: 0.3, count: 8, grain: 0.067, cents: 1680, spread: 0.47 },
      ),
    ],
  },
  beacon: {
    name: 'Luminous signal',
    duration: 2.3,
    layers: [
      tone([640, 649, 646], -12, { decay: 2.9, attack: 0.009 }),
      bell(
        969,
        -21,
        [
          [1, 1, 3],
          [2.001, 0.32, 6],
          [3.992, 0.1, 7],
        ],
        { offset: 0.07, pan: 0.21 },
      ),
      tone(1292, -20, { offset: 0.18, decay: 3.7, pan: -0.3 }),
      tone(646, -21, { offset: 0.32, decay: 3, pan: 0.6, attack: 0.04 }),
      tone(646, -25, { offset: 0.55, decay: 3, pan: -0.74, attack: 0.05 }),
    ],
  },
  deep: {
    name: 'Abyssal current',
    duration: 7.6,
    layers: [
      ...[-0.86, 0.87].flatMap((pan) => [
        band([64, 145, 85, 210, 72], 0, {
          pan,
          amp: [0, 0.78, 0.51, 0.71, 0.43, 0],
          flutter: 0.34,
          depth: 0.46,
        }),
        band([640, 260, 740], -17, { pan, amp: swell, flutter: 1.23, depth: 0.31 }),
      ]),
      tone([44, 43.65, 44.3], -15, { amp: [0, 0.65, 1, 0.37, 0] }),
      {
        source: 'fm',
        hz: [132, 136, 128, 98, 88],
        index: [0, 0.6, 1.3, 0.1, 0],
        ratio: 1.51,
        db: -19,
        amp: swell,
        drift: 0.006,
        pan: [0.6, -0.5],
      },
    ],
  },
  circuit: {
    name: 'Relay & servo',
    duration: 1.42,
    layers: [
      ...[0, 0.795].flatMap((offset) => [
        bell(
          offset ? 351 : 480,
          -9,
          [
            [1, 1, 37],
            [1.91, 0.67, 43],
            [2.71, 0.53, 50],
            [5.98, 0.38, 40],
          ],
          { offset, cents: 110 },
        ),
        band(3812, -8, { offset, decay: 83 }),
      ]),
      {
        source: 'fm',
        hz: [95, 302, 314, 322, 309, 135],
        index: [1.2, 2, 1.7, 0.5],
        ratio: 3,
        db: -19,
        offset: 0.06,
        length: 0.73,
        flutter: 47,
        depth: 0.49,
        drift: 0.015,
        attack: 0.04,
      },
      band([650, 1920, 1500, 642], -13, {
        length: 0.78,
        offset: 0.03,
        flutter: 33,
        depth: 0.76,
        attack: 0.05,
      }),
      tone([98, 55], -8, { offset: 0.81, decay: 18 }),
    ],
  },
  forest: {
    name: 'Dawn chorus',
    duration: 5.8,
    layers: [
      ...[-0.84, 0.84].map((pan) =>
        band([620, 1830, 960], -23, { amp: [0, 1, 0.7, 0.92, 0], pan, flutter: 0.6 }),
      ),
      ...[0, 0.1, 0.29, 0.62, 0.721, 0.8].map((offset, i) => ({
        source: 'fm',
        hz: i % 2 ? [3380, 2140, 2970, 3120] : [2300, 3960, 2450],
        db: -25,
        ratio: 1.006,
        index: 0.23,
        offset,
        length: 0.051,
        pan: i < 3 ? -0.56 : 0.65,
        amp: swell,
        drift: 0.045,
        cents: 360,
      })),
      band(4800, -35, { grain: 0.17, count: 46, cents: 1452, spread: 1, amp: swell }),
    ],
  },
  rift: {
    name: 'Crystal portal',
    duration: 3.9,
    layers: [
      band([70, 353, 3500, 9510, 1600, 450, 104], -9, {
        amp: [0, 0.16, 0.34, 0.59, 0.22, 0.07, 0],
        pan: [-0.89, 0, 0.93],
      }),
      ...[146.83, 220, 293.66, 349.23, 440, 659.26].map((hz, i) =>
        bell(
          [hz * 0.78, hz, hz, hz],
          -23,
          [
            [1, 1, 0.23],
            [2.006, 0.4, 0.55],
            [3.029, 0.2, 0.65],
          ],
          { offset: 0.023 * i, amp: swell, pan: i % 2 ? 0.52 : -0.52 },
        ),
      ),
      tone([89, 48, 36, 32], -7, { offset: 0.42, decay: 2.9, length: 0.55, attack: 0.005 }),
      band(2920, -23, { offset: 0.4, grain: 0.16, count: 37, cents: 2012, spread: 1, decay: 31 }),
      tone([1350, 1270], -29, { offset: 0.38, grain: 0.42, count: 21, cents: 1500, spread: 1, decay: 9 }),
    ],
  },
}
