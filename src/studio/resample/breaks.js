import { rate } from '../synth.js'
import { cue, track, assert } from '../plan.js'
import { mix } from '../audio.js'
import { high, filter, band, envelope, zone, sin } from './dsp.js'

// Play a fresh four-bar acoustic session with alternates and a room tail.
export function drummer() {
  const bpm = 112,
    dt = 15 / bpm,
    tracks = []
  let seed = 98
  function r() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (const [id, gain, pattern] of [
    ['foot', 1.6, ['K..k......K...k.', 'K.K......kK....k', 'K.....k..KK.....', 'K..k...k..K.....']],
    ['hand', 1.4, ['....S..g.g..S..g', '.g..S.gg....S.g.', '..g.S..g....S..g', '....S.g.g...Sg..']],
    ['brass', -0.6, ['R.r.R.r.R.r.R.r.', 'R.r.R..rR.r.R.r.', 'H.h.H.O.H.h.H.h.', 'H.h.H.h.H.O.H.h.']],
    ['stick', -1.7, ['............m...', '..........b.....', '.......x......x.', '............m.UL']],
  ]) {
    const t = track(id, id, [], { gain, texture: 0.65, tape: 0.28, send: 0.08, comp: 0.33 })
    tracks.push(t)
    for (let i = 0; i < 96; i++) {
      const sym = pattern[(i >> 4) % 4][i % 16]
      if (sym === '.') continue
      const [n, v] = {
        K: [36, 0.98],
        k: [36, 0.74],
        S: [38, 1.06],
        g: [38, 0.38],
        R: [51, 0.72],
        r: [51, 0.53],
        H: [42, 0.76],
        h: [42, 0.56],
        O: [46, 0.76],
        x: [37, 0.58],
        m: [40, 0.59],
        b: [53, 0.7],
        U: [48, 0.87],
        L: [43, 0.96],
      }[sym]
      t.cues.push(
        cue(
          'c' + i,
          'studioKit',
          i * dt + 0.001 + r() * 0.002 + (i % 2 ? 0.005 : 0) + (sym === 'S' ? 0.002 : 0),
          0.55,
          {
            notes: [n],
            velocity: v * (0.92 + r() * 0.14),
            pitch: id === 'hand' ? -2.4 : id === 'brass' ? -1 : 0,
          },
        ),
      )
    }
  }
  return mix({ bpm, seconds: 11, tracks, room: 0.27, seed: 98, master: 8, glue: 0.53, saturation: 0.52 })
    .audio
}
export function stereo(audio) {
  const x = new Float32Array(audio.length / 2),
    y = new Float32Array(x.length)
  for (let i = 0; i < x.length; i++) {
    x[i] = audio[i * 2]
    y[i] = audio[i * 2 + 1]
  }
  return [x, y]
}
export function pitchBreak(audio, speed, drive = 0.75) {
  const len = Math.round(audio.length / 2 / speed)
  const pair = stereo(audio).map((x) => {
    if (speed > 1) x = filter(filter(x, 19500 / speed), 19500 / speed)
    const y = Float32Array.from({ length: len }, (_, j) => {
      const p = j * speed,
        k = Math.floor(p)
      return (1 - p + k) * x[k] + (p - k) * (x[k + 1] || 0)
    })
    if (!drive) return y
    const f = high(y, 116),
      mid = band(f, 1900, 3900),
      air = high(f, 7600)
    return f.map((v, i) => v + 0.52 * (mid[i] + air[i]))
  })
  if (!drive) return pair
  const level = envelope(
    pair[0].map((v, i) => Math.hypot(v, pair[1][i]) * Math.SQRT1_2),
    700,
  )
  return pair.map((x, c) =>
    filter(
      x.map((v, i) =>
        Math.tanh(
          ((0.72 * v + 0.14 * (v + pair[1 - c][i])) * (1 + 3.33 * drive)) / (0.03 + level[i]) ** 0.42,
        ),
      ),
      15600,
    ),
  )
}
// Sample numbers are zero-based. Negative -1, -2 ... select reversed slices 0, 1 ...
export function cut(pair, step, indices, root = 36) {
  assert(indices.length > 0 && indices.length <= 48, 'Choose 1–48 slices')
  return indices.map((idx, j) => {
    const n = idx < 0 ? -idx - 1 : idx,
      start = Math.round(n * step)
    assert(Number.isInteger(idx) && start >= 0 && start < pair[0].length - 1, 'Slice outside recording')
    return zone(
      root + j,
      pair.map((x) => {
        const a = x.slice(start, Math.round((n + (idx < 0 ? 1 : 1.04)) * step))
        return idx < 0 ? a.reverse() : a
      }),
      false,
    )
  })
}
export function scratch(pair, index, beat) {
  const n = Math.round(rate * 2 * beat),
    len = pair[0].length
  let pos = 0.32 * rate
  const path = Float64Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1)
    pos += [-2.5 + 2.4 * u ** 0.34, 1.4 * (1 - u) ** 1.58, 3 * sin(2.5 * u) * Math.exp(-u * 4.8 * beat)][
      index
    ]
    return ((pos % len) + len) % len
  })
  return pair.map((x) =>
    high(
      Float32Array.from(path, (p) => {
        const k = Math.floor(p)
        return (1 - p + k) * x[k] + (p - k) * (x[k + 1] || 0)
      }),
      121,
    ),
  )
}
