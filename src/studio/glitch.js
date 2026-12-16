// BPM-locked stereo slice sampler. All public times except fade are
// quarter notes. The end of a region is exclusive.
export const glitchControls = {
  startBeat: [0, 720, 0, 0.0625],
  durationBeats: [0, 720, 0, 0.0625],
  beats: [0.0625, 4, 0.125, 0.0625],
  repeats: [1, 32, 4, 1],
  reverse: [0, 2, 0, 1],
  pitch: [-24, 24, 0, 0.1],
  step: [-12, 12, 0, 0.1],
  ramp: [-12, 12, 0, 0.1],
  decay: [0, 1, 0, 0.01],
  fade: [0.2, 20, 3, 0.1],
  mix: [0, 1, 1, 0.01],
}

// A phase-indexed windowed sinc, with progressively narrower passbands
// as playback speeds up. Both channels always use the same phase and taps.
const phases = 256,
  taps = 24
const kernels = new Map()
function kernel(index) {
  if (kernels.has(index)) return kernels.get(index)
  const cutoff = index === 0 ? 1 : 0.94 / (1 + index / 8)
  const data = new Float32Array(taps * phases)
  for (let i = 0; i < phases; i++) {
    let sum = 0
    for (let k = 0; k < taps; k++) {
      const x = k - (taps / 2 - 1) - i / phases
      const a = Math.PI * x
      const w = 0.42 + 0.5 * Math.cos(a / 12) + 0.08 * Math.cos(a / 6)
      const z = w * (x === 0 ? cutoff : Math.sin(cutoff * a) / a)
      data[i * taps + k] = z
      sum += z
    }
    for (let k = 0; k < taps; k++) data[i * taps + k] /= sum
  }
  kernels.set(index, data)
  return data
}
// Join the two sides of a seam with complementary cosine weights.
// Reflect the short overlap at its center to avoid reading outside the
// chosen region or moving any later beat.
function splice(wet, at, width) {
  for (let j = 0; j < width; j++) {
    const blend = 0.5 + 0.5 * Math.cos((Math.PI * j) / width)
    for (let c = 0; c < 2; c++) {
      const i = 2 * (at - 1 - j) + c,
        k = 2 * (at + j) + c
      const delta = (wet[k] - wet[i]) * 0.5 * blend
      wet[i] += delta
      wet[k] -= delta
    }
  }
}
export function glitch(audio, fx, rate, bpm) {
  if (!fx.mix || !audio.length) return
  if (!(bpm > 0 && Number.isFinite(bpm) && rate > 0 && Number.isFinite(rate)))
    throw Error('Glitch needs a rate and tempo')
  if (fx.repeats === 1 && !fx.reverse && !fx.ramp && !fx.pitch) return
  const beat = (rate * 60) / bpm
  const edge = (i) => Math.round((fx.startBeat + i * fx.beats) * beat)
  const first = edge(0)
  const last = Math.min(
    audio.length >> 1,
    fx.durationBeats ? Math.round((fx.startBeat + fx.durationBeats) * beat) : Infinity,
  )
  if (last <= first || beat * fx.beats < 1) return
  const frames = last - first
  const wet = new Float32Array(2 * frames)
  const fade = Math.min(
    Math.floor(frames / 2),
    Math.floor((beat * fx.beats) / 10),
    Math.max(1, Math.round((rate * fx.fade) / 1000)),
  )
  const ratio = (semi) => 2 ** (Math.max(-24, Math.min(24, semi)) / 12)
  for (let i = 0; edge(i) < last; i++) {
    const n = i % fx.repeats
    const source = edge(i - n)
    const size = Math.min(edge(i - n + 1), last) - source
    const start = edge(i) - first
    const count = Math.min(edge(i + 1), last) - first - start
    const reverse = fx.reverse === 1 || (fx.reverse === 2 && n % 2)
    const level = n === 0 ? 1 : (1 - fx.decay) ** n
    const pitch = fx.pitch + n * fx.step
    const speed = ratio(pitch)
    const unity = speed === 1 && !fx.ramp
    let position = 0,
      previous = -1,
      filter
    for (let j = 0; j < count; j++) {
      const frame = start + j
      const rateNow = fx.ramp ? ratio(pitch + (fx.ramp * j) / Math.max(1, count - 1)) : speed
      if (position >= size) {
        position %= size
        // Prepare the seam after the new samples have been written.
        previous = j
      }
      const point = reverse ? size - 1 - position : position
      const center = Math.floor(point)
      const dst = 2 * frame
      if (unity) {
        const p = 2 * (source + center)
        wet[dst] = audio[p] * level
        wet[dst + 1] = audio[p + 1] * level
      } else {
        const band = Math.max(0, Math.ceil((rateNow - 1) * 8))
        if (filter?.band !== band) filter = { band, weights: kernel(band) }
        const base = Math.floor((point - center) * phases) * taps
        let l = 0,
          r = 0
        for (let k = 0; k < taps; k++) {
          const local = Math.min(size - 1, Math.max(0, center + k - taps / 2 + 1))
          const p = 2 * (source + local)
          const w = filter.weights[base + k]
          l += w * audio[p]
          r += w * audio[p + 1]
        }
        wet[dst] = l * level
        wet[dst + 1] = r * level
      }
      if (previous >= 0 && (j - previous + 1 >= fade || j === count - 1)) {
        splice(wet, start + previous, Math.min(fade, previous, j - previous + 1))
        previous = -1
      }
      position += rateNow
    }
    if (i) splice(wet, start, Math.min(fade, start, count))
  }
  for (let j = 0; j < frames; j++) {
    const d = Math.min(j, frames - 1 - j)
    const w = fx.mix * (d < fade ? 0.5 - 0.5 * Math.cos((Math.PI * d) / fade) : 1)
    for (let c = 0; c < 2; c++) {
      const target = 2 * (first + j) + c
      audio[target] += w * (wet[2 * j + c] - audio[target])
    }
  }
}
