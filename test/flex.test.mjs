import '../src/node.js'
import test from 'node:test'
import { strict as assert } from 'node:assert'
import { Vector3, AnimationMixer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { blank, build, dispose, pose, validate } from '../src/engine.js'
import { gameBinary } from '../src/gameMesh.js'

const flex = { axis: 'x', bend: 'y', root: 1, tip: 5 }
function example() {
  const doc = blank()
  doc.nodes = [
    {
      id: 'Plate',
      kind: 'mesh',
      mat: 'Porcelain',
      geo: { type: 'plane', size: [10, 2], segments: 32 },
      r: [-90, 0, 0],
      flex,
    },
    {
      id: 'Trim',
      kind: 'mesh',
      mat: 'Porcelain',
      geo: { type: 'box', size: [1, 1, 1] },
      p: [4.5, 0.5, 0],
      s: [1, 2, 1],
      flex,
    },
  ]
  doc.clips = [
    {
      name: 'Load',
      fps: 30,
      end: 30,
      keys: Object.fromEntries(
        doc.nodes.map((n) => [
          n.id,
          [
            { f: 0, w: [0, 0] },
            { f: 30, w: [-0.4, 0.7] },
          ],
        ]),
      ),
    },
  ]
  return doc
}
function check(mesh) {
  mesh.updateMatrixWorld(true)
  const base = mesh.geometry.attributes.position
  const expected = mesh.name === 'Plate' ? [-0.4, 0.7] : [0, 0.7]
  const measured = [0, 0]
  const v = new Vector3(),
    b = new Vector3()
  for (let i = 0; i < base.count; i++) {
    b.fromBufferAttribute(base, i).applyMatrix4(mesh.matrixWorld)
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).sub(b)
    if (Math.abs(b.x) <= 1) assert.ok(v.length() < 1e-5)
    if (Math.abs(b.x) > 4.99) measured[+(b.x > 0)] = v.y
    assert.ok(Math.abs(v.x) + Math.abs(v.z) < 1e-5)
  }
  measured.forEach((n, i) => assert.ok(Math.abs(n - expected[i]) < 0.001))
  assert.equal(mesh.geometry.morphAttributes.normal[0].count, base.count)
  assert.deepEqual(mesh.morphTargetDictionary, { FlexNegative: 0, FlexPositive: 1 })
}
test('paired flex uses parent space for rotated plates and scaled parts, including signed GLB playback at LOD', async () => {
  const doc = example()
  const m = build(doc)
  try {
    pose(m, doc.clips[0], 30)
    for (const mesh of Object.values(m.objects)) check(mesh)
    const original = m.objects.Plate.geometry
    for (const budget of [3000, 900]) {
      const { raw } = await gameBinary(m, budget, true)
      const glb = await new GLTFLoader().parseAsync(raw.buffer, '')
      const mixer = new AnimationMixer(glb.scene)
      mixer.clipAction(glb.animations[0]).play()
      mixer.setTime(0.99999)
      for (const id of ['Plate', 'Trim']) check(glb.scene.getObjectByName(id))
      const count = glb.scene.getObjectByName('Plate').geometry.index.count
      assert.equal(count < original.index.count, budget === 900)
      assert.equal(original, m.objects.Plate.geometry)
    }
  } finally {
    dispose(m)
  }
})
test('flex rejects conflicting or degenerate recipes, weights and shape caches', () => {
  for (const changes of [{ root: -1 }, { axis: 'y' }, { tip: 1 }, { bend: 'w' }, { center: NaN }]) {
    const d = example()
    d.nodes[0].flex = { ...flex, ...changes }
    assert.throws(() => validate(d), /flex/)
  }
  const d = example()
  d.nodes[0].w = [0]
  assert.throws(() => validate(d), /weights/)
  d.nodes[0].geo.shapes = [{}, {}]
  assert.throws(() => validate(d), /flex/)
})

test('sparse panels gain span samples and signed twist about a swept axis at both detail levels', async () => {
  const doc = example()
  doc.nodes[0].geo.segments = 3
  const w = [0.22, -0.13, -0.055, 0.07, 0.065, -0.08]
  for (const n of doc.nodes) {
    n.flex = {
      ...flex,
      segments: 10,
      elastic: [
        [0, 0.1],
        [0, 0.42],
      ],
    }
    doc.clips[0].keys[n.id] = [
      { f: 0, w: w.map(() => 0) },
      { f: 30, w },
    ]
  }
  const model = build(doc)
  const original = model.objects.Plate.geometry
  assert.ok(original.attributes.position.count > 24)
  function check(mesh, plate) {
    mesh.updateMatrixWorld(true)
    const g = mesh.geometry,
      { position, normal } = g.attributes
    assert.deepEqual(Object.keys(mesh.morphTargetDictionary), [
      'FlexNegative',
      'FlexPositive',
      'BowNegative',
      'BowPositive',
      'TwistNegative',
      'TwistPositive',
    ])
    let middle = false
    const displacement = (x, y, z) => {
      const side = x > 0 ? 1 : 0,
        u = Math.min(1, Math.max(0, (Math.abs(x) - 1) / 4))
      const theta = u * u * (3 - 2 * u) * w[4 + side]
      const dy =
        (w[side] * u * u * (3 - u)) / 2 +
        w[2 + side] * 16 * u * u * (1 - u) * (1 - u) -
        (z - 0.1 - 0.32 * u) * theta
      return new Vector3(0, dy, y * theta)
    }
    for (let i = 0; i < position.count; i++) {
      const base = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
      const d = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).sub(base)
      const { x, y, z } = base
      if (Math.abs(Math.abs(x) - 3) < 0.4) middle = true
      assert.ok(d.distanceTo(displacement(x, y, z)) < 0.0001)
      if (plate && Math.abs(x) < 4.99) {
        const n = new Vector3().fromBufferAttribute(normal, i)
        g.morphAttributes.normal.forEach((a, j) =>
          n.addScaledVector(new Vector3().fromBufferAttribute(a, i), w[j]),
        )
        n.transformDirection(mesh.matrixWorld)
        const h = 0.0001
        const dx = (displacement(x + h, y, z).y - displacement(x - h, y, z).y) / (2 * h)
        const dz = (displacement(x, y, z + h).y - displacement(x, y, z - h).y) / (2 * h)
        assert.ok(n.distanceTo(new Vector3(-dx, 1, -dz).normalize()) < 0.00015)
      }
    }
    if (plate) assert.ok(middle)
  }
  try {
    let high = 0
    for (const budget of [10000, 180]) {
      const { raw } = await gameBinary(model, budget, true)
      const glb = await new GLTFLoader().parseAsync(raw.buffer, '')
      const mixer = new AnimationMixer(glb.scene)
      mixer.clipAction(glb.animations[0]).play()
      mixer.setTime(0.999999)
      const plate = glb.scene.getObjectByName('Plate')
      if (high) assert.ok(plate.geometry.index.count < high)
      high = plate.geometry.index.count
      check(plate, true)
      check(glb.scene.getObjectByName('Trim'), false)
    }
  } finally {
    dispose(model)
  }
  for (const changes of [
    { segments: 0 },
    { segments: 40 },
    { elastic: [1, 2] },
    {
      elastic: [
        [0, 0],
        [null, 1],
      ],
    },
  ]) {
    const d = example()
    d.nodes[0].flex = { ...flex, ...changes }
    assert.throws(() => validate(d), /flex/)
  }
})
import { creaseProfile, creaseField } from '../src/lab/flex.js'
test('a permanent swept crease retains signed, independent displacement and normal derivatives across LODs', async () => {
  const doc = example()
  const f = {
    ...flex,
    elastic: [
      [0, 0.04],
      [0.1, 0.2],
    ],
    yield: { station: 0.45, radius: 0.11, skew: 0.13 },
  }
  for (const n of doc.nodes) {
    n.flex = f
    doc.clips[0].keys[n.id] = [
      { f: 0, w: Array(8).fill(0) },
      { f: 30, w: [0, 0, 0, 0, 0, 0, -0.52, 0.38] },
    ]
  }
  for (const y of [
    { station: 0.9, radius: 0.21 },
    { station: 0.15, radius: 0.1, skew: 1 },
    { station: 0.52, radius: 0 },
  ]) {
    const d = structuredClone(doc)
    d.nodes[0].flex.yield = y
    assert.throws(() => validate(d), /yield/)
  }
  const profile = creaseProfile(f),
    u = 0.49,
    z = 0.18,
    eps = 1e-5
  const value = (x, c) => creaseField(profile, x, c).height
  const ref = creaseField(profile, u, z)
  assert.ok(Math.abs(ref.slope - (value(u + eps, z) - value(u - eps, z)) / (2 * eps)) < 1e-6)
  assert.ok(Math.abs(ref.gradient - (value(u, z + eps) - value(u, z - eps)) / (2 * eps)) < 1e-6)
  const model = build(doc)
  try {
    for (const budget of [3000, 900]) {
      const { raw } = await gameBinary(model, budget, true)
      const glb = await new GLTFLoader().parseAsync(raw.buffer, '')
      const mix = new AnimationMixer(glb.scene)
      mix.clipAction(glb.animations[0]).play()
      mix.setTime(0.99999)
      const mesh = glb.scene.getObjectByName('Plate')
      mesh.updateMatrixWorld(true)
      assert.deepEqual(mesh.userData.openweldYield, profile)
      assert.equal(mesh.morphTargetDictionary.SetPositive, 7)
      const g = mesh.geometry
      let changed = 0
      for (let i = 0; i < g.attributes.position.count; i++) {
        const p = new Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrixWorld)
        const d = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).sub(p)
        const eta = Math.max(0, Math.min(1, (Math.abs(p.x) - 1) / 4)),
          weight = p.x < 0 ? -0.52 : 0.38
        const expected = value(eta, p.z) * weight
        assert.ok(Math.abs(expected - d.y) < 0.0001)
        if (Math.abs(expected) > 0.15) changed++
      }
      assert.ok(changed > 10)
    }
  } finally {
    dispose(model)
  }
})
