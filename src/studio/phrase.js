import { clamp, round, assert, melodic } from './plan.js'

export function single(q) {
  return (
    melodic.includes(q.kind) &&
    !q.fit &&
    !q.repeat &&
    (!q.trigger || q.trigger === 'time') &&
    q.notes?.length === 1 &&
    q.notes[0] > 0
  )
}
// Beat-based editing leaves samples, trigger bindings, and step sequencers alone.
export function phrase(p, op) {
  const t = p?.tracks.find((t) => t.id === op.track)
  assert(t, 'Select an existing note track')
  const {
    start = 0,
    end = (p.seconds * p.bpm) / 60,
    transpose = 0,
    velocity = 1,
    grid = 0,
    shift = 0,
    length = 1,
    copy = false,
  } = op
  assert(
    [start, end, transpose, velocity, grid, shift, length].every(Number.isFinite) &&
      start >= 0 &&
      end > start &&
      Number.isInteger(transpose) &&
      velocity >= 0 &&
      grid >= 0 &&
      length > 0 &&
      typeof copy === 'boolean',
    'Check the phrase range and note settings',
  )
  const unit = 60 / p.bpm
  const items = t.cues.filter(
    (q) => single(q) && q.time >= start * unit - 0.00005 && q.time < end * unit - 0.00005,
  )
  assert(items.length, 'No independent notes in this beat range')
  const used = new Set(t.cues.map((q) => q.id))
  let id = 1
  for (const src of items) {
    const beat = src.time / unit
    const x = copy ? structuredClone(src) : src
    if (copy) {
      while (used.has('take' + id)) id++
      x.id = 'take' + id++
      t.cues.push(x)
    }
    x.time = round(((grid ? Math.round(beat / grid) * grid : beat) + shift) * unit)
    x.duration = round(x.duration * length)
    x.notes[0] += transpose
    x.velocity = round((x.velocity ?? 0.8) * velocity)
    x.beats = round(clamp((x.beats ?? 1) * length, 0.125, 32))
    assert(
      x.notes[0] > 0 && x.notes[0] <= 120 && x.time >= 0 && x.time < p.seconds,
      'Phrase moves a note out of range',
    )
  }
}
