// Synthesis works on one or two non-interleaved floating point channels.
// Quantize once when printing to the sampler, with the same gain on both sides.
import { rate, random } from '../synth.js'
import { assert, clamp } from '../plan.js'
import { toPCM } from '../pcm.js'
export const tau = 2 * Math.PI,
  hz = (n) => 440 * 2 ** ((n - 69) / 12),
  sin = (p) => Math.sin(tau * p),
  saw = (p) => 2 * (p - Math.floor(p)) - 1
export const signal = (seconds, fn) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => fn(i / rate, i))
export function noise(seed) {
  const r = random(seed)
  return () => 2 * (r() + r() + r())
}
export function env(t, ...points) {
  for (let k = 2; k < points.length; k += 2)
    if (t < points[k])
      return (
        points[k - 1] +
        (points[k + 1] - points[k - 1]) * clamp((t - points[k - 2]) / (points[k] - points[k - 2]))
      )
  return points.at(-1)
}
export function zone(root, channels, normalize = true) {
  assert(channels.length === 1 || channels.length === 2, 'Choose mono or stereo')
  let peak = 0
  for (const ch of channels) {
    assert(ch.length > 0 && ch.length === channels[0].length, 'Empty or mismatched sampler data')
    for (const x of ch) peak = Math.max(peak, Math.abs(x))
  }
  assert(isFinite(peak), 'Check sound parameters')
  const encode = (ch) =>
    toPCM(
      ch.map(
        (v, i) =>
          v *
          (normalize ? 0.97 / Math.max(0.00001, peak) : 1) *
          Math.min(1, i / 10, (ch.length - i) / Math.min(460, ch.length / 10)),
      ),
    )
  return {
    root,
    strength: 0.8,
    pcm: encode(channels[0]),
    ...(channels.length === 2 ? { pcmRight: encode(channels[1]) } : {}),
  }
}
export function rms(x) {
  let sum = 0
  for (const v of x) sum += v * v
  return Math.sqrt(sum / x.length)
}
// Constant-Q biquad, transposed direct form II.
export function filter(x, frequency, kind = 'low', q = Math.SQRT1_2) {
  const w = (tau * clamp(frequency, 18, rate * 0.47)) / rate,
    c = Math.cos(w),
    a = Math.sin(w) / (2 * q)
  const g = 1 / (1 + a),
    b0 = (kind === 'band' ? a : kind === 'high' ? (1 + c) * 0.5 : (1 - c) * 0.5) * g,
    b1 = kind === 'band' ? 0 : kind === 'high' ? -2 * b0 : 2 * b0,
    b2 = kind === 'band' ? -b0 : b0,
    a1 = -2 * c * g,
    a2 = (1 - a) * g
  const y = new Float32Array(x.length)
  let s1 = 0,
    s2 = 0
  for (let i = 0; i < x.length; i++) {
    const n = b0 * x[i] + s1
    s1 = b1 * x[i] + s2 - a1 * n
    s2 = b2 * x[i] - a2 * n
    y[i] = n
  }
  return y
}
export const high = (x, f) => filter(x, f, 'high'),
  band = (x, l, h) => filter(high(x, l), h)
// Short, seeded multi-tap reflection for baked chord and transition tails.
export function diffuse(x, seconds, amount, seed) {
  const r = random(seed),
    y = new Float32Array(x.length)
  for (let i = 0; i < 49; i++) {
    const dt = 0.012 + (seconds * (i + r() + 0.5)) / 49,
      n = Math.round(dt * rate),
      g = r() * Math.exp((-4 * dt) / seconds)
    for (let j = n; j < x.length; j++) y[j] += g * x[j - n]
  }
  const out = band(y, 240, 6000),
    g = (amount * rms(x)) / Math.max(0.000001, rms(out))
  for (let j = 0; j < x.length; j++) out[j] = x[j] + out[j] * g
  return out
}
// Smooth mean square window with truncated edges.
export function envelope(x, radius) {
  const y = new Float32Array(x.length)
  let l = 0,
    r = 0,
    sum = 0
  for (let i = 0; i < x.length; i++) {
    while (r < Math.min(i + radius + 1, x.length)) {
      sum += x[r] ** 2
      r++
    }
    while (l < i - radius) {
      sum -= x[l] ** 2
      l++
    }
    y[i] = Math.sqrt(Math.max(0, sum) / (r - l))
  }
  return y
}
// Crossfade neighboring bands in log frequency. No coefficient jumps.
export function morph(x, centers, width) {
  const y = new Float32Array(x.length),
    n = 21
  const index = centers.map((f) => clamp(Math.log(f / 100) / Math.log(76)) * n)
  for (let b = 0; b <= n; b++) {
    const fc = 100 * 76 ** (b / n),
      z = filter(x, fc, 'band', 0.5 / width)
    for (let i = 0; i < x.length; i++) y[i] += z[i] * Math.max(0, 1 - Math.abs(b - index[i]))
  }
  return y
}
