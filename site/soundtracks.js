// The signed editor can play the Sound sessions as stereo recordings.
// Keep any Foley effects on a separate, editable track.
import { readFileSync } from 'node:fs'
import { track, cue } from '../src/studio/plan.js'
import { designs } from '../src/studio/patch.js'

const scores = {
  stillwater: ['A Light on the Far Bank', 75, 'lake'],
  aurelia: ['Lucent', 90, 'depth'],
  vanta: ['Silver Halide', 168, 'iris'],
  meridian: ['Escapement', 120, 'movement'],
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

// A short contact, a smaller rebound, and a damped case resonance.
// Layer offsets are fractions of the cue's duration.
function detent(watch, alternate) {
  const hit = watch ? 6700 : 3550
  const rebound = watch ? 0.09 : 0.13
  return [
    {
      source: 'noise',
      filter: 'band',
      cutoff: [hit, hit * 0.54],
      q: 1.1,
      db: -4,
      length: 0.12,
      attack: 0.00004,
      decay: 410,
      release: 0.002,
    },
    {
      source: 'noise',
      filter: 'high',
      cutoff: hit * 0.69,
      db: -13,
      length: 0.17,
      attack: 0.00012,
      decay: 265,
      release: 0.003,
    },
    {
      source: 'noise',
      filter: 'band',
      cutoff: hit * 0.39,
      q: 1.9,
      db: -6,
      offset: alternate ? rebound : rebound * 0.76,
      length: 0.23,
      attack: 0.0001,
      decay: 265,
      release: 0.004,
    },
    {
      source: 'partials',
      hz: watch ? 2220 : 853,
      db: -12,
      attack: 0.00012,
      release: 0.009,
      partials: [
        [1, 0.56, 190],
        [1.68, 0.85, 320],
        [2.71, 0.66, 206],
        [3.36, 0.57, 390],
      ],
    },
  ]
}

function mechanics(bpm) {
  const cues = []
  function add(kind, beat, velocity, pan = 0, pitch = 0, duration = 0.5) {
    const preset = kind === 'tick' ? { duration, layers: detent(false, cues.length % 2) } : designs[kind]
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

// The balance reaches the opposite end of its swing every four frames.
// Hear the full mechanism only while the case is open in the macro shot.
function movement() {
  const cues = []
  for (let f = 2; f < 384; f += 4) {
    const macro = f >= 192 && f < 240
    if (!macro && (f - 2) % 12) continue
    const left = f % 8 === 2
    cues.push(
      cue('beat' + f, 'patch', f / 24, 0.078, {
        layers: detent(true, left),
        velocity: (macro ? 0.84 : 0.29) * (left ? 1 : 0.84),
        pitch: (left ? -0.85 : 0.64) + 0.11 * Math.sin(f),
        pan: left ? -0.14 : 0.14,
      }),
    )
  }
  cues.push(cue('lift', 'swish', 5.67, 1.91, { velocity: 0.4, pitch: -8 }))
  cues.push(cue('return', 'swish', 10, 1.64, { velocity: 0.36, pitch: -11 }))
  cues.push(cue('seat', 'latch', 11.75, 0.23, { velocity: 0.61, pitch: -5 }))
  return track(
    'movement',
    'Balance & case',
    cues.sort((a, b) => a.time - b.time),
    { gain: -5, send: 0.11 },
  )
}

export function rescore(slug, doc) {
  const [name, bpm, id] = scores[slug]
  const p = doc.production
  const effects =
    slug === 'vanta' ? mechanics(bpm) : slug === 'meridian' ? movement() : p.tracks.find((t) => t.id === id)
  if (id && !effects) throw Error('Missing Foley track for ' + slug)
  if (id === 'lake' || id === 'depth') {
    if (id === 'lake') effects.gain -= 7.5
    else effects.gain -= 4
    effects.automation = [
      [0, 0],
      [p.seconds - 0.78, 0],
      [p.seconds, -54],
    ]
  }
  p.bpm = bpm
  p.master = 0
  p.ceiling = -1.4
  p.glue = 0
  p.saturation = 0
  p.tracks = [track('score', name, [recording(slug, p.seconds)], { gain: 0, send: 0, comp: 0 })]
  if (effects) p.tracks.push(effects)
  return doc
}
