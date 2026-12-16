import test from 'node:test'
import assert from 'node:assert/strict'
import { library } from '../src/studio/band/library.js'
import { renderSolo } from '../src/studio/band/solo/player.js'
import { decodeIMA } from '../src/studio/band/wave.js'

const rate = 48000
const cue = { kind: 'solo', key: 62, at: 0.3, duration: 0.38, velocity: 0.7 }
function print(notes, { seconds = 1.25, seed = 386, texture = 1, loop = false } = {}) {
  const output = new Float32Array(2 * Math.round(rate * seconds))
  renderSolo(output, notes, rate, seed, texture, loop)
  assert.ok(output.every(Number.isFinite))
  return output
}
function rms(a, start = 0, end = a.length / 2 / rate) {
  const part = a.subarray(Math.round(start * 2 * rate), Math.round(end * 2 * rate))
  return Math.sqrt(part.reduce((sum, s) => sum + s * s, 0) / part.length)
}

test('Tenor has 105 decodable mono sources with valid loop and release boundaries', () => {
  const counts = { hold: 0, vibrato: 0, short: 0 }
  for (const s of library.solo) {
    const pcm = decodeIMA(s.data)
    assert.equal(pcm.rate, rate)
    assert.equal(pcm.left, pcm.right)
    assert.ok(s.frames > 0 && s.frames <= pcm.left.length)
    assert.ok(s.gain > 0 && s.gain < 1)
    if (s.art !== 'short') {
      assert.ok(s.loop > 0 && s.loop + s.blend < s.edge)
      assert.equal(s.edge + s.blend, s.release)
      assert.ok(s.release + 0.12 * rate < s.frames)
    }
    counts[s.art]++
  }
  assert.deepEqual(counts, { hold: 46, vibrato: 19, short: 40 })
})

test('Tenor phrases repeat exactly from seed, including breaths, without editing events', () => {
  const notes = Object.freeze([
    Object.freeze({ ...cue, at: 0.695, key: 64, art: 'slur' }),
    Object.freeze({ ...cue, at: 0.301 }),
  ])
  const a = print(notes),
    b = print(notes)
  assert.ok(a.every((s, i) => s === b[i]))
  assert.ok(rms(a, 0.02, 0.289) > 0.00002)
  assert.equal(rms(print(notes, { texture: 0 }), 0, 0.29), 0)
  assert.ok(rms(a, 0.682, 0.715) > 0.014)
  assert.ok(rms(a, 0.33, 0.64) > 0.02)
  assert.ok(print(notes, { seed: 123 }).some((s, i) => s !== a[i]))
})

test('Tenor accents, falls and ghost notes differ, vibrato loops and releases remain audible', () => {
  const note = (art) => print([{ ...cue, art }])
  const normal = note('tongue')
  assert.ok(rms(note('accent'), 0.3, 0.43) > rms(normal, 0.3, 0.43))
  assert.ok(rms(note('ghost'), 0.35, 0.56) < rms(normal, 0.35, 0.56))
  assert.ok(rms(note('fall'), 0.64, 0.69) < rms(normal, 0.64, 0.69))
  const held = print([{ ...cue, at: 0, duration: 5.3 }], { seconds: 6 })
  assert.ok(rms(held, 3.45, 3.65) > 0.018 && rms(held, 5, 5.25) > 0.012)
  assert.ok(rms(held, 5.3, 5.39) > 0.00004)
  assert.equal(rms(held, 5.65, 6), 0)
})

test('Tenor cue panning, time wrap, extreme performance controls and silent events stay bounded', () => {
  const end = [{ ...cue, at: 0.9, duration: 0.28, pan: -1, bend: 200, glide: 0.28 }]
  const plain = print(end, { seconds: 1 }),
    loop = print(end, { seconds: 1, loop: true })
  assert.equal(rms(plain, 0, 0.18), 0)
  assert.ok(rms(loop, 0.02, 0.1) > 0.006)
  assert.ok(loop.every((s, i) => i % 2 === 0 || Math.abs(s) < 1e-6))
  assert.equal(rms(print([{ ...cue, velocity: 0 }])), 0)
  for (const key of [1, 46, 88, 127])
    for (const duration of [0.09, 0.7]) {
      const a = print([{ ...cue, key, duration, bend: key < 60 ? -2400 : 2400, glide: 0.19 }])
      assert.ok(rms(a) > 0 && rms(a) < 0.3)
    }
})
