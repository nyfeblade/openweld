// Expressive single-note voices. The score provides real gates and velocities.
// Keep percussion on standard MIDI note numbers so an external kit can play it.
const { sin, exp, PI } = Math,
  tau = 2 * PI
export function perform(kind, key, at, dur, w, tune, vel, voice, rand) {
  const phase = rand() * tau,
    strike = Math.min(1, vel),
    tone = (level, osc, a, b, pan = 0) => voice(at, dur, level, pan, osc, a, Math.min(dur * 0.45, b))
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
