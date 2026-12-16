// Expressive single-note voices. The score provides real gates and velocities.
// Keep percussion on standard MIDI note numbers so an external kit can play it.
const { sin, exp, PI } = Math,
  tau = 2 * PI
const table = (partial) =>
  Float32Array.from({ length: 2048 }, (_, i) =>
    partial.reduce((a, v, n) => a + v * sin((tau * (n + 1) * i) / 2048), 0),
  )
const dark = table([1, 0.045, 0.12]),
  bright = table([0.74, 0.33, 0.24, 0.1, 0.13, 0.06, 0.025, 0.01])
// Antialias a ramp by subtracting the integrated discontinuity over the
// two samples around each wrap. Above the last available overtone, fade
// into the band-limited fundamental instead of folding upper partials.
const bounded = (x) => Math.max(0, Math.min(1, x))
const hzRate = 48000
function ramp(p, d) {
  let x = 2 * p - 1
  if (p < d) x += (p / d - 1) ** 2
  else if (p > 1 - d) x -= ((p - 1) / d + 1) ** 2
  if (d <= 0.084) return x
  // At the upper end, the short polynomial correction alone leaves
  // audible mirrored partials. Crossfade to the few remaining harmonics,
  // tapering each one before it reaches Nyquist.
  const angle = tau * p,
    twiceCos = 2 * Math.cos(angle)
  let lower = 0,
    current = sin(angle),
    harmonics = current
  for (let n = 2; n * d < 0.49; n++) {
    const next = twiceCos * current - lower
    harmonics += (next * bounded((0.49 - n * d) / 0.1)) / n
    lower = current
    current = next
  }
  return x + (-0.63662 * harmonics - x) * bounded((d - 0.084) / 0.036)
}
function clubLead(kind, key, w, vel, rand, tone, art) {
  const bright = bounded(art.cutoff ?? 0.55)
  const hit = bounded(art.accent ?? (vel - 0.65) * 2.55)
  const slide = bounded(art.slide ?? 0)
  const glide =
    slide && art.previous > 0 ? 2 ** (Math.max(-36, Math.min(36, art.previous - key)) / 12) - 1 : 0
  const freq = Math.min(19600, w / tau)
  const glideDecay = exp(-1 / (hzRate * (0.006 + 0.044 * slide)))
  if (kind === 'acid') {
    // Two-times oversampled driven state-variable filter. Trapezoidal
    // integration remains stable through steep cutoff sweeps. Smooth both
    // control trajectories and the short pre-decimation filter.
    const resonance = bounded(art.resonance ?? 0.77)
    const damping = 0.98 - 0.89 * resonance
    const floor = Math.min(1430, 65 + freq * 0.77 + 175 * bright)
    let contour = (440 + 7250 * bright ** 1.68) * (0.52 + 0.27 * bounded(vel) + 0.55 * hit)
    const decay = exp(-1 / (hzRate * (0.046 + 0.082 * hit + 0.024 * bright)))
    let phase = 0.5 + 0.45 * rand(),
      bend = glide,
      s1 = 0,
      s2 = 0,
      z1 = 0,
      z2 = 0,
      dc = 0
    const drive = 1.44 + 0.38 * hit
    const base = freq / (2 * hzRate)
    tone(
      0.51,
      (t) => {
        const step = Math.min(0.206, base * (1 + bend))
        bend *= glideDecay
        const f = Math.min(11300, floor + contour)
        const g = Math.tan((PI * f) / (hzRate * 2))
        const a = 1 / (1 + g * (g + damping))
        contour *= decay
        for (let i = 0; i < 2; i++) {
          phase += step
          if (phase >= 1) phase--
          const saw = ramp(phase, step)
          const v1 = a * (s1 + g * (saw - s2))
          const v2 = s2 + g * v1
          s1 = 2 * v1 - s1
          s2 = 2 * v2 - s2
          const shape = Math.tanh(drive * (v2 * 0.84 + v1 * 0.26 + saw * 0.07))
          z1 += 0.71 * (shape - z1)
          z2 += 0.71 * (z1 - z2)
        }
        dc += 0.00157 * (z2 - dc)
        return (z2 - dc) * (0.61 + 0.39 * exp(-4.55 * t)) * (0.9 + 0.12 * hit)
      },
      0.0011,
      0.015,
    )
    return
  }
  // Seven free phases, one centered pitch reference and three pairs with
  // progressively wider tuning. Collapse to three voice calls per note.
  const spread = 0.74 + 0.27 * bright
  const base = freq / hzRate
  for (const side of [-1, 0, 1]) {
    const trio = side ? 3 : 1
    const phases = Float64Array.from({ length: trio }, () => 0.5 + rand())
    const shifts = side < 0 ? [-0.0128, 0.0061, -0.0024] : side ? [0.0122, -0.0065, 0.0027] : [0]
    const detune = shifts.map((n) => base * (1 + n * spread))
    let bend = glide,
      filter = 0,
      second = 0
    let opening = 0.92
    const decay = exp(-1 / (hzRate * (0.065 + 0.09 * hit)))
    const floor = Math.min(0.94, ((freq * 4.3 + 720 + 6250 * bright ** 2) * tau) / hzRate)
    tone(
      side ? 0.143 : 0.231,
      (t) => {
        let sum = 0
        for (let i = 0; i < trio; i++) {
          const d = Math.min(0.442, detune[i] * (1 + bend))
          let p = phases[i] + d
          if (p >= 1) p--
          phases[i] = p
          sum += ramp(p, d)
        }
        bend *= glideDecay
        const pole = Math.min(0.94, floor + (0.15 + 0.39 * bright) * opening)
        filter += pole * (sum - filter)
        second += pole * (filter - second)
        opening *= decay
        return (second + 0.2 * (filter - second)) * (0.69 + 0.31 * opening)
      },
      0.0035,
      0.036,
      side * 0.76,
    )
  }
}
// Short, independently tuned drum resonators. The loss multiplies the
// poles, which avoids evaluating trigonometric functions per partial per frame.
function ringing(modes, ratio) {
  const active = modes
    .filter(([f]) => f * ratio < 20900)
    .map(([f, level, seconds]) => {
      const a = (tau * f * ratio) / hzRate,
        r = exp(-1 / (seconds * hzRate))
      return { x: 0, y: (-level * sin(a)) / r, k: 2 * r * Math.cos(a), g: r * r }
    })
  return () => {
    let sum = 0
    for (let i = 0; i < active.length; i++) {
      const m = active[i],
        x = m.k * m.x - m.g * m.y
      m.y = m.x
      m.x = x
      sum += x
    }
    return sum
  }
}
function breakkit(key, tune, vel, rand, tone, art) {
  const accent = bounded(art.accent ?? vel)
  const hit = bounded(vel)
  const variance = 1 + rand() * 0.014
  const rate = Math.max(0.25, Math.min(3.5, tune)) * variance
  const side = (art.index % 2 ? 1 : -1) * 0.071 + rand() * 0.036
  let low = 0,
    high = 0
  const hiss = (slow, fast) => {
    const n = rand() * 2
    low += slow * (n - low)
    high += fast * (n - high)
    return high - low
  }
  if (key <= 36) {
    const deep = key < 36
    const body = (deep ? 43.3 : 51.1) * rate
    const initial = deep ? 1.35 : 1.92
    const click = ringing(
      [
        [2340, 0.25, 0.003],
        [4190, 0.09, 0.002],
      ],
      rate,
    )
    tone(
      0.83,
      (t) => {
        const angle = tau * (body * t + rate * initial * (1 - exp(-72 * t)) + 0.21 * (1 - exp(-467 * t)))
        const edge = hiss(0.12, 0.91) * exp(-546 * t) + click()
        const sweep = sin(angle) * exp(-(deep ? 8.6 : 12.2) * t)
        const snap = sin(2 * angle + 0.57) * exp(-61 * t) * 0.16
        return Math.tanh((1.57 + 0.7 * accent) * (sweep + snap) + (0.4 + 0.58 * hit) * edge)
      },
      0.00028,
      0.038,
    )
    return
  }
  if (key === 37 || key === 38 || key === 40) {
    const rim = key === 37
    const band = key === 40 ? 244 : 188
    const sound = ringing(
      rim
        ? [
            [403, 0.6, 0.021],
            [821, 0.33, 0.015],
            [1793, 0.32, 0.008],
            [2934, 0.12, 0.007],
          ]
        : [
            [band, 0.35, 0.068],
            [band * 1.58, 0.28, 0.034],
            [band * 2.13, 0.14, 0.022],
            [band * 4.91, 0.092, 0.013],
          ],
      rate,
    )
    let old = 0
    const wire = new Float32Array(Math.floor(49 + 18 * rand()))
    let j = 0
    tone(
      rim ? 0.55 : 0.59,
      (t) => {
        const bandNoise = hiss(0.082, 0.62 + 0.29 * hit)
        const x = wire[j]
        wire[j] = bandNoise + 0.51 * x
        if (++j === wire.length) j = 0
        const snap = bandNoise * 0.83 + 0.24 * x - 0.16 * old
        old = x
        if (rim) return sound() + snap * exp(-109 * t)
        const head = sin(tau * rate * (band * t - 0.29 * exp(-116 * t))) * exp(-34 * t)
        const skin = sound() + 0.59 * head
        const tail =
          (1 - exp(-766 * t)) * exp(-t * (key === 40 ? 17 : 13.7)) + 0.56 * exp(-Math.abs(t - 0.012) * 162)
        return Math.tanh(1.23 * skin + snap * (1.23 + 0.74 * accent) * tail)
      },
      0.0003,
      0.023,
      side,
    )
    return
  }
  if (key === 39) {
    for (const d of [-1, 1]) {
      let band = 0,
        noise = 0
      const tick = 0.0105 + 0.0011 * d
      tone(
        0.365,
        (t) => {
          const n = rand() * 2
          noise += 0.62 * (n - noise)
          band += 0.115 * (n - band)
          const k = Math.min(3, Math.floor(t / tick))
          return (noise - band) * (1.71 * exp(-(t - k * tick) * (k < 3 ? 334 : 16)) + 0.29 * exp(-20 * t))
        },
        0.00029,
        0.026,
        d * 0.52,
      )
    }
    return
  }
  if ([41, 43, 45, 47, 48, 50].includes(key)) {
    const f = 440 * 2 ** ((key - 69) / 12) * rate
    const ring = ringing(
      [
        [f * 1.51, 0.315, 0.052],
        [f * 2.37, 0.14, 0.036],
      ],
      1,
    )
    tone(
      0.61,
      (t) =>
        ring() +
        sin(tau * (f * t - 0.31 * exp(-55 * t))) * exp(-10 * t) +
        0.67 * hiss(0.07, 0.55) * exp(-115 * t),
      0.00047,
      0.04,
      (key - 46) * 0.091,
    )
    return
  }
  if ([53, 56, 75].includes(key)) {
    const bell = key === 53,
      wood = key === 75
    const ring = ringing(
      bell
        ? [
            [1057, 0.6, 0.22],
            [2519, 0.32, 0.15],
            [4782, 0.22, 0.12],
            [6330, 0.11, 0.034],
          ]
        : wood
          ? [
              [1643, 0.86, 0.019],
              [2557, 0.31, 0.012],
            ]
          : [
              [548, 0.68, 0.075],
              [831, 0.53, 0.068],
              [2883, 0.19, 0.019],
            ],
      rate,
    )
    tone(wood ? 0.4 : 0.33, (t) => ring() + 0.27 * hiss(0.1, 0.72) * exp(-210 * t), 0.0003, 0.034, side * 2.8)
    return
  }
  const crash = key === 49 || key === 52,
    ride = key === 51,
    shake = key === 70 || key === 54,
    open = key === 46
  const time = crash ? 0.36 : ride ? 0.245 : open ? 0.119 : shake ? 0.051 : key === 44 ? 0.039 : 0.018
  const ring = ringing(
    [
      [ride ? 1792 : 3448, 0.132, time],
      [4271, 0.093, time * 0.74],
      [5861, 0.116, time * 0.83],
      [7391, 0.1, time],
      [10489, 0.081, time * 0.64],
      [13530, 0.078, time * 0.35],
    ],
    rate * (shake ? 1.12 : 1),
  )
  const ticks = key === 54 ? 141 : 81
  const length = Math.max(0.015, art.duration)
  tone(
    crash ? 0.272 : ride ? 0.196 : shake ? 0.186 : 0.224,
    (t) => {
      const reverse = key === 52
      const wash = reverse ? exp((-6 * (length - t)) / length) : exp(-t / time)
      const tap = shake ? 0.76 + 0.47 * sin(t * ticks + 0.43 * sin(53 * t)) : 0.78 + 0.22 * exp(-203 * t)
      const noise = hiss(crash ? 0.27 : ride ? 0.38 : 0.53, 0.97) * 2.53
      const edge = ring() * (shake ? 0.45 : ride ? 1.26 : 0.83)
      return tap * (noise * wash + edge * (reverse ? wash : 1))
    },
    shake ? 0.005 : 0.00036,
    open ? 0.04 : 0.019,
    (ride ? 0.37 : crash ? -0.22 : key === 46 ? 0.24 : -0.13) + side,
  )
}

export function perform(kind, key, at, dur, w, tune, vel, voice, rand, art = {}) {
  const phase = rand() * tau,
    strike = Math.min(1, vel),
    tone = (level, osc, a, b, pan = 0) => voice(at, dur, level, pan, osc, a, Math.min(dur * 0.45, b))
  if (kind === 'acid' || kind === 'supersaw') return clubLead(kind, key, w, vel, rand, tone, art)
  if (kind === 'breakkit') return breakkit(key, tune, vel, rand, tone, { ...art, duration: dur })
  if (kind === 'prism' || kind === 'bloom') {
    // Detuned harmonic banks with a per-voice attack and a slowly opening upper register.
    const pad = kind === 'bloom'
    for (const d of [-1, 1]) {
      const freq = w * (1 + d * (pad ? 0.0033 : 0.0022)),
        p = phase + d * 0.67
      const limit = Math.min(pad ? 5 : 9, Math.floor((tau * 20200) / freq))
      const weights = Array.from({ length: limit }, (_, i) => 1 / (i + 1) ** (pad ? 1.55 : 1.18))
      tone(
        pad ? 0.18 : 0.23,
        (t, u) => {
          const f = freq * t + 0.016 * sin(33 * t + p) + p
          let v = 0
          for (let j = 0; j < limit; j++) v += weights[j] * sin((j + 1) * f + 0.071 * j * sin(3 * t + p))
          return v * (pad ? 0.73 + 0.27 * sin(u * PI) : 0.55 + 0.45 * exp(-t * 5))
        },
        pad ? Math.min(0.22, dur * 0.34) : 0.009,
        pad ? 0.31 : 0.083,
        d * (pad ? 0.79 : 0.44),
      )
    }
    return
  }
  if (kind === 'reese') {
    for (const d of [-1, 1])
      tone(
        0.31,
        (t) => {
          const a = w * t * (1 + d * 0.006)
          return (
            (0.67 * sin(a) +
              0.21 * sin(2 * a) +
              0.12 * sin(3 * a + sin(6 * t)) +
              0.13 * sin(5 * a) * exp(-7 * t)) *
            (0.8 + 0.2 * exp(-3 * t))
          )
        },
        0.004,
        0.052,
        d * 0.2,
      )
    return
  }
  if (kind === 'mallet') {
    tone(
      0.58,
      (t) =>
        sin(w * t + 0.48 * sin(w * 2 * t) * exp(-t * 28)) * exp(-5 * t) +
        0.29 * sin(3.01 * w * t) * exp(-16 * t) +
        0.12 * sin(6.9 * w * t) * exp(-30 * t),
      0.001,
      0.05,
    )
    return
  }
  if (kind === 'string') {
    // Fractional-delay Karplus–Strong loop, with a velocity-sensitive pick and a lossy bridge.
    const length = Math.max(2.01, (48000 * tau) / w - 0.5),
      n = Math.floor(length),
      frac = length - n
    const line = Float32Array.from({ length: n + 1 }, (_, i) => 0.54 * sin((i * tau) / n) + rand() * strike)
    let j = 0,
      last = 0,
      body = 0
    tone(
      0.62,
      () => {
        const x = line[j] * frac + line[(j + 1) % (n + 1)] * (1 - frac)
        line[j] = (0.494 + 0.004 * strike) * (last + x)
        last = x
        j = (j + 1) % (n + 1)
        body += 0.5 * (x - body)
        return body
      },
      0.001,
      0.11,
    )
    return
  }
  if (kind === 'morph') {
    const delta = (w * 2048) / tau
    tone(
      0.27,
      (t, u) => {
        const i = Math.floor(delta * t) & 2047,
          j = Math.floor(delta * t * 1.003) & 2047
        const mix = (0.5 - 0.5 * Math.cos(tau * u)) * strike
        return (dark[i] + dark[j]) * (1 - mix) + (bright[i] + bright[j]) * mix
      },
      Math.min(0.32, dur * 0.25),
      0.32,
    )
    return
  }
  if (kind === 'grains') {
    const grains = Array.from({ length: Math.min(2048, Math.ceil(dur * 24) + 4) }, (_, i) => [
      rand() * tau,
      w * (i % 11 ? 1 : 2) * (1 + rand() * 0.02),
    ])
    tone(
      0.14,
      (t) => {
        const phase = t * 24
        let v = 0
        for (let i = Math.floor(phase); i <= phase + 3; i++) {
          const g = grains[i % grains.length],
            u = (phase + 3 - i) / 4
          v += sin(g[0] + (g[1] * u) / 6) * (0.5 - 0.5 * Math.cos(tau * u))
        }
        return v
      },
      0.17,
      0.27,
    )
    return
  }
  if (kind === 'kit') {
    if (key <= 36) {
      let last = 0
      tone(
        0.88,
        (t) => {
          const noise = rand(),
            attack = noise - last
          last = noise
          return (
            sin(tau * tune * (47.5 * t - 0.69 * exp(-83 * t) - 0.26 * exp(-354 * t))) * exp(-t * 9.8) +
            0.34 * attack * exp(-t * 450)
          )
        },
        0.00024,
        0.039,
      )
    } else if (key === 38 || key === 40 || key === 37) {
      let slow = 0,
        fast = 0
      const rim = key === 37
      tone(
        rim ? 0.38 : 0.56,
        (t) => {
          const n = rand() * 3.3
          slow += 0.135 * (n - slow)
          fast += 0.82 * (n - fast)
          const snap =
            exp(-18 * t) + 0.75 * exp(-Math.abs(t - 0.011) * 240) + 0.54 * exp(-Math.abs(t - 0.024) * 180)
          const f = tau * tune * (rim ? 390 : 186) * (t - 0.002 * exp(-110 * t))
          return (
            0.69 * (fast - slow) * snap * (rim ? 0.33 : 1) +
            sin(f) * exp(-t * (rim ? 51 : 27)) +
            0.39 * sin(1.56 * f) * exp(-t * 39)
          )
        },
        0.00028,
        0.024,
      )
    } else if ([41, 43, 45, 47, 48, 50].includes(key)) {
      tone(
        0.55,
        (t) => sin(w * 1.15 * t - 1.2 * exp(-42 * t)) * exp(-t * 13) + 0.3 * rand() * exp(-t * 121),
        0.0004,
        0.045,
      )
    } else {
      let prev = 0,
        band = 0
      const open = key === 46 || key === 49
      tone(
        key === 49 ? 0.19 : 0.145,
        (t) => {
          const v = rand() * 3.35,
            x = v - prev
          prev = v
          band += 0.51 * (x - band)
          return (
            (band + 0.17 * (sin(40190 * t) * sin(12710 * t) + sin(32970 * t) * sin(27512 * t))) *
            exp(-t * (key === 49 ? 4 : open ? 12 : 56))
          )
        },
        0.0006,
        0.033,
      )
    }
    return
  }
  if (kind === 'felt') {
    // A pair of stretched strings with a lossy felt transient and damper noise.
    const stretch = 0.00012 * 2 ** ((key - 60) / 26)
    const hz = w / tau
    const modes = [1, 0.44, 0.22, 0.11, 0.058, 0.03, 0.018].map((amp, i) => {
      const n = i + 1,
        freq = w * n * Math.sqrt(1 + stretch * n * n)
      return {
        freq,
        amp: freq > tau * 21500 ? 0 : amp * (i ? 0.43 + strike * 0.73 : 1),
        decay: Math.exp(-(0.64 + hz / 940 + i ** 1.4 * 0.42) / 48000),
      }
    })
    let hiss = 0
    tone(
      0.355,
      (t, u) => {
        const x = rand()
        hiss += 0.41 * (x - hiss)
        let out = (x - hiss) * (0.58 * strike * exp(-158 * t) + 0.045 * exp(-96 * (dur - t)))
        for (const m of modes) {
          m.amp *= m.decay
          const a = m.freq * t
          out += m.amp * (0.56 * sin(a) + 0.44 * sin(a * 1.00132))
        }
        return out
      },
      0.0024,
      0.19,
      Math.max(-0.33, Math.min(0.33, (key - 60) / 65)),
    )
    return
  }
  if (kind === 'reed') {
    let air = 0,
      old = 0
    tone(
      0.36,
      (t, u) => {
        const noise = rand()
        air += 0.29 * (noise - air)
        old += 0.09 * (air - old)
        const vibrato = (1 - exp(-3.2 * t)) * sin(31 * t + phase)
        const a = w * (t + 0.0012 * exp(-27 * t) + 0.000084 * vibrato)
        return (
          (0.84 + 0.16 * sin(PI * u) + 0.04 * vibrato) *
            (sin(a) + 0.18 * sin(2 * a + 0.06) + (0.07 + 0.09 * strike) * sin(3 * a) + 0.085 * sin(4 * a)) +
          (air - old) * (0.36 + 0.8 * exp(-17 * t))
        )
      },
      Math.min(0.115, dur * 0.25),
      0.14,
    )
    return
  }
  if (kind === 'analog') {
    // Discontinuity correction on both saws, followed by an envelope-driven two-pole filter.
    for (const side of [-1, 1]) {
      const step = Math.min(0.43, (w / (tau * 48000)) * (1 + side * 0.0037))
      let a = rand() + 0.5,
        l = 0,
        m = 0
      tone(
        0.28,
        (t) => {
          a = (a + step) % 1
          let wave = 2 * a - 1
          if (a < step) wave += (a / step - 1) ** 2
          if (a > 1 - step) wave -= ((a - 1) / step + 1) ** 2
          const cutoff = Math.min(0.87, 0.04 + step * 5 + (0.26 + 0.4 * strike) * exp(-6 * t))
          l += cutoff * (wave - l)
          m += cutoff * (l - m)
          return m * (0.75 + 0.25 * exp(-2 * t))
        },
        0.012,
        0.09,
        side * 0.53,
      )
    }
    return
  }
  if (kind === 'sub') {
    tone(
      0.56,
      (t, u) => {
        const a = w * t - 0.11 * exp(-38 * t)
        return (
          Math.tanh(
            (sin(a) + (0.26 + 0.18 * exp(-13 * t)) * sin(2 * a) + 0.19 * exp(-4 * t) * sin(3 * a)) * 1.38,
          ) *
          (0.77 + 0.23 * exp(-5 * t)) *
          (1 - 0.24 * u)
        )
      },
      0.005,
      0.067,
    )
  } else if (kind === 'tines') {
    tone(
      0.35,
      (t, u) => {
        const a = w * t + 0.029 * sin(27 * t + phase),
          mallet = exp(-t * 9)
        return (
          ((sin(a + (0.21 + strike * 0.97 * mallet) * sin(2.003 * a)) +
            0.27 * exp(-3 * t) * sin(2 * a) +
            strike * 0.18 * mallet * sin(7.013 * a)) *
            (1 + 0.047 * sin(31 * t + phase)) +
            0.036 * rand() * mallet) *
          exp(-t * 1.43)
        )
      },
      0.003,
      0.154,
    )
  } else if (kind === 'harp') {
    tone(
      0.38,
      (t) => {
        const a = w * t,
          bright = exp(-t * 6.2)
        return (
          exp(-t * 3.2) *
          (sin(a + 0.54 * bright * sin(2 * a)) +
            0.43 * sin(2.001 * a) * exp(-4 * t) +
            0.32 * bright * sin(3.003 * a) +
            0.25 * rand() * exp(-95 * t))
        )
      },
      0.001,
      0.095,
    )
  } else if (kind === 'bow') {
    for (const sign of [-1, 1]) {
      const pitch = w * (1 + sign * (0.0019 + 0.001 * rand()))
      tone(
        0.119,
        (t, u) => {
          const a = pitch * t + 0.16 * sin(t * 4.2 + phase + sign) + 0.07 * sin(t * 29 + phase)
          return (
            (sin(a) + 0.34 * sin(2 * a) + 0.17 * sin(3 * a) + 0.09 * sin(4 * a) + 0.04 * sin(6 * a)) *
            (0.88 + 0.12 * sin(6 * t + phase) + 0.16 * sin(u * PI))
          )
        },
        Math.min(0.41, dur * 0.29),
        0.58,
        0.64 * sign,
      )
    }
  } else if (kind === 'halo') {
    for (let side of [-1, 1])
      tone(
        0.078,
        (t, u) => {
          const a = w * t * (1 + side * 0.0065) + side * 0.22 * sin(4 * t + phase)
          return (
            (sin(a) +
              sin(2 * a) * 0.46 +
              sin(3 * a) * 0.31 +
              sin(4 * a) * 0.24 +
              sin(5 * a) * 0.175 +
              sin(6 * a) * 0.13) *
            exp(-1.1 * t)
          )
        },
        0.031,
        0.11,
        side * 0.81,
      )
    tone(
      0.293,
      (t, u) => {
        const a = w * t + 0.28 * exp(-32 * t) + 0.19 * sin(30 * t + phase) * Math.min(1, t * 3)
        return (
          (sin(a + 0.24 * sin(a * 2.002) * exp(-3 * t)) +
            0.28 * sin(2 * a) +
            0.13 * sin(3 * a) +
            0.078 * sin(4 * a) * exp(-2 * t)) *
          (0.8 + 0.2 * exp(-6 * t))
        )
      },
      0.014,
      0.127,
    )
    tone(0.11, (t) => sin(w * t * 1.004 + phase) * exp(-1.8 * t), 0.032, 0.13, 0.55)
  }
}
