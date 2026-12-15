import { compile, melodic } from '../studio/plan.js'
import { audioReport, mix, rate } from '../studio/audio.js'
import { pose, build, dispose } from '../engine.js'
import { Vector3 } from 'three'
export function motion(doc, { ids = [], ground = 0, tolerance = 0.035, samples = 48 } = {}) {
  if (
    !Array.isArray(ids) ||
    ids.length > 64 ||
    ![ground, tolerance].every(Number.isFinite) ||
    tolerance < 0 ||
    !Number.isInteger(samples) ||
    samples < 2 ||
    samples > 480
  )
    throw Error('Check motion probes')
  const clip = doc.clips.find((c) => c.name === doc.production?.clip) || doc.clips[0]
  const model = build(doc, null, true)
  try {
    const list = (ids.length ? ids : Object.keys(clip.keys).slice(0, 64)).map((id) => {
      if (!Object.hasOwn(model.objects, id)) throw Error('Unknown probe ' + id)
      return { id, travel: 0, slip: 0, below: 0, peakSpeed: 0, peakAcceleration: 0 }
    })
    const dt = clip.end / clip.fps / samples
    for (let i = 0; i <= samples; i++) {
      pose(model, clip, (i * clip.end) / samples)
      for (const a of list) {
        const v = model.objects[a.id].getWorldPosition(new Vector3())
        if (a.last) {
          const velocity = v.clone().sub(a.last).divideScalar(dt)
          a.peakSpeed = Math.max(a.peakSpeed, velocity.length())
          if (a.velocity)
            a.peakAcceleration = Math.max(a.peakAcceleration, velocity.distanceTo(a.velocity) / dt)
          a.travel += velocity.length() * dt
          if (Math.abs(v.y - ground) <= tolerance && Math.abs(a.last.y - ground) <= tolerance)
            a.slip += Math.hypot(velocity.x, velocity.z) * dt
          a.velocity = velocity
        }
        a.below = Math.max(a.below, ground - v.y)
        a.last = v
      }
    }
    return { probes: list.map(({ last, velocity, ...a }) => a), samples, ground, tolerance }
  } finally {
    dispose(model)
  }
}
const db = (x) => 10 * Math.log10(Math.max(1e-12, x))
export function bands(audio) {
  let bass = 0,
    mid = 0,
    low = 0,
    high = 0,
    body = 0
  const l = 1 - Math.exp((-2 * Math.PI * 210) / rate),
    h = 1 - Math.exp((-2 * Math.PI * 4100) / rate)
  for (let i = 0; i < audio.length; i += 2) {
    const a = (audio[i] + audio[i + 1]) * 0.5
    bass += l * (a - bass)
    mid += h * (a - mid)
    low += bass * bass
    body += (mid - bass) ** 2
    high += (a - mid) ** 2
  }
  const sum = low + body + high
  return [low, body, high].map((v) => +db(v / (sum || 1)).toFixed(2))
}
export function listen(doc) {
  if (!doc.production) throw Error('Add audio to the project first')
  const plan = compile(doc),
    result = mix(plan)
  const report = audioReport(plan, result),
    spectrum = bands(result.audio)
  return mixNotes(plan, report, spectrum)
}
export function mixNotes(plan, report, spectrum) {
  const issues = [...report.issues],
    ops = []
  const [low, mid, high] = spectrum
  const active = plan.tracks.filter((t) => t.cues.length && !t.mute)
  const pitchClass = Array(12).fill(0)
  for (const t of active) {
    const notes = t.cues
      .filter((q) => melodic.includes(q.kind) && q.kind !== 'kit' && q.kind !== 'drums' && !q.mute)
      .flatMap((q) => q.notes ?? [])
      .filter(Boolean)
    for (const k of notes) pitchClass[k % 12]++
    if (notes.length >= 16 && new Set(notes).size < 3)
      issues.push(t.name + ' repeats only one or two pitches')
  }
  if (report.audible && mid > -65) {
    const bass = low > mid + 8,
      harsh = high > mid + 2
    if (bass) issues.push('Low frequencies dominate. Check bass masking.')
    if (harsh) issues.push('Upper frequencies dominate. Check brightness.')
    if (bass || harsh)
      for (const t of active)
        ops.push({
          op: 'track',
          id: t.id,
          props: { [bass ? 'low' : 'high']: Math.max(-24, (t[bass ? 'low' : 'high'] || 0) - 2) },
        })
    const change = Math.min(-1.3 - report.peakDB, -18 - report.rmsDB)
    if (Math.abs(change) > 1)
      ops.push({ op: 'production', props: { master: Math.min(18, Math.max(-60, plan.master + change)) } })
  }
  const total = pitchClass.reduce((sum, n) => sum + n, 0)
  let key = null
  if (total)
    for (const [mode, degrees] of [
      ['major', [0, 2, 4, 5, 7, 9, 11]],
      ['minor', [0, 2, 3, 5, 7, 8, 10]],
    ]) {
      for (let root = 0; root < 12; root++) {
        const hits = degrees.reduce((n, d) => n + pitchClass[(d + root) % 12], 0)
        const weight = hits + 0.16 * pitchClass[root] + 0.08 * pitchClass[(root + 7) % 12]
        if (!key || weight > key.weight)
          key = {
            name: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][root] + ' ' + mode,
            coverage: hits / total,
            weight,
          }
      }
    }
  return { report: { ...report, issues }, bandsDB: spectrum, pitchClass, key, ops }
}
