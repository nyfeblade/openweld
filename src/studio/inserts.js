// Definitions are shared by the browser controls, validation and MCP catalog.
// Each parameter is [minimum, maximum, default, step].
import { glitchControls, glitch } from './glitch.js'
import { effects, dynamics } from './dynamics.js'
export const inserts = {
  ...effects,
  glitch: glitchControls,
  chamber: {
    width: [1, 60, 9, 0.1],
    length: [1, 100, 14, 0.1],
    height: [1, 40, 5, 0.1],
    absorption: [0.01, 0.99, 0.42, 0.01],
    mix: [0, 1, 0.28, 0.01],
  },
  highpass: { hz: [20, 6000, 80, 1], q: [0.35, 4, 0.71, 0.01] },
  lowpass: { hz: [40, 21000, 4200, 1], q: [0.35, 4, 0.71, 0.01] },
  bell: { hz: [35, 19000, 1800, 1], q: [0.25, 12, 1, 0.01], db: [-18, 18, 3, 0.1] },
  drive: { db: [0, 30, 9, 0.1], mix: [0, 1, 0.45, 0.01] },
  chorus: { hz: [0.02, 8, 0.34, 0.01], depth: [0.1, 10, 4, 0.1], mix: [0, 1, 0.28, 0.01] },
  width: { width: [0, 2, 1.32, 0.01] },
  tremolo: { beats: [0.0625, 8, 0.5, 0.0625], depth: [0, 1, 0.55, 0.01], spread: [0, 1, 0.5, 0.01] },
}
export function validateRack(rack = []) {
  if (!Array.isArray(rack) || rack.length > 8) throw Error('Choose up to eight track inserts')
  for (const fx of rack) {
    if (typeof fx?.type !== 'string' || !Object.hasOwn(inserts, fx.type)) throw Error('Unknown insert')
    for (const [key, x] of Object.entries(fx)) {
      if (key === 'type' || (key === 'bypass' && typeof x === 'boolean')) continue
      if (fx.type === 'glitch' && (key === 'repeats' || key === 'reverse') && !Number.isInteger(x))
        throw Error('Integer required for glitch ' + key)
      const spec = inserts[fx.type]
      if (!Object.hasOwn(spec, key) || !Number.isFinite(x) || x < spec[key][0] || x > spec[key][1])
        throw Error('Invalid ' + fx.type + ' parameter ' + key)
    }
  }
}
// Stereo direct form II transposed, with a separate delay pair per channel.
function filter(a, rate, { type, hz, q, db }) {
  const u = (2 * Math.PI * hz) / rate,
    c = Math.cos(u),
    alpha = Math.sin(u) / (2 * q),
    A = 10 ** ((db ?? 0) / 40)
  const d = 1 + alpha / A,
    f1 = (-2 * c) / d,
    f2 = (1 - alpha / A) / d
  const sign = type === 'lowpass' ? 1 : -1
  const b0 = type === 'bell' ? (1 + alpha * A) / d : (1 - sign * c) / (2 * d)
  const b1 = type === 'bell' ? f1 : 2 * sign * b0,
    b2 = type === 'bell' ? (1 - alpha * A) / d : b0
  for (let ch = 0; ch < 2; ch++) {
    let z1 = 0,
      z2 = 0
    for (let i = ch; i < a.length; i += 2) {
      const x = a[i],
        y = x * b0 + z1
      z1 = x * b1 - f1 * y + z2
      z2 = x * b2 - f2 * y
      a[i] = y
    }
  }
}
export function runRack(audio, rack, rate, bpm) {
  for (const entry of rack || []) {
    if (entry.bypass) continue
    const fx = { ...entry }
    for (const [k, v] of Object.entries(inserts[entry.type])) fx[k] ??= v[2]
    if (Object.hasOwn(effects, fx.type)) dynamics(audio, fx, rate, bpm)
    else if (fx.type === 'glitch') glitch(audio, fx, rate, bpm)
    else if (fx.type === 'chamber') {
      // Sparse stereo convolution with direct and second-order wall returns.
      const input = audio.slice()
      for (let ch = 0; ch < 2; ch++) {
        const dims = [fx.width, fx.length, fx.height]
        for (let i = 0; i < 12; i++) {
          const d = dims[i % 3] * (i % 2 ? 0.64 : 1.36) + (i > 5 ? dims[(i + 1) % 3] : 0)
          const delay = 2 * Math.round(rate * (d / 343 + (i % 3 === 0 && i % 2 === ch ? 0.00048 : 0)))
          const gain = (fx.mix * (1 - fx.absorption) ** (1 + Math.floor(i / 6))) / (1 + d * 0.24)
          for (let j = delay + ch; j < audio.length; j += 2) audio[j] += input[j - delay] * gain
        }
      }
    } else if (fx.type === 'width') {
      for (let i = 0; i < audio.length; i += 2) {
        const mid = (audio[i] + audio[i + 1]) * 0.5,
          side = (audio[i] - audio[i + 1]) * 0.5 * fx.width
        audio[i] = mid + side
        audio[i + 1] = mid - side
      }
    } else if (fx.type === 'drive') {
      const g = 10 ** (fx.db / 20),
        out = fx.mix / Math.sqrt(g)
      for (let i = 0; i < audio.length; i++)
        audio[i] = audio[i] * (1 - fx.mix) + out * Math.tanh(audio[i] * g)
    } else if (fx.type === 'tremolo') {
      const delta = (Math.PI * bpm) / (60 * fx.beats * rate)
      for (let i = 0; i < audio.length; i += 2)
        for (let ch = 0; ch < 2; ch++)
          audio[i + ch] *= 1 - 0.5 * fx.depth * (1 - Math.cos(i * delta + ch * Math.PI * fx.spread))
    } else if (fx.type === 'chorus') {
      const n = Math.ceil(rate * 0.03),
        d = new Float32Array(n),
        delta = (2 * Math.PI * fx.hz) / rate
      for (let ch = 0; ch < 2; ch++) {
        d.fill(0)
        for (let i = 0, j = 0; i < audio.length; i += 2, j++) {
          const lag = rate * 0.001 * (14 + fx.depth * Math.sin(delta * j + ch * 1.91))
          const pos = (j + n - lag) % n,
            k = Math.floor(pos),
            u = pos - k
          d[j % n] = audio[i + ch]
          audio[i + ch] += fx.mix * ((1 - u) * d[k] + u * d[(k + 1) % n] - audio[i + ch])
        }
      }
    } else filter(audio, rate, fx)
  }
}
