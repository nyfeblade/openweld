import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { drummer } from '../src/studio/drummer.js'
import { kit } from '../src/studio/band/kit/index.js'
import { decodeIMA } from '../src/studio/band/wave.js'
import { renderPlayers } from '../src/studio/band/player.js'

const bars = (section, energy, count = 4) =>
  Array.from({ length: count }, (_, index) => ({ section, energy, count, index, root: 48, intervals: [0, 4, 7] }))
const chart = [
  ...bars('intro', 0.16),
  ...bars('verse', 0.45, 8),
  ...bars('lift', 0.62),
  ...bars('hook', 0.8, 8),
  ...bars('break', 0.26),
  ...bars('solo', 0.75, 8),
  ...bars('outro', 0.31),
  ...bars('end', 0.52, 2),
]

test('kit has distinct recorded alternates and dynamic layers for every articulation', () => {
  const files = new Set()
  const cells = new Map()
  for (const z of kit) {
    const { left, right, rate } = decodeIMA(z.data)
    assert.equal(rate, 44100)
    assert.equal(left.length, right.length)
    assert.equal(left === right, z.key === 36)
    assert.ok(left.length > 0.45 * rate)
    assert.ok(z.gain > 0 && z.velocity > 0 && z.velocity <= 1)
    let peak = 0
    let tail = 0
    for (let i = 0; i < left.length; i++) {
      const sample = Math.max(Math.abs(left[i]), Math.abs(right[i]))
      peak = Math.max(peak, sample)
      if (i > left.length - 360) tail = Math.max(tail, sample)
    }
    assert.ok(peak >= 0.45 && peak < 0.995, 'peak on key ' + z.key + ' was ' + peak)
    assert.ok(tail < 0.008, 'unfaded tail on key ' + z.key)
    files.add(createHash('sha256').update(left).digest('hex'))
    const group = cells.get(z.key) ?? new Map()
    const takes = group.get(z.velocity) ?? []
    assert.equal(z.rr, takes.length)
    takes.push(z)
    group.set(z.velocity, takes)
    cells.set(z.key, group)
  }
  assert.equal(files.size, 112)
  assert.equal(cells.size, 14)
  for (const group of cells.values()) {
    assert.ok(group.size >= 2)
    for (const takes of group.values()) assert.ok(takes.length >= 2)
  }
  assert.ok(JSON.stringify(kit).length < 10000000)
})

test('the chart controls form, touch, transitions, ringing endings and silence', () => {
  const notes = drummer(chart)
  assert.deepEqual(notes, drummer(chart))
  assert.notDeepEqual(notes, drummer(chart, { seed: 7 }))
  assert.deepEqual(drummer(bars('hook', 0)), [])
  const mean = (notes) => notes.reduce((sum, n) => sum + n.velocity, 0) / notes.length
  const intro = drummer(bars('intro', 0.18))
  const verse = drummer(bars('verse', 0.45))
  const hook = drummer(bars('hook', 0.82))
  assert.ok(mean(intro) < mean(verse) && mean(verse) < mean(hook))
  assert.ok(intro.length < verse.length)
  assert.ok(verse.some((n) => n.key === 37) && hook.some((n) => n.key === 38))
  assert.ok(hook.some((n) => n.key === 51) && !verse.some((n) => n.key === 51))
  assert.ok(hook.every((n) => ![43, 48].includes(n.key)))
  const end = notes.filter((n) => n.at > 4 * (chart.length - 2) - 0.1)
  assert.deepEqual(end.map((n) => n.key).sort(), [36, 49])
  assert.ok(end.every((n) => n.at < 4 * (chart.length - 2) + 0.08))
  const keys = new Set(kit.map((z) => z.key))
  for (const [i, n] of notes.entries()) {
    assert.ok(n.at >= 0 && n.at < chart.length * 4 && (!i || notes[i - 1].at <= n.at))
    assert.ok(n.velocity > 0 && n.velocity <= 1 && keys.has(n.key))
  }
})

test('sixteenth swing and human touch are independent and playable with four limbs', () => {
  const exact = drummer(chart, { swing: 0, humanize: 0 })
  const swing = drummer(chart, { swing: 0.23, humanize: 0 })
  const played = drummer(chart, { swing: 0, humanize: 1 })
  assert.equal(exact.length, swing.length)
  assert.equal(played.length, exact.length)
  const hands = new Map()
  const foot = new Set()
  for (const [i, n] of exact.entries()) {
    assert.equal((n.at * 4) % 1, 0)
    const delay = (n.at * 4) % 2 ? 0.0575 : 0
    assert.ok(Math.abs(n.at + delay - swing[i].at) < 1e-6)
    if (n.key === 36 || n.key === 44) {
      assert.ok(!foot.has(n.at + '/' + n.key))
      foot.add(n.at + '/' + n.key)
    } else {
      hands.set(n.at, (hands.get(n.at) ?? 0) + 1)
    }
  }
  assert.ok(Math.max(...hands.values()) <= 2)
  assert.ok(played.every((n, i) => Math.abs(n.at - exact[i].at) < 0.07))
  assert.ok(played.some((n, i) => Math.abs(n.at - exact[i].at) > 0.022))
})

function play(keys, velocity, seconds = 1) {
  const rate = 44100
  const out = new Float32Array(rate * seconds * 2)
  const events = keys.map((key, i) => ({ kind: 'studioKit', at: i / 4, key, velocity, duration: 0.1 }))
  renderPlayers(out, events, rate, 21, false, 0)
  return out
}
const energy = (samples) => samples.reduce((sum, x) => sum + x * x, 0)

test('real player alternates hits with random detuning disabled and damps a ringing open hat', () => {
  const cymbal = play([46], 0.67)
  const damped = play([46, 44], 0.67)
  assert.deepEqual(cymbal.slice(0, 20000), damped.slice(0, 20000))
  assert.ok(energy(cymbal.slice(72000)) > 0.001)
  assert.equal(energy(damped.slice(72000)), 0)
  const hats = play([42, 42, 42, 42, 42], 0.38, 2)
  const hits = Array.from({ length: 5 }, (_, i) => hats.slice(i * 22050 + 3000, i * 22050 + 7000))
  assert.equal(new Set(hits.map((h) => createHash('sha256').update(h).digest('hex'))).size, 4)
  assert.deepEqual(hits[0], hits[4])
  assert.ok(energy(play([38], 0.82)) > 5 * energy(play([38], 0.2)))
})
