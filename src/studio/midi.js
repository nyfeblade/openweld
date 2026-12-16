import { stepAt } from './sequence.js'
import { melodic, performers, assert, clamp, track, cue } from './plan.js'
const text = (s) => Array.from(new TextEncoder().encode(s))
function vlq(n) {
  const a = [n & 127]
  while ((n >>>= 7)) a.unshift((n & 127) + 128)
  return a
}
const chunk = (id, a) => [...text(id), 0, a.length >>> 16, (a.length >>> 8) & 255, a.length & 255, ...a]
export function midi(plan) {
  const tempo = Math.round(60e6 / plan.bpm),
    ticks = (480 * plan.bpm) / 60
  const solo = plan.tracks.some((t) => t.solo),
    parts = []
  for (const [i, t] of plan.tracks.entries()) {
    if (t.mute || (solo && !t.solo)) continue
    const events = []
    for (const q of t.cues) {
      if (!melodic.includes(q.kind) || q.mute) continue
      if (q.art === 'noise' || q.art === 'release') continue
      const chan = ['drums', 'kit', 'breakkit', 'studioKit'].includes(q.kind)
        ? 9
        : (i % 15) + (i % 15 >= 9 ? 1 : 0)
      if (['wire','vocal'].includes(q.kind) && !events.some((e) => e[1] === 192 + chan)) events.push([0,192+chan,q.kind==='wire'?25:53])
      if (q.kind === 'solo' && !events.some((e) => e[1] === 192 + chan)) events.push([0, 192 + chan, 66])
      if (q.kind === 'upright' && !events.some((e) => e[1] === 192 + chan)) events.push([0, 192 + chan, 32])
      const step = ((q.beats ?? (q.kind === 'pad' ? 4 : 1)) * 60) / plan.bpm
      const notes =
        q.notes ??
        (q.kind === 'pad' || q.kind === 'bass' ? [38, 34, 41, 36] : [62, 69, 65, 69, 60, 65, 64, 57])
      const end = Math.min(plan.seconds, q.time + q.duration)
      for (let j = 0; q.time + j * step < end - 0.000051 && (q.repeat || j < notes.length); j++) {
        const k = notes[j % notes.length]
        if (!k) continue
        const art = stepAt(q.locks, j, step)
        const time = Math.max(0, q.time + (j + art.timing) * step)
        if (!art.velocity || q.velocity === 0 || time >= end) continue
        const note = clamp(Math.round(k + (q.pitch || 0)), 1, 127)
        events.push(
          [
            Math.round(time * ticks),
            144 + chan,
            note,
            clamp(Math.round((q.velocity ?? 0.8) * art.velocity * 112), 1, 127),
          ],
          [
            Math.round(
              Math.min(
                plan.seconds,
                q.kind === 'solo' || q.kind === 'grand' || q.kind === 'upright' || q.kind === 'studioKit'
                  ? Math.min(time + step * (art.gate ?? 1), end) + (q.pedal ?? 0)
                  : Math.min(time + step * (art.gate ?? (performers.includes(q.kind) ? 1 : 0.9)), end),
              ) * ticks,
            ),
            128 + chan,
            note,
            0,
          ],
        )
      }
    }
    if (!events.length) continue
    const name = text(t.name || t.id),
      data = [0, 255, 3, ...vlq(name.length), ...name]
    let pos = 0
    for (const [when, ...e] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
      data.push(...vlq(when - pos), ...e)
      pos = when
    }
    parts.push(chunk('MTrk', [...data, 0, 255, 47, 0]))
  }
  assert(parts.length, 'Add a musical cue to export MIDI')
  return Uint8Array.from([
    ...chunk('MThd', [0, 1, 0, parts.length + 1, 1, 224]),
    ...chunk('MTrk', [0, 255, 81, 3, tempo >>> 16, (tempo >>> 8) & 255, tempo & 255, 0, 255, 47, 0]),
    ...parts.flat(),
  ])
}
// Standard MIDI files use a shared project tempo. Keep overlapping notes
// as individual cues so each onset and velocity can be edited.
export function readMidi(bytes, offset = 0) {
  let pos = 0
  const byte = () => {
    assert(pos < bytes.length, 'Truncated MIDI file')
    return bytes[pos++]
  }
  const u16 = () => byte() * 256 + byte(),
    u32 = () => u16() * 65536 + u16()
  const str = (n) => {
    assert(pos + n <= bytes.length, 'Invalid MIDI chunk')
    const a = bytes.subarray(pos, pos + n)
    pos += n
    return new TextDecoder().decode(a)
  }
  const vl = () => {
    let n = 0
    for (let j = 0; j < 4; j++) {
      let b = byte()
      n = n * 128 + (b & 127)
      if (b < 128) return n
    }
    throw Error('Invalid MIDI delta')
  }
  assert(str(4) === 'MThd' && u32() === 6 && u16() <= 1, 'Choose a type 0 or type 1 MIDI file')
  const count = u16(),
    ppq = u16(),
    tracks = []
  assert(ppq && ppq <= 32767, 'Use beat-based MIDI timing')
  let bpm = 120,
    seconds = 2,
    tempo
  for (let j = 0; j < count; j++) {
    assert(str(4) === 'MTrk', 'Missing MIDI track')
    const size = u32(),
      end = pos + size,
      active = new Map(),
      notes = []
    let name = 'MIDI ' + (j + 1),
      time = 0,
      status
    while (pos < end) {
      time += vl()
      if (bytes[pos] >= 128) status = byte()
      assert(status, 'Invalid MIDI status')
      if (status === 255) {
        const kind = byte(),
          n = vl()
        if (kind === 81 && n === 3) {
          const m = byte() * 65536 + u16()
          assert(!tempo || tempo === m, 'Use a single tempo for MIDI import')
          tempo = m
          bpm = Math.round(60e6 / m)
        } else if (kind === 3) name = str(n)
        else pos += n
      } else if (status >= 240) {
        const n = vl()
        pos += n
      } else {
        const k = status >> 4,
          note = byte(),
          vel = k === 12 || k === 13 ? 0 : byte(),
          key = note * 16 + (status & 15)
        if (k === 9 && vel) active.set(key, [time, vel])
        else if ((k === 8 || k === 9) && active.has(key)) {
          const [start, v] = active.get(key)
          active.delete(key)
          notes.push({ start, duration: time - start, note, v, drum: (status & 15) === 9 })
        }
      }
    }
    assert(pos === end && end <= bytes.length, 'Invalid MIDI length')
    if (!notes.length) continue
    const cues = notes
      .sort((a, b) => a.start - b.start)
      .map((n, i) => {
        const time = offset + ((n.start / ppq) * 60) / bpm,
          duration = Math.max(0.025, ((n.duration / ppq) * 60) / bpm)
        seconds = Math.max(seconds, time + duration)
        assert(n.note >= 1 && n.note <= 120, 'Use MIDI notes 1–120')
        return cue('n' + i, n.drum ? 'drums' : 'keys', time, duration, {
          notes: [n.note],
          velocity: n.v / 112,
          beats: clamp(n.duration / ppq, 0.125, 32),
        })
      })
    tracks.push(track('midi' + j, name, cues))
  }
  assert(tracks.length && seconds <= 180.001, 'Choose a musical passage ending within 180 seconds')
  return { tracks, seconds: Math.min(180, seconds), bpm }
}
