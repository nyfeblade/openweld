import test from 'node:test'
import assert from 'node:assert/strict'
import * as e from './src/engine.js'
import { examples } from './src/examples.js'
import { report, writeAsset } from './src/node.js'
import * as T from 'three'
test('all examples have finite world bounds over all clips', () => {
  for (let fn of Object.values(examples)) {
    let doc = fn()
    for (let c of doc.clips)
      assert.ok(report(doc, { clip: c.name, frames: [0, c.end / 2, c.end] }).size.every(Number.isFinite))
  }
})
test('transaction failure does not mutate inputs', () => {
  const s = e.blank(),
    clone = structuredClone(s)
  assert.throws(() => e.applyOps(s, [{ op: 'add', node: { id: 'A', kind: 'group', parent: 'A' } }]))
  assert.deepEqual(s, clone)
  const d = e.applyOps(s, [
    { op: 'add', node: { id: 'A', kind: 'group' } },
    { op: 'copy', id: 'A', to: 'B' },
    { op: 'reparent', id: 'B', parent: 'A' },
  ])
  assert.equal(e.applyOps(d, [{ op: 'remove', id: 'A' }]).nodes.length, 0)
})
test('inverse kinematics solves a reachable wrist and respects local limits', () => {
  let s = e.blank()
  s.nodes = [
    {
      id: 'Shoulder',
      kind: 'bone',
      limits: [
        [0, 0, -150],
        [0, 0, 150],
      ],
    },
    { id: 'Elbow', kind: 'bone', parent: 'Shoulder', p: [0, 1, 0] },
    { id: 'Wrist', kind: 'bone', parent: 'Elbow', p: [0, 1, 0] },
  ]
  let err = e.solveIK(s, { id: 'Wrist', target: [1, 1, 0], clip: 'Take 01', f: 12 })
  assert.ok(err < 0.0001)
  assert.ok(s.clips[0].keys.Elbow[0].r[2] < -80)
})
test('procedural geometry and custom mesh modifiers produce finite triangles', () => {
  for (let geo of [
    { type: 'boolean', a: { type: 'box' }, b: { type: 'cylinder', height: 2, radius: 0.3 }, mode: 'subtract' },
    {
      type: 'tube',
      radius: 0.05,
      points: [
        [0, 0, 0],
        [1, 1, 0],
        [2, 0, 1],
      ],
    },
    {
      type: 'mesh',
      vertices: [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
      faces: [[0, 1, 2, 3]],
      subdivide: 1,
      twist: 30,
      project: 'xy',
    },
    {
      type: 'sculpt',
      resolution: 36,
      strokes: [{ radius: 0.6 }, { op: 'subtract', p: [0.5, 0, 0], radius: 0.33 }],
    },
    { type: 'text', text: 'OPENWELD', bevel: 0.004 },
    {
      type: 'lathe',
      points: [
        [0, 0],
        [0.7, 0.23],
        [0.42, 0.6],
      ],
    },
  ])
    assert.ok(e.geometry(geo).attributes.position.count > 3)
})
test('deformed vertex samples, four joint influences and GLB skeleton', async () => {
  const s = examples.kelp(),
    m = e.build(s),
    o = m.objects.LivingStem
  const last = o.geometry.attributes.position.count - 1
  const v = o.getVertexPosition(last, new T.Vector3())
  e.pose(m, s.clips[0], 31)
  assert.ok(v.distanceTo(o.getVertexPosition(last, new T.Vector3())) > 0.1)
  assert.equal(o.geometry.attributes.skinWeight.itemSize, 4)
  const data = await writeAsset(s, 'glb')
  assert.equal(new TextDecoder().decode(data.slice(0, 4)), 'glTF')
  let j = JSON.parse(
    new TextDecoder().decode(data.slice(20, 20 + new DataView(data.buffer).getUint32(12, true))),
  )
  assert.equal(j.skins[0].joints.length, 7)
  assert.equal(j.animations.length, 1)
  assert.ok(j.scenes[0].nodes.some((i) => j.nodes[i].skin === 0))
})
test('GLB, STL and OBJ export, clipping and morph channels', async () => {
  const d = e.blank()
  d.nodes.push({
    id: 'Ball',
    kind: 'mesh',
    mat: 'Porcelain',
    geo: {
      type: 'sphere',
      shapes: [{ name: 'Lift', brushes: [{ center: [0, 0.5, 0], radius: 0.4, move: [0, 0.3, 0] }] }],
    },
  })
  d.clips[0].keys.Ball = [
    { f: 0, w: [0] },
    { f: 96, w: [1] },
  ]
  let s = report(d, { frames: [0, 96] })
  assert.ok(s.samples[1].bounds[1][1] > s.samples[0].bounds[1][1] + 0.25)
  for (let fmt of ['glb', 'obj', 'stl']) assert.ok((await writeAsset(d, fmt, { frame: 96 })).length > 100)
})
import { pace } from './src/pacing.js'
test('balanced pacing waits for GPU fences, yields, and respects cancellation', async () => {
  let time = 0,
    deleted = 0
  const gl = {
    fenceSync: () => ({}),
    flush() {},
    isContextLost: () => false,
    deleteSync() {
      deleted++
    },
    TIMEOUT_EXPIRED: 1,
    WAIT_FAILED: 2,
    clientWaitSync: () => (time < 32 ? 1 : 3),
  }
  await pace(
    gl,
    0,
    true,
    null,
    () => time,
    async (ms) => (time += ms),
  )
  assert.equal(time, 64)
  await assert.rejects(
    pace(gl, time, true, () => true),
    /cancelled/,
  )
  assert.equal(deleted, 2)
})
test('one-time shader compilation does not double a slow startup', async () => {
  let time = 51000
  const gl = {
    fenceSync: () => ({}),
    flush() {},
    isContextLost: () => false,
    deleteSync() {},
    TIMEOUT_EXPIRED: 1,
    WAIT_FAILED: 2,
    clientWaitSync: () => 3,
  }
  await pace(
    gl,
    0,
    true,
    null,
    () => time,
    async (ms) => (time += ms),
  )
  assert.equal(time, 52200)
})
test('refinement carries UVs, bone weights, morph deltas and a height bake across shared edges', () => {
  const s = e.blank()
  s.nodes = [
    { id: 'Root', kind: 'bone' },
    { id: 'Tip', kind: 'bone', parent: 'Root', p: [0, 1, 0] },
    {
      id: 'Panel',
      mat: 'Porcelain',
      kind: 'mesh',
      skin: { bones: ['Root', 'Tip'], weights: [[[0, 1]], [[0, 1]], [[1, 1]], [[1, 1]]] },
      geo: {
        type: 'mesh',
        vertices: [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ],
        uv: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        indices: [0, 1, 2, 0, 2, 3],
        shapes: [
          {
            name: 'Turn',
            delta: [
              [0, 0, 0],
              [0, 0, 0],
              [0, 0, 1],
              [0, 0, 1],
            ],
          },
        ],
      },
    },
  ]
  const next = e.applyOps(s, [
    {
      op: 'refine',
      id: 'Panel',
      levels: 1,
      height: { width: 1, height: 1, data: [255] },
      strength: 0.2,
      midlevel: 0.5,
    },
  ])
  const n = next.nodes.at(-1)
  assert.equal(n.geo.vertices.length, 9)
  assert.equal(n.geo.indices.length, 24)
  assert.equal(n.geo.uv.length, 9)
  assert.equal(n.skin.weights.length, 9)
  assert.equal(n.geo.shapes[0].delta.length, 9)
  let c = n.geo.vertices.findIndex((v) => v[0] === 0.5 && v[1] === 0.5)
  assert.deepEqual(
    n.skin.weights[c].map(([, w]) => w),
    [0.5, 0.5],
  )
  assert.equal(n.geo.shapes[0].delta[c][2], 0.5)
  assert.ok(Math.abs(n.geo.vertices[c][2] - 0.1) < 1e-6)
  assert.equal(s.nodes[2].skin.weights.length, 4)
  assert.equal(report(next).skinned, 1)
})
test('landmark fitting updates rest space, animated translations and rigid attachments', () => {
  const s = e.blank()
  s.nodes = [
    { id: 'Base', kind: 'bone', fitZone: 'top', p: [0, 0, 0] },
    { id: 'Elbow', kind: 'bone', parent: 'Base', p: [1, 1, 0], fitZone: 'top' },
    { id: 'Trim', kind: 'mesh', parent: 'Elbow', geo: { type: 'box' }, mat: 'Porcelain', p: [0.25, 0, 0] },
  ]
  s.clips[0].keys.Elbow = [{ f: 1, p: [1, 1.25, 0] }]
  const t = e.applyOps(s, [
    {
      op: 'refit',
      zones: {
        top: [
          [0, 1, 1],
          [1, 1.5, 1],
        ],
      },
    },
  ])
  assert.deepEqual(t.nodes[1].p, [1.5, 1, 0])
  assert.deepEqual(t.nodes[2].p, [0.25, 0, 0])
  assert.deepEqual(t.clips[0].keys.Elbow[0].p, [1.5, 1.25, 0])
  assert.throws(() => e.applyOps(s, [{ op: 'refit', zones: { top: [[0, -1, 1]] } }]))
})
test('UV projections and finite material transforms', () => {
  for (let project of ['xy', 'xz', 'yz', 'spherical', 'cylindrical']) {
    let g = e.geometry({ type: 'sphere', project })
    assert.ok(g.attributes.uv.array.every(Number.isFinite))
    g.dispose()
  }
  assert.throws(() =>
    e.applyOps(e.blank(), [{ op: 'material', id: 'Porcelain', props: { offset: [0, Infinity] } }]),
  )
})
test('local subdivision retains winding across UV seams and limits relief to the brush', () => {
  const doc = e.blank()
  doc.nodes = [
    {
      id: 'Patch',
      kind: 'mesh',
      mat: 'Porcelain',
      geo: {
        type: 'mesh',
        vertices: [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [0, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ],
        indices: [0, 1, 2, 3, 4, 5],
        uv: [
          [0, 0],
          [1, 0],
          [1, 1],
          [1, 0],
          [0, 1],
          [0, 0],
        ],
      },
    },
  ]
  const region = { center: [0.75, 0.25, 0], radius: 0.12 }
  const result = e.applyOps(doc, [{ op: 'refine', id: 'Patch', region, levels: 1 }]).nodes[0].geo
  assert.equal(result.indices.length, 18)
  assert.equal(result.vertices.filter((p) => p[0] === 0.5 && p[1] === 0.5).length, 2)
  for (let i = 0; i < result.indices.length; i += 3) {
    const [a, b, c] = result.indices.slice(i, i + 3).map((k) => new T.Vector3(...result.vertices[k]))
    assert.ok(b.sub(a).cross(c.sub(a)).z > 0)
  }
  const raised = e.applyOps(doc, [
    {
      op: 'refine',
      id: 'Patch',
      region,
      levels: 3,
      height: { width: 1, height: 1, data: [255] },
      strength: 0.002,
    },
  ])
  const points = raised.nodes[0].geo.vertices
  assert.ok(points.some((p) => p[2] > 0.0009))
  assert.equal(points[1][2], 0)
  assert.throws(() =>
    e.applyOps(doc, [{ op: 'refine', id: 'Patch', region: { center: [20, 10, 0], radius: 0.1 }, levels: 1 }]),
  )
})
test('all eight adaptive edge patterns preserve area and orientation', async () => {
  const { transition } = await import('./src/adaptive.js')
  const p = [
    [0, 0],
    [2, 0],
    [0, 2],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  for (let i = 0; i < 8; i++) {
    let out = [],
      area = 0
    transition(out, 0, 1, 2, i & 1 ? 3 : -1, i & 2 ? 4 : -1, i & 4 ? 5 : -1)
    for (let j = 0; j < out.length; j += 3) {
      const [a, b, c] = out.slice(j, j + 3).map((id) => p[id])
      let z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      assert.ok(z > 0)
      area += z
    }
    assert.equal(area, 4)
  }
})
test('linked channels update every matching target atomically and preserve other keys', () => {
  const doc = e.blank()
  for (const id of ['Lid', 'Lash'])
    doc.nodes.push({
      id,
      kind: 'mesh',
      mat: 'Porcelain',
      geo: {
        type: 'mesh',
        vertices: [
          [0, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
        ],
        indices: [0, 1, 2],
        shapes: [{ name: 'Blink' }, { name: 'Squint' }],
      },
    })
  doc.clips[0].keys.Lid = [{ f: 5, r: [1, 2, 0], w: [0, 0.35] }]
  let next = e.applyOps(doc, [{ op: 'channels', f: 5, values: { Blink: 0.81 } }])
  assert.deepEqual(next.clips[0].keys.Lid[0], { f: 5, r: [1, 2, 0], w: [0.81, 0.35] })
  assert.deepEqual(next.clips[0].keys.Lash[0].w, [0.81, 0])
  assert.throws(() => e.applyOps(doc, [{ op: 'channels', f: 5, values: { Blink: 1, Invalid: 1 } }]))
  assert.equal(doc.clips[0].keys.Lid[0].w[0], 0)
})
test('baking a shot after skinning discards stale bind-pose bounds', () => {
  const m = new T.SkinnedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial())
  const bone = new T.Bone(),
    root = new T.Group()
  root.add(bone, m)
  m.geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array(16).fill(0), 4))
  m.geometry.setAttribute(
    'skinWeight',
    new T.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4),
  )
  m.geometry.computeBoundingSphere()
  m.geometry.computeBoundingBox()
  m.bind(new T.Skeleton([bone]))
  bone.position.z = 8
  const g = e.staticMeshes(root).children[0].geometry
  assert.equal(g.boundingSphere.center.z, 8)
  assert.equal(g.boundingBox.min.z, 8)
  assert.equal(m.geometry.boundingSphere.center.z, 0)
})
test('GLB round trip retains native timing, channel groups and one-frame peaks', async () => {
  const { readAsset } = await import('./src/imports.js')
  const d = e.blank()
  d.nodes.push({
    id: 'Lid',
    kind: 'mesh',
    mat: 'Porcelain',
    geo: {
      type: 'sphere',
      shapes: [{ name: 'Blink', brushes: [{ center: [0, 0.5, 0], radius: 0.4, move: [0, 0.3, 0] }] }],
    },
  })
  d.performance = { groups: { Face: ['Blink'] }, anchor: 'Lid' }
  d.follow = 'Lid'
  d.clips[0].end = 23
  d.clips[0].keys.Lid = [
    { f: 0, w: [0] },
    { f: 4, w: [0] },
    { f: 5, w: [1] },
    { f: 6, w: [0] },
    { f: 23, w: [0] },
  ]
  const data = await writeAsset(d, 'glb')
  const doc = await readAsset(new File([data], 'blink.glb'))
  assert.equal(doc.clips[0].fps, 24)
  assert.equal(doc.clips[0].end, 23)
  assert.ok(doc.clips[0].keys.Lid[5].w[0] > 0.99999)
  assert.deepEqual([...e.channelBindings(doc).keys()], ['Blink'])
  assert.deepEqual(doc.performance, d.performance)
  assert.equal(doc.follow, d.follow)
})
test('off-axis tiles cover every pixel once, maintain projection and respect cancel', async () => {
  const { rasterTiles } = await import('./src/tiles.js')
  const before = globalThis.document,
    counts = new Uint8Array(170 * 89)
  const camera = new T.PerspectiveCamera(33, 170 / 89, 0.01, 100)
  const target = {
    getContext() {
      return {
        drawImage(_, u, v, w, h, x, y) {
          assert.equal(u, 3)
          assert.equal(v, 3)
          for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) counts[j * 170 + i]++
        },
      }
    },
    toDataURL() {
      return 'data:image/png;test'
    },
  }
  let calls = 0
  try {
    globalThis.document = { createElement: () => target }
    const r = {
      setSize() {},
      render(_, sub) {
        calls++
        const v = sub.view
        const p = new T.Vector3(0.12, 0.08, -1),
          a = p.clone().project(camera),
          b = p.project(sub)
        assert.ok(Math.abs((a.x + 1) * 85 - ((b.x + 1) * v.width * 0.5 + v.offsetX)) < 1e-6)
        assert.ok(Math.abs((1 - a.y) * 44.5 - ((1 - b.y) * v.height * 0.5 + v.offsetY)) < 1e-6)
      },
    }
    const opts = { width: 170, height: 89, tileSize: 64, balanced: false }
    await rasterTiles(r, null, camera, opts)
    assert.equal(calls, 6)
    assert.ok(counts.every((n) => n === 1))
    assert.equal(camera.view, null)
    await assert.rejects(rasterTiles(r, null, camera, { ...opts, stop: () => true }), /cancelled/)
  } finally {
    if (before === undefined) delete globalThis.document
    else globalThis.document = before
  }
})

import { Fabric } from './src/fabric.js'
import { bakeMotion, motionPlayer, motionBasis } from './src/cache.js'
import { windAt } from './src/drape.js'
test('gravity deforms a hanging patch, moving pins follow the target and step size is checked', () => {
  const cloth = new Fabric([0, 1, 0, 0.1, 1, 0, 0, 1, 0.1, 0.1, 1, 0.1], { mass: 0.001 }).grid(2, 2)
  cloth.pin(0)
  cloth.pin(1)
  const targets = cloth.rest.slice()
  for (let i = 0; i < 50; i++) {
    targets[0] += 1e-4
    targets[3] += 1e-4
    cloth.step(1 / 240, { targets })
  }
  assert.equal(cloth.x[0], targets[0])
  assert.ok(cloth.x[7] < 0.999)
  assert.ok(cloth.strain().max < 0.003)
  assert.throws(() => cloth.step(0))
  assert.throws(() => cloth.link(1, 1))
})
test('body capsules handle a particle on axis and self contacts separate folded layers', () => {
  const s = new Fabric([0, 0, 0, 0, 2, 0, 0, 3, 0], { skin: 0.01, gravity: [0, 0, 0] })
  s.v.fill(0)
  s.pin(2)
  s.step(0.01, { capsules: [[[0, -1, 0], [0, 1, 0], 0.06]] })
  assert.ok(Math.abs(Math.hypot(...s.x.slice(0, 3)) - 0.07) < 1e-8)
  assert.ok(s.contactCount > 0)
  s.x.set([0, 0, 0, 0.002, 0, 0])
  s.separate()
  assert.ok(s.x[3] - s.x[0] > 0.01999)
  assert.equal(s.x[7], 3)
})
test('gust keys clamp outside the track and interpolate continuously', () => {
  const keys = [
    [0, 1, 2, 3],
    [10, 3, 2, 1],
  ]
  assert.deepEqual(windAt(keys, -1), [1, 2, 3])
  assert.deepEqual(windAt(keys, 5), [2, 2, 2])
  assert.deepEqual(windAt(keys, 14), [3, 2, 1])
})
function flag() {
  let s = e.blank()
  s.clips[0].end = 14
  const patch = { type: 'mesh', vertices: [], indices: [], uv: [] }
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 3; i++) {
      const k = j * 3 + i
      patch.vertices.push([j * 0.03, 1, i * 0.03])
      patch.uv.push([i / 2, 1 - j / 4])
      if (i * j) patch.indices.push(k - 4, k - 3, k - 1, k - 1, k - 3, k)
    }
  s.nodes = [{ id: 'Flag', kind: 'mesh', mat: 'Porcelain', geo: patch }]
  return s
}
const op = {
  op: 'drape',
  id: 'Flag',
  recipe: { cols: 3, rows: 5, pins: [0, 1, 2], wind: [[0, 1, 0, 1]], preRoll: 0, iterations: 5, substeps: 6 },
}
test('drape is atomic, repeatable, and a new wind bake is reversible', () => {
  let src = flag(),
    d = e.applyOps(src, [op]),
    s = d.nodes[0].simulation
  assert.equal(src.nodes[0].simulation, undefined)
  assert.equal(s.data, e.applyOps(d, [{ op: 'drape', id: 'Flag' }]).nodes[0].simulation.data)
  assert.notEqual(s.data, e.applyOps(d, [{ op: 'drape', id: 'Flag', windScale: 0.2 }]).nodes[0].simulation.data)
  assert.throws(() => e.applyOps(src, [{ ...op, recipe: { ...op.recipe, pins: [89] } }]))
  assert.throws(() =>
    e.applyOps(src, [
      {
        ...op,
        recipe: {
          ...op.recipe,
          wind: [
            [5, 0, 0, 0],
            [4, 0, 0, 0],
          ],
        },
      },
    ]),
  )
  assert.deepEqual(e.applyOps(d, [{ op: 'unsimulate', id: 'Flag' }]), src)
})
test('a cached surface seeks subframes and resets to bind pose independently of seek order', () => {
  const d = e.applyOps(flag(), [op]),
    m = e.build(d),
    p = m.objects.Flag.geometry.attributes.position
  const at = (t) => {
    e.pose(m, d.clips[0], t)
    return p.getY(14)
  }
  let y = at(3),
    z = at(4)
  assert.ok(Math.abs(at(3.5) - (y + z) / 2) < 1e-6)
  assert.equal(y, at(3))
  e.pose(m, null, 0)
  assert.equal(p.getY(14), 1)
  assert.equal(at(4), z)
  const n = d.nodes[0]
  n.simulation.data = n.simulation.data.slice(0, -4)
  assert.throws(() => e.build(d), /simulation/)
})
test('guide bindings and a rank-one motion basis preserve signed weights', () => {
  let d = flag(),
    c = d.clips[0],
    n = d.nodes[0]
  bakeMotion(
    n,
    c,
    Array.from({ length: c.end + 1 }, (_, i) => [0.001 * (i - 7), 0, 0]),
    { guide: n.geo.vertices.map(() => 0) },
  )
  const m = e.build(d),
    b = motionBasis(m.players[0], 3, 1e-6)
  assert.equal(b.shapes.length, 1)
  assert.ok(b.error < 1e-7)
  assert.ok(b.w[0][0] * b.w.at(-1)[0] < 0)
  e.pose(m, c, 0)
  assert.ok(Math.abs(m.objects.Flag.geometry.attributes.position.getX(1) + 0.007) < 1e-6)
})
test('portable motion survives GLB export alongside manual shape keys', async () => {
  const { readAsset } = await import('./src/imports.js')
  const src = flag(),
    n = src.nodes[0]
  n.geo.shapes = [{ name: 'Raise', delta: n.geo.vertices.map(() => [0, 0.01, 0]) }]
  src.clips[0].keys.Flag = [
    { f: 0, w: [0] },
    { f: 14, w: [1] },
  ]
  const doc = e.applyOps(src, [op]),
    m = e.build(doc)
  e.pose(m, doc.clips[0], 9)
  const v = m.objects.Flag.getVertexPosition(13, new T.Vector3())
  const bytes = await e.exportAsset(m, 'glb')
  assert.deepEqual(v, m.objects.Flag.getVertexPosition(13, new T.Vector3()))
  const out = await readAsset(new File([bytes], 'cloth.glb')),
    r = e.build(out)
  e.pose(r, out.clips[0], 9)
  assert.ok(v.distanceTo(r.objects.Flag.getVertexPosition(13, new T.Vector3())) < 0.001)
})
test('cloth authoring creates a textured animated panel from a blank project', () => {
  const s = e.blank()
  s.clips[0].end = 12
  const doc = e.applyOps(s, [
    { op: 'fabric', id: 'Silk', width: 0.4, length: 0.6, cols: 6, rows: 8, mat: 'Porcelain' },
    { op: 'drape', id: 'Silk', recipe: { cols: 6, rows: 8, wind: [[0, 0, 0, 5]], pins: [0, 5], self: true } },
  ])
  let model = e.build(doc)
  e.pose(model, doc.clips[0], 10)
  const g = model.objects.Silk.geometry
  assert.equal(g.index.count, 5 * 7 * 6)
  assert.equal(g.attributes.position.getZ(5), 0)
  assert.ok(g.attributes.position.getZ(45) > 0.01)
  assert.throws(() => e.applyOps(s, [{ op: 'fabric', id: 'Silk', width: 0 }]))
})
test('temporal basis preserves independent directions and handle signs', async () => {
  const { principalMotion } = await import('./src/cache.js')
  const d = flag(),
    c = d.clips[0],
    n = d.nodes[0]
  const track = Array.from({ length: c.end + 1 }, (_, t) => [0.11 * Math.sin(t), 0.23 * Math.cos(t), 0])
  bakeMotion(n, c, track, { guide: n.geo.vertices.map(() => 0) })
  const b = principalMotion(e.build(d).players[0], 2, 1e-5)
  assert.equal(b.shapes.length, 2)
  for (const [i, row] of track.entries())
    for (let j = 0; j < 3; j++) {
      let value = b.shapes.reduce((sum, col, k) => sum + b.w[i][k] * col[j], 0)
      assert.ok(Math.abs(value - row[j]) < 0.00001)
    }
})

function testFace() {
  const d = e.blank()
  const geo = {
    type: 'mesh',
    vertices: [
      [0, 0, 0.01],
      [0.02, 0, 0],
      [0.01, 0.01, 0.03],
    ],
    indices: [0, 1, 2],
    shapes: ['Blink_L', 'Jaw', 'Seal', 'LidArc', 'Contact', 'Open', 'Either'].map((name) => ({
      name,
      delta: Array(3).fill([0, 0.002, 0]),
    })),
  }
  d.nodes.push({
    kind: 'mesh',
    id: 'Face',
    geo,
    mat: 'Porcelain',
    correctives: [
      { target: 'LidArc', mode: 'arc', inputs: ['Blink_L'] },
      { target: 'Contact', mode: 'product', inputs: ['Jaw', 'Seal'] },
      { target: 'Open', mode: 'inverse', inputs: ['Seal'] },
      { target: 'Either', mode: 'union', inputs: ['Blink_L', 'Jaw'] },
    ],
  })
  const c = d.clips[0]
  c.end = 12
  c.ease = 'linear'
  c.keys.Face = [
    { f: 0, w: [0, 0.25, 0.75, 0, 0, 0, 0] },
    { f: 12, w: [1, 0.75, 0.25, 0, 0, 0, 0] },
  ]
  return d
}
test('computed channels are bound locally and evaluated after interpolation', () => {
  const d = testFace(),
    n = d.nodes[0],
    c = d.clips[0]
  assert.deepEqual(e.sample(n, c, 6).w, [0.5, 0.5, 0.5, 1, 0.25, 0.5, 0.75])
  assert.equal(e.sample(n, c, 12).w[3], 0)
  assert.deepEqual([...e.channelBindings(d).keys()], ['Blink_L', 'Jaw', 'Seal'])
  const track = e.animations(d)[0].tracks[0]
  assert.equal(track.times.length, 13)
  assert.equal(track.values[6 * 7 + 3], 1)
  assert.throws(() => e.applyOps(d, [{ op: 'channels', f: 1, values: { LidArc: 1 } }]))
})
test('invalid dependencies reject the transaction', () => {
  const d = testFace()
  d.nodes[0].correctives[0].inputs = ['Contact']
  assert.throws(() => e.validate(d), /recursive/)
  d.nodes[0].correctives[0].inputs = ['NoSuchShape']
  assert.throws(() => e.validate(d), /Invalid/)
  d.nodes[0].correctives[0].inputs = ['Jaw', 'Seal']
  assert.throws(() => e.validate(d), /one input/)
})
test('overlapping gesture envelopes recover the baseline and leave unrelated keys intact', () => {
  const d = testFace(),
    op = {
      op: 'gesture',
      f: 2,
      attack: 2,
      hold: 1,
      release: 3,
      values: { Blink_L: 1, Seal: 0 },
      offsets: { Seal: 1 },
    }
  const q = e.applyOps(d, [op]),
    w = (s, f) => e.sample(s.nodes[0], s.clips[0], f).w
  assert.equal(w(q, 4)[0], 1)
  assert.equal(w(q, 5)[2], 0)
  assert.equal(w(q, 3)[3], 4 * w(q, 3)[0] * (1 - w(q, 3)[0]))
  for (let f = 0; f <= 12; f++) {
    assert.ok(Math.abs(w(q, f)[1] - w(d, f)[1]) < 1e-7)
    if (f <= 2 || f >= 9) w(q, f).forEach((v, i) => assert.ok(Math.abs(v - w(d, f)[i]) < 1e-7))
  }
  assert.throws(() => e.applyOps(d, [{ ...op, f: 6 }]), /beyond/)
  assert.equal(d.clips[0].keys.Face.length, 2)
})
test('binocular focus tracks a world target under an animated parent', () => {
  const d = e.blank(),
    clip = d.clips[0],
    eyes = ['Eye_L', 'Eye_R']
  d.nodes = [
    { kind: 'bone', id: 'Head', p: [0, 1, 0] },
    ...eyes.map((id, i) => ({ kind: 'bone', id, parent: 'Head', p: [i ? 0.03 : -0.03, 0.1, 0.017] })),
  ]
  clip.keys.Head = [
    { f: 0, r: [5, 16, 0] },
    { f: 12, r: [-8, -19, 7] },
  ]
  const target = [0.07, 1.24, 1.05],
    op = { op: 'focus', target, from: 0, to: 12, fade: 2 }
  const doc = e.applyOps(d, [op]),
    m = e.build(doc)
  for (let f = 2; f <= 10; f++) {
    e.pose(m, doc.clips[0], f)
    for (const id of eyes) {
      const eye = m.objects[id],
        dir = eye.getWorldDirection(new T.Vector3())
      const want = e.V(target).sub(eye.getWorldPosition(new T.Vector3())).normalize()
      assert.ok(dir.distanceTo(want) < 1e-8)
    }
  }
  e.dispose(m)
  assert.throws(() => e.applyOps(d, [{ ...op, target: [0, 1, -1] }]), /front/)
  assert.throws(() => e.applyOps(d, [{ ...op, eyes: ['Unknown'] }]), /eye bones/)
})
test('matte overrides restore the original materials after a failed exposure', async () => {
  const { withMatte } = await import('./src/matte.js')
  const m = e.build(testFace()),
    obj = m.objects.Face,
    original = obj.material
  assert.throws(
    () =>
      withMatte(m, { Face: '#ff0000' }, () => {
        assert.notEqual(obj.material, original)
        throw Error('synthetic error')
      }),
    /synthetic/,
  )
  assert.equal(obj.material, original)
  e.dispose(m)
})
test('portable motion settings keep a finite target budget and non-negative tolerance', () => {
  const d = testFace(),
    set = (props) => e.applyOps(d, [{ op: 'set', id: 'Face', props }])
  assert.throws(() => set({ motionBudget: 241 }), /motion targets/)
  assert.throws(() => set({ motionTolerance: -1 }), /tolerance/)
  assert.equal(set({ motionBudget: 196, motionTolerance: 0.00027 }).nodes[0].motionBudget, 196)
})
test('viewport key changes can reuse geometry without overwriting undo state', () => {
  const d = testFace(),
    opts = { reuseGeometry: true }
  const batch = [{ op: 'gesture', f: 1, attack: 2, hold: 2, release: 4, values: { Blink_L: 1 } }]
  const result = e.applyOps(d, batch, opts)
  assert.equal(result.nodes, d.nodes)
  assert.equal(result.materials, d.materials)
  assert.notEqual(result.clips, d.clips)
  assert.equal(d.clips[0].keys.Face.length, 2)
  assert.equal(e.sample(result.nodes[0], result.clips[0], 3).w[0], 1)
  const other = e.applyOps(d, [...batch, { op: 'set', id: 'Face', props: { visible: false } }], opts)
  assert.notEqual(other.nodes, d.nodes)
  assert.equal(d.nodes[0].visible, undefined)
  assert.notEqual(e.applyOps(d, batch).nodes, d.nodes)
  assert.throws(
    () => e.applyOps(d, [...batch, { op: 'channels', f: 1, values: { Missing: 1 } }], opts),
    /Unknown/,
  )
  assert.equal(d.clips[0].keys.Face.length, 2)
})
import { tissueField, recruitment } from './src/tissue.js'
import { checkGroom, groomGeometry } from './src/fibers.js'

test('skin chart has pinned edges and a compressed pad on the near side of the origin', () => {
  const config = {
    bounds: [-40, -40, 40, 40],
    step: 1,
    bands: [{ insertion: [0, 0], origin: [22, 0], width: 8, distance: 4 }],
    thickness: 15,
  }
  const a = tissueField(config),
    b = tissueField({ ...config, pin: (x) => (Math.abs(x) < 4 ? 1 : 0) })
  assert.deepEqual(a(-40, 0), [0, 0, 0])
  assert.ok(a(0, 0)[0] > 2 && a(0, 0)[1] === 0)
  assert.ok(a(12, 0)[2] > 0 && a(-6, 0)[2] < 0)
  assert.ok(Math.abs(a(0, 7)[0] - a(0, -7)[0]) < 1e-9)
  assert.ok(b(0, 0)[0] < a(0, 0)[0] / 5)
  assert.throws(() => tissueField({ ...config, step: 0 }), /grid/)
  assert.throws(() => tissueField({ ...config, bands: [{ ...config.bands[0], origin: [0, 0] }] }), /distinct/)
})
test('activation responds to fractional delays, independent release and sampling rate', () => {
  assert.deepEqual(recruitment([0, 1, 1, 0], 25, { rise: 0, fall: 0, delay: 20 }), [0, 0.5, 1, 0.5])
  const pulse = recruitment([0, 1, 1, 0, 0], 25, { rise: 40, fall: 160 })
  assert.ok(pulse[1] > 0.6 && pulse[1] < pulse[2] && pulse[3] > pulse[1] && pulse[4] < pulse[3])
  const fast = recruitment([0, 1, 1, 1, 1], 50, { rise: 40 })
  assert.ok(Math.abs(fast[4] - pulse[2]) < 1e-12)
  assert.throws(() => recruitment([0], 24, { rise: -2 }), /Invalid/)
})
test('muscle links read one snapshot, preserve their edit range and reject conflicting writes', () => {
  const d = testFace(),
    a = { source: 'Jaw', target: 'Seal', rise: 0, fall: 0, mix: 0.5 },
    b = { source: 'Seal', target: 'Jaw', rise: 0, fall: 0 }
  const bake = (links) => e.applyOps(d, [{ op: 'recruit', from: 2, to: 8, links }])
  const q = bake([a, b]),
    r = bake([b, a])
  const w = (s, f) => e.sample(s.nodes[0], s.clips[0], f).w
  assert.deepEqual(w(q, 4), w(r, 4))
  assert.ok(Math.abs(w(q, 4)[1] - w(d, 4)[2]) < 1e-9)
  assert.equal(w(q, 4)[2], 0.5)
  assert.deepEqual(w(q, 12), w(d, 12))
  assert.equal(d.clips[0].keys.Face.length, 2)
  assert.throws(() => bake([a, a]), /duplicate/)
  assert.throws(() => bake([{ ...a, target: 'LidArc' }]), /Invalid/)
})
test('a full blink overrides the gaze-driven upper lid', () => {
  const d = testFace()
  for (const id of ['Eye_L', 'Eye_R']) d.nodes.push({ kind: 'bone', id, r: [10, 0, 0] })
  const op = { op: 'lidFollow', target: 'Seal', lag: 0 },
    q = e.applyOps(d, [op])
  const lid = (f) => e.sample(q.nodes[0], q.clips[0], f).w[2]
  assert.ok(lid(0) > 0.85 && lid(0) < 1)
  assert.ok(Math.abs(lid(6) - lid(0) * 0.5) < 1e-9)
  assert.equal(lid(12), 0)
  assert.throws(() => e.applyOps(d, [{ ...op, strength: 5 }]), /Invalid/)
})
const hair = {
  type: 'groom',
  density: 4,
  sections: 6,
  guides: [0, 0.01, 0.02].map((x) => [
    [x, 0, 0],
    [x, 0.1, 0],
    [x, 0.2, 0.03],
  ]),
}
test('guide strips produce stable tapered hair with unit normals and predictable topology', () => {
  const a = groomGeometry(hair),
    b = groomGeometry({ ...hair, density: 6 }),
    c = groomGeometry({ ...hair, seed: 5 })
  assert.equal(checkGroom(hair), 8)
  assert.equal(a.index.count / 3, 8 * 6 * 6)
  assert.equal(a.attributes.position.count, 8 * 7 * 3)
  const firstStrip = (g) => g.attributes.position.array.slice(0, 4 * 7 * 3 * 3)
  assert.deepEqual(firstStrip(a), firstStrip(b))
  assert.notDeepEqual(firstStrip(a), firstStrip(c))
  const normal = a.attributes.normal,
    p = a.attributes.position,
    vec = (attr, i) => new T.Vector3().fromBufferAttribute(attr, i)
  for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(vec(normal, i).length() - 1) < 1e-6)
  const width = (k) => vec(p, k).distanceTo(vec(p, k + 1))
  assert.ok(width(18) < width(9) * 0.1)
  for (const g of [a, b, c]) g.dispose()
})
test('groom transactions reject malformed guides, extreme counts and unknown settings', () => {
  const d = e.blank()
  d.nodes = [{ kind: 'mesh', id: 'Hair', geo: hair, mat: 'Porcelain' }]
  const set = (props) => e.applyOps(d, [{ op: 'groom', id: 'Hair', props }])
  assert.equal(set({ density: 9 }).nodes[0].geo.density, 9)
  assert.equal(hair.density, 4)
  for (const props of [
    { density: 0 },
    { density: 1e9 },
    { clump: 1.1 },
    { width: 0 },
    { radius: 0 },
    { sections: 1 },
  ])
    assert.throws(() => set(props))
  assert.throws(() => checkGroom({ ...hair, guides: [hair.guides[0], []] }), /same number/)
})
import { contract, reduceSurface } from './src/fascia.js'
import { coilGuides } from './src/coil.js'
import { aperture } from './human/lid.js'
import { bytes } from './src/node.js'
import { Readable } from 'node:stream'
function patchDemo() {
  return {
    size: [32, 40, 10],
    grid: [6, 7, 3],
    bands: [{ source: 'Jaw', origin: [24, 8, -4], insertion: [13, 27, -4], stroke: 3, width: 10 }],
    signals: Array.from({ length: 70 }, (_, f) => ({ Jaw: f >= 3 && f < 20 ? 1 : 0 })),
    iterations: 6,
    substeps: 4,
  }
}
test('a constrained muscle moves the free skin, settles and retains signed volumes', () => {
  const block = patchDemo(),
    { samples, stats } = contract(block)
  assert.equal(stats.particles, 126)
  assert.equal(stats.tetrahedra, 360)
  assert.ok(stats.peakMM > 0.1 && stats.minVolumeRatio > 0.7 && stats.maxVolumeRatio < 1.3)
  const distance = (row) => Math.hypot(...row)
  assert.equal(distance(samples[0]), 0)
  assert.ok(distance(samples[19]) > distance(samples[5]))
  assert.ok(distance(samples[20]) > distance(samples[30]))
  assert.ok(distance(samples.at(-1)) < 0.001)
  for (const q of samples) assert.ok(q.slice(0, 18).every((a) => a === 0))
  assert.equal(contract({ ...block, strength: 0 }).stats.peakMM, 0)
  assert.throws(() => contract({ ...block, substeps: 0 }))
  assert.throws(() => contract({ ...block, signals: [{}] }))
  assert.throws(() => contract({ ...block, stiffness: 0 }))
})
test('surface mode reduction reconstructs signed pulls including neutral poses', () => {
  const rows = [
    [1, 2, 3],
    [0, 0, 0],
    [-2, -4, -6],
    [1, -1, 1],
  ]
  const { modes, weights, peak } = reduceSurface(rows, 2)
  assert.ok(peak < 1e-10)
  rows.forEach((p, f) =>
    p.forEach((n, i) =>
      assert.ok(Math.abs(n - modes.reduce((s, m, k) => s + weights[f][k] * m[i], 0)) < 1e-10),
    ),
  )
  assert.deepEqual(reduceSurface([[0, 0, 0]], 2).weights, [[0, 0]])
})
test('bake muscle displacement as internal channels without mutating the input scene', () => {
  const d = testFace(),
    n = d.nodes[0],
    c = d.clips[0]
  const { size, grid, bands } = patchDemo()
  n.geo.vertices = [
    [0.012, 0.015, 0.036],
    [0.011, 0.016, 0.035],
    [0.012, 0.017, 0.035],
  ]
  const slots = ['ModeA', 'ModeB', 'ModeC']
  n.muscles = {
    settings: {},
    patches: [
      {
        size,
        grid,
        bands,
        base: [0, 0, 0],
        axes: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        slots,
      },
    ],
  }
  for (const name of slots) {
    n.geo.shapes.push({ name, delta: Array(3).fill([0, 0, 0]), baked: true })
    for (const k of c.keys.Face) k.w.push(0)
  }
  const op = { op: 'muscles', id: n.id }
  const q = e.applyOps(d, [op])
  assert.equal(c.keys.Face.length, 2)
  assert.equal(q.clips[0].keys.Face.length, 13)
  assert.ok(q.nodes[0].muscles.stats[0].peakMM > 0)
  assert.ok(!e.channelBindings(q).has('ModeA'))
  assert.throws(() => e.applyOps(q, [{ op: 'channels', f: 0, values: { ModeB: 1 } }]))
  const off = e.applyOps(q, [{ ...op, settings: { strength: 0 } }])
  assert.ok(off.clips[0].keys.Face.every((k) => k.w.slice(-3).every((x) => x === 0)))
  assert.throws(() => e.applyOps(q, [{ ...op, settings: { unknown: 1 } }]))
  d.clips.push({ ...structuredClone(c), name: 'Two' })
  assert.throws(() => e.applyOps(d, [op]), /one facial take/)
})
test('coils are deterministic in an arbitrary orthogonal frame and integrate with grooms', () => {
  const settings = { center: [0.01, 0.15, -0.08], axis: [1, 1, -2], count: 18, steps: 25 }
  const guides = coilGuides(settings)
  assert.deepEqual(guides, coilGuides(settings))
  assert.notDeepEqual(guides, coilGuides({ ...settings, seed: 0 }))
  assert.equal(checkGroom({ guides, density: 7 }), 126)
  assert.throws(() => coilGuides({ ...settings, up: settings.axis }), /independent/)
})
test('eyelid margins meet at both corners on both sides', () => {
  for (const s of [1, -1])
    for (let i = 80; i <= 213; i++) {
      const [a, b, c, k] = aperture(i * s)
      assert.ok(k >= 0 && k <= 1 && a <= c && c <= b)
      if (i === 80 || i === 213) assert.equal(a, b)
    }
})
test('binary transfers check announced and received lengths independently', async () => {
  const stream = (size) =>
    Object.assign(Readable.from([Buffer.from('ab'), Buffer.from('cd')]), {
      headers: { 'content-length': size },
    })
  for (const n of [4, undefined]) assert.equal((await bytes(stream(n))).toString(), 'abcd')
  await assert.rejects(bytes(stream(100), 0.00001), /exceeds/)
  await assert.rejects(bytes(stream(3)), /Excess/)
  await assert.rejects(bytes(stream(5)), /Incomplete/)
  await assert.rejects(bytes(stream(undefined), 0.000002), /exceeds/)
})
import { lockGuides } from './src/locks.js'
import { fibreDensity } from './src/occlusion.js'
import { lagAngles, lidPulse } from './src/kinetics.js'
test('lock sections transport through turns and generate a bounded, reproducible optical field', () => {
  const spec = {
    path: [
      [0, 0.01, 0],
      [0.03, 0.02, 0.01],
      [0.013, 0, -0.02],
      [0, -0.02, -0.01],
    ],
    width: 0.005,
    twist: 2,
    count: 32,
    steps: 23,
  }
  const guides = lockGuides(spec)
  assert.deepEqual(guides, lockGuides(spec))
  assert.notDeepEqual(guides, lockGuides({ ...spec, twist: -1 }))
  assert.ok(guides.flat(2).every(Number.isFinite))
  const density = fibreDensity([{ guides }], { size: 32 })
  assert.equal(density.length, 32 ** 3)
  assert.ok(density.some((v) => v > 0) && density[0] === 0)
  assert.throws(() => lockGuides({ ...spec, width: 0 }))
  assert.throws(() =>
    lockGuides({
      ...spec,
      path: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ],
    }),
  )
  assert.throws(() => fibreDensity([], { size: 500 }))
})
test('gather has inertial motion and returns to equilibrium', () => {
  const angle = lagAngles(
    Array.from({ length: 100 }, (_, i) => [0, i < 5 ? 0 : 12, 0]),
    24,
  )
  assert.ok(angle[5][1] < 0 && Math.abs(angle.at(-1)[1]) < 1e-5)
  assert.ok(angle.every(([x, y, z]) => x === 0 && z === 0 && Number.isFinite(y)))
  assert.throws(() => lagAngles([[1, 1, 1]], 0))
})
test('eyelid contact is continuous with flat velocity at each endpoint', () => {
  const b = (f) => lidPulse(f, 2, 1, 5)
  for (const f of [0, 2, 3, 8]) {
    assert.ok(Math.abs(b(f + 0.0001) - b(f - 0.0001)) < 1e-6)
    assert.equal(b(f), f === 0 || f === 8 ? 0 : 1)
  }
  assert.ok(b(1) > b(7) && b(2.7) === 1)
  assert.throws(() => lidPulse(0, 0, 0, 1))
})
test('monotone half-frame keys on nonuniform tracks remain bounded on either side of an extremum', () => {
  const d = testFace(),
    n = d.nodes[0],
    c = d.clips[0]
  c.interpolation = 'monotone'
  c.keys.Face = [
    [0, 0],
    [1, 0.85],
    [5, 1],
    [8, 1],
    [12, 0],
  ].map(([f, x]) => ({ f, p: [x, 0, 0] }))
  let prev = 0
  for (let j = 0; j <= 120; j++) {
    const x = e.sample(n, c, j / 10).p[0]
    assert.ok(x >= 0 && x <= 1)
    if (j >= 50 && j <= 80) assert.equal(x, 1)
    assert.ok(j <= 80 ? x >= prev : x <= prev)
    prev = x
  }
  assert.ok(e.animations(d)[0].tracks[0].times.length === 25)
  assert.notEqual(e.sample(n, c, 3).p[0], 0.925)
})
test('a curved volume transfers identical motion to a seam and rejects malformed associations', () => {
  const d = testFace(),
    n = d.nodes[0],
    c = d.clips[0],
    { size, grid, bands } = patchDemo()
  n.geo.vertices = [
    [0.012, 0.015, 0.036],
    [0.011, 0.016, 0.035],
    [0.012, 0.017, 0.035],
  ]
  const slots = ['ModeA', 'ModeB', 'ModeC']
  for (const name of slots) {
    n.geo.shapes.push({ name, baked: true, delta: Array(3).fill([0, 0, 0]) })
    for (const k of c.keys.Face) k.w.push(0)
  }
  const seam = structuredClone(n)
  seam.id = 'Bound'
  seam.geo.vertices = seam.geo.vertices.map(([x, y, z]) => [x + 0.006, y, z])
  d.nodes.push(seam)
  const bindFrom = { source: n.id, offset: 0, stride: 3 }
  const patch = {
    size,
    grid,
    bands,
    base: [0, 0, 0],
    axes: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    slots,
    relief: Array.from({ length: 42 }, (_, i) => Math.sin(i / 6)),
    contacts: [{ center: [12, 14], radii: [3, 5], compliance: 0.4 }],
  }
  n.muscles = { surfaces: [{ id: n.id }, { id: seam.id, bindFrom }], patches: [patch], settings: {} }
  const run = () => e.applyOps(d, [{ op: 'muscles', id: n.id }])
  const q = run()
  assert.deepEqual(q.nodes[0].geo.shapes.slice(-3), q.nodes[1].geo.shapes.slice(-3))
  assert.ok(q.nodes[0].muscles.stats[0].peakMM > 0)
  assert.deepEqual(
    q.clips[0].keys.Face.map((k) => k.w.slice(-3)),
    q.clips[0].keys.Bound.map((k) => k.w.slice(-3)),
  )
  bindFrom.offset = 1
  assert.throws(run, /seam binding/)
  bindFrom.offset = 0
  patch.contacts[0].radii[0] = 0
  assert.throws(run, /contact mask/)
  patch.relief.pop()
  assert.throws(run, /finite relief/)
})
import { bloodResponse, skinSettings, bakeDermis } from './src/dermis.js'
import { smilePose } from './src/smile.js'
import { liveNormals } from './src/liveSkin.js'
test('smile controls rise asymmetrically, respect contact endpoints and release', () => {
  const entries = Array.from({ length: 101 }, (_, i) => smilePose(i / 100))
  assert.ok(
    Object.values(entries[0]).every((x) => x === 0) && Object.values(entries[100]).every((x) => x === 0),
  )
  assert.ok(entries.every((p) => Object.values(p).every((x) => Number.isFinite(x) && x >= 0 && x <= 1)))
  assert.ok(entries[16].Smile_R > entries[16].Smile_L && entries[16].Jaw < 0.01)
  assert.ok(entries[46].Jaw > entries[31].Jaw && entries[46].Stretch_L > 0.4)
  assert.ok(entries[74].Cheek_R > entries[74].Jaw)
  assert.ok(smilePose(0.16, { lead: -0.075 }).Smile_R < smilePose(0.16, { lead: -0.075 }).Smile_L)
  assert.throws(() => smilePose(0.2, { laugh: 1.1 }))
})
test('agent smile preserves unrelated tracks, range and input scene', () => {
  const d = testFace(),
    n = d.nodes[0],
    c = d.clips[0]
  for (const name of ['Smile_L', 'Smile_R', 'Roll_L', 'Cheek_L']) {
    n.geo.shapes.push({ name, delta: Array(3).fill([0, 0, 0]) })
    for (const k of c.keys.Face) k.w.push(0)
  }
  const q = e.applyOps(d, [{ op: 'smile', from: 1, to: 11 }])
  assert.equal(c.keys.Face.length, 2)
  assert.ok(e.sample(q.nodes[0], q.clips[0], 6).w[7] > 0.51)
  for (const f of [0, 1, 11, 12]) assert.equal(e.sample(q.nodes[0], q.clips[0], f).w[7], 0)
  assert.equal(e.sample(q.nodes[0], q.clips[0], 6).w[0], 0.5)
  assert.throws(() => e.applyOps(d, [{ op: 'smile', from: 9, to: 12 }]))
})
test('pressure blanches a patch, refill follows release and diffuses to its neighbours', () => {
  const p = Array.from({ length: 150 }, (_, f) => [f >= 5 && f < 18 ? 0.28 : 0, 0, 0, 0])
  const signals = p.map(() => [0, 0, 0, 0])
  const { out, beats } = bloodResponse(p, signals, 2, 2, 24, {})
  assert.equal(out[0][0], 128)
  assert.ok(out[15][0] < out[15][1] && out[15][1] < 128)
  assert.ok(out[30][0] > 128 && out[30][1] > 128)
  assert.ok(Math.abs(out.at(-1)[0] - 128) <= 1)
  assert.ok(Math.max(...beats) > 0.6 && Math.min(...beats) < 0)
  assert.deepEqual(out, bloodResponse(p, signals, 2, 2, 24, {}).out)
  assert.throws(() => skinSettings({ recovery: 0 }))
  assert.throws(() => skinSettings({ exposure: 2 }))
  assert.throws(() => bloodResponse(p, signals.slice(1), 2, 2, 24, {}))
})
test('dermis chart follows local strain and is independent of the camera', () => {
  const doc = {
    nodes: ['Brow_and_lids', 'Midface', 'Lower_lip_and_jaw'].map((id, i) => ({
      id,
      geo: {
        vertices: [
          [0.006 + i * 0.015, 0.002, 0.07],
          [0.014 + i * 0.015, 0.002, 0.07],
          [0.006 + i * 0.015, 0.014, 0.07],
        ],
        indices: [0, 1, 2],
        shapes: [
          {
            name: 'Flex',
            delta: [
              [0, 0, 0],
              [-0.004, 0, 0],
              [0, 0, 0],
            ],
          },
        ],
      },
    })),
  }
  const clip = {
    name: 'A',
    end: 14,
    fps: 24,
    keys: Object.fromEntries(
      doc.nodes.map((n) => [
        n.id,
        [
          { f: 0, w: [0] },
          { f: 14, w: [1] },
        ],
      ]),
    ),
  }
  bakeDermis(doc, clip, {}, e)
  const { maps, stats } = doc.performance.skin
  assert.equal(maps.length, 15)
  assert.equal(stats.triangles, 3)
  assert.ok(stats.maxPressure > 0.46 && stats.low < 0)
  assert.notEqual(maps[0], maps[14])
})
test('posed normals include the cross term between two nonorthogonal shape changes', () => {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
  geo.setIndex([0, 1, 2])
  geo.computeVertexNormals()
  geo.morphAttributes.position = [
    [0, 0, 0, 0, 0.25, 0.21, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.36, 0, -0.15],
  ].map((a) => new T.Float32BufferAttribute(a, 3))
  const update = liveNormals(geo)
  update([1, 1])
  const observed = new T.Vector3().fromBufferAttribute(geo.attributes.posedNormal, 0)
  const exact = new T.Vector3(1, 0.25, 0.21).cross(new T.Vector3(0.36, 1, -0.15)).normalize()
  assert.ok(observed.distanceTo(exact) < 1e-6)
  update([0, 0])
  assert.equal(geo.attributes.posedNormal.getZ(0), 1)
  geo.dispose()
})

import { readAsset } from './src/imports.js'
test('current and previous native scenes open with their original node IDs', async () => {
  const doc = examples.orbit()
  const text = JSON.stringify(doc)
  for (const name of [
    'Orbit.openweld.json',
    'Orbit.openweld',
    'Orbit.voidweld.json',
    'Orbit.voidweld',
    'Orbit.astra.json',
    'Orbit.astra',
  ]) {
    const loaded = await readAsset(new File([text], name))
    assert.deepEqual(loaded, JSON.parse(text))
  }
})

test('GLB exports use the OpenWeld keys and legacy rig metadata still imports', async () => {
  const doc = e.blank()
  doc.nodes.push({ id: 'Joint', kind: 'bone' })
  doc.follow = 'Joint'
  doc.clips = [
    {
      name: 'Tilt',
      end: 40,
      fps: 20,
      keys: {
        Joint: [
          { f: 0, r: [0, 0, 0] },
          { f: 40, r: [0, 45, 0] },
        ],
      },
    },
  ]
  const glb = Buffer.from(await writeAsset(doc, 'glb'))
  const end = 20 + glb.readUInt32LE(12)
  const header = glb.toString('utf8', 20, end)
  assert.match(header, /openweldTiming/)
  assert.match(header, /openweldBone/)
  assert.doesNotMatch(header, /astra(Bone|Timing|Follow)/)
  for (const legacy of [null, 'voidweld', 'astra']) {
    const chunk = legacy ? header.replaceAll('openweld', legacy).padEnd(header.length) : header
    const f = new File([glb.subarray(0, 20), chunk, glb.subarray(end)], 'Test.glb')
    const loaded = await readAsset(f)
    assert.equal(loaded.follow, 'Joint')
    assert.equal(loaded.clips[0].fps, 20)
    assert.equal(loaded.clips[0].end, 40)
    assert.equal(loaded.nodes.find((n) => n.id === 'Joint').kind, 'bone')
  }
})

function assemblyFixture() {
  const s = e.blank()
  const mesh = (id, parent, p) => ({
    id,
    parent,
    p,
    kind: 'mesh',
    mat: 'Porcelain',
    geo: { type: 'box', size: [1, 1, 0.2] },
  })
  s.nodes = [
    { id: 'Body', kind: 'group', p: [2, 0, 0], r: [0, 35, 0] },
    { id: 'Carrier', parent: 'Body', kind: 'group', p: [0, 0, -0.1] },
    mesh('Base', 'Carrier', [0, 0, 0.1]),
    mesh('Lid', 'Body', [0, 0, 0.22]),
    mesh('Cap', 'Body', [0, 0, 0.43]),
    { ...mesh('Hidden', 'Body', [0, 1, 0]), visible: false },
  ]
  return s
}
test('exploded parts hold in parent coordinates, keep their children and return exactly', () => {
  const src = assemblyFixture()
  const before = structuredClone(src)
  const op = {
    op: 'explode',
    name: 'Service',
    seconds: 4,
    fps: 24,
    distance: 2,
    stagger: 0.35,
    parts: [
      { id: 'Carrier', offset: [0, 0, -1] },
      { id: 'Cap', label: 'Cover', caption: 'Closes the case.', offset: [0, 0, 2] },
    ],
  }
  const s = e.applyOps(src, [op])
  assert.deepEqual(src, before)
  const clip = s.clips.at(-1)
  assert.equal(clip.end, 96)
  assert.equal(clip.assembly.parts[1].label, 'Cover')
  const model = e.build(s)
  try {
    const xyz = (id) => model.objects[id].position.toArray()
    for (const f of [0, 43, 57, 96]) {
      e.pose(model, clip, f)
      const open = f > 0 && f < 96
      assert.deepEqual(xyz('Carrier'), [0, 0, open ? -2.1 : -0.1])
      assert.deepEqual(xyz('Base'), [0, 0, 0.1])
      assert.deepEqual(xyz('Lid'), [0, 0, 0.22])
      assert.deepEqual(xyz('Cap'), [0, 0, open ? 4.43 : 0.43])
    }
  } finally {
    e.dispose(model)
  }
  assert.throws(() => e.applyOps(s, [op]), /new clip name/)
  const replaced = e.applyOps(s, [{ ...op, replace: true, distance: 3 }])
  assert.equal(replaced.clips.length, s.clips.length)
  assert.equal(replaced.clips.at(-1).assembly.distance, 3)
})
test('automatic layouts separate coaxial components and skip hidden geometry', () => {
  for (const axis of ['radial', 'x', 'y', 'z']) {
    const s = e.applyOps(assemblyFixture(), [{ op: 'explode', axis }])
    const c = s.clips.at(-1)
    const p = c.assembly.parts
    assert.equal(p.length, 3)
    assert.ok(!p.some((x) => x.id === 'Hidden'))
    assert.equal(new Set(p.map((x) => x.offset.join(','))).size, 3)
    assert.ok(p.every((x) => x.offset.every(Number.isFinite)))
    if (axis === 'radial') assert.ok(p.every((x) => x.offset[2] === 0))
  }
})
test('invalid assembly edits are transactional', () => {
  const s = assemblyFixture(),
    before = structuredClone(s)
  const a = { id: 'Carrier', offset: [0, 0, 1] }
  for (const opts of [
    { parts: [a, a] },
    { parts: [a, { ...a, id: 'Base' }] },
    { parts: [a, { id: 'Cap', offset: [1, NaN, 0] }] },
    { axis: 'w' },
    { parent: 'Missing' },
    { seconds: 0 },
    { fps: 0 },
    { stagger: 1 },
    { distance: 0 },
    { motion: 'Missing' },
    { name: 'Take 01', replace: true },
  ])
    assert.throws(() => e.applyOps(s, [{ op: 'explode', ...opts }]))
  assert.deepEqual(s, before)
})
test('film audio has deterministic stereo samples and fades at the cuts', async () => {
  const { renderScore, rate } = await import('./src/score.js')
  const opts = { mode: 'product', frames: 48, fps: 24, partCount: 5, sound: 'score' }
  const a = renderScore(opts)
  assert.equal(a.length, rate * 4)
  assert.deepEqual(a, renderScore(opts))
  assert.equal(Math.abs(a[0]), 0)
  assert.ok(Math.abs(a.at(-1)) < 0.0001)
  assert.ok(a.every((x) => Number.isFinite(x) && Math.abs(x) < 0.99))
  assert.ok(a.some((x) => Math.abs(x) > 0.25))
})

import { compile, production, voices, surfaces } from './src/studio/plan.js'
import { mix, wav } from './src/studio/audio.js'
import { readMidi, midi } from './src/studio/midi.js'
import { vectorFrame } from './src/studio/design.js'
import { readFileSync as readFixture } from 'node:fs'
test('audio-only sessions produce identical samples, aligned stems and a stereo master', () => {
  const doc = e.applyOps(
    examples.session(),
    JSON.parse(readFixture(new URL('Sound-patch.json', import.meta.url))),
  )
  const plan = compile(doc, { seconds: 2 })
  const { layers, audio, report } = mix(plan, { stems: true })
  assert.deepEqual(mix(plan).audio, audio)
  assert.equal(report.clipped, 0)
  assert.equal(layers.length, 2)
  assert.equal(report.frames, 96000)
  assert.ok(report.rmsDB > -60)
  assert.ok(audio.every((v, i) => Math.abs(v - layers[0].audio[i] - layers[1].audio[i]) < 1e-6))
  assert.ok(Math.abs(audio[0] - audio.at(-2)) < 1e-6)
  const bytes = wav(audio)
  assert.equal(bytes.length, 44 + 96000 * 6)
  const imported = readMidi(midi(plan))
  assert.equal(imported.bpm, 120)
  assert.equal(imported.tracks.length, 2)
  assert.throws(() => readMidi(bytes))
})
test('studio resolves linked contact times and rejects malformed patches without altering the project', () => {
  const s = examples.meridian()
  s.production = production(s)
  const hit = (mode, seconds) => compile(s, { mode, seconds }).tracks[1].cues[1].time
  assert.ok(Math.abs(hit('product', 16) - hit('product', 8) * 2) < 0.001)
  assert.ok(hit('product', 16) < hit('assembly', 16))
  assert.throws(() => e.applyOps(s, [{ op: 'track', id: 'contact', props: { gain: Infinity } }]))
  assert.equal(s.production.tracks[1].gain, 0)
  assert.throws(() =>
    e.applyOps(s, [
      { op: 'cue', track: 'contact', id: 'bad', props: { kind: 'tick', interval: -1, time: 0, duration: 1 } },
    ]),
  )
})
test('all procedural voices reach the master and solo excludes other tracks', () => {
  const s = examples.session()
  s.production.seconds = 2
  s.production.tracks[0].cues = voices.map((kind, i) => ({
    id: 'k' + i,
    kind,
    time: 0.03 * i,
    duration: 0.24,
    velocity: 0.25,
    material: surfaces[i % surfaces.length],
    pcm: kind === 'sample' ? 'AAAAAA==' : undefined,
  }))
  const plan = compile(s),
    m = mix(plan)
  assert.ok(m.report.rmsDB > -65)
  assert.equal(m.report.clipped, 0)
  plan.tracks.push({ id: 'solo', solo: true, cues: [] })
  assert.ok(mix(plan).audio.every((x) => x === 0))
})
test('capture and reuse preserves asset independence, escapes SVG content and respects timing', () => {
  const doc = e.applyOps(examples.session(), [
    { op: 'graphic', id: 'title', props: { kind: 'title', text: '<demo>', time: 0, duration: 2 } },
    { op: 'capture', id: 'asset', kind: 'graphic', source: 'title' },
    { op: 'instantiate', id: 'asset', to: 'second', time: 3 },
    { op: 'graphic', id: 'title', props: { text: 'Edited' } },
  ])
  const svg = vectorFrame(compile(doc), 4)
  assert.ok(svg.includes('&#60;demo&#62;') && !svg.includes('Edited'))
  assert.throws(() => vectorFrame(compile(doc), 7))
})
test('dandelion procedural surfaces are reproducible and normals are finite', () => {
  const opts = { type: 'dandelion', part: 'Silk', count: 36, hairs: 14, seed: 46 }
  const a = e.geometry(opts),
    b = e.geometry(opts)
  assert.deepEqual(a.attributes.position.array, b.attributes.position.array)
  assert.ok(a.attributes.normal.array.every(Number.isFinite))
  assert.ok(a.index.count > 2000)
  assert.throws(() => e.geometry({ ...opts, hairs: 1e8 }))
  a.dispose()
  b.dispose()
})
