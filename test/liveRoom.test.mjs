import test from 'node:test'
import assert from 'node:assert/strict'
import { liveRoom, liveRoomControls } from '../src/studio/liveRoom.js'

const rate = 48000
function impulse(options, { at = 0, hz = rate, seconds = 1.45, left = 1, right = 1 } = {}) {
  const a = new Float32Array(Math.ceil(seconds * hz) * 2)
  a[at * 2] = left
  a[at * 2 + 1] = right
  liveRoom(a, hz, { send: 1, ...options })
  // Verify the original transient survives untouched in both channels.
  assert.equal(a[at * 2], left)
  assert.equal(a[at * 2 + 1], right)
  a[at * 2] = a[at * 2 + 1] = 0
  return a
}

function stats(a, from = 0, to = a.length / 2 / rate) {
  let l = 0,
    r = 0,
    cross = 0,
    m4 = 0
  const start = 2 * Math.round(rate * from),
    end = 2 * Math.round(rate * to)
  for (let i = start; i < end; i += 2) {
    const x = a[i],
      y = a[i + 1]
    l += x * x
    r += y * y
    cross += x * y
    m4 += x * x * (x * x) + y * y * (y * y)
  }
  return {
    l,
    r,
    power: l + r,
    correlation: cross / Math.sqrt(l * r),
    kurtosis: (m4 * (end - start)) / (l + r) ** 2,
  }
}

function almostEqual(a, b, tolerance = 1e-7) {
  assert.equal(a.length, b.length)
  let error = 0
  for (let i = 0; i < a.length; i++) error = Math.max(error, Math.abs(a[i] - b[i]))
  assert.ok(error < tolerance, 'Maximum discrepancy ' + error)
}

test('live room returns the supplied stereo buffer, preserves silence and bypasses zero sends', () => {
  const dry = Float32Array.from({ length: 12346 }, (_, i) => Math.sin(i * 0.035))
  const copy = dry.slice()
  assert.equal(liveRoom(copy, rate, { send: 0 }), copy)
  assert.deepEqual(copy, dry)
  const silence = new Float32Array(12346)
  assert.deepEqual(liveRoom(silence, 44100), new Float32Array(12346))
  assert.throws(() => liveRoom([0, 0], rate), /stereo/)
  assert.throws(() => liveRoom(new Float32Array(3), rate), /stereo/)
  assert.throws(() => liveRoom(dry, 0), /sample rate/)
  for (const [k, [min, max]] of Object.entries(liveRoomControls)) {
    for (const bad of [NaN, min - 1, max + 1])
      assert.throws(() => liveRoom(dry, rate, { [k]: bad }), new RegExp(k))
  }
  assert.deepEqual(dry, copy)
})

test('left and right walls mirror the stage, retain stereo sources and move with depth', () => {
  const config = { position: -0.8, depth: 0.25, balance: 0 }
  const left = impulse(config)
  const right = impulse({ ...config, position: 0.8 })
  const reflected = Float32Array.from(left, (_, i) => right[i ^ 1])
  almostEqual(left, reflected)
  assert.ok(stats(left).l > 1.4 * stats(left).r)
  assert.ok(stats(left, 0.12, 0.5).power < 1e-20)
  const far = impulse({ ...config, depth: 0.9 })
  const first = (a) => a.findIndex((v) => Math.abs(v) > 1e-6)
  assert.ok(first(far) < first(left))
  const side = impulse(config, { right: -1 })
  assert.ok(stats(side).power > 0.2)
  const monoWet = impulse({ width: 0 }, { left: 0.5, right: 1 })
  assert.ok(monoWet.every((v, i) => v === monoWet[i ^ 1]))
})

test('predelay and non-aligned track starts shift reflections and late energy by the exact number of frames', () => {
  for (const hz of [44100, 48000]) {
    const opts = { position: 0.32, depth: 0.58, size: 1.8, predelay: 0 }
    const a = impulse(opts, { hz, seconds: 0.63 })
    const at = 2043
    const b = impulse({ ...opts, predelay: 60 }, { hz, at, seconds: 0.63 })
    const offset = 2 * (at + Math.round(0.06 * hz))
    assert.ok(b.subarray(0, offset).every((v) => v === 0))
    almostEqual(b.subarray(offset), a.subarray(0, b.length - offset))
  }
})

test('independent stems superpose and preserve the dry source at different send gains', () => {
  const input = Float32Array.from({ length: 63428 }, (_, n) =>
    n < 20000 ? 0.17 * Math.sin(n * n * 0.000026) : 0,
  )
  const other = Float32Array.from(input, (_, n) => (n < 34000 ? 0.23 * Math.cos(n * 0.07 + (n % 701)) : 0))
  const sum = Float32Array.from(input, (v, i) => v + other[i])
  const options = { position: 0.19, depth: 0.5, send: 0.32 }
  const print = (a, send = options.send) => liveRoom(a.slice(), rate, { ...options, send })
  const x = print(input),
    y = print(other)
  assert.deepEqual(print(input), x)
  almostEqual(
    print(sum),
    Float32Array.from(x, (v, i) => v + y[i]),
  )
  almostEqual(
    print(input, 0.16),
    Float32Array.from(x, (v, i) => (v + input[i]) * 0.5),
  )
  // The original dry stem is available for later edits or another print.
  assert.notDeepEqual(input, x)
})

// One-octave band-pass, followed by reverse integration of both channels.
// Extrapolate the interval between -5 and -35 dB to 60 dB.
function t30(a, hz) {
  const omega = (2 * Math.PI * hz) / rate
  const alpha = Math.sin(omega) / (2 * Math.SQRT2)
  const g = 1 / (1 + alpha)
  const e = new Float64Array(a.length / 2)
  for (let ch = 0; ch < 2; ch++) {
    let p = 0,
      q = 0
    for (let i = ch; i < a.length; i += 2) {
      const x = a[i] * alpha * g
      const y = x + p
      p = q + 2 * Math.cos(omega) * g * y
      q = -x - (1 - alpha) * g * y
      e[i >> 1] += y * y
    }
  }
  for (let i = e.length - 2; i >= 0; i--) e[i] += e[i + 1]
  const frame = (db) => e.findIndex((v) => v <= e[0] * 10 ** (-db / 10))
  return (2 * (frame(35) - frame(5))) / rate
}

test('late field is dense, decorrelated and frequency dependent with adjustable decay', () => {
  const ir = impulse({ balance: 1 })
  assert.equal(stats(ir, 0, 0.012).power, 0)
  for (let i = 0; i < 6; i++) {
    const s = stats(ir, 0.04 + 0.025 * i, 0.065 + 0.025 * i)
    assert.ok(Math.abs(s.correlation) < 0.32)
    assert.ok(s.kurtosis > 2.1 && s.kurtosis < 4.6)
  }
  const mid = t30(ir, 500),
    top = t30(ir, 8000)
  assert.ok(mid > 0.82 && mid < 1.05)
  assert.ok(top > 0.45 && top < 0.78)
  assert.ok(t30(impulse({ balance: 1, damping: 1 }), 8000) < top * 0.7)
  assert.ok(t30(impulse({ balance: 1, damping: 0 }), 8000) > top * 1.28)
  assert.ok(t30(impulse({ balance: 1, decay: 0.36 }), 500) < 0.4)
  assert.ok(t30(impulse({ balance: 1, decay: 2.4 }, { seconds: 3 }), 500) > 2)
  assert.ok(stats(ir, 1.15, 1.4).power < 1e-7)
})

test('the low cut removes room buildup while leaving the source untouched', () => {
  const low = Float32Array.from(
    { length: rate },
    (_, i) => 0.5 * Math.sin(((i >> 1) * 2 * Math.PI * 77) / rate),
  )
  function wet(hz) {
    const out = liveRoom(low.slice(), rate, { send: 0.25, lowCut: hz })
    return stats(
      Float32Array.from(out, (v, i) => v - low[i]),
      0.25,
      0.48,
    ).power
  }
  assert.ok(wet(450) < 0.005 * wet(35))
})

test('a production routes only participating tracks through the room and refreshes the mix cache', async () => {
  const { blank } = await import('../src/engine.js')
  const { production, compile, track, cue } = await import('../src/studio/plan.js')
  const { renderTrack } = await import('../src/studio/synth.js')
  const { mix } = await import('../src/studio/audio.js')
  const s = blank()
  const mic = { position: -0.26, depth: 0.36, send: 0.19 }
  const room = { size: 1.1, decay: 0.95, lowCut: 115 }
  const phrase = cue('intro', 'keys', 0.15, 0.43, { notes: [55, 70] })
  s.production = production(s, {
    seconds: 2,
    bpm: 88,
    liveRoom: room,
    tracks: [track('piano', 'Grand Piano', [phrase], { mic, send: 0 })],
  })
  assert.throws(
    () => compile({ ...s, production: { ...s.production, liveRoom: { ...room, position: 0 } } }),
    /room parameter/,
  )
  const plan = compile(s)
  const [t] = plan.tracks
  const dry = renderTrack(plan, { ...t, mic: undefined })
  assert.deepEqual(dry, renderTrack(plan, { ...t, mic: { send: 0 } }))
  const printed = renderTrack(plan, t)
  assert.notDeepEqual(dry, printed)
  assert.deepEqual(printed, liveRoom(dry, rate, { ...room, ...mic }))
  const cache = new Map()
  const first = mix(plan, { cache }).audio
  const changed = { ...plan, liveRoom: { ...room, decay: 1.6 } }
  const second = mix(changed, { cache }).audio
  assert.notDeepEqual(first, second)
  assert.deepEqual(second, mix(changed).audio)
})
