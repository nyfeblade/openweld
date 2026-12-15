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
export function perform(kind, key, at, dur, w, tune, vel, voice, rand) {
  const phase = rand() * tau,
    strike = Math.min(1, vel),
    tone = (level, osc, a, b, pan = 0) => voice(at, dur, level, pan, osc, a, Math.min(dur * 0.45, b))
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
