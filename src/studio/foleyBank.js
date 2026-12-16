// Game engines spatialize mono emitters themselves. Print the raw source
// before listener motion, track effects and master dynamics, retaining the
// exact voice seed used by the session. Normalize to a common sample peak.
import { foleySource } from './foley.js'
import { rate, random, hash } from './synth.js'
export function printEmitter(q, key, seed) {
  const loop = q.gameLoop === true,
    n = Math.round(q.duration * rate)
  const fade = Math.min(Math.floor(n / 4), Math.round(0.29 * rate))
  const src = foleySource(q, (n + (loop ? fade : 0)) / rate, random(hash(key, seed)))
  let peak = 0,
    squares = 0
  for (let i = 0; i < n; i++) {
    if (loop && i < fade) {
      const phase = (Math.PI * 0.5 * i) / fade
      src[i] = Math.cos(phase) * src[n + i] + Math.sin(phase) * src[i]
    }
    if (!loop) src[i] *= Math.min(1, i / 12, (n - i - 1) / Math.min(fade, 1152))
    peak = Math.max(peak, Math.abs(src[i]))
  }
  if (!(peak > 1e-6)) throw Error('Silent emitter ' + key + '. Raise activity or check cue duration.')
  const trim = 10 ** (-2 / 20) / peak
  for (let i = 0; i < n; i++) {
    src[i] *= trim
    squares += src[i] ** 2
  }
  // Preserve the crossfaded waveform while choosing a boundary with a
  // small adjacent-sample step, including for very bright noise loops.
  let samples = src.subarray(0, n)
  if (loop && Math.abs(src[n - 1] - src[0]) > 0.1) {
    let start = 1
    for (let i = 2; i < Math.min(256, n - 1); i++)
      if (Math.abs(src[i] - src[i - 1]) < Math.abs(src[start] - src[start - 1])) start = i
    samples = new Float32Array(n)
    samples.set(src.subarray(start, n))
    samples.set(src.subarray(0, start), n - start)
  }
  return { samples, frames: n, loop, rmsDB: +(10 * Math.log10(squares / n)).toFixed(2) }
}
export function printBank(plan, wav, variant = 0) {
  const files = {},
    events = []
  let frames = 0
  for (const t of plan.tracks) {
    if (t.mute) continue
    for (const q of t.cues) {
      if (q.mute || q.kind !== 'foley') continue
      frames += Math.round(q.duration * rate)
      if (frames > rate * 180 || events.length >= 256)
        throw Error('Export up to 256 emitters and 180 seconds at a time')
      const key = t.id + '/' + q.id
      const { samples, ...info } = printEmitter(q, key, (plan.seed ?? 1) + variant * 983)
      const file = 'voice-' + String(events.length + 1).padStart(3, '0') + '-' + t.id.slice(0, 30) + '.wav'
      files[file] = wav(samples, { mono: true, pcm16: true })
      events.push({
        key,
        file,
        foley: q.foley ?? 'strike',
        velocity: q.velocity ?? 0.8,
        ...(q.texture?.source ? { source: q.texture.source } : {}),
        ...info,
      })
    }
  }
  if (!events.length) throw Error('Add an unmuted Foley cue to the session first')
  files['Bank.json'] = new TextEncoder().encode(
    JSON.stringify({ rate, channels: 1, format: 'pcm16', peakDB: -2, events }, null, 2),
  )
  return files
}
