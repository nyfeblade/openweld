import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3, Raycaster, Mesh, MeshBasicMaterial, DoubleSide } from 'three'
import { surfaceMaps } from '../src/realism/surface.js'
import { auditSurfaces } from '../src/realism/audit.js'
import { transfer } from '../src/realism/transfer.js'
import { materialFiles } from '../src/texturePanel.js'
import { guide } from '../src/guide.js'
import { bakedMaps } from '../src/realism/weather.js'
import { reduceMesh } from '../src/gameMesh.js'
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js'
import { geometry, physical, blank, applyOps, build, dispose, stats, pose } from '../src/engine.js'
import { atlasSource, measureAtlas } from '../src/realism/atlas.js'

test('shell loft has smooth seam normals, exact end sections and a UV seam', () => {
  const def = {
    type: 'shell',
    stations: [
      [-2, 0.06, 0, 0.03],
      [0, 0.68, 0.3, 0.53],
      [2, 0.36, 0, 0.34],
    ],
    segments: 36,
    tiles: [2, 4],
    exponent: 0.6,
  }
  const g = geometry(def)
  const { position: p, normal: n, uv } = g.attributes
  assert.equal(g.boundingBox.min.z, -2)
  assert.equal(g.boundingBox.max.z, 2)
  for (let i = 0; i <= 37 * 8; i += 37) {
    assert.equal(uv.getX(i + 36), 2)
    for (const attr of [p, n])
      assert.ok(
        new Vector3()
          .fromBufferAttribute(attr, i)
          .distanceTo(new Vector3().fromBufferAttribute(attr, i + 36)) < 1e-6,
      )
  }
  assert.throws(() => geometry({ ...def, stations: def.stations.slice().reverse() }))
})
test('bent sheet contains real through-slots and clearances', () => {
  const def = { type: 'panel', bend: 35, slots: [[0, 0, 0.54, 0.21]], detail: 3 }
  const g = geometry(def),
    o = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }))
  const hits = (x) => new Raycaster(new Vector3(x, 0, 2), new Vector3(0, 0, -1)).intersectObject(o)
  assert.equal(hits(0).length, 0)
  assert.ok(hits(0.68).length >= 2)
  assert.ok(g.boundingBox.max.z < 0.032)
  assert.throws(() => geometry({ ...def, slots: [...def.slots, [0, 0.12, 0.6, 0.31]] }))
  assert.throws(() => geometry({ ...def, steps: 900 }))
})
test('layer compiler is reproducible and channels survive material export', () => {
  const recipe = {
    size: 128,
    seed: 8,
    layers: [{ from: [0.2, 0.2], to: [0.7, 0.2], width: 0.03, height: -2, count: 5 }],
  }
  const maps = surfaceMaps(recipe)
  assert.deepEqual(maps, surfaceMaps(recipe))
  assert.notDeepEqual(maps, surfaceMaps({ ...recipe, seed: 9 }))
  assert.ok(maps.normal.some((v) => v < 96))
  assert.throws(() => surfaceMaps({ ...recipe, size: 4096 }))
  const m = { color: '#b9b9b9', surface: recipe }
  const files = materialFiles('Skin', m)
  for (const key of ['base', 'normal', 'orm']) assert.equal(files['Skin-' + key + '.png'][0], 137)
  const mat = physical(m)
  mat.name = 'Skin'
  assert.equal(mat.roughnessMap, mat.aoMap)
  assert.equal(mat.metalnessMap, mat.aoMap)
  assert.equal(mat.roughness, 1)
  const doc = { materials: { Skin: m } }
  assert.equal(auditSurfaces([mat], doc, []).rgba8MipBytes, 3 * 4 * 21845)
  mat.normalMap = null
  assert.throws(() => auditSurfaces([mat], doc, []), /normalMap/)
})
test('BVH transfer respects relative transforms, hit budgets and shared material isolation', () => {
  const d = blank()
  d.nodes = [
    { id: 'low', kind: 'mesh', geo: { type: 'plane', segments: 3 }, mat: 'Porcelain', p: [2, 0, 0] },
    {
      id: 'high',
      kind: 'mesh',
      geo: { type: 'plane', segments: 32, noise: 0.017 },
      mat: 'Porcelain',
      p: [2, 0, 0.01],
    },
  ]
  const op = { op: 'bakeDetail', id: 'low', source: 'high', size: 64, cage: 0.08 }
  const out = applyOps(d, [op])
  const baked = out.materials.low_Baked
  assert.equal(baked.detailBake.hits, 4096)
  assert.ok(baked.normalMap.startsWith('data:image/png;base64,') && baked.aoMap.length > 128)
  assert.equal(d.nodes[0].mat, 'Porcelain')
  assert.equal(out.nodes[1].mat, 'Porcelain')
  assert.throws(() => applyOps(out, [op]), /Existing/)
  d.nodes[1].p[0] = 9
  assert.throws(() => applyOps(d, [op]), /No detail hits/)
  assert.throws(
    () => transfer(geometry({ type: 'box' }), geometry({ type: 'box' }), { size: 64, samples: 0 }),
    /Overlapping/,
  )
  assert.throws(() => transfer(null, null, { size: 1024, samples: 6 }), /budget/)
})
test('agent guide example builds with tangents on every textured part', () => {
  const section = guide('fabrication', () => readFileSync('Guide.md', 'utf8'))
  const scene = build(
    applyOps(blank(), JSON.parse(section.split('\x60\x60\x60json')[1].split('\x60\x60\x60')[0])),
  )
  for (const o of Object.values(scene.objects))
    assert.ok(o.geometry.attributes.tangent.array.every(Number.isFinite))
  dispose(scene)
})

// Check actual resulting triangles, independently of the chart metadata.
// Interior samples can have exactly one owner. Edges are shared.
function verifyAtlas(g, n = 192) {
  const uv = g.attributes.uv
  assert.ok(uv.array.every((v) => v > 0 && v < 1))
  const occupied = new Set()
  for (let f = 0; f < g.index.count; f += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => g.index.getX(f + k))
    const [x, y] = [n * uv.getX(a), n * uv.getY(a)]
    const [bx, by] = [n * uv.getX(b), n * uv.getY(b)]
    const [cx, cy] = [n * uv.getX(c), n * uv.getY(c)]
    const area = (bx - x) * (cy - y) - (by - y) * (cx - x)
    assert.ok(area > 0)
    for (let j = Math.floor(Math.min(y, by, cy)); j < Math.max(y, by, cy); j++) {
      for (let i = Math.floor(Math.min(x, bx, cx)); i < Math.max(x, bx, cx); i++) {
        const dx = i + 0.5 - x,
          dy = j + 0.5 - y
        const u = (dx * (cy - y) - dy * (cx - x)) / area
        const v = (dy * (bx - x) - dx * (by - y)) / area
        if (Math.min(u, v, 1 - u - v) < 1e-8) continue
        assert.ok(!occupied.has(j * n + i), 'UV coverage must be unique')
        occupied.add(j * n + i)
      }
    }
  }
  return occupied.size / n ** 2
}
test('UV charts split rigid geometry, preserve all positions and pack disjoint interiors', () => {
  for (const geo of [
    { type: 'box' },
    { type: 'sphere', segments: 28 },
    { type: 'panel', bend: 27, slots: [[0, 0, 0.47, 0.2]], detail: 2, steps: 8 },
    {
      type: 'shell',
      segments: 24,
      steps: 3,
      stations: [
        [-4, 0.1, 0, 0.12],
        [0, 1, 0, 0.6],
        [4, 0.7, 0.2, 0.36],
      ],
    },
    { type: 'mesh', vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2, 0, 1, 2] },
  ]) {
    const src = geometry(geo)
    const atlas = geometry({ ...geo, atlas: {} })
    assert.equal(atlas.index.count, (src.index || src.attributes.position).count)
    for (let j = 0; j < atlas.index.count; j++) {
      const p = new Vector3().fromBufferAttribute(src.attributes.position, src.index ? src.index.getX(j) : j)
      const q = new Vector3().fromBufferAttribute(atlas.attributes.position, atlas.index.getX(j))
      assert.deepEqual(p, q)
    }
    const coverage = verifyAtlas(atlas)
    assert.ok(coverage > 0.12)
    assert.ok(Math.abs(coverage - atlas.userData.atlas.coverage) < 0.025)
    assert.ok(atlas.userData.atlas.charts > 1)
    assert.deepEqual(atlas.attributes.uv.array, geometry({ ...geo, atlas: {} }).attributes.uv.array)
  }
})
test('a packed target accepts an unmodified high-poly source for the existing detail baker', () => {
  const src = geometry({ type: 'box' })
  const g = geometry({ type: 'box', atlas: {} })
  const { report } = transfer(g, src, { size: 128, samples: 0, cage: 0.05 })
  assert.equal(report.degenerateUV, 0)
  assert.equal(report.misses, 0)
  assert.ok(report.hits > 8192)
})
test('weathering emits editable paint, curvature wear and a portable PNG set on an isolated material', () => {
  const d = blank()
  d.nodes = ['Case', 'Latch'].map((id, i) => ({
    kind: 'mesh',
    id,
    geo: { type: 'box' },
    mat: 'Porcelain',
    p: [4 * i, 0, 0],
  }))
  d.materials.Porcelain.surface = {
    style: 'Brushed',
    size: 128,
    layers: [{ from: [0, 0.25], to: [1, 0.25], width: 0.09, color: '#f4151a', height: -1.2 }],
  }
  const op = { op: 'atlas', id: 'Case', weather: { edges: 0.85, grime: 0.48, samples: 0 } }
  const doc = applyOps(d, [op])
  assert.equal(doc.nodes[1].mat, 'Porcelain')
  assert.ok(!d.nodes[0].geo.atlas)
  const mat = doc.nodes[0].mat
  assert.notEqual(mat, 'Porcelain')
  const model = build(doc),
    g = model.objects.Case.geometry
  const maps = bakedMaps(g)
  assert.ok(maps.report.exposed > 100)
  assert.ok(!maps.report.occluded)
  assert.ok(atlasSource(g).oldUV)
  assert.ok(maps.base.some((v, i) => i % 4 === 0 && v > 180 && maps.base[i + 1] < 48))
  assert.equal(stats(model).atlases[0].charts, 6)
  assert.ok(g.attributes.tangent.array.every(Number.isFinite))
  const files = materialFiles(mat, doc.materials[mat], g)
  const record = JSON.parse(new TextDecoder().decode(files[mat + '-material.json']))
  assert.equal(files[record.map][0], 137)
  assert.equal(record.aoMap, record.metalnessMap)
  assert.notDeepEqual(files[record.map], materialFiles(mat, doc.materials[mat])[record.map])
  assert.ok(!model.objects.Latch.geometry.userData.atlas)
  assert.ok(model.mats[mat].map.image.data.every((v, i) => maps.base[i] === v))
  assert.equal(model.mats[mat].aoMap, model.mats[mat].metalnessMap)
  assert.equal(auditSurfaces([model.mats[mat]], doc, []).surfaces[0].atlas.charts, 6)
  const again = build(JSON.parse(JSON.stringify(doc)))
  assert.deepEqual(bakedMaps(again.objects.Case.geometry), maps)
  const changed = build(applyOps(doc, [{ ...op, weather: { ...op.weather, seed: 77 } }]))
  assert.notDeepEqual(bakedMaps(changed.objects.Case.geometry).base, maps.base)
  const restored = applyOps(doc, [{ op: 'atlas', id: 'Case', remove: true }])
  assert.deepEqual(restored.nodes[0].geo, d.nodes[0].geo)
  const original = build(restored)
  assert.ok(!original.objects.Case.geometry.userData.atlas)
  dispose(original)
  const copied = applyOps(doc, [{ op: 'copy', id: 'Case', to: 'Other' }])
  assert.notEqual(copied.nodes.at(-1).mat, mat)
  for (const m of [model, again, changed]) dispose(m)
})
test('local AO responds to occluder transforms and edits without stale cache reuse', () => {
  const d = blank()
  d.nodes = [
    { id: 'Plate', kind: 'mesh', geo: { type: 'plane', segments: 4 }, mat: 'Porcelain' },
    {
      id: 'Roof',
      kind: 'mesh',
      geo: { type: 'box', size: [0.4, 0.6, 0.04] },
      mat: 'Porcelain',
      p: [0, 0, 0.05],
    },
  ]
  d.materials.Porcelain.surface = { style: 'Brushed', size: 128 }
  const op = {
    op: 'atlas',
    id: 'Plate',
    weather: { edges: 0.9, grime: 0.8, samples: 12, stride: 2, reach: 0.4, occluders: ['Roof'] },
  }
  const doc = applyOps(d, [op])
  const near = build(doc)
  const far = build(applyOps(doc, [{ op: 'set', id: 'Roof', props: { p: [0, 0, 4] } }]))
  const nearMaps = bakedMaps(near.objects.Plate.geometry),
    farMaps = bakedMaps(far.objects.Plate.geometry)
  assert.ok(nearMaps.report.occluded > 100)
  assert.equal(farMaps.report.occluded, 0)
  assert.ok(nearMaps.orm.some((v, i) => i % 4 === 0 && v + 70 < farMaps.orm[i]))
  assert.notDeepEqual(nearMaps.base, farMaps.base)
  const pruned = applyOps(doc, [{ op: 'remove', id: 'Roof' }])
  assert.deepEqual(pruned.nodes[0].geo.atlas.weather.occluders, [])
  dispose(near)
  dispose(far)
})
test('atlas rejects unsuitable topology, unsafe budgets, altered transforms and imported replacement maps', () => {
  const d = blank()
  d.nodes = [{ id: 'Box', kind: 'mesh', mat: 'Porcelain', geo: { type: 'box' } }]
  const op = { op: 'atlas', id: 'Box', weather: {} }
  for (const args of [
    { angle: 0 },
    { gutter: 32 },
    { weather: { reach: 0 } },
    { weather: { stride: 5 } },
    { weather: { edges: -1 } },
    { weather: { samples: 33 } },
    { weather: { occluders: ['Box'] } },
  ]) {
    assert.throws(() => applyOps(d, [{ ...op, ...args }]))
  }
  d.materials.Porcelain.surface = { size: 2048 }
  assert.throws(() => applyOps(d, [op]), /budget/)
  d.materials.Porcelain.surface.size = 128
  d.materials.Porcelain.repeat = [2, 1]
  assert.throws(() => applyOps(d, [op]), /transform/)
  delete d.materials.Porcelain.repeat
  d.materials.Porcelain.map = 'data:image/png;base64,AAAA'
  assert.throws(() => applyOps(d, [op]), /imported/)
  assert.throws(
    () => geometry({ type: 'mesh', vertices: [0, 0, 0, 1, 0, 0, 2, 0, 0], atlas: {} }),
    /Collapsed/,
  )
})

test('Vesper hull retains packed chart orientation at the shipped budgets', async () => {
  await MeshoptSimplifier.ready
  const d = JSON.parse(readFileSync('examples/vesper.json', 'utf8'))
  const hull = geometry(d.nodes.find((n) => n.id === 'Monocoque').geo)
  const { uv } = hull.attributes
  const src = measureAtlas(uv, hull.index.array)
  assert.ok(src.coverage > 0.55 && src.coverage < 1)
  const [a, b, c] = hull.index.array
  assert.equal(measureAtlas(uv, [a, c, b]).folds, 1)
  assert.equal(measureAtlas(uv, [a, a, a]).folds, 1)
  for (const goal of [4250, 1748]) {
    const reduced = reduceMesh(hull, goal)
    const delivered = measureAtlas(reduced.attributes.uv, reduced.index.array)
    assert.equal(delivered.folds, 0)
    assert.ok(Math.abs(delivered.coverage - src.coverage) < 0.001)
    assert.ok(delivered.triangles <= goal)
    verifyAtlas(reduced, 384)
  }
})

test('skinning follows the source vertex across chart splits and repacking', () => {
  const d = blank()
  const points = [
    [0, 0, 0],
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ]
  const geo = { type: 'mesh', vertices: points, indices: [0, 2, 1, 0, 1, 3] }
  d.nodes = [
    { kind: 'bone', id: 'Root' },
    { kind: 'bone', id: 'Tip', parent: 'Root', p: [0, 1, 0] },
    {
      kind: 'mesh',
      id: 'Fold',
      mat: 'Porcelain',
      geo,
      skin: {
        bones: ['Root', 'Tip'],
        weights: [
          [[0, 1]],
          [
            [0, 0.2],
            [1, 0.8],
          ],
          [[1, 1]],
          [
            [0, 0.55],
            [1, 0.45],
          ],
        ],
      },
    },
  ]
  d.clips[0].keys.Tip = [
    { f: 0, p: [0, 1, 0] },
    { f: 8, p: [0, 1, 0.6] },
  ]
  const src = build(d)
  pose(src, d.clips[0], 8)
  const doc = applyOps(d, [{ op: 'atlas', id: 'Fold' }])
  const mesh = build(doc)
  const g = mesh.objects.Fold.geometry
  assert.equal(g.attributes.position.count, 6)
  assert.equal(doc.nodes[2].skin.weights.length, 4)
  pose(mesh, doc.clips[0], 8)
  for (let i = 0; i < g.attributes.position.count; i++) {
    const q = mesh.objects.Fold.getVertexPosition(i, new Vector3())
    const index = atlasSource(g).sourceIndices[i]
    assert.ok(q.distanceTo(src.objects.Fold.getVertexPosition(index, new Vector3())) < 1e-6)
  }
  const unbound = blank()
  unbound.nodes = [{ kind: 'mesh', id: 'Fold', mat: 'Porcelain', geo }]
  const chain = applyOps(unbound, [
    { op: 'atlas', id: 'Fold' },
    {
      op: 'rigChain',
      id: 'Flex',
      meshes: ['Fold'],
      points: [
        [0, 0, 0],
        [0, 1, 0],
      ],
    },
  ])
  assert.equal(chain.nodes[0].skin.weights.length, 4)
  for (const update of [{ angle: 42 }, { remove: true }]) {
    const m = build(applyOps(chain, [{ op: 'atlas', id: 'Fold', ...update }]))
    assert.equal(m.objects.Fold.geometry.attributes.skinWeight.count, update.remove ? 4 : 6)
    dispose(m)
  }
  dispose(mesh)
  dispose(src)
})
