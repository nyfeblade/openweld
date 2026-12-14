import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, applyOps, build, dispose } from '../src/engine.js'
import { assess, plan, runQuality } from '../src/realism/quality.js'
import { examples } from '../src/examples.js'

const add = (id, geo, mat = 'Porcelain') => ({ op: 'add', node: { kind: 'mesh', id, geo, mat } })
const brief = { action: 'build', subject: 'A long flexible antenna', profile: 'animal', motion: false }
test('a short anglerfish brief runs a measured detail loop and checks the attachment through motion', () => {
  const { doc, result: r } = runQuality(blank(), { action: 'build', subject: 'Make an anglerfish' })
  assert.equal(r.brief.profile, 'animal')
  assert.equal(r.frames.length, 9)
  assert.deepEqual(r.issues, [])
  assert.equal(r.history.length, 3)
  assert.ok(r.history[0].estimatedPixels > r.history.at(-1).estimatedPixels)
  assert.ok(r.contacts[0].gap < 0.001)
  assert.equal(r.metrics.trianglesChecked, r.metrics.triangles)
  assert.ok(r.metrics.texturedMajorSurfaces > 5 && r.metrics.skins >= 5)
  assert.equal(r.metrics.movingTracks, r.metrics.bones)
  assert.throws(() => runQuality(doc, { action: 'build', subject: 'anglerfish' }), /blank/)
  const test = structuredClone(doc.realism)
  test.proportions[0].max = 1.16
  test.contacts[0].a.vertex = 0
  test.landmarks.push('Absent')
  const issues = assess(doc, test).issues.map((x) => x.code)
  for (const code of ['proportion', 'contact', 'landmark']) assert.ok(issues.includes(code))
})
test('a high polygon primitive is still flagged and a missing rig is reported', () => {
  const doc = applyOps(blank(), [add('Body', { type: 'sphere', segments: 128 })])
  const a = assess(doc, { subject: 'An animal', motion: true })
  for (const code of ['proxy', 'rig', 'motion']) assert.ok(a.issues.some((i) => i.code === code))
  assert.equal(doc.materials.Porcelain.finish, undefined)
})
test('a new subject can use formed sections, automatic surface detail and an animated joint chain', () => {
  const operations = [
    add('Body', {
      type: 'anatomy',
      segments: 12,
      rows: 8,
      rings: [
        [-1, 0.04, 0.06],
        [0, 0.33, 0.25],
        [1, 0.08, 0.09],
      ],
      forms: [[0.48, 0.23, 0.16, 0.12, 0.08]],
    }),
  ]
  const source = blank(),
    { doc, result: r } = runQuality(source, { ...brief, operations })
  assert.equal(source.nodes.length, 0)
  assert.ok(r.history.some((p) => p.accepted))
  assert.equal(doc.materials.Porcelain.finish, 'Mottled hide')
  assert.ok(doc.nodes[0].geo.segments >= 64)
  assert.ok(doc.nodes[0].geo.rows > 8)
  const op = {
    op: 'rigChain',
    id: 'Bend',
    meshes: ['Body'],
    points: [
      [0, -1, 0],
      [0, 0, 0],
      [0, 1, 0],
    ],
    axis: 2,
    cycles: 2,
  }
  const rig = runQuality(doc, { action: 'refine', motion: true, operations: [op] })
  const m = build(rig.doc)
  try {
    assert.equal(rig.doc.nodes[0].skin.weights.length, m.objects.Body.geometry.attributes.position.count)
    assert.equal(rig.result.metrics.movingTracks, 3)
    assert.ok(!rig.result.issues.some((i) => i.code === 'rig'))
    assert.throws(() => applyOps(rig.doc, [{ ...op, id: 'Rebind' }]), /unbound/)
  } finally {
    dispose(m)
  }
})
test('curve sampling can improve across multiple accepted passes without mutating its source', () => {
  const raw = applyOps(blank(), [
    add('Tip', {
      type: 'sweep',
      points: [
        [0, 0, 0],
        [0.3, 0.4, 0],
        [1, 0.55, 0],
      ],
      radii: [0.05, 0.04, 0.02],
      rows: 5,
      segments: 8,
    }),
  ])
  const { doc, result } = runQuality(raw, { ...brief, action: 'refine' })
  assert.ok(result.history.length >= 2 && result.history.every((r) => r.accepted))
  assert.equal(raw.nodes[0].geo.rows, 5)
  assert.ok(doc.nodes[0].geo.rows > 5)
  assert.equal(runQuality(doc, { action: 'refine' }).result.history.length, 0)
})
test('thrown operations leave the original intact, and review never accepts a write', () => {
  const source = blank()
  assert.throws(
    () => runQuality(source, { action: 'review', operations: [add('Shape', { type: 'box' })] }),
    /read-only/,
  )
  assert.throws(
    () =>
      runQuality(source, { ...brief, operations: [add('Shape', { type: 'sweep', points: [], radii: [] })] }),
    /Sweep/,
  )
  assert.throws(() => plan({ subject: 'vase', pixels: 90000 }), /pixel/)
  assert.throws(() => runQuality(source, { ...brief }), /operations/)
  assert.equal(source.nodes.length, 0)
})
test('repairs round sharp product edges, add a brushed finish and preserve custom materials', () => {
  const q = runQuality(blank(), {
    action: 'build',
    subject: 'A metal housing',
    operations: [
      { op: 'material', id: 'Steel', props: { color: '#787879', metalness: 0.86 } },
      add('Face', { type: 'box', size: [1, 1, 0.4] }, 'Steel'),
    ],
  })
  assert.equal(q.doc.nodes[0].geo.type, 'round')
  assert.equal(q.doc.materials.Steel.finish, 'Brushed')
  assert.equal(q.doc.materials.Steel.metalness, 0.86)
  assert.equal(q.result.issues.length, 0)
})
test('zero area cleanup leaves the vertex order unchanged, including bound vertices', () => {
  const raw = applyOps(blank(), [
    add('Shell', { type: 'mesh', vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2, 2, 2, 1] }),
  ])
  const { doc } = runQuality(raw, { action: 'refine', subject: 'Shell' })
  assert.deepEqual(doc.nodes[0].geo.indices, [0, 1, 2])
  assert.deepEqual(doc.nodes[0].geo.vertices, raw.nodes[0].geo.vertices)
  assert.deepEqual(assess(examples.prism()).issues, [])
})
