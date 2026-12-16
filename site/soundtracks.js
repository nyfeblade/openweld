// The signed editor can play the Sound sessions as stereo recordings.
// Keep any Foley effects on a separate, editable track.
import { readFileSync } from 'node:fs'
import { track, cue } from '../src/studio/plan.js'
import { designs } from '../src/studio/patch.js'

const scores = {
  stillwater: ['A Light on the Far Bank', 75, 'lake'],
  aurelia: ['Lucent', 90, 'depth'],
  vanta: ['Silver Halide', 168, 'iris'],
  meridian: ['Escapement', 120, null],
  pelagic: ['Blind Sound', 90, null],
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

function mechanics(bpm) {
  const cues = []
  function add(kind, beat, velocity, pan = 0, pitch = 0, duration = 0.5) {
    const preset = designs[kind]
    cues.push(
      cue(
        'fx' + cues.length,
        preset ? 'patch' : kind,
        Math.round(((beat * 60) / bpm) * 24) / 24,
        preset?.duration ?? duration,
        { velocity, pan, pitch, ...(preset ? { layers: structuredClone(preset.layers) } : {}) },
      ),
    )
  }
  for (let i = 0; i < 13; i++) add('tick', 8 + i * 0.28, 0.54 + 0.15 * (i % 3), -0.27, 3 + i * 0.17, 0.12)
  add('swish', 16, 0.53, -0.26, -8, 1.51)
  add('swish', 24.85, 0.59, 0.26, -6, 1.08)
  add('latch', 27.85, 0.81, 0.22, -5)
  add('tick', 29.45, 1, -0.2, -2, 0.1)
  add('shutter', 31, 1.28)
  add('latch', 32, 0.7, 0.15, -7)
  return track('iris', 'Iris & ratchet', cues, { gain: -3, send: 0.15 })
}

export function rescore(slug, doc) {
  const [name, bpm, id] = scores[slug]
  const p = doc.production
  const effects = slug === 'vanta' ? mechanics(bpm) : p.tracks.find((t) => t.id === id)
  if (id && !effects) throw Error('Missing Foley track for ' + slug)
  p.bpm = bpm
  p.master = 0
  p.ceiling = -1.4
  p.glue = 0
  p.saturation = 0
  p.tracks = [track('score', name, [recording(slug, p.seconds)], { gain: 0, send: 0, comp: 0 })]
  if (effects) p.tracks.push(effects)
  return doc
}
