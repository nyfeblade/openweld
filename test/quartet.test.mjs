import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile } from '../src/studio/plan.js'
import { midi, readMidi } from '../src/studio/midi.js'
import { mix } from '../src/studio/audio.js'
import { rate } from '../src/studio/synth.js'
import { micSpill, strings } from '../src/studio/band/resonance.js'

const score = (options = {}) => {
  const doc = blank()
  doc.production = arrange(doc, { action: 'compose', style: 'quartet', seed: 767, ...options })
  validate(doc)
  return doc
}
const short = { form: ['intro', 'hook', 'outro'] }
const impulse = () => {
  const x = new Float32Array(2 * rate)
  x[0] = x[1] = 0.5
  return x
}
const audible = (x) => x.some((v) => Math.abs(v) > 1e-8)

test('Night Ferry regenerates the packaged session and exports tenor concert pitches', () => {
  const project = score()
  const bundled = JSON.parse(readFileSync(new URL('../examples/Night-Ferry.openweld.json', import.meta.url)))
  assert.ok(JSON.stringify(project.production) === JSON.stringify(bundled.production))
  const plan = compile(project)
  assert.equal(plan.tracks.length, 7)
  const tenor = plan.tracks.find((t) => t.id === 'tenor')
  assert.ok(tenor.cues.length > 100 && tenor.cues.every((c) => c.kind === 'solo'))
  assert.ok(plan.spill > 0 && plan.tracks.find((t) => t.id === 'changes').resonance > 0)
  const bytes = midi(plan)
  const performance = readMidi(bytes)
  assert.equal(performance.tracks.length, 7)
  const line = performance.tracks.find((t) => t.name === tenor.name)
  assert.equal(line.cues.length, tenor.cues.length)
  for (const [i, c] of line.cues.entries()) {
    assert.equal(c.notes[0], tenor.cues[i].notes[0])
    assert.ok(Math.abs(c.time - tenor.cues[i].time) < 0.002)
  }
})

test('Short quartet keeps its instrumentation and rejects impossible performance settings', () => {
  const a = score(short)
  assert.ok(a.production.seconds < 40)
  assert.equal(a.production.tracks.length, 7)
  assert.ok(a.production.tracks.every((t) => t.cues.length > 0))
  assert.throws(() => score({ ...short, spill: 1.2 }), /spill/)
  assert.throws(() => score({ form: ['intro', 'unknown'] }), /section/)
  const grand = a.production.tracks.find((t) => t.id === 'changes')
  grand.resonance = NaN
  assert.throws(() => validate(a), /resonance/)
  grand.resonance = 0
  a.production.tracks.find((t) => t.id === 'tenor').cues[0].art = 'pluck'
  assert.throws(() => validate(a), /articulation/)
})

test('Sustained strings ring past key release and a repeated pitch does not multiply the resonance', () => {
  const key = { kind: 'grand', key: 60, at: 0, duration: 0.09 }
  const pedal = { ...key, pedal: 0.42 }
  const a = impulse(),
    b = impulse(),
    c = impulse(),
    d = impulse()
  strings(a, [key], rate, 0.7)
  strings(b, [pedal], rate, 0.7)
  strings(c, [pedal, { ...key, at: 0.08 }], rate, 0.7)
  strings(d, [pedal], rate, 0)
  assert.equal(b[0], 0.5)
  assert.ok(!audible(a.subarray(rate * 0.8)))
  assert.ok(audible(b.subarray(rate * 0.8, rate)))
  assert.ok(!audible(b.subarray(rate * 1.6)))
  assert.ok(b.every((v, i) => Number.isFinite(v) && v === c[i]))
  assert.ok(!audible(d.subarray(2)))
})

test('Mic spill arrives late on the receiving side without feeding back or modifying the dry buffer', () => {
  const source = { mic: { position: 0, depth: 0.4 } },
    dest = { mic: { position: 0.8, depth: 0.4 } }
  const x = impulse(),
    tracks = [source, dest]
  assert.equal(micSpill(x, source, tracks, rate, 0), x)
  const received = micSpill(x, source, tracks, rate, 0.7)
  const frame = Math.floor((Math.hypot(2.88 * 0.8, 0.44) * rate) / 343)
  assert.ok(!audible(received.subarray(2, frame * 2)))
  assert.ok(received[frame * 2 + 1] > received[frame * 2] && received[frame * 2] > 0)
  assert.ok(!audible(x.subarray(2)))
  dest.mute = true
  assert.equal(micSpill(x, source, tracks, rate, 0.7), x)
  dest.mute = false
  dest.mic.position = 0.04
  assert.equal(micSpill(x, source, tracks, rate, 0.7), x)
})

test('Studio effects remain on source stems and a cached mix honors changes to spill and mute', () => {
  const doc = blank()
  doc.production = arrange(doc, {
    action: 'compose',
    seconds: 2.2,
    bpm: 106,
    spill: 0.73,
    parts: [
      {
        id: 'keys',
        instrument: 'grand',
        notes: [[0, 60, 0.74, 0.54, 0, { pedal: 0.33 }]],
        resonance: 0.55,
        mic: { position: -0.58, depth: 0.25 },
      },
      {
        id: 'reed',
        instrument: 'solo',
        notes: [[1.42, 65, 0.89, 0.63, 0, { art: 'fall' }]],
        mic: { position: 0.31, depth: 0.41 },
      },
    ],
  })
  const cache = new Map(),
    plan = compile(doc)
  const { layers, audio, report } = mix(plan, { stems: true, cache })
  assert.equal(report.clipped, 0)
  assert.equal(layers.length, 2)
  assert.ok(audio.every((v, i) => Math.abs(v - layers[0].audio[i] - layers[1].audio[i]) < 1e-6))
  const clear = mix({ ...plan, spill: 0 }, { cache })
  assert.ok(clear.audio.some((v, i) => Math.abs(v - audio[i]) > 0.0001))
  plan.tracks[1].mute = true
  const muted = mix(plan, { cache })
  const mixWithoutSpill = mix({ ...plan, spill: 0 }).audio
  assert.ok(!audible(muted.audio.subarray(Math.round(1.8 * rate) * 2)))
  assert.ok(muted.audio.every((v, i) => v === mixWithoutSpill[i]))
})
