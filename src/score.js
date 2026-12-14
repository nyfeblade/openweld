// Original procedural score. Times are fractions of the edit, so sound cues
// move with the chapter boundaries even when the duration changes.
export const rate = 48000
const tau = 2 * Math.PI
const hz = (key) => 440 * 2 ** ((key - 69) / 12)
const chords = [
  [38, 50, 57, 65, 69, 76],
  [34, 53, 58, 62, 69, 72],
  [41, 53, 60, 64, 69, 79],
  [36, 48, 55, 62, 67, 76],
  [31, 50, 58, 65, 69, 74],
  [33, 52, 57, 64, 67, 74],
]
function edit(mode, count) {
  switch (mode) {
    case 'product':
      return [
        [0, 0],
        [0.229, 1],
        [0.437, 2],
        [0.605, 3],
        [0.704, 5],
        [0.811, 0],
      ]
    case 'explainer':
      return [
        [0, 0],
        [0.1, 1],
        [0.2025, 3],
        ...Array.from({ length: count }, (_, i) => [0.305 + (0.517 * i) / count, [0, 1, 2, 3, 4, 5][i % 6]]),
        [0.822, 5],
        [0.93, 0],
      ]
    default:
      return [
        [0, 0],
        [0.25, 1],
        [0.5, 2],
        [0.75, 3],
      ]
  }
}
export function renderScore({ mode, frames, fps, partCount = 0, sound = 'score' }) {
  const length = Math.round((frames / fps) * rate),
    duration = length / rate
  const stereo = new Float32Array(length * 2)
  const music = sound === 'score'
  let seed = 982231
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function add(at, seconds, pan, volume, gen) {
    const start = Math.round(at * rate),
      n = Math.min(length - start, Math.round(rate * seconds))
    const left = volume * Math.sqrt((1 - pan) / 2),
      right = volume * Math.sqrt((1 + pan) / 2)
    for (let i = 0; i < n; i++) {
      const k = (start + i) * 2
      const x = gen(i / rate, i / (seconds * rate))
      if (k < 0) continue
      stereo[k] += x * left
      stereo[k + 1] += x * right
    }
  }
  function keys(at, note, vol, pan = 0, decay = 0.46) {
    const w = hz(note) * tau
    add(at, decay * 7, pan, vol, (t, u) => {
      const a = w * t,
        e = Math.exp(-t / decay)
      return (
        (1 - Math.exp(-280 * t)) *
        e *
        (1 - u) *
        (Math.sin(a + 0.22 * e * Math.sin(2 * a)) +
          0.36 * e * Math.sin(2.006 * a) +
          0.13 * e * e * Math.sin(4.012 * a))
      )
    })
  }
  function strike(at, vol, pan = 0, pitch = 1) {
    const f = tau * 963 * pitch
    let prev = 0
    add(at, 0.12, pan, vol, (t) => {
      const x = noise(),
        h = x - prev
      prev = x
      return (
        h * 0.6 * Math.exp(-t * 760) +
        Math.exp(-t * 113) *
          (0.51 * Math.sin(t * f) + 0.33 * Math.sin(t * f * 2.712) + 0.18 * Math.sin(t * f * 4.301))
      )
    })
    add(at + 0.004, 0.11, pan, vol * 0.56, (t) => Math.exp(-t * 61) * Math.sin(t * f * 0.275))
  }
  function air(at, span, vol) {
    let lp = 0,
      lo = 0
    add(at, span, 0, vol, (t, u) => {
      const a = Math.sin(Math.PI * u)
      lp += (noise() - lp) * (0.022 + u * u * 0.23)
      lo += (lp - lo) * 0.01
      return (lp - lo) * a * a
    })
  }
  const bars = edit(mode, partCount)
  for (const [j, [pos, index]] of bars.entries()) {
    const at = pos * duration,
      span = ((bars[j + 1]?.[0] ?? 1) - pos) * duration
    if (span < 0.29) continue
    const chord = chords[index]
    if (music) {
      // Bowed pad voices are detuned in opposite directions across the stereo field.
      for (let i = 1; i < 5; i++) {
        const f = hz(chord[i]) * tau
        const env = Math.min(0.92, span * 0.37)
        for (let side of [-1, 1]) {
          const w = f * (1 + side * (0.0015 + i * 0.00052))
          add(at - 0.21, span + env + 0.21, side * 0.67, 0.052, (t, u) => {
            const amp = Math.min(1, t / env, (span + env + 0.21 - t) / env)
            const a = w * t + Math.sin(3 * t + i) * 0.24
            return (
              amp *
              amp *
              (3 - 2 * amp) *
              (0.81 + 0.17 * Math.sin(4 * t + i)) *
              (Math.sin(a) + 0.18 * Math.sin(2 * a))
            )
          })
        }
      }
      const low = hz(chord[0]) * tau
      add(
        at,
        span + 0.38,
        0,
        0.31,
        (t, u) =>
          (1 - Math.exp(-t * 24)) * (1 - u * u) ** 2 * (Math.sin(t * low) + 0.22 * Math.sin(2 * t * low)),
      )
      const seq = [2, 4, 5, 3, 2, 4, 5, 3]
      const beats = span > 2.6 ? 8 : 4
      for (let i = 0; i < beats; i++) {
        if (i % 2 === 1 && (i + j) % 3 !== 0) continue
        keys(
          at + (i * span) / beats,
          chord[seq[(i + j * 2) % 8]],
          i === 0 ? 0.185 : 0.094,
          noise() * 0.58,
          0.45 + 0.18 * (i === 0),
        )
      }
      if (j === bars.length - 1) {
        keys(at + 0.09, 74, 0.145, -0.18, 0.84)
        keys(at + 0.24, 81, 0.067, 0.39, 0.8)
      }
    }
    if (j && mode !== 'orbit') {
      air(at - Math.min(0.47, span * 0.53), Math.min(0.58, span * 0.68), 0.26)
      strike(at, 0.237, noise() * 0.4, 0.84 + j * 0.032)
      strike(at + 0.025, 0.092, -0.2, 1.67)
    }
  }
  // An alternating escapement, followed by a longer glide and individual latches.
  for (let i = 0; i < duration * 2; i++) {
    strike(i / 2, 0.097 + (i % 2) * 0.032, i % 2 ? 0.26 : -0.26, i % 2 ? 1.66 : 1.11)
  }
  const glides = {
    explainer: [
      [0.11, 0.25],
      [0.826, 0.92],
    ],
    product: [
      [0.444, 0.543],
      [0.711, 0.799],
    ],
    assembly: [
      [0.105, 0.319],
      [0.701, 0.908],
    ],
  }
  for (const [i, [a, b]] of ((partCount && glides[mode]) || []).entries()) {
    const at = a * duration,
      span = (b - a) * duration
    air(at, span, 0.51)
    const steps = Math.min(7, partCount || 5)
    for (let k = 0; k < steps; k++) {
      const v = k / steps,
        dir = i ? 1 - v : v
      const time = at + span * (0.72 + 0.28 * v)
      strike(time, 0.19, dir * 1.38 - 0.69, 0.84 + dir * 0.43)
      if (music) keys(time, [74, 76, 77, 81, 84, 86, 88][Math.round(dir * 6)], 0.061, dir * 1.42 - 0.71, 0.34)
    }
    add(
      at + span,
      0.72,
      0,
      0.204,
      (t) => Math.exp(-t * 8) * Math.sin(tau * (t * 53 - 0.24 * Math.exp(-t * 275))),
    )
  }
  // Decorrelated, damped reflections with a short stereo cross delay.
  const echo = new Float32Array(stereo.length)
  for (let d of [2249, 3511, 5371, 8443, 13003]) {
    let l = 0,
      r = 0
    const k = d * 2
    for (let j = k; j < stereo.length; j += 2) {
      l += (stereo[j - k + 1] + 0.41 * l - l) * 0.23
      r += (stereo[j - k] + 0.41 * r - r) * 0.25
      echo[j] += 0.069 * l
      echo[j + 1] += 0.069 * r
    }
  }
  let peak = 0.001
  for (let j = 0; j < length; j++) {
    const u = j / length
    const fade = Math.min(1, u * duration * 6, (1 - u) * duration * 1.36)
    for (let c = 0; c < 2; c++) {
      const k = j * 2 + c
      const v = stereo[k] + echo[k] + (j >= 11520 ? 0.38 * echo[k - 23040] : 0)
      stereo[k] = Math.tanh(v * 1.52) * fade
      peak = Math.max(peak, Math.abs(stereo[k]))
    }
  }
  const gain = (music ? 0.54 : 0.52) / peak
  for (let k = 0; k < stereo.length; k++) stereo[k] *= gain
  return stereo
}
