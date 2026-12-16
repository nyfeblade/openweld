import { fromPCM, rate } from './synth.js'
// Analyze an isolated impact. The project stores only frequencies, decay
// constants and relative coupling. A fresh exciter drives them on playback.
const size = 8192
const { PI, log, exp, max, min, sin, cos, hypot } = Math
function spectrum(a, start, length) {
  const re = new Float64Array(size),
    im = new Float64Array(size)
  for (let i = 0; i < length; i++) re[i] = a[start + i] * sin((PI * i) / length) ** 2
  for (let i = 1, j = 0; i < size; i++) {
    let b = size >> 1
    while (j & b) {
      j ^= b
      b >>= 1
    }
    j ^= b
    if (i < j) {
      const t = re[i]
      re[i] = re[j]
      re[j] = t
    }
  }
  for (let width = 2; width <= size; width *= 2) {
    const half = width >> 1
    for (let k = 0; k < half; k++) {
      const c = cos((2 * PI * k) / width),
        s = -sin((2 * PI * k) / width)
      for (let i = k; i < size; i += width) {
        const j = i + half
        const x = re[j] * c - im[j] * s,
          y = re[j] * s + im[j] * c
        re[j] = re[i] - x
        im[j] = im[i] - y
        re[i] += x
        im[i] += y
      }
    }
  }
  return re.slice(0, size / 2).map((v, i) => hypot(v, im[i]) + 1e-12)
}
export function measureModes(a) {
  let peak = 0,
    start = 0
  for (const v of a) peak = max(peak, Math.abs(v))
  if (peak < 0.0005) throw Error('Record a louder, isolated tap')
  while (Math.abs(a[start]) < 0.18 * peak) start++
  if (a.length - start < 2304) throw Error('Leave at least 50 ms of ringing after the strike')
  const window = min(4096, Math.floor((a.length - start) * 0.6))
  const bins = spectrum(a, start, window),
    candidates = []
  const floor = Math.max(...bins) * 0.04
  for (let i = 10; i < 2304; i++) {
    if (bins[i] < floor || bins[i] < bins[i - 1] || bins[i] <= bins[i + 1]) continue
    const l = log(bins[i - 1]),
      m = log(bins[i]),
      r = log(bins[i + 1])
    const dx = (0.5 * (l - r)) / (l - 2 * m + r)
    const f = ((i + dx) * rate) / size
    candidates.push({ f, gain: exp(m - 0.25 * (l - r) * dx) })
  }
  const selected = []
  for (const mode of candidates.sort((a, b) => b.gain - a.gain)) {
    if (selected.every((x) => Math.abs(mode.f - x.f) > max(0.009 * mode.f, (1.85 * rate) / window)))
      selected.push(mode)
    if (selected.length === 16) break
  }
  if (!selected.length) throw Error('No ringing modes found. Record a brighter strike.')
  // Fit log amplitude frames until the mode falls into the noise floor.
  // A late reflection may grow briefly. Stop before a second attack.
  const frames = []
  const step = 720
  for (let i = start; i < min(a.length - 1536, start + rate * 1.25); i += step)
    frames.push(spectrum(a, i, 1536))
  const reference = selected[0].gain
  return selected.map(({ f, gain }) => {
    const idx = Math.round((f * size) / rate)
    const data = frames.map((frame) => log(frame[idx]))
    let count = 0,
      x = 0,
      y = 0,
      xy = 0,
      xx = 0
    for (const [i, value] of data.entries()) {
      if (i > 1 && (value < data[0] - 4.9 || value > data[i - 1] + 0.66)) break
      const t = (i * step) / rate
      x += t
      y += value
      xy += t * value
      xx += t * t
      count++
    }
    const slope = count < 2 ? -20 : (count * xy - x * y) / (count * xx - x * x)
    const decay = max(0.008, min(1.8, -1 / min(-0.55, slope)))
    return [+f.toFixed(2), +decay.toFixed(4), +(gain / reference).toFixed(4)]
  })
}
export function captureModes(q) {
  if (q?.kind !== 'sample') throw Error('Choose an imported or recorded sample cue')
  const start = Math.round((q.trim ?? 0) * rate)
  const end = start + Math.floor(min(3, q.duration) * rate)
  const a = fromPCM(q.pcm).subarray(start, end)
  if (q.pcmRight) {
    const b = fromPCM(q.pcmRight).subarray(start, end)
    for (let i = 0; i < a.length; i++) a[i] = 0.5 * (a[i] + b[i])
  }
  return measureModes(a)
}
