// Additional inserts share the exact DSP path in the worker, CLI and browser.
export const effects = {
  compressor: {
    threshold: [-48, 0, -17, 0.5],
    ratio: [1, 20, 4, 0.1],
    attack: [0.2, 120, 12, 0.2],
    release: [10, 950, 120, 1],
    makeup: [0, 16, 2, 0.1],
    mix: [0, 1, 0.8, 0.01],
  },
  pingpong: {
    beats: [0.0625, 3, 0.75, 0.0625],
    feedback: [0, 0.88, 0.42, 0.01],
    cutoff: [350, 18000, 4200, 10],
    mix: [0, 1, 0.22, 0.01],
  },
  phaser: {
    hz: [0.04, 6, 0.28, 0.01],
    depth: [0, 1, 0.8, 0.01],
    feedback: [0, 0.87, 0.45, 0.01],
    mix: [0, 1, 0.45, 0.01],
  },
  transient: { attack: [-1, 1, 0.32, 0.01], sustain: [-1, 1, -0.12, 0.01] },
  crusher: { bits: [3, 16, 8, 1], hold: [1, 64, 6, 1], mix: [0, 1, 0.32, 0.01] },
}
export function dynamics(a, fx, rate, bpm) {
  const coeff = (ms) => 1 - Math.exp(-1000 / (rate * ms))
  if (fx.type === 'pingpong') {
    const d = new Float32Array(2 * Math.round((rate * fx.beats * 60) / bpm))
    let l = 0,
      r = 0
    const k = 1 - Math.exp((-Math.PI * 2 * fx.cutoff) / rate)
    for (let i = 0; i < a.length; i += 2) {
      const j = i % d.length
      l += (d[j] - l) * k
      r += (d[j + 1] - r) * k
      d[j] = a[i] + r * fx.feedback
      d[j + 1] = a[i + 1] * 0.31 + l * fx.feedback
      a[i] += (l - a[i]) * fx.mix
      a[i + 1] += (r - a[i + 1]) * fx.mix
    }
  } else if (fx.type === 'compressor') {
    const attack = coeff(fx.attack),
      release = coeff(fx.release),
      makeup = 10 ** (fx.makeup / 20),
      limit = 10 ** (fx.threshold / 20)
    let env = 0
    for (let i = 0; i < a.length; i += 2) {
      const v = Math.max(Math.abs(a[i]), Math.abs(a[i + 1]))
      env += (v - env) * (v > env ? attack : release)
      const g = 1 + fx.mix * (makeup * (env > limit ? (limit / env) ** (1 - 1 / fx.ratio) : 1) - 1)
      a[i] *= g
      a[i + 1] *= g
    }
  } else if (fx.type === 'transient') {
    const attack = coeff(1.2),
      release = coeff(24),
      average = coeff(44)
    let fast = 0,
      slow = 0
    for (let i = 0; i < a.length; i += 2) {
      const v = Math.abs(a[i]) + Math.abs(a[i + 1])
      fast += (v - fast) * (v > fast ? attack : release)
      slow += (v - slow) * average
      const weight = Math.max(0, (fast - slow) / (fast + 0.002))
      const g = 2 ** (1.75 * (fx.attack * weight + fx.sustain * (1 - weight)))
      a[i] *= g
      a[i + 1] *= g
    }
  } else if (fx.type === 'crusher') {
    const steps = 2 ** (Math.round(fx.bits) - 1)
    let l = 0,
      r = 0
    for (let i = 0; i < a.length; i += 2) {
      if (i % (2 * Math.round(fx.hold)) === 0) {
        l = Math.round(a[i] * steps) / steps
        r = Math.round(a[i + 1] * steps) / steps
      }
      a[i] += fx.mix * (l - a[i])
      a[i + 1] += fx.mix * (r - a[i + 1])
    }
  } else if (fx.type === 'phaser') {
    for (let ch = 0; ch < 2; ch++) {
      const state = new Float64Array(6)
      let fb = 0
      for (let i = ch; i < a.length; i += 2) {
        const t = ((i - ch) * Math.PI * fx.hz) / rate + ch * 1.33
        const tan = Math.tan((Math.PI * 780 * 2 ** (fx.depth * 2.1 * Math.sin(t))) / rate),
          k = (1 - tan) / (1 + tan)
        let u = a[i] + fb * fx.feedback
        for (let j = 0; j < state.length; j++) {
          const y = state[j] - k * u
          state[j] = u + k * y
          u = y
        }
        fb = u
        a[i] += fx.mix * (u - a[i])
      }
    }
  }
}
// A single stereo-linked reduction envelope is applied to the master AND
// every printed stem, preserving summation, balance and sample alignment.
export function glue(audio, layers, amount, rate) {
  if (!amount) return 0
  const fast = 1 - Math.exp(-1 / (0.016 * rate)),
    slow = 1 - Math.exp(-1 / (0.163 * rate))
  let env = 0,
    peak = 0
  for (let i = 0; i < audio.length; i += 2) {
    const x = Math.max(Math.abs(audio[i]), Math.abs(audio[i + 1]))
    env += (x - env) * (x > env ? fast : slow)
    const db = amount * 0.62 * Math.max(0, 20 * Math.log10(env + 0.000001) + 18)
    peak = Math.max(peak, db)
    const v = 10 ** ((amount * 2 - db) / 20)
    audio[i] *= v
    audio[i + 1] *= v
    for (const layer of layers) {
      layer.audio[i] *= v
      layer.audio[i + 1] *= v
    }
  }
  return Math.round(peak * 100) / 100
}
export function ride(audio, points, rate) {
  if (!points?.length) return audio
  const out = audio.slice()
  let k = 0
  for (let i = 0; i < audio.length; i += 2) {
    const t = i / (rate * 2)
    while (k + 1 < points.length && points[k + 1][0] <= t) k++
    const [s, a] = points[k],
      b = points[k + 1]
    const gain = b ? a + (b[1] - a) * Math.max(0, (t - s) / (b[0] - s)) : a
    out[i] *= gain
    out[i + 1] *= gain
  }
  return out
}
