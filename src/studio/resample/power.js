// 'Cut the Power'. Times and gates in sixteenths. All sampler zones
// are generated from the bundled kit performance or the synths below.
import { track, cue, round } from '../plan.js'
import { rate } from '../synth.js'
import { pitchBreak, cut, drummer } from './breaks.js'
import { printModel } from './bank.js'
import { harmony } from './instruments.js'
export function power() {
  const bpm = 168,
    dt = 15 / bpm,
    time = (x) => Math.round(x * dt * 48000) / 48000,
    bars = 100
  let seed = 1681
  function r() {
    return (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  const pick = (a) => a[Math.floor(r() * a.length)]
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i))

  const beat = 60 / bpm,
    tape = pitchBreak(drummer(), bpm / 112)
  const slices = cut(tape, rate * dt, [
    ...range(33, (i) => i),
    34,
    36,
    38,
    39,
    40,
    44,
    46,
    50,
    56,
    60,
    62,
    63,
    -5,
    -11,
    -63,
  ])
  const words = ['Cut the power', 'Bring it back', 'Cut', 'Power', 'Go', 'System overload']
  function sample(name, root) {
    const [, kind, num] = name.match(/^([a-z]+)([0-9]*)$/),
      i = Number(num)
    if (kind === 'slice') return { ...slices[i], root }
    const variation = kind === 'vox' ? 0 : i
    const base =
      { mid: 29, sub: 29, signal: 72, vox: 41, stab: harmony[i]?.[0], cloud: harmony[i]?.[0] }[kind] ?? root
    const speed = kind === 'vox' ? [0.89, 1.08, 0.82, 0.96, 0.83, 1.06][i] : 1
    return {
      ...printModel(kind, base, beat, {
        variation,
        source: kind === 'scratch' ? tape : undefined,
        text: words[i],
        speed,
      }),
      root,
    }
  }
  const bank = (n, num, key) => range(num, (i) => sample(n + i, key + i))
  const tracks = []
  function channel(id, name, gain, zones, opts = {}, dep = 0) {
    const t = track(id, name, [], { role: 'music', gain, send: 0, comp: 0.06, zones, ...opts })
    if (dep) t.keyInput = { track: 'kick', depth: dep, attack: 1.12, release: 71 }
    tracks.push(t)
    return t
  }
  const kick = channel('kick', '01  /  Voltage', -0.12, [sample('kick', 36)])
  const sn = channel('snare', '02  /  Breaker', 0.93, bank('snare', 3, 38), { send: 0.105 })
  const br = channel('break', '03  /  112 → 168', -6.65, bank('slice', 48, 36), {
    low: -3.2,
    high: 0.52,
    send: 0.048,
    comp: 0.21,
  })
  const hh = channel('hats', '04  /  Mercury', -6.6, bank('hat', 5, 42), { pan: 0.15, send: 0.08 })
  const chop = channel(
    'repeat',
    '05  /  Ratchet',
    -8.8,
    [4, 9, 12, 22, 36, 41, 43, 44, 45].map((i, j) => sample('slice' + i, j + 60)),
    { low: -3.2, send: 0.115, echo: 0.124, delayBeats: 0.375 },
  )
  const sub = channel('sub', '06  /  Load', -4.07, [sample('sub', 29)], { comp: 0 }, 0.81)
  const reese = channel(
    'reese',
    '07  /  Sawtooth',
    -3.75,
    bank('mid', 8, 48),
    { comp: 0.16, send: 0.028 },
    0.38,
  )
  const stab = channel(
    'stab',
    '08  /  Illegal entry',
    -6.8,
    bank('stab', 6, 60),
    { send: 0.21, echo: 0.22, delayBeats: 0.75 },
    0.41,
  )
  const cloud = channel(
    'cloud',
    '09  /  Afterglow',
    -11,
    bank('cloud', 6, 60),
    { send: 0.33, duck: 0.28 },
    0.36,
  )
  const hook = channel(
    'lead',
    '10  /  High voltage',
    -4.25,
    bank('signal', 4, 72),
    { send: 0.189, echo: 0.235, delayBeats: 0.75 },
    0.35,
  )
  const voice = channel(
    'vocoder',
    '11  /  Cut the power',
    -2.38,
    bank('vox', 6, 60),
    { send: 0.11, echo: 0.154, delayBeats: 0.75 },
    0.22,
  )
  const fx = channel(
    'fx',
    '12  /  Pressure',
    -6.6,
    ['up', 'wash', 'hit', 'zap', 'ghost', 'scratch0', 'scratch1', 'scratch2'].map((k, i) =>
      sample(k, i + 60),
    ),
    { send: 0.21 },
    0.32,
  )
  function event(t, at, len, key, vel = 1, pitch = 0, pan = 0, props = {}) {
    if (vel <= 0 || len <= 0 || at >= bars * 16) return
    const lenS = time(at + len) - time(at)
    t.cues.push(
      cue('n' + t.cues.length, 'keys', time(at), lenS, {
        notes: [key],
        beats: Math.min(32, Math.max(0.125, len / 4)),
        velocity: round(vel),
        pitch: round(pitch),
        pan: round(pan),
        attack: 0.00036,
        fade: 0.006,
        ...props,
      }),
    )
  }
  function roll(t, at, len, steps, notes, vel, gate, pitch = 0, pan = 0, times = 0) {
    const locks = { velocity: vel, gate, timing: times }
    event(t, at, len, 1, 1, pitch, pan, { notes, beats: steps / 4, locks, fade: 0.0035 })
  }
  const run = (b, x) => b * 16 + x
  const tone = [29, 25, 27, 24, 24, 34]
  const HM = [0, 0, 1, 2, 0, 0, 1, 4],
    HX = [0, 0, 2, 3, 1, 1, 2, 4],
    HY = [1, 1, 2, 2, 0, 0, 3, 4],
    HZ = [0, 0, 0, 2, 0, 0, 1, 4]
  const keyAt = (b) =>
    b >= 96
      ? 0
      : (b < 8
          ? HM
          : b < 16
            ? HX
            : b < 32
              ? HZ
              : b < 40
                ? HY
                : b < 48
                  ? HM
                  : b < 56
                    ? HY
                    : b < 64
                      ? HX
                      : b < 80
                        ? HM
                        : b < 88
                          ? HY
                          : HZ)[b % 8]
  const fillBars = [
    3, 7, 11, 14, 15, 19, 23, 27, 30, 31, 35, 39, 41, 43, 45, 46, 47, 55, 59, 61, 62, 63, 65, 67, 70, 71, 74,
    75, 77, 78, 79, 83, 87, 89, 90, 91, 92, 93, 94, 95,
  ]
  const stops = {
    3: 13,
    7: 12,
    15: 5,
    23: 13,
    31: 11,
    39: 7,
    43: 12,
    47: 7,
    55: 13,
    63: 5,
    71: 12,
    79: 11,
    87: 7,
    91: 14,
    95: 10,
    97: 8,
  }
  const designs = [
    [
      [0, 3, 10],
      [4, 12],
    ],
    [
      [0, 6, 9, 14],
      [4, 12],
    ],
    [
      [0, 2, 10, 15],
      [4, 12],
    ],
    [
      [0, 3, 8, 10],
      [4, 14],
    ],
    [
      [0, 7, 10],
      [4, 12],
    ],
    [
      [0, 3, 6, 10, 14],
      [4, 12],
    ],
    [
      [0, 6, 9, 11],
      [4, 13],
    ],
    [
      [0, 2, 8],
      [4, 10, 14],
    ],
    [
      [0, 3, 10, 13],
      [4, 12],
    ],
    [
      [0, 6, 9],
      [4, 11, 14],
    ],
    [
      [0, 2, 9, 10],
      [4, 12],
    ],
    [
      [0, 3, 6, 11],
      [4, 10, 14],
    ],
    [
      [0, 6, 10, 15],
      [4, 12],
    ],
    [
      [0, 7, 9, 13],
      [4, 12],
    ],
    [
      [0, 3, 9, 11],
      [4, 14],
    ],
    [
      [0, 2, 6, 10],
      [4, 12],
    ],
  ]
  for (let b = 0; b < 98; b++) {
    const at = b * 16,
      j = b % 8,
      i = b % 4
    const f = fillBars.includes(b),
      half = b >= 32 && b < 40,
      build = (b >= 12 && b < 16) || (b >= 60 && b < 64),
      solo = b >= 40 && b < 48,
      drop = (b >= 16 && b < 32) || (b >= 64 && b < 96),
      hot = (b >= 64 && b < 80) || (b >= 88 && b < 96)
    const stop = stops[b] ?? 16
    if ([0, 1, 2, 48, 49, 50, 51, 52, 53, 54, 55, 56].includes(b)) {
      if ([0, 48, 52, 56].includes(b)) event(kick, at, 3, 36, 0.71)
      if (b >= 52) {
        event(sn, at + 8, 3, 38, 0.64, -4, 0.05)
        for (let k = 0; k < stop; k += 2) event(hh, at + k, 2, 42, 0.22 + (k % 4 ? 0.14 : 0), 2, -0.3)
      }
      continue
    }
    let [ks, ss] = designs[((b >= 64 ? 8 : 0) + (Math.floor(b / 8) % 2 ? 4 : 0) + i) % 16]
    if (half) {
      ks = [
        [0, 3, 11],
        [0, 6, 14],
        [0, 1.5, 10],
        [0, 6, 10, 13],
      ][i]
      ss = [8]
    }
    if (b >= 4 && b < 8) {
      ks = [0, 10]
      ss = [4, 12]
    }
    if (solo) {
      ks = i % 2 ? [0, 10] : [0, 3, 10]
      ss = [4, 12]
    }
    if ([3, 96, 97].includes(b)) {
      ks = [0, 10]
      ss = [4, 12]
    }
    if (b === 64) {
      ks = [0, 3, 9, 10]
      ss = [4, 12]
    }
    if (b === 72) {
      ks = [0, 6, 10]
      ss = [8]
    }
    if (b === 88) {
      ks = [0, 3, 10]
      ss = [4, 12]
    }
    if (build && i >= 2) {
      ks = [0, 4, 8, 12]
      ss = [4, 12]
    }
    const late = hot ? 0.019 : 0.052
    const weight = solo ? 0.7 : b < 8 ? 0.55 : drop ? 1 : 0.9
    for (const k of ks)
      if (k < stop)
        event(
          kick,
          at + k,
          2.75,
          36,
          (k === 0 ? 1 : [2, 3, 6, 7, 9, 11, 13, 15].includes(k) ? 0.77 : 0.94) * weight,
        )
    for (const k of ss)
      if (k < stop)
        event(
          sn,
          at + k + 0.009,
          2.98,
          38 + (b % 3 === 2 && k >= 12 ? 1 : 0),
          weight * (k % 4 ? 0.76 : 1),
          half ? -2.6 : -0.5 + (r() - 0.5) * 0.57,
        )
    if (half || b === 72) {
      for (let k = 0; k < stop; k++)
        if (k % 2 === 0 || [3, 5, 7, 13, 15].includes(k))
          event(
            hh,
            at + k + 0.035 * (k % 2),
            1.4,
            k === 6 ? 44 : 42,
            r() * 0.13 + (k % 4 === 2 ? 0.61 : 0.25),
            (k % 5) * 0.43,
            -0.28,
          )
      for (const k of [5, 11, 15]) if (k < stop) event(chop, at + k, 0.9, 61, 0.72, -3, 0.3)
      if (f) roll(chop, at + 6, 2, 0.5, [63, 63, 61, 61], [0.5, 0.9, 0.6, 0.8], 1, -2, 0.3)
      if (half) continue
    }
    if (b !== 72) {
      const sl = [],
        vs = [],
        tim = []
      for (let k = 0; k < 16; k++) {
        let m = pick([1, 5, 11, 13, 19, 21, 27, 29])
        if (k % 2 === 0) m = pick([2, 6, 8, 24, 30, 35, 40])
        if ([7, 9, 15].includes(k)) m = pick([7, 9, 15, 22, 23, 33, 36, 39])
        if (k === 14 && j % 2 === 1) m = pick([3, 14, 30, 43])
        if ([3, 5, 7].includes(j) && k % 4 === 3) m = pick([7, 9, 15, 22, 23, 33, 36, 39])
        if (ks.includes(k)) m = pick([0, 3, 10, 14, 16, 18, 25, 26, 32])
        if (ss.includes(k)) m = pick([4, 12, 20, 28, 34, 38, 42])
        if (hot && !ks.includes(k) && !ss.includes(k) && r() < 0.095) m = pick([33, 22, 45, 46, 47, 23, 36])
        if (f && k >= 10 && b % 2) m = pick([4, 9, 20, 28, 43, 44, 45, 46])
        if (k === stop - 1 && stop !== 16) m = 45
        const silence = k >= stop || (b === 64 && k < 4) || (b === 88 && k >= 4 && k < 8)
        sl.push(silence ? 0 : m + 36)
        const vel = ks.includes(k) ? 0.88 : ss.includes(k) ? 1.09 : k % 2 === 0 ? 0.87 : k === 7 ? 0.81 : 0.62
        vs.push(round(vel * (0.92 + r() * 0.14) * (solo ? 1.41 : b < 8 ? 0.82 : 1)))
        tim.push(round(k % 2 ? late * r() : 0))
      }
      roll(br, at, stop, 1, sl, vs, 1.031, solo && i === 1 ? -2.2 : b < 8 ? -3 : 0, 0, tim)
    }
    if (f && !build && b !== 90 && b !== 92 && b !== 78 && b !== 46) {
      const size = hot || solo ? (b % 4 === 3 ? 6 : 4) : b === 3 ? 8 : 3,
        when = at + stop - size,
        triplet = [7, 23, 35, 43, 67, 75, 89, 94].includes(b)
      const step = triplet ? 2 / 3 : 0.5,
        N = Math.round(size / step)
      let seq = pick([
        [60, 61, 61, 60, 61, 62, 62, 61],
        [68, 61, 61, 65, 63, 66, 67, 60],
        [60, 60, 64, 63, 62, 62, 60, 61],
        [63, 61, 60, 61, 62, 61, 64, 61],
      ])
      if (b === 3) seq = [61, 61, 60, 63, 63, 61, 60, 62]
      roll(
        chop,
        when,
        size,
        step,
        range(N, (k) => seq[k % seq.length]),
        range(N, (k) => round(0.66 + 0.32 * (k % 3 === 0) + (0.19 * k) / N)),
        0.98,
        pick([-3, -1, 0, 1, 2]),
        pick([0.28, -0.22]),
      )
      if (hot || solo)
        for (let k = 0; k < 4; k++)
          event(sn, at + stop - 2 + k * 0.5, 0.53, 39, 0.32 + k * 0.11, 5 - k * 2, (-1) ** k * 0.22)
    }
    if (build) {
      const size = i === 3 ? 0.5 : i === 2 ? 0.5 : i === 1 ? 1 : 2
      roll(
        chop,
        at,
        stop,
        size,
        range(Math.floor(stop / size), (k) => (k % 4 ? 61 : 60)),
        [0.63, 0.33, 0.42, 0.37],
        1.02,
        i * 2,
        -0.14,
      )
      if (i >= 2)
        for (let k = 0; k < stop; k += 0.5)
          event(sn, at + k, 0.64, 39, 0.17 + (0.26 * k) / 16, k * 0.62, (-1) ** (k * 2) * 0.27)
    }
    if (!solo && b !== 72 && b >= 4 && b < 96) {
      const steps = range(16, (k) =>
        k >= stop || (k % 2 && r() > 0.28) ? 0 : k % 4 === 2 ? ((k === 6 || k === 14) && !hot ? 44 : 43) : 42,
      )
      roll(
        hh,
        at,
        stop,
        1,
        steps,
        range(16, (k) => round((k % 4 === 2 ? 0.67 : k % 2 ? 0.27 : 0.37) * (0.92 + r() * 0.16))),
        1.8,
        0.14,
        -0.08,
        range(16, (k) => (k % 2) * 0.086),
      )
    }
  }
  // Riff pairs, all lengths in sixteenths. The cut in bar 64 makes space for the voice.
  const figures = [
    [
      [0, 5.65, 0, 0],
      [6, 1.73, 12, 1],
      [9, 3.72, 0, 2],
      [14, 1.76, 3, 6],
    ],
    [
      [0, 2.74, 0, 3],
      [3, 3.52, 0, 0],
      [7, 1.78, 7, 1],
      [10, 5.5, 0, 5],
    ],
    [
      [0, 6.67, 0, 3],
      [7, 2.78, 7, 2],
      [10, 1.8, 12, 1],
      [12, 3.74, 0, 4],
    ],
    [
      [0, 2.81, 0, 6],
      [3, 2.81, 0, 6],
      [6, 4.6, 0, 7],
      [11, 1.65, 7, 2],
      [14, 1.91, 0, 1],
    ],
    [
      [0, 8.9, 0, 7],
      [10, 5.52, 0, 2],
    ],
    [
      [0, 5.84, 0, 2],
      [6, 3.71, 12, 3],
      [10, 3.79, 0, 4],
      [14, 1.88, -1, 1],
    ],
    [
      [0, 1.83, 0, 1],
      [2, 1.83, 0, 1],
      [4, 1.81, 0, 6],
      [6, 5.67, 0, 4],
      [12, 3.86, 7, 3],
    ],
    [
      [0, 2.74, 0, 0],
      [3, 2.77, 0, 3],
      [6, 2.79, 0, 1],
      [9, 4.73, 0, 4],
      [14, 1.8, 12, 1],
    ],
    [
      [0, 2.84, 0, 1],
      [3, 5.88, 0, 4],
      [9, 1.71, 7, 6],
      [10.99, 2.75, 0, 0],
      [14, 1.93, 0, 6],
    ],
    [
      [0, 7.8, 0, 5],
      [8, 1.34, 0, 1],
      [9.5, 1.38, 0, 1],
      [11, 1.28, 0, 1],
      [12.5, 3.35, 0, 2],
    ],
    [
      [0, 2.86, 0, 6],
      [3, 2.8, 7, 2],
      [6, 2.88, 0, 6],
      [9, 2.9, 7, 2],
      [12, 3.86, 0, 4],
    ],
    [
      [0, 3.73, 0, 3],
      [4, 1.86, 0, 1],
      [6, 3.79, 0, 3],
      [10, 2.76, 7, 1],
      [13, 2.76, 0, 4],
    ],
  ]
  const melody = [
    [
      [0, 5.5, 77],
      [6, 1.65, 77],
      [9, 3.76, 80],
      [13, 2.83, 79],
    ],
    [
      [2, 3.5, 72],
      [6, 1.79, 75],
      [9, 5.75, 77, 2],
    ],
    [
      [0, 5.7, 77],
      [6, 1.6, 77],
      [9, 3.66, 84],
      [13, 2.76, 80],
    ],
    [
      [2, 3.2, 79],
      [6, 2.75, 75],
      [10, 4.65, 72, 1],
    ],
    [
      [0, 5.5, 77],
      [6, 1.65, 77],
      [9, 3.76, 80],
      [13, 2.83, 79],
    ],
    [
      [2, 3.5, 72],
      [6, 1.76, 75],
      [9, 4.85, 77],
      [14, 1.85, 80],
    ],
    [
      [0, 5.79, 84],
      [6, 2.64, 80],
      [9, 3.58, 77],
      [13, 2.72, 75],
    ],
    [
      [0, 2.78, 76],
      [3, 2.72, 79],
      [6, 4.74, 76, 2],
    ],
  ]
  for (let b = 0; b < 98; b++) {
    const a = b * 16,
      j = b % 8,
      i = b % 4,
      h = keyAt(b),
      root = tone[h],
      stop = stops[b] ?? 16
    const drop = (b >= 16 && b < 32) || (b >= 64 && b < 96),
      halftime = b >= 32 && b < 40,
      verse = (b >= 8 && b < 16) || (b >= 56 && b < 64)
    if (drop || halftime || verse || b === 96) {
      let ind = (
        b < 24
          ? [0, 1, 0, 3, 0, 5, 2, 3]
          : b < 32
            ? [4, 1, 4, 3, 4, 5, 2, 7]
            : b < 64
              ? [4, 1, 4, 3, 0, 2, 0, 3]
              : b < 72
                ? [8, 9, 8, 11, 10, 9, 6, 7]
                : b < 80
                  ? [4, 9, 8, 3, 8, 5, 6, 7]
                  : b < 88
                    ? [0, 1, 0, 3, 4, 1, 2, 3]
                    : [8, 9, 10, 7, 8, 7, 6, 11]
      )[j]
      let riff =
        verse && j < 4
          ? [
              [0, 9, 0, 7],
              [10, 5.7, 0, 5],
            ]
          : halftime
            ? [
                [0, i % 2 ? 5.74 : 9.83, 0, 7],
                [i % 2 ? 6 : 10, 5.81, 0, 3],
                [14, 2, 12, 6],
              ]
            : figures[ind]
      if (b === 96) riff = [[0, 9, 0, 7]]
      for (const [x, l, off, v] of riff) {
        const len = Math.min(stop - x, l)
        if (len <= 0.08) continue
        const n = root + off
        event(sub, a + x, len, n >= 36 ? n - 12 : n, verse ? 0.74 : 0.98, 0, 0, {
          attack: 0.003,
          fade: 0.013,
        })
        if (!verse || j >= 4)
          event(
            reese,
            a + x,
            len,
            48 + v,
            (verse ? 0.45 : halftime ? 0.78 : 0.96) * (v === 0 ? 1.18 : 1),
            n - 29,
            0,
            { fade: 0.009 },
          )
      }
    }
    if (
      (b < 16 || (b >= 24 && b < 40) || (b >= 48 && b < 64) || (b >= 80 && b < 88) || b === 96) &&
      b !== 15 &&
      b !== 63
    ) {
      event(cloud, a, Math.min(19.6, stop + 3), 60 + h, b >= 48 && b < 56 ? 1.22 : drop ? 0.67 : 0.9)
    }
    let loc =
      b < 8
        ? [
            [0, 2.5],
            [3, 2],
            [6, 4],
            [11, 1.74],
            [14, 1.85],
          ]
        : verse || (b >= 80 && b < 88)
          ? [
              [2, 2],
              [6, 3],
              [10, 2],
              [14, 2],
            ]
          : b >= 48 && b < 56
            ? [
                [0, 5],
                [7, 3],
                [10, 5],
              ]
            : halftime
              ? [
                  [3, 3],
                  [11, 4],
                ]
              : drop
                ? b % 2
                  ? [
                      [3, 1.8],
                      [6, 2.88],
                      [14, 2],
                    ]
                  : [
                      [6, 1.93],
                      [13, 2.8],
                    ]
                : []
    if (b === 0 || b === 48 || b === 96)
      loc = [
        [0, 5],
        [6, 3],
        [9, 2.65],
        [13, 3],
      ]
    if (b >= 40 && b < 48 && i % 2 === 0)
      loc = [
        [6, 3],
        [9, 1.88],
      ]
    if (b === 3 || b === 15 || b === 63 || b === 88) loc = []
    for (const [k, len] of loc)
      if (k < stop)
        event(
          stab,
          a + k,
          Math.min(len, stop - k),
          60 + h,
          (k % 4 === 2 ? 1 : 0.85) * (b >= 48 && b < 56 ? 0.68 : b >= 16 && b < 40 ? 0.79 : 1),
          k === 14 && j % 2 ? 12 : 0,
          k % 3 === 0 ? -0.12 : 0.11,
        )
    if (
      [
        0, 1, 6, 8, 10, 14, 18, 22, 24, 25, 26, 27, 28, 29, 30, 31, 34, 38, 48, 49, 50, 51, 52, 53, 54, 55,
        58, 60, 62, 66, 70, 74, 76, 78, 80, 81, 82, 83, 84, 85, 86, 87, 88, 90, 92, 94, 96,
      ].includes(b)
    ) {
      const quiet = b < 8 || (b >= 48 && b < 56)
      let riff = melody[j]
      if ([6, 14, 22, 38, 62, 70, 78, 94].includes(b)) riff = melody[2]
      if (halftime || (b >= 48 && b < 52) || (b >= 80 && b < 84)) riff = melody[i]
      if (b === 96) riff = [[0, 8, 77, 2]]
      for (let [k, len, n, v = 0] of riff) {
        if (k >= stop) continue
        if (h === 2 && n === 80) n = 82
        if ((b === 51 || b === 83) && k === 10) n = 79
        if (b >= 88 && b < 96 && k >= 9) {
          for (let u = 0; u < len - 0.42; u += 1)
            event(hook, a + k + u, 0.79, 75, 0.79, n - 72, -0.18 + 0.36 * (u % 2))
        } else
          event(
            hook,
            a + k,
            Math.min(stop - k, len),
            72 + (quiet ? 3 : v),
            (quiet ? 0.51 : 1) * (k === 6 ? 0.84 : 1),
            n - 72 + (quiet ? -12 : 0),
            0.053,
          )
      }
    }
  }
  function effect(b, k, n, len, v = 1, p = 0, pan = 0) {
    event(fx, b * 16 + k, len, 60 + n, v, p, pan)
  }
  function say(b, k, n, len, v = 1, p = 0, pan = 0) {
    event(voice, b * 16 + k, len, 60 + n, v, p, pan)
  }
  for (let b of [0, 4, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96]) {
    effect(b, 0, 1, 22, 0.71)
    if ([0, 16, 32, 48, 64, 80, 88, 96].includes(b)) effect(b, 0, 2, 16, b === 48 ? 0.69 : 0.92)
    event(hh, b * 16, 15, 46, 0.77, -1.9, -0.34)
  }
  for (let b of [8, 16, 24, 32, 48, 56, 64, 80, 88, 96]) {
    const end = (b - 1) * 16 + (stops[b - 1] ?? 16)
    event(fx, end - 32, 32, 60, b === 16 || b === 64 ? 0.92 : 0.57)
    if ([8, 16, 56, 64, 88].includes(b)) event(fx, end - 9.5, 9.5, 64, 1)
  }
  for (let b of [2, 10, 17, 20, 28, 34, 40, 44, 57, 68, 72, 81, 89, 93])
    effect(b, 12, 3, 6, 0.48, pick([0, 7, -7]), pick([0.58, -0.48]))
  effect(3, 10, 7, 5, 0.81)
  effect(7, 10, 6, 6, 0.91)
  effect(31, 9, 6, 7, 0.97)
  effect(39, 2, 5, 5, 0.82)
  effect(47, 2, 6, 5, 0.79, 1)
  effect(63, 0, 7, 5, 0.86)
  effect(71, 9, 7, 7, 0.77)
  effect(87, 1, 5, 6, 0.84)
  effect(95, 8, 6, 8, 1)
  say(1, 1, 5, 15, 0.89, -1.6)
  say(3, 12, 4, 4, 1, 1)
  say(7, 12, 2, 3.96, 0.99, 1)
  say(11, 0, 0, 12, 1, -1.5)
  for (const b of [13, 61])
    for (const k of [0, 3, 6, 10, 12, 14])
      say(b, k, 2, k >= 10 ? 1.43 : 2.47, 0.87, k > 8 ? 3 : 0, k % 2 ? 0.25 : -0.21)
  say(15, 5, 0, 11, 1.06, -0.35)
  say(19, 10, 3, 6, 0.96, 1)
  say(23, 13, 4, 3, 0.99, 3.9)
  say(32, 0, 5, 15, 0.95, -3)
  say(35, 3, 0, 12, 1.04, -3)
  say(39, 7.17, 1, 8.83, 1.12, 2.3)
  say(43, 12, 4, 4, 1.12, 1)
  say(47, 7.2, 1, 8.8, 0.94, 2.5)
  say(55, 2, 5, 14, 0.86, -0.75)
  say(59, 1, 0, 13, 0.85, -2)
  say(62, 8, 2, 3, 0.96)
  say(62, 11, 2, 3, 0.87, 2)
  say(63, 5, 0, 11, 1.16, -0.58)
  say(67, 10, 3, 6, 1.12)
  say(71, 12, 2, 4, 0.95, -1)
  for (const k of [2, 5, 8, 10, 11, 12, 13, 14, 15]) say(75, k, 3, k < 8 ? 2.65 : 0.86, 0.8, 4 - k * 0.5)
  say(79, 10.84, 3, 5.16, 1.13, 2.5)
  say(87, 7.22, 1, 8.78, 1.16, 2.06)
  say(91, 10, 3, 6, 0.99, 2)
  say(95, 10, 3, 6, 1.04, -1)
  say(97, 4, 0, 13, 0.98, -4)
  // Three drops to half-speed on the turnarounds, pockets of empty space in the chorus.
  for (const [b, pos, end] of [
    [41, 11, 16],
    [45, 8, 12],
    [65, 12, 16],
    [74, 8, 11],
    [89, 12, 15],
    [94, 12, 16],
  ]) {
    const q = br.cues.find((q) => Math.round(q.time / dt) === b * 16)
    for (let k = pos; k < end; k++) q.notes[k] = 0
    chop.cues = chop.cues.filter((c) => c.time < time(b * 16 + pos - 1) || c.time >= time(b * 16 + end))
    for (let k = pos; k < end; k += 0.5)
      event(
        chop,
        b * 16 + k,
        0.52,
        k % 2 === 0 ? 60 : 63,
        0.96,
        4 - (k - pos) * 3,
        (k - pos) / (end - pos) - 0.5,
      )
  }
  for (const b of [4, 24, 40, 44, 68, 80, 90])
    for (let k = 0; k < 4; k++) {
      if (b === 90 && k === 3) continue
      for (let j = 0; j < 4; j++)
        event(hh, (b + k) * 16 + j * 4 + 0.016, 4, 45, [0.47, 0.27, 0.4, 0.23][j], -3.1 + 0.27 * k, -0.64)
    }
  for (const b of [15, 63]) {
    for (const t of [br, chop, kick, sn, sub, hh, reese, stab, hook]) {
      t.automation ??= []
      const base = [br, kick, sub].includes(t) ? -2.6 : t === chop ? -1 : -1.55
      t.automation.push(
        [time((b - 7) * 16 - 1), 0],
        [time((b - 7) * 16), base],
        [time((b - 4) * 16), base],
        [time((b - 1) * 16), base - 2.3],
        [time(b * 16 + 6), base - 4.1],
        [time(b * 16 + 10), 0],
      )
    }
  }
  // One final frenzy: offset sixteenth triplets, buzz rolls and a terminal tape stop.
  for (const [b, k, count, stride] of [
    [44, 12, 9, 1 / 3],
    [46, 4, 6, 1 / 3],
    [46, 10, 8, 0.25],
    [67, 6, 6, 1 / 3],
    [73, 14, 8, 0.25],
    [78, 10, 9, 1 / 3],
    [89, 6, 6, 1 / 3],
    [90, 12, 12, 1 / 3],
    [92, 11, 8, 0.25],
    [93, 6, 6, 1 / 3],
    [95, 4, 16, 0.25],
  ]) {
    const part = b * 16 + k
    const phrase = br.cues.find((q) => Math.round(q.time / dt) === b * 16)
    for (let j = k; j < k + count * stride - 0.01; j++) phrase.locks.velocity[j] = 0.135
    for (let j = 0; j < count; j++) {
      let v = j / count
      event(
        chop,
        part + j * stride,
        stride * 1.04,
        [60, 61, 61, 62, 63, 61][j % 6],
        (j % 3 ? 0.83 : 1.3) * (0.83 + 0.22 * v),
        b === 95 ? 7 - 21 * v : 3 - 10 * v,
        0.45 * Math.sin(v * 6.28),
        { attack: 0.00014, fade: 0.002 },
      )
    }
  }
  for (const t of [chop, br, hh, sn, kick]) {
    for (const q of t.cues) if (q.time >= time(97 * 16 + 4)) q.velocity = 0
    const q = t.cues.find((q) => Math.round(q.time / dt) === 97 * 16)
    if (q) q.duration = time(4)
  }
  effect(97, 0, 6, 4, 1, 9)
  for (const t of tracks) t.cues.sort((a, b) => a.time - b.time).forEach((c, i) => (c.id = t.id + '-' + i))
  for (const t of [sub, reese, hook, stab, br, chop, sn, kick, hh, cloud, fx]) {
    const pts = []
    for (const [b, k, g] of [
      [3, 12, 0],
      [7, 12, 0],
      [15, 5, 0],
      [23, 13, 0],
      [31, 12, 0],
      [39, 7, 0],
      [43, 12, 0],
      [47, 7, 0],
      [63, 5, 0],
      [71, 12, 0],
      [79, 12, 0],
      [87, 7, 0],
      [95, 10, 0],
    ]) {
      if ([31, 95].includes(b) && t === fx) continue
      pts.push(
        [time(b * 16 + k - 0.24), 1],
        [time(b * 16 + k + 0.07), 0.026],
        [time(b * 16 + 15.86), 0.026],
        [time(b * 16 + 15.998), 1],
      )
    }
    t.ride = pts
  }
  return {
    bpm,
    seconds: time(bars * 16),
    tracks,
    room: 0.49,
    seed: 121,
    master: 6,
    ceiling: -1.1,
    truePeak: true,
    glue: 0.39,
    saturation: 0.457,
    loop: false,
    spill: 0,
  }
}
