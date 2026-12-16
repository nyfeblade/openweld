import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { blank, validate } from '../src/engine.js'
import { mix, audioFile, meter, rate } from '../src/studio/audio.js'
import { compile, production, track, cue } from '../src/studio/plan.js'
import { soundCatalog, arrange } from '../src/studio/craft.js'
import { toPCM } from '../src/studio/synth.js'
import { propagate } from '../src/studio/space.js'
import { measureModes } from '../src/studio/modal.js'
const plan = (effects, seconds = 3) => {
  const doc = blank()
  doc.production = arrange(doc, { action: 'design', effects, seconds, seed: 29554 })
  validate(doc)
  return compile(doc)
}
const energy = (a) => a.reduce((n, x) => n + x * x, 0)
const crossings = (a, c, begin, end) => {
  let count = 0
  for (let i = Math.round(begin * rate) * 2 + c; i < Math.round(end * rate) * 2; i += 2)
    if (a[i] < 0 && a[i + 2] >= 0) count++
  return count / (end - begin)
}
test('all Foley models reach the master with deterministic, non-clipping takes', () => {
  for (const foley of Object.keys(soundCatalog().foley)) {
    const p = plan([{ foley, duration: 0.89 }])
    const a = mix(p)
    assert.ok(a.report.rmsDB > -48, foley)
    assert.equal(a.report.clipped, 0, foley)
    assert.ok(a.report.dcDB < -40, foley)
  }
  const p = plan([{ foley: 'walk', material: 'wood', space: 'hall' }])
  assert.deepEqual(mix(p).audio, mix(p).audio)
  assert.notDeepEqual(mix(p).audio, mix(p, { variant: 1 }).audio)
})
test('material, dimensions, absorption, surface texture and power change the dry source', () => {
  const raw = (foley, opts) => mix(plan([{ foley, duration: 0.8, space: 'dry', ...opts }], 2)).audio
  const glass = raw('strike', { material: 'glass' })
  assert.ok(energy(glass.subarray(rate)) > 500 * energy(raw('strike', { material: 'wood' }).subarray(rate)))
  assert.ok(
    energy(glass.subarray(rate)) > 10 * energy(raw('strike', { material: 'glass', loss: 1 }).subarray(rate)),
  )
  const large = raw('strike', { material: 'glass', sizeFactor: 2 })
  assert.ok(crossings(large, 0, 0.5, 0.8) < 0.61 * crossings(glass, 0, 0.5, 0.8))
  assert.notDeepEqual(raw('scrape', { roughness: 0.05 }), raw('scrape', { roughness: 0.95 }))
  assert.ok(energy(raw('turbine', { activity: [0.2] })) * 4 < energy(raw('turbine', { activity: [0.91] })))
})
test('moving sound travels at finite speed and pitch follows radial motion', () => {
  const tone = Float32Array.from({ length: rate * 2 }, (_, i) => Math.sin((2 * Math.PI * 550 * i) / rate))
  const near = propagate(tone, { space: 'dry' })
  const far = propagate(tone, { distance: 34.3 })
  assert.equal(energy(far.subarray(0, 9598)), 0)
  assert.ok(energy(far) > 0 && energy(far) < energy(near) / 20)
  const pass = propagate(tone, {
    path: [
      [-80, 0, 3],
      [80, 0, 3],
    ],
  })
  assert.ok(crossings(pass, 0, 0.44, 0.76) > 690)
  assert.ok(crossings(pass, 1, 1.33, 1.8) < 475)
  const energyLR = (ch, t) =>
    energy(pass.subarray(t * rate * 2, (t + 0.1) * rate * 2).filter((_, i) => i % 2 === ch))
  assert.ok(energyLR(0, 0.5) > energyLR(1, 0.5) * 10)
  assert.ok(energyLR(1, 1.5) > energyLR(0, 1.5) * 10)
})
test('room tails are causal, stereo, damped and bypassable', () => {
  const source = new Float32Array(rate * 0.1)
  source[0] = 1
  const dry = propagate(source, { space: 'dry' })
  const wet = propagate(source, { space: 'hall' })
  const blocked = propagate(source, { space: 'hall', occlusion: 1 })
  assert.ok(energy(wet.subarray(rate * 0.3)) > 0)
  assert.ok(energy(wet.subarray(rate * 2)) < 0.001 * energy(wet.subarray(0, rate * 0.3)))
  assert.notEqual(wet[2100], wet[2101])
  assert.ok(energy(blocked) < energy(wet) * 0.5)
  assert.deepEqual(dry, propagate(source, { space: 'hall', reflections: 0 }))
})
test('modal capture estimates independent decay and stores portable modes, never dependent PCM', () => {
  const data = Float32Array.from({ length: rate }, (_, i) =>
    [440, 740, 1296].reduce(
      (sum, f, j) =>
        sum + (Math.sin((2 * Math.PI * f * i) / rate) * Math.exp(-i / rate / (0.15 + 0.17 * j))) / (j + 3),
      0,
    ),
  )
  const modes = measureModes(data)
  for (const [j, hz] of [440, 740, 1296].entries()) {
    assert.ok(Math.abs(modes[j][0] - hz) < 2)
    assert.ok(Math.abs(modes[j][1] - (0.15 + 0.17 * j)) < 0.015)
  }
  const d = blank()
  d.production = production(d, {
    tracks: [track('mic', 'Recording', [cue('tap', 'sample', 0, 1, { pcm: toPCM(data) })])],
  })
  d.production = arrange(d, {
    action: 'design',
    replace: true,
    effects: [{ foley: 'drop', capture: { track: 'mic', cue: 'tap' } }],
  })
  assert.equal(d.production.tracks.length, 1)
  const q = d.production.tracks[0].cues[0]
  assert.equal(q.pcm, undefined)
  assert.ok(Math.abs(q.modes[0][0] - 440) < 2)
  assert.ok(mix(compile(d)).report.rmsDB > -45)
  assert.throws(() => measureModes(new Float32Array(4096)), /tap/)
})
test('motion follows a keyed scene object, preserving the timeline binding', () => {
  const d = blank()
  d.nodes = [{ id: 'Cart', p: [0, 0, 0] }]
  d.clips[0].keys.Cart = [
    { f: 0, p: [-3, 0, 1] },
    { f: d.clips[0].end, p: [3, 0, 1] },
  ]
  d.production = arrange(d, {
    action: 'design',
    seconds: 2,
    effects: [{ foley: 'turbine', node: 'Cart', follow: true, listener: [1, 0, 0], duration: 2 }],
  })
  d.production.mode = 'orbit'
  const p = compile(d)
  const q = p.tracks[0].cues[0]
  assert.ok(q.path.length > 12)
  assert.deepEqual(q.path[0], [-4, 0, 1])
  assert.ok(q.path.at(-1)[0] > 1.9)
  assert.ok(mix(p).report.rmsDB > -40)
  assert.equal(d.production.tracks[0].cues[0].path, undefined)
})
test('mono game emitters have real loop seams, independent dry sources and a matching manifest', () => {
  const p = plan([
    { foley: 'wind', duration: 1, gameLoop: true, space: 'hall' },
    { foley: 'drop', duration: 1.2 },
  ])
  const zip = unzipSync(audioFile(p, 'zip', { foleyBank: true }))
  const info = JSON.parse(new TextDecoder().decode(zip['Bank.json']))
  assert.equal(info.events.length, 2)
  for (const [i, e] of info.events.entries()) {
    assert.equal(e.loop, !i)
    const data = zip[e.file],
      view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    assert.equal(view.getUint16(22, true), 1)
    assert.equal(view.getUint32(24, true), 48000)
    assert.equal(view.getUint16(34, true), 16)
    assert.equal(data.length, e.frames * 2 + 44)
    const samples = Float32Array.from({ length: e.frames }, (_, i) => view.getInt16(i * 2 + 44, true) / 32768)
    assert.ok(Math.abs(meter(samples).peakDB + 2) < 0.005)
    if (e.loop) {
      assert.ok(Math.abs(samples[0] - samples.at(-1)) < 0.17)
      assert.ok(energy(samples.subarray(0, 60)) > 0.01)
    } else assert.equal(samples.at(-1), 0)
  }
  const clean = plan([{ foley: 'wind', duration: 1, gameLoop: true, space: 'dry' }])
  assert.deepEqual(
    unzipSync(audioFile(clean, 'zip', { foleyBank: true }))[info.events[0].file],
    zip[info.events[0].file],
  )
})
test('invalid paths, modal profiles and malformed settings fail before rendering', () => {
  for (const bad of [
    { foley: 'unknown' },
    { foley: ['wind'] },
    { space: ['dry'] },
    { hardness: 1.1 },
    { density: NaN },
    { path: [] },
    {
      path: [
        [1, 2, 3],
        [399, 0, 4],
      ],
      duration: 0.1,
    },
    { activity: [1, 2] },
    { space: 'void' },
    { modes: [[900, 0, 1]] },
    { gameLoop: 'true' },
    { follow: true },
  ]) {
    assert.throws(() => plan([{ foley: 'strike', ...bad }]))
  }
  const doc = blank()
  assert.throws(
    () => arrange(doc, { action: 'design', effects: [{ foley: 'strike', capture: { track: 'missing' } }] }),
    /recorded/,
  )
})
test('recordings keep their stereo image by default and enter the propagation path on request', () => {
  const d = blank()
  const signal = Float32Array.from({ length: rate * 0.25 }, (_, i) => 0.7 * Math.sin(i * 0.062))
  const rec = cue('a', 'sample', 0, 0.25, {
    pcm: toPCM(signal),
    pcmRight: toPCM(new Float32Array(signal.length)),
  })
  d.production = production(d, { seconds: 2, tracks: [track('mic', 'Recorded tap', [rec], { send: 0 })] })
  const dry = mix(compile(d)).audio
  assert.equal(energy(dry.filter((v, i) => i % 2)), 0)
  rec.space = 'hangar'
  rec.path = [
    [1, 0, 1],
    [3, 0, 1],
  ]
  const wet = mix(compile(d)).audio
  assert.ok(energy(wet.filter((v, i) => i % 2)) > 0)
  assert.ok(energy(wet.subarray(rate)) > 0)
  assert.ok(compile(d).issues.some((x) => x.includes('mic/a')))
  delete rec.path
  delete rec.space
  assert.deepEqual(mix(compile(d)).audio, dry)
})

import { arrive, reflections, validateStage } from '../src/studio/acousticField.js'
test('solve receiver position at arrival and bound acoustic geometry', () => {
  const stage = {
    listener: [
      [0, 0, 0, 0, 0],
      [1, 0, 0, -34.3, 0],
    ],
    boxes: [],
  }
  validateStage(stage)
  assert.ok(Math.abs(arrive([0, 0, -34.3], stage, 0).distance / 343 - 1 / 11) < 1e-5)
  assert.ok(arrive([0, 0, -4], { listener: [[0, 0, 0, 0, 90]], boxes: [] }, 0).side > 0.99)
  assert.throws(
    () =>
      validateStage({
        ...stage,
        listener: [
          [0, 0, 0, 0, 0],
          [1, 0, 0, 161, 0],
        ],
      }),
    /150/,
  )
  assert.throws(() => validateStage({ ...stage, boxes: Array(49).fill({}) }), /48/)
  assert.throws(
    () => validateStage({ ...stage, boxes: [{ min: [0, 0, 0], max: [1, 1, 1], material: 'unknown' }] }),
    /material/,
  )
})
test('moving ears cross a stationary source, finite faces reflect and solid barriers attenuate', () => {
  const tone = Float32Array.from({ length: rate }, (_, i) => Math.sin(i * 0.045))
  const q = { space: 'dry', path: [[0, 1, -4]], reflections: 0 }
  const audio = propagate(tone, q, {
    listener: [
      [0, -3, 1, 0, 0],
      [1, 3, 1, 0, 0],
    ],
    boxes: [],
  })
  const window = (sec, c) =>
    energy(audio.slice(sec * rate * 2, (sec + 0.15) * rate * 2).filter((_, i) => i % 2 === c))
  assert.ok(window(0.1, 0) < window(0.1, 1) && window(0.76, 0) > window(0.76, 1))
  const listener = [[0, 0, 1, 0, 0]]
  const wall = { min: [-2, 0, -3], max: [2, 4, -2], material: 'metal' }
  const unobstructed = propagate(tone, q, { listener, boxes: [] })
  assert.ok(energy(propagate(tone, q, { listener, boxes: [wall] })) < 0.04 * energy(unobstructed))
  const floor = { min: [-10, -1, -10], max: [10, 0, 10], material: 'concrete' }
  const echo = reflections([0, 1, -4], [0, 1, 0], [floor])
  assert.equal(echo.length, 1)
  assert.ok(Math.abs(echo[0].distance - Math.sqrt(20)) < 1e-6)
  assert.equal(reflections([11, 1, -4], [11, 1, 0], [floor]).length, 0)
  assert.notDeepEqual(propagate(tone, { ...q, reflections: 1 }, { listener, boxes: [floor] }), unobstructed)
})
test('changing a wall updates cached track renders without touching the performer', () => {
  const doc = blank()
  const soundstage = { listener: [[0, 0, 1, 0, 0]], boxes: [] }
  const effects = [
    { id: 'fan', foley: 'impeller', path: [[0, 1, -4]], reflections: 0, space: 'dry', duration: 0.8 },
  ]
  doc.production = arrange(doc, { action: 'design', soundstage, effects, seconds: 2 })
  const cache = new Map()
  const clear = mix(compile(doc), { cache }).audio
  doc.production.soundstage.boxes.push({ min: [-4, 0, -3], max: [4, 3, -2], material: 'concrete' })
  const throughWall = mix(compile(doc), { cache }).audio
  assert.ok(energy(throughWall) < 0.025 * energy(clear))
  assert.deepEqual(throughWall, mix(compile(doc)).audio)
})

import { bandLimit, takeTexture } from '../src/studio/texture.js'
test('recorded Foley keeps the trimmed stereo take and credit in a seeded standalone bank', () => {
  const mic = Float32Array.from(
    { length: rate },
    (_, i) => 0.5 * Math.sin(i * 0.04) + 0.04 * Math.sin(i * 0.4),
  )
  const q = cue('bed', 'sample', 0, 0.5, {
    pcm: toPCM(mic),
    pcmRight: toPCM(mic.map((x) => x * 0.22)),
    trim: 0.2,
  })
  const doc = blank()
  doc.production = production(doc, { tracks: [track('mic', 'Sound', [q])] })
  doc.production = arrange(doc, {
    action: 'design',
    seconds: 2,
    replace: true,
    effects: [
      {
        foley: 'vent',
        space: 'dry',
        duration: 1,
        gameLoop: true,
        texture: { track: 'mic', cue: 'bed', speed: 1.25, blend: 0.93, source: 'My recording' },
      },
    ],
  })
  validate(doc)
  const p = compile(doc),
    emitter = p.tracks[0].cues[0]
  assert.equal(atob(emitter.texture.pcm).length, rate)
  const result = mix(p)
  assert.ok(result.report.rmsDB > -42 && result.report.clipped === 0)
  const bank = unzipSync(audioFile(p, 'zip', { foleyBank: true }))
  const manifest = JSON.parse(new TextDecoder().decode(bank['Bank.json']))
  assert.equal(manifest.events[0].source, 'My recording')
  assert.deepEqual(mix(p).audio, result.audio)
  assert.notDeepEqual(mix(p, { variant: 3 }).audio, result.audio)
  emitter.texture.blend = 0
  const plain = mix(p)
  assert.notDeepEqual(plain.audio, result.audio)
  delete emitter.texture
  assert.deepEqual(plain.audio, mix(p).audio)
  assert.throws(() => takeTexture({ ...q, duration: 0.04 }), /0.25/)
  assert.throws(() => takeTexture(q, { speed: 3 }), /speed/)
  assert.throws(() => takeTexture(q, { grain: 0 }), /grain/)
})
test('texture prefilter suppresses foldback above the accelerated Nyquist limit', () => {
  const tone = (hz) => Float32Array.from({ length: 12000 }, (_, i) => Math.sin((2 * Math.PI * i * hz) / rate))
  const keep = tone(2500),
    cut = tone(17400)
  assert.ok(energy(bandLimit(keep, 2)) > 0.97 * energy(keep))
  assert.ok(energy(bandLimit(cut, 2)) < 0.0001 * energy(cut))
})
test('directional sources follow the path tangent or a fixed emitter axis', () => {
  const tone = Float32Array.from({ length: rate }, (_, i) => Math.sin((440 * 2 * Math.PI * i) / rate))
  const q = {
    space: 'dry',
    reflections: 0,
    path: [
      [0, 0, -8],
      [0, 0, -2],
    ],
    directivity: 1,
  }
  for (const stage of [undefined, { listener: [[0, 0, 0, 0, 0]], boxes: [] }]) {
    const front = energy(propagate(tone, q, stage))
    assert.ok(front > 80 * energy(propagate(tone, { ...q, directivity: -1 }, stage)))
    assert.ok(front > 80 * energy(propagate(tone, { ...q, emissionAxis: [0, 0, -1] }, stage)))
  }
  assert.throws(() => plan([{ foley: 'impeller', directivity: 1.1 }]), /directivity/)
  assert.throws(() => plan([{ foley: 'impeller', emissionAxis: [0, 0, 0] }]), /emission/)
})
