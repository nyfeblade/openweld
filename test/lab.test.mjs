import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, validate, geometry, applyOps } from '../src/engine.js'
import { echoes } from '../src/collection/echoes.js'
import { flight, expedition } from '../src/lab/game.js'
import { mergeProjects } from '../src/lab/history.js'
import { reviewCamera } from '../src/lab/review.js'
import { listen, bands, motion } from '../src/lab/checks.js'
import { compile, production } from '../src/studio/plan.js'
import { mix } from '../src/studio/audio.js'
import { toPCM } from '../src/studio/synth.js'

const ball = (id, p) => ({
  op: 'add',
  node: { kind: 'mesh', id, geo: { type: 'sphere', radius: 0.45 }, mat: 'Porcelain', p },
})
const stage = () => applyOps(blank(), [ball('hero', [0, 2, 0])])
test('procedural fields are deterministic, finite and bounded', () => {
  for (const d of [
    { type: 'terrain', segments: 24 },
    { type: 'arbor', levels: 4 },
    { type: 'scatter', pattern: 'street', source: { type: 'box' } },
  ]) {
    const g = geometry({ ...d, seed: 1 }),
      p = g.attributes.position.array
    assert(p.every(Number.isFinite))
    assert.deepEqual(p, geometry({ ...d, seed: 1 }).attributes.position.array)
    assert.notDeepEqual(p, geometry({ ...d, seed: 52 }).attributes.position.array)
  }
  assert.throws(() => geometry({ type: 'arbor', levels: 24 }))
  assert.throws(() => geometry({ type: 'terrain', span: 0 }))
  assert.throws(() => geometry({ type: 'scatter', source: { type: 'sphere' }, count: 1e7 }))
})
test('drop simulation bakes stable contacts, sound and buoyancy atomically', () => {
  const doc = stage(),
    op = { op: 'simulate', bodies: [{ id: 'hero', radius: 0.45, material: 'glass', density: 0.4 }] }
  const dry = applyOps(doc, [op])
  const poses = dry.clips[0].keys.hero
  assert.equal(poses.length, 97)
  assert(poses.every((k) => k.p[1] >= 0.45))
  const cue = compile(dry).tracks[0].cues[0]
  assert.equal(cue.material, 'glass')
  assert(Math.abs(cue.time - Math.sqrt(3.1 / 9.81)) < 0.03)
  assert(listen(dry).report.peakDB > -60)
  const wet = applyOps(doc, [{ ...op, fluid: 1.8, sound: false }])
  assert(wet.clips[0].keys.hero.at(-1).p[1] > 1.2)
  assert.equal(wet.production, undefined)
  assert.throws(() => applyOps(dry, [op]), /position keys/)
  assert.throws(() => applyOps(doc, [{ ...op, bodies: [{ id: 'hero', radius: -1 }] }]))
  assert.deepEqual(doc.clips[0].keys, {})
})
test('constrained bodies, momentum transfer and probe reports', () => {
  const doc = applyOps(stage(), [ball('twin', [1.4, 2, 0])])
  const drop = {
    op: 'simulate',
    sound: false,
    bodies: [{ id: 'hero', v: [2, 0, 0] }, { id: 'twin' }],
    gravity: [0, 0, 0],
  }
  const result = applyOps(doc, [drop])
  assert(result.clips[0].keys.twin.at(-1).p[0] > 2)
  const a = motion(result, { ground: 2, ids: ['hero'] }).probes[0]
  assert(a.slip > 0 && a.peakSpeed > 0)
  const pair = applyOps(doc, [
    {
      ...drop,
      bodies: [{ id: 'hero', mass: 0 }, { id: 'twin' }],
      springs: [{ a: 'hero', b: 'twin', rest: 1 }],
    },
  ])
  assert(pair.clips[0].keys.twin.at(-1).p[0] < 1.4)
})
test('alternate framing clears an actual obstruction and respects cut boundaries', () => {
  const doc = applyOps(stage(), [
    ball('wall', [0, 2, 2]),
    { op: 'shot', time: 0, props: { field: 3, aim: [0, 0, 0], follow: 'hero', tilt: 0 } },
    { op: 'shot', time: 2, props: { field: 4, cut: true, aim: [0, 0, 0], follow: 'hero', yaw: 90 } },
  ])
  const r = reviewCamera(doc, { repair: true })
  assert.equal(r.entries[0].blocked.length, 9)
  assert.equal(r.ops.length, 1)
  const fixed = applyOps(doc, r.ops)
  assert.equal(reviewCamera(fixed).entries[0].blocked.length, 0)
  assert.equal(fixed.production.shots[1].yaw, 90)
  assert.equal(doc.production.shots[0].yaw, undefined)
})
test('sample zones transfer recordings, select by pitch and velocity and reject malformed data', () => {
  const doc = blank(),
    tone = toPCM(Float32Array.from({ length: 2400 }, (_, i) => Math.sin(i * 0.09) * 0.52)),
    quiet = toPCM(new Float32Array(2400))
  doc.production = production(doc, {
    seconds: 2,
    tracks: [
      {
        id: 'recordings',
        mute: true,
        cues: ['a', 'b', 'c'].map((id, i) => ({
          id,
          kind: 'sample',
          pcm: i === 1 ? tone : quiet,
          time: 0,
          duration: 0.05,
        })),
      },
      {
        id: 'piano',
        cues: [{ id: 'note', time: 0.1, duration: 0.08, kind: 'felt', notes: [60], velocity: 1 }],
      },
    ],
  })
  const op = {
    op: 'sampler',
    track: 'piano',
    zones: ['a', 'b', 'c'].map((cue, i) => ({
      track: 'recordings',
      cue,
      root: i === 2 ? 67 : 60,
      strength: i === 0 ? 0.3 : 1,
    })),
  }
  const mapped = applyOps(doc, [op])
  assert(mix(compile(mapped)).report.peakDB > -30)
  for (const props of [{ velocity: 0.3 }, { notes: [67] }])
    assert.equal(
      mix(compile(applyOps(mapped, [{ op: 'cue', track: 'piano', id: 'note', props }]))).report.audible,
      null,
    )
  assert.throws(() => applyOps(doc, [{ ...op, zones: [{ root: 60, cue: 'unknown', track: 'recordings' }] }]))
  assert.equal(doc.production.tracks[1].zones, undefined)
})
test('spectrum distinguishes low and high energy, new instruments reach the master', () => {
  const tone = (hz) =>
    Float32Array.from({ length: 9600 }, (_, i) => Math.sin((Math.floor(i / 2) * Math.PI * hz) / 24000))
  assert(bands(tone(80))[0] > bands(tone(8100))[0])
  for (const kind of ['string', 'grains', 'morph']) {
    const doc = blank()
    doc.production = production(doc, {
      seconds: 2,
      tracks: [{ id: 'voice', cues: [{ id: 'n', kind, time: 0, duration: 1, notes: [60] }] }],
    })
    assert(listen(doc).report.peakDB > -45)
  }
})
test('merge preserves independent edits and detects deletion conflicts', () => {
  const doc = stage(),
    a = applyOps(doc, [{ op: 'set', id: 'hero', props: { p: [2, 3, 4] } }]),
    b = applyOps(doc, [{ op: 'set', id: 'hero', props: { s: [2, 2, 2] } }])
  const m = mergeProjects(doc, a, b)
  assert.deepEqual(m.conflicts, [])
  assert.deepEqual(m.doc.nodes[0].p, [2, 3, 4])
  assert.deepEqual(m.doc.nodes[0].s, [2, 2, 2])
  assert(mergeProjects(doc, a, blank()).conflicts.length)
  assert.deepEqual(doc.nodes[0].p, [0, 2, 0])
})
test('Echoes covers three minutes in one editable project', () => {
  const doc = validate(echoes())
  assert.equal(doc.production.shots.filter((k) => k.cut).length, 22)
  assert.equal(compile(doc).tracks.length, 10)
  assert.deepEqual(compile(doc).issues, [])
  assert.equal(doc.clips[0].end, 4320)
  assert.throws(() => applyOps(doc, [{ op: 'production', props: { seconds: 181 } }]))
  const report = reviewCamera(doc, { samples: 9, angles: [] })
  assert(report.entries.every((e) => !e.blocked.length))
})
test('expedition can be won or lost and pauses without skipping gates', () => {
  const game = expedition()
  const play = flight(game)
  play.advance(1)
  assert.equal(play.state.elapsed, 0)
  play.state.phase = 'playing'
  for (let i = 0; i < 3600 && play.state.phase === 'playing'; i++) {
    const gate = play.list.find((e) => !e.done && e.kind === 'gate')
    play.advance(1 / 60, gate ? [0, 1].map((j) => (gate.p[j] - play.state.p[j]) * 2) : [0, 0])
  }
  assert.equal(play.state.phase, 'won')
  const miss = flight(game)
  miss.state.phase = 'playing'
  for (let i = 0; i < 700; i++) miss.advance(0.1, [-1, -1])
  assert.equal(miss.state.phase, 'lost')
  assert.throws(() => applyOps(blank(), [{ op: 'game', props: game }]))
})
test('navigation keeps an inflated clearance and rejects an occupied goal', () => {
  const doc = applyOps(stage(), [ball('wall', [2, 2, 0])])
  const op = { op: 'navigate', id: 'hero', to: [4, 0], avoid: ['wall'], cell: 0.25, clearance: 0.5 }
  const keys = applyOps(doc, [op]).clips[0].keys.hero
  assert(keys.some((k) => Math.abs(k.p[2]) > 1))
  assert.deepEqual(keys.at(-1).p, [4, 2, 0])
  assert.throws(() => applyOps(doc, [{ ...op, to: [2, 0] }]))
  assert.equal(doc.clips[0].keys.hero, undefined)
})
test('game state transitions drive sounds and visibility', () => {
  const g = expedition()
  g.entities = [{ p: [0, 2.4, 22.96], radius: 1, kind: 'gate' }]
  g.required = 1
  g.rules = [
    { event: 'gate', from: 'start', next: 'open', message: 'Go', node: 'door', visible: false, sound: 660 },
  ]
  const { advance, state } = flight(g)
  state.phase = 'playing'
  assert.deepEqual(advance(0.1), ['gate', 660])
  assert.equal(state.mode, 'open')
  assert.equal(state.visibility.get('door'), false)
  assert.equal(state.message, 'Go')
})

import { irradiance } from '../src/lab/irradiance.js'
import { build, dispose, exportAsset } from '../src/engine.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { examples } from '../src/node.js'
test('horizon transfer distinguishes exposed sky, blocked sun and warm secondary light', async () => {
  const heights = new Float32Array(121)
  for (let i = 0; i < 11; i++) heights[11 * i + 6] = 5
  const albedo = Float32Array.from({ length: 363 }, (_, i) => [0.7, 0.12, 0][i % 3])
  const args = { width: 11, depth: 11, heights, sun: [1, 0.35, 0], albedo }
  const dark = irradiance({ ...args, bounces: 0 })
  const lit = irradiance(args)
  assert.equal(lit.direct[60], 0)
  assert.equal(lit.direct[62], 1)
  assert.ok(lit.sky[60] < lit.sky[61])
  assert.equal(dark.bounce[180], 0)
  assert.ok(lit.bounce[180] > lit.bounce[181] && lit.bounce[181] > lit.bounce[182])
  assert.throws(() => irradiance({ ...args, sun: [1, 0, 1] }))
  assert.throws(() => irradiance({ ...args, bounces: 8 }))
  const scene = applyOps(stage(), [
    {
      op: 'add',
      node: {
        kind: 'mesh',
        id: 'Baked',
        mat: 'Porcelain',
        geo: { type: 'terrain', segments: 32, lighting: { sun: [1, 0.25, 0] } },
      },
    },
  ])
  const model = build(scene)
  try {
    const { hero, Baked } = model.objects
    assert.ok(Baked.material.vertexColors && !hero.material.vertexColors)
    const colors = Baked.geometry.attributes.color
    assert.equal(colors.count, 33 * 33)
    assert.ok(colors.array.every((v) => v >= 0 && v <= 1) && colors.array.some((v) => v < 0.9))
    const file = await exportAsset(model, 'glb')
    const glb = await new GLTFLoader().parseAsync(file.buffer, '')
    const loaded = glb.scene.getObjectByName('Baked')
    assert.ok(loaded.material.vertexColors)
    assert.deepEqual(loaded.geometry.attributes.color.array, colors.array)
    assert.ok(!glb.scene.getObjectByName('hero').material.vertexColors)
  } finally {
    dispose(model)
  }
})

test('the built-in soundscape opens as independent, editable Foley tracks', () => {
  const session = examples.breakwater()
  const plan = compile(session)
  assert.equal(plan.tracks.length, 17)
  assert.equal(plan.seconds, 28)
  assert.ok(plan.tracks.some((t) => t.cues.some((q) => q.kind === 'foley' && q.path)))
  session.production.tracks.length = 0
  assert.equal(examples.breakwater().production.tracks.length, 17)
})
