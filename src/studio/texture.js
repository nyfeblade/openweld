// Stereo takes collapse to one embedded mono layer. The same printed texture
// travels through propagation and game export. No file paths or network reads.
import { fromPCM, toPCM } from './pcm.js'
const rate = 48000,
  { min, max, round, cos, sin, PI, sqrt } = Math
export const controls = [
  ['blend', 'Recorded mix', 0, 1, 0.68],
  ['grain', 'Grain seconds', 0.06, 1.8, 0.43],
  ['scatter', 'Position scatter', 0, 1, 0.83],
  ['speed', 'Playback rate', 0.35, 2, 1],
  ['tracking', 'Follow activity', 0, 1, 0.22],
]
export function validateTexture(t) {
  if (
    !t ||
    typeof t.pcm !== 'string' ||
    t.pcm.length % 4 !== 0 ||
    t.pcm.length < 32000 ||
    t.pcm.length > 1536000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(t.pcm) ||
    (t.pcm.endsWith('==') && t.pcm.length === 32000) ||
    atob(t.pcm).length % 2
  )
    throw Error('Choose 0.25 to 12 seconds of 48 kHz mono PCM16 for a texture')
  if (t.source != null && (typeof t.source !== 'string' || t.source.length > 300))
    throw Error('Provide a short recording credit')
  for (const [key, , lo, hi] of controls)
    if (t[key] !== undefined && (!Number.isFinite(t[key]) || t[key] < lo || t[key] > hi))
      throw Error(key + ' must be between ' + lo + ' and ' + hi)
}
export function takeTexture(q, options = {}) {
  if (q?.kind !== 'sample') throw Error('Choose a recorded sample for texture')
  const l = fromPCM(q.pcm),
    r = q.pcmRight && fromPCM(q.pcmRight)
  const start = round((q.trim ?? 0) * rate)
  const data = l.slice(start, start + round(min(12, q.duration) * rate))
  if (r) for (let i = 0; i < data.length; i++) data[i] = (data[i] + r[start + i]) * 0.5
  const t = { pcm: toPCM(data), source: options.source }
  for (const [k] of controls) if (options[k] != null) t[k] = options[k]
  validateTexture(t)
  return t
}
// Before speeding up a recording, low-pass to the highest playback rate
// reached in this cue. Symmetric Blackman-windowed sinc, zero phase.
export function bandLimit(pcm, factor) {
  const cut = 0.443 / factor,
    half = 30
  const h = Float64Array.from({ length: 2 * half + 1 }, (_, i) => {
    const k = i - half
    return k === 0
      ? 2 * cut
      : (sin(2 * PI * k * cut) / (PI * k)) *
          (0.42 + 0.5 * cos((PI * k) / half) + 0.08 * cos((2 * PI * k) / half))
  })
  const sum = h.reduce((x, v) => x + v, 0)
  const out = new Float32Array(pcm.length)
  for (let i = 0; i < out.length; i++) {
    const start = max(0, i - half),
      end = min(pcm.length, i + half + 1)
    let y = 0
    for (let j = start; j < end; j++) y += h[j - i + half] * pcm[j]
    out[i] = y / sum
  }
  return out
}
// Three overlapping raised-cosine windows. Read contiguous parts of the
// recording until scatter shifts their starts. The windows never straddle
// the source seam. This avoids slowing transients to stretch a sound.
export function addTexture(out, t, p, random, line) {
  const { blend = 0.68, grain = 0.43, scatter = 0.83, speed = 1, tracking = 0.22 } = t
  if (!blend) return
  let pcm = fromPCM(t.pcm)
  const nominal = min(2.5, max(0.23, speed * p.pitch))
  const top = nominal * 2 ** (tracking * (Math.max(...p.activity) - 0.5))
  if (top > 1.04) pcm = bandLimit(pcm, top)
  const hop = max(64, Math.floor(min(grain * rate, (pcm.length - 3) / (nominal * 1.5)) / 3))
  const n = 3 * hop,
    wet = new Float32Array(out.length)
  const window = Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * cos((2 * PI * i) / n))
  let cursor = 0
  for (let at = -2 * hop; at < out.length; at += hop) {
    const activity = line(p.activity, max(0, min(1, (at + n * 0.5) / out.length)))
    const step = nominal * 2 ** (tracking * (activity - 0.5))
    const room = pcm.length - n * step - 2
    if (cursor > room) cursor = 0
    let x = cursor * (1 - scatter) + room * (0.5 + random()) * scatter
    for (let i = max(0, -at); i < min(n, out.length - at); i++) {
      const pos = x + i * step,
        k = Math.floor(pos)
      wet[at + i] += window[i] * (pcm[k] + (pos - k) * (pcm[k + 1] - pcm[k]))
    }
    cursor += hop * step
  }
  // Equal-power blend, matching levels against the dry model over this take.
  // Preserve its local amplitude contour on strikes and intermittent contacts.
  let dryEnergy = 0,
    wetEnergy = 0,
    env = 0
  for (let i = 0; i < out.length; i++) {
    dryEnergy += out[i] * out[i]
    wetEnergy += wet[i] * wet[i]
  }
  if (wetEnergy < 1e-10) throw Error('The recorded layer is silent. Choose a different take.')
  const scale = sin(0.5 * PI * blend) * sqrt(out.length / wetEnergy)
  const dry = cos(0.5 * PI * blend)
  const fast = ['strike', 'drop', 'touchdown', 'splash', 'walk', 'chatter', 'actuator'].includes(p.model)
  const smooth = fast ? 0.008 : 0.00022
  const mean = dryEnergy / out.length
  for (let i = 0; i < out.length; i++) {
    env += smooth * (out[i] * out[i] - env)
    const shape = fast ? env : env * 0.78 + mean * 0.22
    out[i] = out[i] * dry + wet[i] * scale * sqrt(shape)
  }
}
