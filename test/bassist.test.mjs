import assert from 'node:assert/strict'
import test from 'node:test'
import { bass } from '../src/studio/band/bass/index.js'
import { decodeIMA } from '../src/studio/band/wave.js'
import { renderPlayers } from '../src/studio/band/player.js'
import { bassist } from '../src/studio/bassist.js'

const chord = (section, root, intervals, energy, index = 0, count = 1) => ({
  section, root, intervals, energy, index, count,
})
const progression = [
  [61, [0, 4, 7, 11, 14]], [63, [0, 4, 7, 10, 14]],
  [60, [0, 3, 7, 10]], [65, [0, 3, 7, 10, 14]],
  [70, [0, 3, 7, 10, 14]], [63, [0, 4, 7, 10, 14]],
  [68, [0, 4, 7, 11]], [60, [0, 4, 7, 10]],
]
const section = (name, energy) => progression.map(([key, intervals], i) =>
  chord(name, key, intervals, energy, i, progression.length))
const attack = e => !['noise', 'release'].includes(e.art)
const downbeat = (events, i) => events.find(e => e.art === 'pluck' && Math.abs(e.at - i * 4) < .07)
const rms = x => Math.sqrt(x.reduce((sum, a) => sum + a * a, 0) / x.length)

test('all upright takes decode as 32 kHz mono with controlled gain and a real alternate', () => {
  assert.equal(bass.length, 177)
  assert.ok(bass.reduce((n, s) => n + s.data.length, 0) < 6e6)
  for (let key = 24; key <= 60; key++) {
    const takes = bass.filter(s => s.art === 'pluck' && s.key === key)
    assert.equal(takes.length, key < 45 ? 3 : 2)
    assert.equal(new Set(takes.map(x => x.data)).size, takes.length)
  }
  for (const s of bass) {
    const { left, right, rate } = decodeIMA(s.data)
    assert.equal(left, right)
    assert.equal(rate, 32000)
    assert.ok(Math.abs(s.cents) <= 89)
    const peak = left.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
    assert.ok(peak > .88 && peak < .93)
    assert.ok(Math.abs(left[0]) < .002 && Math.abs(left.at(-1)) < .002)
    if (s.art !== 'pluck') continue
    const body = rms(left.subarray(0, rate)) * s.gain
    assert.ok(body > .1 && body < .18)
  }
})

test('quiet phrases breathe, the hook opens up and the held ending is struck once', () => {
  const quiet = bassist(section('intro', .14)), hook = bassist(section('hook', .8))
  assert.ok(hook.filter(attack).length > 2 * quiet.filter(attack).length)
  assert.ok(downbeat(quiet, 0).velocity < downbeat(hook, 0).velocity * .65)
  assert.deepEqual([...new Set(hook.map(e => e.art))].sort(), ['ghost', 'mute', 'noise', 'pluck', 'release'])
  const silence = section('break', 0)
  assert.deepEqual(bassist(silence), [])
  const ending = bassist([...silence, ...section('end', .32)])
  assert.equal(ending.length, 1)
  assert.ok(ending[0].duration > 3.92 && ending[0].key % 12 === 1)
  assert.deepEqual(bassist([]), [])
})

test('bass follows roots and resolves pickups with playable monophonic note lengths', () => {
  const bars = [...section('verse', .48), ...section('hook', .83), ...section('solo', .72)]
  const line = bassist(bars)
  for (const [i, bar] of bars.entries()) {
    const root = downbeat(line, i)
    assert.equal(root.key % 12, bar.root % 12)
    if (i) assert.ok(Math.abs(root.key - downbeat(line, i - 1).key) <= 7)
  }
  const sounded = line.filter(attack)
  for (const [i, e] of sounded.entries()) {
    assert.ok(e.velocity > 0 && e.velocity <= 1 && e.duration > 0)
    assert.ok(e.key >= 24 && e.key <= 60)
    if (i) assert.ok(sounded[i-1].at + sounded[i-1].duration < e.at)
  }
  const lead = sounded.find(e => Math.abs(e.at - 15.5) < .07)
  assert.equal(Math.abs(lead.key - downbeat(line, 4).key), 1)
  assert.ok(line.some(e => e.bend && Math.abs(e.bend) <= 115 && e.glide > .05 && e.glide < .107))
})

test('swing delays off-sixteenths without shifting the downbeat and seeded feel repeats', () => {
  const bars = section('hook', .81)
  const grid = bassist(bars, { humanize: 0, swing: 0 }).filter(attack)
  const shuffle = bassist(bars, { humanize: 0, swing: .23 }).filter(attack)
  assert.ok(grid.some(e => (e.at * 4) % 2 === 1))
  grid.forEach((e, i) => {
    const off = (e.at * 4) % 2
    assert.ok(Math.abs(shuffle[i].at - e.at - off * .23 / 4) < 1e-8)
  })
  assert.deepEqual(bassist(bars, { seed: 47 }), bassist(bars, { seed: 47 }))
  assert.notDeepEqual(bassist(bars, { seed: 47 }), bassist(bars, { seed: 49 }))
})

test('the actual player renders a repeatable line and lets the fingers be mixed out', () => {
  const rate = 48000, beat = 60 / 88
  const bars = section('hook', .82).slice(0, 4)
  const render = texture => {
    const data = new Float32Array(Math.ceil(4 * bars.length * beat * rate) * 2)
    const notes = bassist(bars).map(e => ({
      ...e, at: e.at * beat, duration: e.duration * beat, kind: 'upright',
    }))
    renderPlayers(data, notes, rate, 47, false, texture)
    return data
  }
  const out = render(1)
  assert.deepEqual(out, render(1))
  assert.notDeepEqual(out, render(0))
  assert.ok(rms(out) > .02)
  assert.ok(out.every(x => Number.isFinite(x) && Math.abs(x) < .92))
})
