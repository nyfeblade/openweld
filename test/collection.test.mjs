import { pelagic } from '../site/films/pelagic.js'
import { meridian } from '../site/films/meridian.js'
import { stillwater } from '../site/films/stillwater.js'
import { aurelia } from '../site/films/aurelia.js'
import { check, session } from '../src/studio/foleyLab/engine.js'
import { rescore } from '../site/soundtracks.js'
import { cameraFilm } from '../site/vanta.js'
import { stages, batches } from '../site/flight/sequence.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../src/examples.js'
import { Matrix4, Object3D, Vector3 } from 'three'
import { motionPlayer } from '../src/cache.js'
import { blank, applyOps, geometry, validate, sample, transform } from '../src/engine.js'
import { cameraAt, defaultShot } from '../src/director.js'
import { toPCM, renderTrack } from '../src/studio/synth.js'
import { compile } from '../src/studio/plan.js'
import { audioReport, mix } from '../src/studio/audio.js'
import { midi, readMidi } from '../src/studio/midi.js'
import { arrange } from '../src/studio/craft.js'
import { runRack, inserts, validateRack } from '../src/studio/inserts.js'
test('array geometry preserves UVs, indices and bounds after transforms', () => {
  const geo = {
    type: 'array',
    source: { type: 'box', size: [2, 1, 1] },
    copies: [{ p: [-2, 0, 0] }, { p: [3, 0, 0], r: [0, 0, 90], s: [2, 1, 1] }],
  }
  const g = geometry(geo)
  assert.equal(g.index.count, 72)
  assert.equal(g.attributes.uv.count, 48)
  assert.deepEqual(g.boundingBox.min.toArray(), [-3, -2, -0.5])
  assert.deepEqual(g.boundingBox.max.toArray(), [3.5, 2, 0.5])
  assert.throws(() => geometry({ ...geo, copies: [{ s: [1, 1, 0] }] }))
  assert.throws(() =>
    geometry({ ...geo, source: { type: 'sphere', segments: 64 }, copies: Array(1500).fill({}) }),
  )
})
test('camera motion, cut boundaries and object offsets share a clock', () => {
  const a = defaultShot(),
    b = { ...a, time: 3, yaw: 360 },
    c = { ...a, time: 4, follow: 'target', cut: true }
  const src = blank(),
    scene = applyOps(
      src,
      [c, b, a].map(({ time, ...props }) => ({ op: 'shot', time, props })),
    )
  const keys = scene.production.shots
  assert.equal(cameraAt(keys, 1.5).yaw, 180)
  assert.equal(cameraAt(keys, 3.99).yaw, 360)
  assert.deepEqual(cameraAt(keys, 4, a, () => [1, 2, 3]).aim, [1, 2, 3])
  assert.equal(scene.production.mode, 'director')
  assert.match(compile(scene).issues.join(' '), /missing node/)
  assert.equal(applyOps(scene, [{ op: 'shot', time: 4, remove: true }]).production.shots.length, 2)
  assert.throws(() => applyOps(scene, [{ op: 'shot', time: 3, props: { fov: -1 } }]))
  assert.equal(scene.production.shots[1].fov, 32)
  assert.equal(src.production, undefined)
})
test('rack processors are finite and bypass is transparent', () => {
  // Include a second 32nd note so a beat repeat can retrigger.
  const raw = Float32Array.from({ length: 12000 }, (_, i) => Math.sin(i * 0.17) * 0.37)
  for (const type of Object.keys(inserts)) {
    const a = raw.slice()
    runRack(a, [{ type, bypass: true }], 48000, 120)
    assert.deepEqual(a, raw)
    runRack(a, [{ type }], 48000, 120)
    assert.ok(a.every(Number.isFinite))
    assert.notDeepEqual(a, raw)
  }
  assert.throws(() => validateRack([{ type: 'bell', hz: 25000 }]))
  assert.throws(() => validateRack([{ type: 'delay' }]))
  assert.throws(() => validateRack(Array(9).fill({ type: 'width' })))
})
test('phrase operates in beats and preserves source, voices and unrelated cues', () => {
  const s = blank()
  s.production = arrange(s, {
    action: 'compose',
    seconds: 4,
    bpm: 120,
    parts: [
      {
        id: 'lead',
        instrument: 'felt',
        notes: [
          [0.07, 48, 1],
          [0.08, 52, 0.8],
          [2, 72, 0.6],
        ],
        inserts: [{ type: 'chorus' }],
      },
    ],
  })
  const op = {
    op: 'phrase',
    track: 'lead',
    copy: true,
    shift: 4,
    start: 0,
    end: 2,
    transpose: 12,
    grid: 0.25,
    length: 0.5,
    velocity: 0.75,
  }
  const t = applyOps(s, [op])
  assert.equal(s.production.tracks[0].cues.length, 3)
  assert.deepEqual(
    t.production.tracks[0].cues.slice(3).map((x) => [x.time, x.notes[0], x.duration, x.velocity]),
    [
      [2, 60, 0.25, 0.6],
      [2, 64, 0.2, 0.6],
    ],
  )
  assert.equal(readMidi(midi(compile(t))).tracks[0].cues.length, 5)
  assert.throws(() => applyOps(s, [{ ...op, transpose: 110 }]))
})
test('films have an editable score, camera cuts, valid cues and no digital clipping', () => {
  for (const name of ['vanta', 'aurelia', 'stillwater']) {
    const doc = validate(examples[name]()),
      plan = compile(doc)
    assert.equal(plan.mode, 'director')
    assert.equal(plan.seconds, doc.clips[0].end / doc.clips[0].fps)
    assert.ok(doc.production.shots.some((k) => k.cut))
    assert.ok(plan.tracks.length >= 5)
    const report = audioReport(plan, mix(plan))
    assert.deepEqual(report.issues, [], name)
    assert.equal(report.clipped, 0)
    assert.ok(report.rmsDB > -24)
  }
})
// Check the sampled clip, including the interpolated roll between canoe keys.
function checkCrossing(doc) {
  const clip = doc.clips[0]
  const nodes = Object.fromEntries(doc.nodes.map((n) => [n.id, n]))
  const obj = new Object3D()
  const matrix = (id, frame) => {
    const m = new Matrix4()
    while (id) {
      const node = nodes[id]
      transform(obj, sample(node, clip, frame))
      obj.updateMatrix()
      m.premultiply(obj.matrix)
      id = node.parent
    }
    return m
  }
  const floor = nodes.Floorboards.geo.vertices
  const point = new Vector3()
  const cuffs = ['Sleeve0', 'Sleeve1'].map((id) => {
    const g = geometry(nodes[id].geo)
    const player = motionPlayer(nodes[id], g)
    return (frame) => {
      player.apply(clip, frame)
      // The last sweep vertex is the centre of the cuff.
      const pos = g.attributes.position
      return new Vector3().fromBufferAttribute(pos, pos.count - 1).applyMatrix4(matrix(id, frame))
    }
  })
  for (let f = 0; f <= clip.end; f++) {
    const boards = matrix('Floorboards', f)
    const lake = matrix('Lake', f).invert()
    for (let i = 0; i < floor.length; i += 3) {
      point.fromArray(floor, i).applyMatrix4(boards).applyMatrix4(lake)
      assert.ok(point.z > 0, 'flooded canoe at frame ' + f)
    }
    for (const [i, cuff] of cuffs.entries()) {
      const hand = new Vector3().setFromMatrixPosition(matrix('Fingers' + i, f))
      const reach = hand.distanceTo(cuff(f))
      assert.ok(reach > 0.025 && reach < 0.045, 'wrist separated from grip at frame ' + f)
      if (!i) {
        const brim = hand.applyMatrix4(matrix('Gaze', f).invert())
        const outside = Math.max(0, Math.hypot(brim.x, brim.z) - 0.156)
        assert.ok(Math.hypot(outside, brim.y - 0.076) > 0.06, 'grip against hat at frame ' + f)
      }
    }
  }
}

test('hosted film scores cover the full cut and keep effects independently editable', () => {
  for (const [name, make, fx] of [
    ['vanta', cameraFilm, 'iris'],
    ['aurelia', aurelia, 'depth'],
    ['stillwater', stillwater, 'lake'],
    ['meridian', meridian, 'movement'],
    ['pelagic', pelagic, 'current'],
  ]) {
    const doc = validate(rescore(name, make()))
    const plan = compile(doc)
    const [score, effects] = doc.production.tracks
    const [recording] = score.cues
    assert.deepEqual(plan.issues, [], name)
    assert.equal(plan.seconds, doc.clips[0].end / doc.clips[0].fps)
    assert.equal(recording.kind, 'sample')
    assert.equal(recording.duration, plan.seconds)
    for (const channel of [recording.pcm, recording.pcmRight])
      assert.equal(Buffer.from(channel, 'base64').length, plan.seconds * 48000 * 2)
    assert.equal(effects?.id, fx)
    assert.equal(effects.role, 'effects')
    assert.equal(effects.cues.length, 1)
    const [print] = effects.cues
    assert.equal(print.kind, 'sample')
    assert.equal(print.duration, plan.seconds)
    assert.equal(print.time, 0)
    const design = check(print.foleyLab)
    assert.equal(design.fps, doc.clips[0].fps)
    assert.equal(design.seconds, plan.seconds)
    for (const side of [print.pcm, print.pcmRight]) {
      const bytes = Buffer.from(side, 'base64')
      assert.equal(bytes.length, plan.seconds * 48000 * 2)
      assert.ok(bytes.some((v) => v !== 0))
    }
    const fxDoc = session(design)
    const fxPlan = compile(fxDoc)
    assert.deepEqual(fxPlan.issues, [])
    if (name === 'meridian') {
      const beats = fxDoc.production.tracks
        .filter((t) => t.name.endsWith('pallet'))
        .flatMap((t) => t.cues)
        .filter((c) => c.time >= 8 && c.time < 10)
        .sort((a, b) => a.time - b.time)
      assert.equal(beats.length, 12)
      for (const [i, c] of beats.entries()) {
        assert.ok(Math.abs(c.time * 24 - (194 + i * 4)) < 1e-8)
        assert.equal(c.kind, 'patch')
        assert.ok(c.layers.some((l) => l.source === 'noise' && l.offset > 0))
        assert.ok(c.layers.some((l) => l.source === 'partials'))
      }
    }
    const shots = doc.production.shots
    assert.equal(shots[0].time, 0)
    assert.equal(shots.at(-1).time, plan.seconds)
    assert.ok(shots.filter((shot) => shot.cut).length >= 4, name)
    for (const [i, shot] of shots.entries()) {
      if (!shot.cut) continue
      const { fps, end } = doc.clips[0]
      assert.ok(Math.abs((shot.time - shots[i - 1].time) * fps - 1) < 1e-6, name)
      const beat = Math.round((shot.time * plan.bpm) / 60)
      const frame = Math.round((beat * 60 * fps) / plan.bpm)
      assert.equal(Math.round(shot.time * fps), frame, name)
      const sampled = cameraAt(shots, (frame / end) * plan.seconds)
      assert.ok(Math.abs(sampled.yaw - shot.yaw) < 1e-6, name + ' cut at beat ' + beat)
      assert.ok(Math.abs(sampled.field - shot.field) < 1e-6, name + ' field at beat ' + beat)
    }
    if (name === 'stillwater') checkCrossing(doc)
    if (name === 'vanta') {
      assert.equal(plan.seconds, 20)
      assert.equal(doc.production.shots.filter((shot) => shot.cut).length, 9)
      const { Prime, Focus_ring, Aperture_ring, Dial1, Trigger } = doc.clips[0].keys
      assert.equal(Prime, undefined)
      for (const ring of [Focus_ring, Aperture_ring]) {
        assert.ok(ring.every(({ p, r }) => !p && r[0] === 0 && r[1] === 0))
        assert.ok(new Set(ring.map(({ r }) => r[2])).size > 1)
      }
      assert.ok(Dial1.every(({ p, r }) => !p && r[0] === 0 && r[2] === 0))
      assert.ok(Trigger.some(({ p }) => p[1] < Trigger[0].p[1]))
    }
  }
})
test('a stereo recording keeps left and right independent', () => {
  const left = new Float32Array(16000),
    right = new Float32Array(left.length)
  left[500] = 0.6
  right[1700] = 0.4
  const sample = {
    kind: 'sample',
    id: 'take',
    time: 0,
    duration: 0.34,
    pcm: toPCM(left),
    pcmRight: toPCM(right),
    velocity: 1,
  }
  const t = { id: 'mic', send: 0, comp: 0, cues: [sample] }
  const audio = renderTrack({ seconds: 2, bpm: 120 }, t)
  assert(audio[1000] > 0.59 && audio[3401] > 0.39)
  assert.equal(audio[1001], 0)
  assert.equal(audio[3400], 0)
  const s = blank()
  assert.throws(
    () =>
      applyOps(s, [
        { op: 'production', props: { tracks: [{ ...t, cues: [{ ...sample, pcmRight: toPCM([0.1]) }] }] } },
      ]),
    /matching PCM/,
  )
})

test('Orbit flight snapshots match a single replayable agent patch', () => {
  const original = examples.orbit()
  const [base, orange, jets, flying] = stages()
  assert.deepEqual(base, original)
  assert.notEqual(base.materials.Tangerine.color, orange.materials.Tangerine.color)
  assert.deepEqual(orange.nodes, original.nodes)
  assert.ok(jets.nodes.length > base.nodes.length)
  assert.deepEqual(jets.clips, original.clips)
  assert.deepEqual(flying.clips.slice(1), original.clips)
  const [clip] = flying.clips
  assert.equal(clip.name, 'Liftoff')
  assert.equal(clip.end / clip.fps, 5)
  for (const keys of Object.values(clip.keys)) {
    assert.equal(keys[0].f, 0)
    assert.deepEqual(keys.at(-1), { ...keys[0], f: clip.end })
  }
  const replay = applyOps(original, JSON.parse(JSON.stringify(batches.flat())))
  assert.deepEqual(replay, { ...flying, clips: [...original.clips, clip] })
})

test('the Vanta ISO scale sits on the face of the film-speed dial with 400 under its index', () => {
  const { nodes } = cameraFilm()
  const scale = nodes.filter((n) => /^ISO\d+$/.test(n.id))
  const base = nodes.find((n) => n.id === 'Memo_back')
  const front = base.p[2] + base.geo.height / 2
  assert.deepEqual(
    scale.map((n) => n.geo.text),
    ['25', '50', '100', '200', '400', '800', '1600', '3200', '6400'],
  )
  for (const {
    p: [x, y, z],
    parent,
  } of scale) {
    assert.equal(parent, 'Film_speed')
    assert.ok(z > front && z - front < 0.003)
    assert.ok(Math.abs(Math.hypot(x, y) - 0.377) < 1e-6)
  }
  assert.equal(scale[4].p[0], 0)
  assert.ok(scale[4].p[1] > 0)
})
