import test from 'node:test'
import assert from 'node:assert/strict'
import { runRack, validateRack } from '../src/studio/inserts.js'
const stereo = (frames, fn) =>
  Float32Array.from({ length: 2 * frames }, (_, i) => fn(i >> 1) * (i % 2 ? -0.5 : 1))
const run = (a, params, bpm = 120, rate = 48000) => {
  const rack = [{ type: 'glitch', ...params }]
  validateRack(rack)
  runRack(a, rack, rate, bpm)
  return a
}
test('32nd note repeats at absolute beat positions with zero accumulated rounding error', () => {
  const bpm = 137,
    rate = 44100,
    edge = (n) => Math.round((n * 0.125 * rate * 60) / bpm)
  const dry = stereo(edge(140), (i) => (i % 179) / 179)
  const wet = run(dry.slice(), { startBeat: 4, durationBeats: 12, repeats: 8 }, bpm, rate)
  for (let n = 32; n < 128; n++) {
    const first = edge(n - (n % 8))
    assert.equal(wet[2 * (edge(n) + 500)], dry[2 * (first + 500)])
  }
  assert.deepEqual(wet.slice(0, 2 * edge(32)), dry.slice(0, 2 * edge(32)))
  assert.deepEqual(wet.slice(2 * edge(128)), dry.slice(2 * edge(128)))
})
test('reverse, alternating slices and geometric decay preserve stereo alignment', () => {
  const dry = stereo(15000, (i) => i / 15000)
  const a = run(dry.slice(), { reverse: 1 })
  const b = run(dry.slice(), { reverse: 2, decay: 0.5 })
  assert.equal(a[600], dry[2 * 2699])
  assert.equal(b[600], dry[600])
  assert.equal(b[2 * 3300], 0.5 * dry[2 * 2699])
  assert.equal(b[2 * 6300], 0.25 * dry[600])
  for (let i = 0; i < b.length; i += 2) assert.ok(Math.abs(b[i + 1] + 0.5 * b[i]) < 1e-7)
})
test('semitone increments double pitch while the grid stays fixed and filtering rejects aliases', () => {
  function crossings(a, step) {
    let n = 0
    for (let i = step * 3000 + 180; i < (step + 1) * 3000 - 180; i++)
      if (a[2 * i] > 0 && a[2 * i - 2] <= 0) n++
    return n
  }
  const sine = (f) => stereo(12000, (i) => Math.sin((i * 2 * Math.PI * f) / 48000))
  const a = run(sine(320), { step: 12 })
  assert.ok(Math.abs(crossings(a, 1) - 2 * crossings(a, 0)) <= 2)
  assert.ok(Math.abs(crossings(a, 2) - 4 * crossings(a, 0)) <= 4)
  const high = run(sine(18000), { pitch: 12 })
  const peak = Math.max(...high.slice(400, 2400).map(Math.abs))
  assert.ok(peak < 0.03)
  const sweep = run(sine(320), { pitch: -12, ramp: 12, reverse: 2, step: 3 })
  assert.ok(sweep.every(Number.isFinite))
  assert.notDeepEqual(sweep, run(sine(320), { pitch: -12, reverse: 2, step: 3 }))
})
test('splice continuity, partial regions, bypass and integer controls', () => {
  const dry = stereo(16537, (i) => (i < 3000 ? i / 3000 - 0.5 : 0))
  const a = run(dry.slice(), { fade: 3 })
  assert.equal(a[5998], a[6000])
  for (const params of [{ bypass: true }, { startBeat: 14 }, { mix: 0 }, { repeats: 1 }])
    assert.deepEqual(run(dry.slice(), params), dry)
  for (const params of [
    { repeats: 1.5 },
    { reverse: 0.5 },
    { reverse: 3 },
    { beats: 0 },
    { durationBeats: -1 },
    { ramp: 13 },
  ])
    assert.throws(() => run(dry.slice(), params))
})
