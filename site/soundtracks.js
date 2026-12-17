// The signed editor can play the Sound sessions as stereo recordings.
// Keep any Foley effects on a separate, editable track.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { track, cue } from '../src/studio/plan.js'
import { render, session } from '../src/studio/foleyLab/engine.js'
import { place } from '../src/studio/foleyLab/track.js'
import { foley } from './foley.js'

const scores = {
  reel: ['Match Cut', 120, 'cuts'],
  stillwater: ['A Light on the Far Bank', 75, 'lake'],
  aurelia: ['Lucent', 90, 'depth'],
  vanta: ['Silver Halide', 168, 'iris'],
  meridian: ['Escapement', 120, 'movement'],
  pelagic: ['Blind Sound', 90, 'current'],
}

function recording(slug, seconds) {
  const wave = readFileSync(new URL(`./scores/${slug}.wav`, import.meta.url))
  const frames = seconds * 48000
  // Canonical OpenWeld WAV exports use a single data chunk after the fmt chunk.
  if (
    wave.length !== 44 + 4 * frames ||
    wave.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    wave.readUInt16LE(20) !== 1 ||
    wave.readUInt16LE(22) !== 2 ||
    wave.readUInt32LE(24) !== 48000 ||
    wave.readUInt16LE(34) !== 16 ||
    wave.toString('ascii', 36, 40) !== 'data'
  )
    throw Error(`Expected a ${seconds}s OpenWeld stereo PCM16 master for ${slug}`)
  const side = (offset) => {
    const buffer = Buffer.alloc(2 * frames)
    for (let i = 0; i < frames; i++) buffer.writeInt16LE(wave.readInt16LE(44 + offset + i * 4), i * 2)
    return buffer.toString('base64')
  }
  return cue('master', 'sample', 0, seconds, { pcm: side(0), pcmRight: side(2), velocity: 1 })
}

const levels = { vanta: -4, meridian: -4, stillwater: -5, aurelia: -5, pelagic: -5, reel: -4 }

export function rescore(slug, doc) {
  const [name, bpm, id] = scores[slug]
  const p = doc.production
  const design = foley[slug]()
  const result = render(design)
  if (result.issues.length) throw Error(JSON.stringify(result.issues))
  p.bpm = bpm
  p.master = 0
  p.ceiling = -1.4
  p.glue = 0
  p.saturation = 0
  p.tracks = [track('score', name, [recording(slug, p.seconds)], { gain: 0, send: 0, comp: 0 })]
  place(p, design, result.audio, 0, null, levels[slug])
  p.tracks[1].id = id
  return doc
}

// The reel uses a locked picture edit as reference. Its two audio tracks
// have the same editable print and mixer controls as the five scene files.
export function reelProject() {
  const doc = session(foley.reel())
  doc.name = 'Showreel'
  return rescore('reel', doc)
}

// Carbon's picture is fixed. Rebuild its editable print from the Foley Lab
// design without adding the score track used by the other films.
export function carbonProject() {
  const packed = readFileSync(new URL('./carbon/carbon.foley.json.gz', import.meta.url))
  const design = JSON.parse(gunzipSync(packed).toString('utf8'))
  const { doc, issues, audio } = render(design)
  if (issues.length) throw Error(JSON.stringify(issues))
  doc.name = design.title
  Object.assign(doc.production, { tracks: [], master: 0, glue: 0, saturation: 0 })
  place(doc.production, design, audio, 0, null, 0)
  return doc
}
