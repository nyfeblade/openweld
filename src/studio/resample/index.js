import { assert, clamp, track, cue, compile, production, validateProduction } from '../plan.js'
import { fromPCM } from '../pcm.js'
import { rate } from '../synth.js'
import { mix } from '../audio.js'
import { cut, drummer, pitchBreak, stereo } from './breaks.js'
import { power } from './power.js'
import { printModel } from './bank.js'
import { names, rootFor } from './catalog.js'

// A printed track is a regular OpenWeld sampler with its own editable cues.
// It stays playable when the source take is subsequently muted or deleted.
export function resample(doc, recipe, replace = false) {
  const kind = recipe?.kind
  assert(kind === 'power' || Object.hasOwn(names, kind), 'Choose a sampler instrument')
  const p = structuredClone(doc.production ?? production(doc, { tracks: [] }))
  if (kind === 'power') {
    assert(
      replace === true || !p.tracks.some((t) => t.cues.length),
      'Use replace:true to replace existing audio',
    )
    delete p.mixScenes
    delete p.producerScore
    delete p.liveRoom
    return validateProduction(Object.assign(p, power()))
  }
  const { start = 0, root = rootFor(kind), source, offset = 0, sourceBpm = source ? p.bpm : 112 } = recipe
  for (const [key, min, max] of [
    ['start', 0, 180],
    ['offset', 0, 180],
    ['sourceBpm', 30, 240],
    ['motion', 0, 4],
    ['wet', 0, 1],
    ['drive', 0, 4],
    ['speed', 0.5, 2],
    ['seed', 0, 4294967295],
  ]) {
    const v = recipe[key]
    assert(
      v === undefined || (Number.isFinite(v) && v >= min && v <= max),
      key + ' must be ' + min + '–' + max,
    )
  }
  assert(Number.isInteger(root) && root >= 12 && root <= 108, 'Choose a root from 12–108')
  let audio, modulator
  if (source !== undefined) {
    assert(
      ['vox', 'break', 'scratch'].includes(kind) && p.tracks.some((t) => t.id === source),
      'Choose a source track for speech, slicing or scratch',
    )
    const i = 2 * Math.round(offset * rate)
    audio = mix(compile(doc), { stem: source }).audio.subarray(i, i + 2 * rate * (kind === 'vox' ? 8 : 16))
    assert(
      audio.length > 0 && audio.some((x) => Math.abs(x) > 0.00001),
      'Select an audible section of the source track',
    )
  } else if (kind === 'break' || kind === 'scratch') audio = drummer().subarray(Math.round(offset * rate) * 2)
  if (audio) assert(audio.length > 2, 'Offset outside the recording')
  const beat = 60 / p.bpm
  let zones, notes, duration
  if (kind === 'break') {
    const { slices = 16 } = recipe
    assert(Number.isInteger(slices) && slices >= 1 && slices <= 48, 'Use 1–48 slices')
    const order = recipe.order ?? Array.from({ length: slices }, (_, i) => i)
    assert(
      Array.isArray(order) && order.length > 0 && order.length <= 48 && order.every(Number.isInteger),
      'Use an order of 1–48 slice numbers',
    )
    const keys = [...new Set(order)]
    zones = cut(pitchBreak(audio, p.bpm / sourceBpm, recipe.drive ?? 0.75), (rate * beat) / 4, keys)
    notes = order.map((i) => 36 + keys.indexOf(i))
    duration = (beat / 4) * notes.length
  } else {
    if (kind === 'scratch') modulator = stereo(audio)
    if (kind === 'vox' && audio)
      modulator = Float32Array.from(
        { length: audio.length / 2 },
        (_, i) => (audio[i * 2] + audio[i * 2 + 1]) * 0.5,
      )
    zones = [printModel(kind, root, beat, { ...recipe, source: modulator })]
    notes = [root]
    duration = fromPCM(zones[0].pcm).length / rate
  }
  assert(start + duration <= 180, 'Move the playhead earlier to fit this sound within 180 seconds')
  const beats = kind === 'break' ? 0.25 : clamp(duration / beat, 0.125, 32)
  const take = cue('print', 'keys', start, duration, {
    beats,
    notes,
    locks: { gate: 1.03 },
    attack: 0.00036,
    fade: 0.006,
  })
  let i = 1
  while (p.tracks.some((t) => t.id === kind + i)) i++
  p.tracks.push(track(kind + i, names[kind], [take], { role: 'music', gain: -4, send: 0.08, zones }))
  p.seconds = Math.max(p.seconds, start + duration)
  return validateProduction(p)
}
