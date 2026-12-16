import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile, validateProduction, production, track, cue, editProduction } from '../src/studio/plan.js'
import { mix } from '../src/studio/audio.js'
import { midi, readMidi } from '../src/studio/midi.js'
import { stepAt, validateLocks } from '../src/studio/sequence.js'
import { limitTruePeak, reconstructedPeaks } from '../src/studio/truePeak.js'
const doc = blank()
const score = (opts = {}) => arrange(doc, { action: 'compose', style: 'breakcore', ...opts })
test('Afterimage reproducibly expands to editable clips across the full arrangement', () => {
  const saved = JSON.parse(readFileSync(new URL('../examples/Afterimage.openweld.json', import.meta.url)))
  validate(saved)
  const p = score()
  assert.deepEqual(JSON.parse(JSON.stringify(p)), saved.production)
  assert.equal(p.tracks.length, 11)
  assert.equal(
    p.tracks.flatMap((t) => t.cues).some((q) => q.pcm),
    false,
  )
  assert.ok(p.tracks.some((t) => t.inserts?.some((f) => f.type === 'glitch')))
  const changed = score({
    seed: 429,
    bpm: 154,
    form: ['break', 'hook'],
    transpose: -3,
    chords: ['Cm9', 'G7'],
    motif: [[1, 76, 1.5]],
  })
  assert.equal(changed.tracks.find((t) => t.id === 'lead').cues[0].notes[0], 73)
  assert.equal(changed.seconds, Math.round(((32 * 60) / 154) * 10000) / 10000)
  for (const form of ['intro', 'outro', 'lift', 'hook', 'verse', 'break'])
    validateProduction(score({ form: [form], bpm: 240 }))
})
test('locks wrap independently and reject unsupported or unbounded values', () => {
  const l = { velocity: [0.5, 0.3], cutoff: [0, 0.7, 1], gate: 2 }
  validateLocks(l)
  assert.equal(stepAt(l, 4, 0.1).velocity, 0.5)
  assert.equal(stepAt(l, 4, 0.1).cutoff, 0.7)
  for (const o of [
    { foo: 0 },
    { gate: 0 },
    { timing: 0.5 },
    { slide: [] },
    { resonance: NaN },
    { accent: Array(129).fill(0) },
    null,
  ])
    assert.throws(() => validateLocks(o))
})
test('MIDI and the audio renderer agree on rests, swing, velocity and gates', () => {
  const q = cue('a', 'breakkit', 0, 1, {
    notes: [36, 38, 0, 42],
    velocity: 1,
    beats: 0.5,
    locks: { velocity: [0, 0.5, 1, 1], timing: [0, 0.2], gate: 0.5 },
  })
  const p = compile({
    ...doc,
    production: production(doc, { bpm: 120, tracks: [track('beat', 'Beat', [q])], seconds: 2 }),
  })
  const notes = readMidi(midi(p)).tracks[0].cues
  assert.equal(notes.length, 2)
  assert.equal(notes[0].kind, 'drums')
  assert.equal(notes[0].velocity, 0.5)
  assert.ok(Math.abs(notes[0].duration - 0.125) < 0.001)
  assert.ok(Math.abs(notes[0].time - 0.3) < 0.001)
  const a = mix(p)
  assert.ok(Math.abs(a.report.audible[0] - 0.3) < 0.002)
})
test('key input follows actual audio in either order, honors mute, and keeps the stem sum', () => {
  const prod = arrange(doc, {
    action: 'compose',
    seconds: 2,
    bpm: 120,
    truePeak: true,
    glue: 0.35,
    saturation: 0.55,
    parts: [
      { id: 'low', instrument: 'sub', notes: [[0, 36, 3, 1]], keyInput: { track: 'kick', depth: 0.88 } },
      { id: 'kick', instrument: 'breakkit', notes: [[0.75, 36, 0.25, 1]] },
    ],
  })
  const p = compile({ ...doc, production: prod })
  const cache = new Map(),
    a = mix(p, { stems: true, cache })
  const reversed = mix({ ...p, tracks: [...p.tracks].reverse() }, { cache })
  assert.deepEqual(a.audio, reversed.audio)
  let worst = 0
  for (let i = 0; i < a.audio.length; i++)
    worst = Math.max(worst, Math.abs(a.audio[i] - a.layers[0].audio[i] - a.layers[1].audio[i]))
  assert.ok(worst < 1e-6)
  const low = () => mix({ ...p, glue: 0, saturation: 0, truePeak: false }, { stem: 'low', cache }).audio
  const pumped = low()
  p.tracks[1].mute = true
  const dry = low()
  const peak = (x, t) => x.slice(96000 * t, 96000 * t + 1600).reduce((v, s) => Math.max(v, Math.abs(s)), 0)
  assert.equal(peak(pumped, 0.2), peak(dry, 0.2))
  assert.ok(peak(pumped, 0.43) < peak(dry, 0.43) * 0.5)
  const s = { production: prod }
  editProduction(s, { op: 'track', id: 'kick', remove: true })
  assert.equal(prod.tracks[0].keyInput, undefined)
})
test('4x peak guard detects inter-sample peaks and keeps channels linked', () => {
  const signal = Float32Array.from(
    { length: 10000 },
    (_, i) => (i % 2 ? 0.5 : 1) * [0.8, 0.8, -0.8, -0.8][(i >> 1) % 4],
  )
  assert.ok(Math.max(...reconstructedPeaks(signal)) > 1.05)
  assert.ok(limitTruePeak(signal, [], 0.85, 48000) < 0.8)
  assert.ok(Math.max(...reconstructedPeaks(signal)) <= 0.851)
  for (let i = 0; i < signal.length; i += 2) assert.equal(signal[i + 1], signal[i] / 2)
})
test('compact patterns stay sequence clips with independent modulation periods', () => {
  const opts = {
    action: 'compose',
    bpm: 174,
    parts: [
      {
        instrument: 'acid',
        steps: [41, 0, 53, 48],
        beats: 0.25,
        cycles: 4,
        locks: { cutoff: [0.2, 0.4, 0.6], slide: 0.4 },
      },
    ],
  }
  const production = arrange(doc, opts)
  assert.equal(production.tracks[0].cues.length, 1)
  const plan = compile({ ...doc, production })
  assert.equal(readMidi(midi(plan)).tracks[0].cues.length, 12)
  assert.deepEqual(mix(plan).audio, mix(plan).audio)
  assert.throws(() => arrange(doc, { ...opts, parts: [{ ...opts.parts[0], steps: [] }] }))
})
test('spectrum power follows a bin-centered stereo tone', async () => {
  const { spectrum } = await import('../src/studio/spectrum.js')
  const audio = Float32Array.from(
    { length: 8192 },
    (_, i) => 0.4 * Math.sin(((i >> 1) * Math.PI * 2 * 75) / 4096),
  )
  const power = spectrum()(audio, 0)
  assert.ok(Math.abs(power[75] - 0.16) < 1e-6)
  assert.ok(power[73] < 1e-6)
})
test('multiple independent clips on one instrument keep their own clock', () => {
  const part = {
    instrument: 'supersaw',
    patterns: [
      { start: 0, steps: [53, 0], cycles: 2, locks: { cutoff: 0.4 } },
      { start: 3, steps: [65, 60], beats: 0.5, locks: { timing: [0, 0.2] } },
    ],
  }
  const p = arrange(doc, { action: 'compose', bpm: 120, parts: [part] })
  assert.equal(p.tracks.length, 1)
  assert.equal(p.tracks[0].cues[1].time, 1.5)
  assert.equal(readMidi(midi(compile({ ...doc, production: p }))).tracks[0].cues.length, 4)
  assert.throws(() => arrange(doc, { action: 'compose', parts: [{ ...part, steps: [1] }] }))
})
