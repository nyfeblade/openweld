import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, applyOps, pose, build, dispose } from '../src/engine.js'
import { cameraAt, focusDistance, validateDirection, applyLook } from '../src/director.js'
import { shutterTimes } from '../src/cinema.js'
import { performanceLayer } from '../src/acting.js'
import { cue, track, compile, production, validateProduction } from '../src/studio/plan.js'
import { mix, rate } from '../src/studio/audio.js'
import { toPCM } from '../src/studio/synth.js'
import { reviewFilm } from '../src/lab/direct.js'

function stage() {
  const d = applyOps(
    blank(),
    ['A', 'B', 'Lids', 'Jaw', 'Lips'].map((id, i) => ({
      op: 'add',
      node: {
        id,
        kind: 'group',
        parent: i >= 2 ? 'A' : null,
        p: [i >= 2 ? 0 : i ? 1 : -1, 0, 0],
      },
    })),
  )
  const wave = (time, level) =>
    toPCM(
      Float32Array.from({ length: time * rate }, (_, i) => level * Math.sin((2 * Math.PI * 250 * i) / rate)),
    )
  d.production = production(d, {
    mode: 'director',
    seconds: 3,
    tracks: [
      track('score', 'Melody', [cue('cue', 'sample', 0, 3, { pcm: wave(3, 0.127) })], {
        role: 'music',
        send: 0,
      }),
      track('fx', 'Tone', [cue('cue', 'sample', 0, 3, { pcm: wave(3, 0.037) })], {
        role: 'effects',
        send: 0,
      }),
      track('words', 'Voice', [cue('cue', 'sample', 1, 0.6, { pcm: wave(0.6, 0.15) })], {
        role: 'dialogue',
        send: 0,
      }),
    ],
    actors: [
      { id: 'Lea', head: 'A', eyes: 'Lids', jaw: 'Jaw', mouth: 'Lips', track: 'words' },
      { id: 'Jo', head: 'B' },
    ],
    beats: [
      { time: 0, actor: 'Lea', emotion: 'concern', lookAt: 'B', frame: 'pair', intent: 'Ask for the letter' },
      { time: 1.3, actor: 'Jo', emotion: 'surprise', frame: 'close' },
      { time: 2, actor: 'Lea', frame: 'medium' },
    ],
  })
  return d
}
test('shutter samples never cross a cut, including exact keys and range edges', () => {
  const keys = [{ time: 0, cut: true }, { time: 1 }, { time: 2, cut: true }]
  for (const t of [0, 1, 1.9999, 2, 3]) {
    const a = shutterTimes(keys, t, 3, 24, 360, 8)
    assert.equal(a.length, 8)
    assert.ok(a.every((x) => x >= 0 && x <= 3 && (t < 2 ? x < 2 : x >= 2)))
  }
  assert.deepEqual(shutterTimes(keys, 1, 3, 24, 0, 4), [1])
})
test('tracking focus follows two depths, respects their offsets and never persists a computed pull', () => {
  const k = (time, focusOn, focus) => ({ time, focusOn, focus, field: 3, aim: [0, 0, 0] })
  const list = [k(0, 'face', 1), k(1, 'prop', 0.8)]
  const sample = cameraAt(list, 0.5)
  assert.equal(
    focusDistance(sample, 10, (id) => (id === 'face' ? 2 : 10)),
    5,
  )
  assert.equal(
    focusDistance(sample, 10, () => null),
    9,
  )
  assert.ok(!('pull' in { ...sample }))
  list[1].cut = true
  assert.equal(
    focusDistance(cameraAt(list, 0.9), 10, () => 3),
    3,
  )
})
test('shot planning is a dry run with a stable axis, reversible editable shots and an independent grade', () => {
  const d = stage(),
    before = JSON.stringify(d)
  const result = reviewFilm(d, { coverage: true, look: 'dusk' })
  assert.equal(result.shots.length, 3)
  assert.equal(result.lines, 1)
  assert.equal(JSON.stringify(d), before)
  const updated = applyOps(d, result.ops)
  const p = updated.production
  assert.equal(p.shots.length, 6)
  assert.ok(p.shots[2].yaw * p.shots[4].yaw < 0)
  assert.equal(p.shots[2].focusOn, 'B')
  assert.equal(p.grade.cinema, true)
  assert.equal(p.tracks.length, 3)
  assert.equal(reviewFilm(updated).ops.length, 0)
  assert.equal(reviewFilm(updated, { look: 'moonlight' }).ops[0].props.shots, undefined)
  assert.throws(() => reviewFilm(d, { coverage: true, beats: [] }), /shot size/)
  assert.throws(() => reviewFilm(d, { coverage: true, beats: [...p.beats, p.beats[1]] }), /Space/)
})
test('dialogue drives the jaw and mouth consistently even after out-of-order seeks', () => {
  const d = stage(),
    model = build(d)
  try {
    const layer = performanceLayer(compile(d), model)
    const sample = (t) => {
      pose(model, d.clips[0], 0)
      layer(t)
      return [model.objects.A.rotation.y, model.objects.Jaw.rotation.x, model.objects.Lips.scale.y]
    }
    const early = sample(0.6),
      speaking = sample(1.4)
    assert.ok(early[0] > 0 && early[1] === 0 && early[2] === 1)
    assert.ok(speaking[1] > 0.03 && speaking[2] > 1)
    sample(2.8)
    assert.deepEqual(sample(1.4), speaking)
    assert.deepEqual(sample(0.6), early)
  } finally {
    dispose(model)
  }
})
test('only active dialogue ducks music, stems sum and cached audio is immutable', () => {
  const plan = compile(stage()),
    cache = new Map()
  const normal = mix(plan, { stems: true, cache })
  const dipped = mix({ ...plan, duckDb: 9 }, { stems: true, cache })
  const peak = (r, t) => Math.max(...r.layers[0].audio.subarray(t * rate * 2, t * rate * 2 + 4800))
  assert.ok(peak(dipped, 1.35) < 0.45 * peak(normal, 1.35))
  // The 400 ms release leaves about 0.35 dB of attenuation after 1.28 s.
  const recovery = peak(dipped, 2.88) / peak(normal, 2.88)
  assert.ok(recovery > 0.95 && recovery < 0.99, String(recovery))
  assert.deepEqual(dipped.layers[1].audio, normal.layers[1].audio)
  for (let i = 0; i < dipped.audio.length; i += 49)
    assert.ok(Math.abs(dipped.audio[i] - dipped.layers.reduce((s, l) => s + l.audio[i], 0)) < 1e-6)
  assert.deepEqual(mix(plan, { cache }).audio, normal.audio)
  const matched = mix({ ...plan, levelVoice: true }, { cache, stems: true })
  assert.ok(matched.tracks[2].peakDB > normal.tracks[2].peakDB)
  plan.tracks[2].mute = true
  assert.deepEqual(mix({ ...plan, duckDb: 9 }, { cache }).audio, mix(plan, { cache }).audio)
})
test('review catches missing bindings, jump cuts and invalid settings', () => {
  const d = stage(),
    p = d.production
  p.actors[0].eyes = 'Lost'
  p.shots = [0, 0.2, 1].map((time) => ({
    time,
    aim: [0, 0, 0],
    field: 3,
    cut: true,
    follow: 'A',
    focusOn: 'Missing',
  }))
  assert.match(reviewFilm(d).notes.join(' '), /Lost.*jump cut/)
  assert.throws(() => validateProduction({ ...p, duckDb: 21 }))
  assert.throws(() => validateProduction({ ...p, actors: [{ id: 'A' }] }))
  assert.throws(() => validateDirection({ grade: { samples: 2.1 } }))
  assert.throws(() => applyLook({}, 'unknown'))
  for (const key of ['daylight', 'dusk', 'moonlight', 'portrait'])
    validateDirection({ grade: applyLook({}, key) })
})

test('conversation draft reads speaker changes and leaves manual work intact until applied', () => {
  const d = stage(),
    p = d.production
  p.seconds = 11
  p.actors[1].track = 'reply'
  p.tracks.push(track('reply', 'Jo', [cue('answer', 'impact', 3.8, 0.4)], { role: 'dialogue' }))
  const request = { coverage: true, fromDialogue: true }
  const { ops } = reviewFilm(d, request)
  assert.deepEqual(
    p.beats.map((b) => b.frame),
    ['pair', 'close', 'medium'],
  )
  const draft = applyOps(d, ops).production
  assert.equal(draft.shots[0].time, 0)
  assert.equal(draft.beats[0].frame, 'pair')
  const setups = draft.shots.filter((s) => s.cut)
  // Jo's reaction should play through the next line without a repeated cut.
  assert.equal(setups.filter((s) => s.follow === 'B').length, 1)
  assert.ok(draft.beats.some((b) => b.actor === 'Jo' && b.lookAt === 'Lids'))
  assert.ok(draft.shots.some((k) => k.follow === 'B'))
  assert.throws(() => reviewFilm(d, { ...request, beats: [] }), /authored/)
  for (const t of p.tracks) t.mute = true
  assert.throws(() => reviewFilm(d, request), /active cues/)
})

test('water preview follows the timeline without changing source meshes or materials', async () => {
  const { reflection } = await import('../src/water.js')
  const { Mesh, MeshBasicMaterial, PlaneGeometry } = await import('three')
  const surface = new Mesh(new PlaneGeometry(), new MeshBasicMaterial())
  const original = surface.material
  const model = {
    doc: { nodes: [{ id: 'Lake', kind: 'mesh', geo: { type: 'plane' }, mat: 'Blue' }], materials: { Blue: { color: '#374571' } } },
    objects: { Lake: surface },
  }
  assert.equal(reflection(model, 320, 240), undefined)
  model.doc.materials.Blue.water = true
  const lake = reflection(model, 320, 240)
  assert.equal(surface.children.length, 0)
  lake.update(8.25)
  const mirror = surface.children[0]
  assert.equal(mirror.material.uniforms.time.value, 8.25)
  assert.equal(original.visible, true)
  assert.equal(surface.material.visible, false)
  lake.update(0.5)
  assert.equal(mirror.material.uniforms.time.value, 0.5)
  assert.equal(surface.children.length, 1)
  lake.resize(4000, 3000)
  assert.equal(mirror.getRenderTarget().width, 1920)
  assert.equal(mirror.getRenderTarget().height, 1080)
  lake.detach()
  assert.equal(surface.children.length, 0)
  assert.equal(surface.material, original)
  lake.update(0)
  let disposed = false
  mirror.getRenderTarget().addEventListener('dispose', () => { disposed = true })
  lake.dispose()
  assert.equal(disposed, true)
  assert.equal(surface.material, original)
  assert.equal(surface.children.length, 0)
  surface.geometry.dispose()
  original.dispose()
})
