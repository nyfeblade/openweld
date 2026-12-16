import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile } from '../src/studio/plan.js'
import { renderTrack, rate, random } from '../src/studio/synth.js'
import { midi, readMidi } from '../src/studio/midi.js'
import { pulseMap } from '../src/studio/band/trio.js'
import { library } from '../src/studio/band/library.js'

const score = (opts = {}) => {
  const doc = blank()
  doc.production = arrange(doc, { action: 'compose', style: 'trio', seed: 767, ...opts })
  validate(doc)
  return doc
}
test('The Last Booth regenerates from a seed and ships as editable notes', () => {
  const a = score()
  const b = JSON.parse(readFileSync(new URL('../examples/Last-Booth.openweld.json', import.meta.url)))
  assert.ok(JSON.stringify(a.production) === JSON.stringify(b.production))
  assert.equal(a.production.tracks.length, 6)
  assert.equal(a.production.tracks.flatMap((t) => t.cues).length, 1411)
  assert.equal([library.upright, library.studioKit, library.grand].flat().length, 413)
  const short = score({ form: ['intro', 'hook', 'outro'] })
  assert.equal(readMidi(midi(compile(short))).tracks.length, 6)
  assert.ok(short.production.seconds < a.production.seconds)
  assert.throws(() => score({ grit: 1.2 }), /grit/)
})
test('The pulse is monotone, straight at zero humanization and relaxes in the coda', () => {
  const bars = ['hook', 'end'].map((section) => ({ section, index: 0, count: 1, energy: 0.5 }))
  const free = pulseMap(bars, 90, 1, random(1)),
    locked = pulseMap(bars, 90, 0, random(1))
  for (let i = 1; i <= 32; i++) {
    assert.ok(free(i / 4) > free((i - 1) / 4))
    assert.ok(Math.abs(locked(i / 4) - 0.24 - i / 6) < 1e-6)
  }
  assert.ok(free(8) - free(4) > free(4) - free(0))
})
test('Grand sustains under pedal, tape changes the audio and invalid room data fails early', () => {
  const doc = blank()
  const take = (pedal, tape) => {
    doc.production = arrange(blank(), {
      action: 'compose',
      bpm: 120,
      seconds: 2.4,
      parts: [{ instrument: 'grand', tape, notes: [[0, 60, 0.5, 0.65, 0, { pedal }]] }],
    })
    const plan = compile(doc)
    return renderTrack(plan, plan.tracks[0])
  }
  const dry = take(0, 0),
    held = take(0.85, 0),
    worn = take(0.85, 0.85)
  const power = (a) =>
    a.subarray(Math.floor(rate * 2 * 0.66), Math.floor(rate * 2 * 0.93)).reduce((sum, s) => sum + s * s, 0)
  assert.ok(power(held) > power(dry) * 2 && power(held) > 0.001)
  assert.ok(worn.every(Number.isFinite) && worn.some((s, i) => Math.abs(s - held[i]) > 0.0001))
  doc.production.tracks[0].mic = { send: NaN }
  assert.throws(() => validate(doc), /send/)
})
