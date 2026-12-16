import { rate } from '../synth.js'
import { clamp } from '../plan.js'
import { signal, noise, env, sin, saw, morph, high, filter, hz, diffuse, band } from './dsp.js'
const { exp, tanh } = Math
const pair = (f) => [-1, 1].map(f)
export const harmony = [
  [53, 0, 7, 12, 15, 22],
  [49, 0, 7, 12, 16, 23],
  [51, 0, 7, 14, 16, 24],
  [48, 0, 7, 15, 19, 22],
  [48, 0, 7, 16, 22, 25],
  [46, 0, 7, 15, 22, 26],
]
export function drums(kind, v = 0, seed = 987) {
  const rnd = noise(seed + v)
  let q = 0
  if (kind === 'kick') {
    const z = band(signal(0.31, rnd), 1300, 8900)
    return [
      high(
        z.map((a, i) => {
          const t = i / rate
          q += (47.8 + 96 * exp(-t / 0.023) + 435 * exp(-t / 0.0031)) / rate
          return tanh(
            1.82 *
              ((sin(q) + 0.098 * sin(2 * q + 0.19)) * exp(-t * 8.8) +
                0.32 * a * exp(-t * 290) +
                0.15 * sin(11.1 * (1 - exp(-t / 0.003))) * exp(-t * 340)),
          )
        }),
        27,
      ),
    ]
  }
  if (kind === 'snare') {
    const tail = band(signal(0.335, rnd), 950, 11300),
      snap = band(signal(0.335, rnd), 1600, 3400)
    const hiss = tail.map((a, i) => (a * 0.47 + snap[i] * 1.03) * exp((-i / rate) * (19 + 4 * v)))
    const wire = diffuse(hiss, 0.22, 0.15, seed)
    return [
      high(
        wire.map((a, i) => {
          const t = i / rate
          q += ([184, 211, 240][v] + 105 * exp(-t / 0.012) + 905 * exp(-t / 0.0017)) / rate
          const body = (0.95 * sin(q) + 0.26 * sin(q * 1.62)) * exp(-27 * t)
          for (const d of [0.002, 0.009, 0.014, 0.021]) a += tail[i] * 0.33 * exp(-Math.abs(t - d) * 490)
          return tanh(2.45 * (body + a))
        }),
        113,
      ),
    ]
  }
  const decay = [62, 21, 11, 7, 3][v],
    l = Math.min(2, 7 / decay)
  const ring = band(signal(l, rnd), 8100, 10200)
  return [
    high(
      high(signal(l, rnd), 7150).map((a, i) => {
        let z = 0.58 * a + ring[i] * 0.5
        for (const f of [687, 911, 1277, 1521, 2251, 3346])
          z += Math.sign(sin((f * i) / rate + 0.09 * sin((71 * i) / rate))) * 0.068
        return tanh(1.6 * z * exp((-decay * i) / rate))
      }),
      5100,
    ),
  ]
}
export function bass(beat, v, root = 29, motion = 1, drive = 1) {
  let q = 0
  const f = hz(root)
  if (v < 0)
    return [
      signal(beat * 4.5, (t) => {
        q += (f * (1 + 0.061 * exp(-t / 0.012))) / rate
        return (
          tanh(1.23 * drive * (sin(q) + 0.23 * sin(2 * q + 0.01) + 0.052 * sin(3 * q - 0.16))) *
          env(t, 0, 0, 0.009, 1, 0.12, 0.98, 0.6, 0.89)
        )
      }),
    ]
  const l = beat * [3.35, 2.2, 1.7, 2.55, 3.2, 2.15, 1.7, 3.6][v]
  const phase = signal(l, (t) => (q += (f * (1 + 0.12 * exp(-t / 0.012) + 0.003 * sin(4.5 * t))) / rate))
  const a = signal(l, (t) => {
    const u = (t / beat) * motion
    return [
      0.58 + 0.38 * sin(u * 0.48 + 0.03),
      exp(-u * 2.7),
      0.45 + 0.45 * sin(u * 1.05 + 0.28),
      0.55 - 0.44 * sin(u * 0.7 + 0.21),
      0.5 + 0.41 * sin(u * 1.93 - 0.06),
      Math.min(1, u * 0.75),
      0.85 * exp(-u * 1.4),
      0.54 - 0.38 * sin(0.39 * u),
    ][v]
  })
  const mellow = [0, 5, 7].includes(v)
  const fm = phase.map((p, i) =>
    sin(2 * p + 0.36 * (1 + a[i] * (mellow ? 1.2 : 3.15)) * sin(p * [1, 3, 3, 5, 2, 1, 7, 1][v])),
  )
  return pair((s) => {
    const main = filter(
      phase.map((p, i) => {
        const t = i / rate
        return tanh(
          1.75 *
            drive *
            (0.47 * saw(p * 2 + t * s * 1.81) +
              0.66 * saw(p * 1.988 - t * s * 0.724) +
              0.53 * saw(p * 3.99 + t * 2.53 * s) +
              0.46 * saw(p * 2.005) +
              0.49 * sin(p * 2 + 0.032 * sin(t * 1.2)) +
              (mellow ? 0.43 : 0.91) * fm[i]),
        )
      }),
      5600,
    )
    const vp = morph(
        main,
        a.map((v) => 151 * 13 ** v),
        0.3,
      ),
      upper = morph(
        main,
        a.map((v) => 2775 - 1750 * v),
        0.18,
      )
    const tone = high(main, 125).map((a, i) => tanh(1.29 * (0.42 * a + vp[i] * 2.2 + upper[i] * 1.05)))
    const top = filter(tone, 5400),
      mix = filter(tone, 420).map((x, i) => 0.45 * x + 0.57 * top[i] * (0.56 + 0.43 * a[i]) + 0.22 * fm[i])
    return high(high(mix, 105), 105).map((x, i) => x * env(i / rate, 0, 0, 0.009, 1, 0.092, 0.89, 0.55, 0.83))
  })
}
export function chord([root, ...intervals], beat, pad, seed = 860, drive = 1) {
  const l = pad ? beat * 6 : 0.87
  return pair((s) => {
    const x = new Float32Array(Math.round(l * rate))
    for (const [j, k] of intervals.entries()) {
      let q = 0
      const f = hz(root + k)
      for (let i = 0; i < x.length; i++) {
        const t = i / rate
        q += (f * (1 + 0.00081 * sin(5.4 * t + j) + 0.0012 * s + (!pad ? 0.057 * exp(-t / 0.016) : 0))) / rate
        if (!pad)
          x[i] +=
            0.55 * saw(q * 1.0053 + 0.27 * j) +
            0.54 * saw(q * 0.9955 + s * t * 1.6) +
            0.41 * Math.sign(sin(q + 0.07 * sin(1.25 * t))) +
            0.4 * sin(q * 2 + 0.25 * exp(-8 * t) * sin(3.01 * q))
        else {
          for (let v = 0; v < 4; v++)
            x[i] +=
              0.4 * saw(q * (1 + 0.0023 * (v - 2)) + 0.1 * s * v + 0.17 * j + 0.016 * sin(1.95 * t + v * 0.2))
          x[i] += sin(q * 2 + 0.2 * exp(-t * 5) * sin(2 * q)) * exp(-t * 2)
        }
      }
    }
    if (pad)
      return diffuse(
        band(x, 168, 1790).map((v, i) => v * env(i / rate, 0, 0, 0.124, 0.85, 0.85, 1, l * 0.82, 0.75, l, 0)),
        1,
        0.38,
        seed + s,
      )
    const z = x.map((v) => tanh(v * 0.76 * drive)),
      a = band(z, 1000, 6700)
    return diffuse(
      high(
        filter(z, 900).map(
          (v, i) =>
            (v + 0.79 * a[i] * exp((-9 * i) / rate)) * exp((-5 * i) / rate) * (1 - exp((-680 * i) / rate)),
        ),
        185,
      ),
      0.48,
      0.21,
      seed + s,
    )
  })
}
export function lead(v, root = 72, drive = 1, seed = 307) {
  return pair((s) => {
    let q = 0
    const z = signal(1.23, (t) => {
      const bend = [
        env(t, 0, 6, 0.033, -0.4, 0.078, 0, 0.35, 0, 1.2, -0.23),
        env(t, 0, -6, 0.057, 1, 0.118, 0, 0.37, 0, 0.68, -7),
        env(t, 0, 0, 0.11, 0, 0.27, -2, 0.62, -17),
        0,
      ][v]
      q += (hz(root) * 2 ** ((bend + 0.14 * sin(6.21 * t) * Math.min(1, t * 4)) / 12)) / rate
      let a =
        1.37 * Math.sign(sin(q * 0.5 + 0.092 * sin(t * 3))) +
        1.34 * sin(q + 0.135 * sin(2 * q + 0.1 * sin(0.79 * t)))
      for (const y of [-2.2, -1, 0, 1.1, 2.5])
        a += saw(q * (1 + y * 0.0034) + 0.032 * y + 0.13 * s + 0.015 * sin(2.8 * t + y))
      return tanh(0.47 * a * drive)
    })
    const b = band(z, 980, 4300)
    return diffuse(
      high(
        filter(z, 2370).map((a, i) => 0.82 * a + 0.52 * b[i] * exp((-i * 6) / rate)),
        320,
      ).map((a, i) => a * env(i / rate, 0, 0, 0.006, 1, 0.043, 0.93, 0.17, 0.73, 0.94, 0.66, 1.22, 0.21)),
      0.35,
      0.123,
      seed + s,
    )
  })
}
export function effect(kind, beat, seed = 105) {
  const rnd = noise(seed)
  if (kind === 'ghost') return chord(harmony[0], beat, false, seed).map((x) => x.reverse())
  if (kind === 'hit') {
    let q = 0
    const x = filter(signal(1.8, rnd), 3200).map((v, i) => {
      const t = i / rate
      q += (37 + 1120 * exp(-40 * t) + 55 * exp(-6 * t)) / rate
      return v * exp(-14 * t) + 0.57 * sin(q) * exp(-t * 3)
    })
    return pair((s) => diffuse(x, 1.48, 0.65, seed + s))
  }
  if (kind === 'zap') {
    let q = 0
    return [
      signal(0.74, (t) => {
        q += (1630 * exp(-8.7 * t) + 110) / rate
        return tanh(1.27 * sin(q + 0.16 * sin(q * 1.82))) * exp(-7.8 * t)
      }),
    ]
  }
  const up = kind === 'up',
    l = beat * (up ? 8 : 6)
  return pair((s) => {
    const z = signal(l, rnd),
      u = signal(l, (t) => (up ? t / l : 1 - t / l)),
      h = band(z, 600, 13500)
    let q = 0
    return high(
      morph(
        z,
        u.map((v) => 183 * 54 ** v),
        0.22,
      ).map((a, i) => {
        const t = u[i]
        q += (144 * 2 ** (3 * t)) / rate
        return (
          (a + 0.33 * h[i]) * (0.1 + 0.9 * t ** 1.9) +
          (up ? 0.06 * (saw(q + (s * 2 * i) / rate) + sin(2 * q)) * t ** 1.4 : 0)
        )
      }),
      229,
    )
  })
}
