import { inserts } from './inserts.js'
import { assert, track, cue, production, validateProduction, clamp, round, melodic } from './plan.js'
import { designs, sources, curves } from './patch.js'
import { compose, styles, formNames } from './score.js'

export function soundCatalog() {
  return {
    styles,
    formNames,
    inserts,
    insertGuide:
      'Ordered inserts use type plus parameters. Values in catalog are [min,max,default,step]. Up to eight per track, bypass:true to disable.',
    designs,
    sources,
    curves,
    melodic,
    score:
      'Supply a style or write parts directly. Each section is four bars. Motif triples are [beat, MIDI note, gate in beats]. Each part has id, instrument, notes as [beat, MIDI note, gate in beats, velocity, pan].',
    design:
      'Each effect has preset or layers, time, duration and optional id, pitch, velocity, pan, node, trigger, frame, send, echo. Curves accept evenly spaced values. Use offset and length as fractions, attack and release in seconds, decay as inverse seconds, db as layer gain. Choose filter low/band/high, q, drive, drift, flutter, depth or partials [ratio, gain, decay]. For grains set count, grain seconds, cents, spread and scatter.',
    review:
      'Inspect a complete mix, audition sections and tails, adjust cues or track levels through openweld_apply and repeat. Export a WAV and deliver the editable session.',
  }
}

export function designTrack(x, id) {
  assert(x && typeof x === 'object', 'Set a sound design')
  if (x.preset != null) assert(Object.hasOwn(designs, x.preset), 'Choose a sound preset')
  const d = designs[x.preset]
  assert(d || x.layers, 'Choose a preset or supply layers')
  const { time = 0, duration = d?.duration ?? 1, layers = d?.layers, name = d?.name ?? 'Custom sound' } = x
  assert(typeof name === 'string' && name.length <= 120, 'Choose a short track name')
  const q = cue('sound', 'patch', time, duration, { layers: structuredClone(layers), velocity: 1 })
  for (const k of [
    'velocity',
    'pitch',
    'pan',
    'trigger',
    'node',
    'frame',
    'distance',
    'occlusion',
    'repeat',
    'interval',
    'attack',
    'fade',
  ])
    if (x[k] !== undefined) q[k] = x[k]
  const t = track(x.id ?? id, name, [q], { send: 0.23 })
  for (const k of [
    'gain',
    'send',
    'comp',
    'low',
    'high',
    'echo',
    'delayBeats',
    'duck',
    'automation',
    'inserts',
  ])
    if (x[k] !== undefined) t[k] = x[k]
  return t
}
function partTrack(x, i, bpm) {
  assert(
    melodic.includes(x?.instrument) && Array.isArray(x.notes) && x.notes.length <= 512,
    'Choose an instrument and up to 512 notes per part',
  )
  const events = x.notes.map((row, n) => {
    assert(
      Array.isArray(row) && row.length >= 3 && row.length <= 5 && row.every(Number.isFinite),
      'Use [beat, note, gate, velocity, pan] tuples',
    )
    const [start, k, gate, velocity = 0.8, pan = 0] = row
    return cue('n' + n, x.instrument, round((start * 60) / bpm), round((gate * 60) / bpm), {
      notes: [k],
      velocity,
      pan,
      beats: round(clamp(gate, 0.125, 32)),
    })
  })
  const { id = 'part' + i, name = x.instrument } = x
  assert(typeof name === 'string' && name.length <= 120, 'Choose a short part name')
  const t = track(id, name, events)
  for (const k of [
    'gain',
    'send',
    'comp',
    'low',
    'high',
    'echo',
    'delayBeats',
    'duck',
    'automation',
    'inserts',
  ])
    if (x[k] !== undefined) t[k] = x[k]
  return t
}
// Edits are built on a copy. Only an explicit replace can discard existing audio.
// Preserve the selected clip, graphics, visual effects and asset library.
export function arrange(doc, options) {
  const { action, parts = [], effects = [], replace = false } = options
  assert(['compose', 'design'].includes(action), 'Choose compose or design')
  assert(
    Array.isArray(parts) && Array.isArray(effects) && parts.length + effects.length <= 24,
    'Choose up to 24 tracks',
  )
  assert(action === 'compose' || effects.length || parts.length, 'Include effects or parts')
  const p = structuredClone(doc.production ?? production(doc, { tracks: [] }))
  if (replace === true) p.tracks = []
  const musical = action === 'compose' && (options.style != null || !parts.length)
  if (musical) {
    assert(
      !p.tracks.some((t) => t.cues.length),
      'Use replace:true to replace an existing arrangement or add parts without a style',
    )
    Object.assign(p, compose(options))
  } else {
    for (const k of ['seed', 'bpm']) if (options[k] != null) p[k] = options[k]
  }
  for (const [i, x] of parts.entries()) p.tracks.push(partTrack(x, i, p.bpm))
  for (const x of effects) {
    let n = 1
    while (p.tracks.some((t) => t.id === 'fx' + n)) n++
    p.tracks.push(designTrack(x, 'fx' + n))
  }
  for (const k of ['seconds', 'master', 'room', 'ceiling', 'loop']) if (options[k] != null) p[k] = options[k]
  if (options.seconds == null && !musical) {
    let end = 0
    for (const t of p.tracks)
      for (const q of t.cues) if (!q.trigger || q.trigger === 'time') end = Math.max(end, q.time + q.duration)
    p.seconds = Math.max(
      !doc.production || replace === true ? 2 : p.seconds,
      Math.min(180, round(end + 0.55)),
    )
  }
  return validateProduction(p)
}
