import { test } from 'node:test'
import assert from 'node:assert/strict'
import { perform } from '../src/studio/perform.js'
import { rate, random } from '../src/studio/synth.js'
import { mix } from '../src/studio/audio.js'
import { compile, performers } from '../src/studio/plan.js'
import { arrange } from '../src/studio/craft.js'
import { blank, validate } from '../src/engine.js'

function render(kind, key, art = {}, vel = 0.92, seed = 1024, sec = 0.35) {
  const left = new Float32Array(Math.round(sec * rate)),
    right = left.slice()
  const w = 2 * Math.PI * 440 * 2 ** ((key - 69) / 12)
  perform(
    kind,
    key,
    0,
    sec,
    w,
    1,
    vel,
    (_at, _duration, gain, pan, osc, a, b) => {
      const p = (Math.PI * (pan + 1)) / 4
      for (let i = 0; i < left.length; i++) {
        const v =
          gain *
          osc(i / rate, i / left.length, i) *
          Math.min(1, i / (a * rate), (left.length - i) / (b * rate))
        left[i] += v * Math.cos(p)
        right[i] += v * Math.sin(p)
      }
    },
    random(seed),
    art,
  )
  return { left, right }
}
const energy = (x) => x.reduce((total, v) => total + v * v, 0)
const brightness = (x) => energy(x.map((v, i) => v - (x[i - 1] ?? 0))) / energy(x)
test('resonant bass follows accents, filter sweeps and portamento across registers', () => {
  const run = (art, vel = 0.92) => render('acid', 43, art, vel).left
  const shut = run({ cutoff: 0 }),
    open = run({ cutoff: 1 })
  assert.ok(brightness(open) > brightness(shut) * 2)
  assert.ok(brightness(run({ accent: 1 })) > brightness(run({ accent: 0 })))
  assert.notDeepEqual(run({ resonance: 0.2 }), run({ resonance: 1 }))
  assert.notDeepEqual(run({ slide: 1, previous: 55 }), run({ slide: 0, previous: 55 }))
  assert.deepEqual(run({ previous: 67 }), run({ slide: 0 }))
  assert.notDeepEqual(run({}, 0.35), run({}, 1))
  for (const key of [1, 24, 36, 84, 120]) {
    const a = render('acid', key, { resonance: 1, cutoff: 1, slide: 1, previous: 120 }).left
    assert.ok(energy(a) > 0 && a.every((v) => Number.isFinite(v) && Math.abs(v) < 1))
  }
})
test('detuned lead has stereo width, a center component, and low foldback at high notes', () => {
  const { left, right } = render('supersaw', 65)
  assert.ok(energy(left.map((v, i) => v - right[i])) > energy(left) * 0.01)
  assert.ok(energy(left.map((v, i) => v + right[i])) > energy(left) * 0.36)
  assert.deepEqual(render('supersaw', 65).left, left)
  assert.notDeepEqual(render('supersaw', 65, {}, 0.92, 67).left, left)
  // A very high key fades to two partials. Check for the third
  // harmonic folding below 23 kHz using a Hann-windowed correlator.
  const key = 120,
    hz = 440 * 2 ** ((key - 69) / 12)
  const a = render('supersaw', key).left
  function power(f) {
    let real = 0,
      imag = 0
    for (let i = 0; i < a.length; i++) {
      const v = a[i] * (1 - Math.cos((2 * Math.PI * i) / a.length))
      real += Math.cos((2 * Math.PI * f * i) / rate) * v
      imag += Math.sin((2 * Math.PI * f * i) / rate) * v
    }
    return real * real + imag * imag
  }
  const carrier = power(hz)
  assert.ok(carrier > 100 && power(rate - 3 * hz) < carrier * 0.0001)
})
test('breakbeat articulations differ by note, strike and tail', () => {
  const note = (key, vel = 0.91) => render('breakkit', key, {}, vel).left
  const palette = [
    35, 36, 37, 38, 39, 40, 41, 43, 45, 47, 48, 50, 42, 44, 46, 49, 51, 52, 53, 54, 56, 70, 75,
  ].map((k) => note(k))
  assert.ok(palette.every((x) => x.every(Number.isFinite) && energy(x) > 0.0001))
  assert.equal(new Set(palette.map(energy)).size, palette.length)
  assert.ok(energy(note(46).slice(rate * 0.1)) > 100 * energy(note(42).slice(rate * 0.1)))
  assert.ok(energy(note(52).slice(rate * 0.24)) > energy(note(52).slice(0, rate * 0.11)))
  assert.ok(energy(note(38, 0.25)) < energy(note(38, 1)))
  assert.notDeepEqual(note(38, 0.35), note(40, 0.35))
})
test('all club voices reach the deterministic studio mixer', () => {
  const parts = ['acid', 'breakkit', 'supersaw'].map((instrument, i) => ({
    instrument,
    notes: [
      [0, [36, 36, 60][i], 0.5, 0.72],
      [0.5, [41, 38, 67][i], 0.5, 0.84],
      [1, [43, 46, 72][i], 1, 0.93],
    ],
  }))
  assert.ok(parts.every((x) => performers.includes(x.instrument)))
  const d = blank()
  d.production = arrange(d, { action: 'compose', seconds: 2, bpm: 174, parts })
  validate(d)
  const plan = compile(d),
    result = mix(plan)
  assert.equal(result.report.clipped, 0)
  assert.ok(result.report.rmsDB > -40)
  assert.deepEqual(result.audio, mix(plan).audio)
  for (const p of parts) {
    const doc = blank()
    doc.production = arrange(doc, { action: 'compose', seconds: 2, bpm: 174, parts: [p] })
    assert.ok(mix(compile(doc)).report.rmsDB > -54, p.instrument)
  }
})
