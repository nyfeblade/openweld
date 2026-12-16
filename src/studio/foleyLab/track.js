import { cue, track, compile } from '../plan.js'
import { toPCM } from '../pcm.js'
import { session } from './engine.js'

// Keep the stereo print playable by older engines. The recipe lives with
// the cue so track operations and project history move both together.
export function printCue(design, audio, time = 0, previous) {
  compile(session(design))
  if (audio.length !== 2 * Math.round(design.seconds * 48000)) throw Error('Wait for the latest render')
  const left = new Float32Array(audio.length / 2),
    right = new Float32Array(left.length)
  for (let i = 0; i < left.length; i++) {
    left[i] = audio[2 * i]
    right[i] = audio[2 * i + 1]
  }
  return {
    ...cue('print', 'sample', time, design.seconds, { velocity: 1 }),
    ...previous,
    time,
    duration: design.seconds,
    pcm: toPCM(left),
    pcmRight: toPCM(right),
    foleyLab: structuredClone(design),
  }
}
export function place(p, design, audio, time, slot = null, gain = -6) {
  if (!Number.isFinite(time) || time < 0 || time + design.seconds > p.seconds + 0.00001)
    throw Error('Set a start that fits the effect inside the project.')
  if (slot) {
    const c = p.tracks[slot.track]?.cues[slot.cue]
    if (!c?.foleyLab) throw Error('Select a Foley Lab cue')
    p.tracks[slot.track].cues[slot.cue] = printCue(design, audio, time, c)
    return slot
  }
  if (p.tracks.length >= 24)
    throw Error('There are already 24 tracks. Update a Foley Lab cue or free a track.')
  let i = 1
  while (p.tracks.some((t) => t.id === 'foleyLab' + i)) i++
  const print = printCue(design, audio, time)
  p.tracks.push(
    track('foleyLab' + i, design.title + ' · FX', [print], { role: 'effects', gain, send: 0, comp: 0 }),
  )
  return { track: p.tracks.length - 1, cue: 0 }
}
