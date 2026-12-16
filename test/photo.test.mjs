import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { applyOps, blank, build, dispose, geometry, staticMeshes, validate } from '../src/engine.js'
import { coatLayer, furGeometry } from '../src/realism/fur.js'
import { checkPhoto, lens, prepareTraceColors, sampleCamera, textureEdge } from '../src/realism/photo.js'

function fixture() {
  const doc = blank()
  doc.nodes.push({
    id: 'Face',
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
      uv: [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
      uv1: [
        [0, 1],
        [1, 1],
        [0, 0],
      ],
      colors: [
        [0.1, 0.8, 0.1, 1],
        [0.4, 0.2, 0.1, 1],
        [0.5, 0.4, 0.3, 1],
      ],
      comb: Array(3).fill([0, 1, 0]),
      tangents: Array(3).fill([1, 0, 0, -1]),
      shapes: [{ name: 'longer', delta: Array(3).fill([0, 0.15, 0]) }],
    },
    fur: { count: 52, radius: 0.001, length: 0.09 },
    w: [0.4],
  })
  return doc
}

test('a trace combines RGB fur and RGBA surfaces without corrupting the color stride', () => {
  const m = build(fixture())
  const scene = staticMeshes(m.root)
  const source = scene.children[0].geometry.getAttribute('color')
  const coat = coatLayer(scene, m.doc.nodes)
  scene.add(coat.layer)
  const g = coat.layer.children[0].geometry
  const rgb = g.getAttribute('color')
  assert.equal(rgb.itemSize, 3)
  prepareTraceColors(scene)
  const rgba = g.getAttribute('color')
  assert.equal(rgba.itemSize, 4)
  for (let i = 0; i < rgb.count; i++) {
    assert.deepEqual([...rgba.array.slice(i * 4, i * 4 + 4)], [...rgb.array.slice(i * 3, i * 3 + 3), 1])
  }
  assert.equal(scene.children[0].geometry.getAttribute('color'), source)
  coat.dispose()
  scene.children[0].geometry.dispose()
  dispose(m)
})

test('texture array grows with the source up to the device and allocation limits', () => {
  const scene = new T.Scene()
  function add(size) {
    scene.add(
      new T.Mesh(
        new T.PlaneGeometry(),
        new T.MeshStandardMaterial({
          map: new T.Texture({ width: size, height: 256 }),
        }),
      ),
    )
  }
  assert.equal(textureEdge(scene), 512)
  add(3072)
  assert.equal(textureEdge(scene), 3072)
  assert.equal(textureEdge(scene, 2048), 2048)
  for (let i = 1; i < 32; i++) add(8192)
  assert.ok(textureEdge(scene) ** 2 * 32 * 4 <= 256 * 1024 ** 2)
})

test('lens sampling keeps the focal plane aligned and does not move the original camera', () => {
  const c = new T.PerspectiveCamera(39, 1.3, 0.01, 50)
  const focus = new T.Vector3(0.1, -0.2, 0.5)
  c.position.set(1, 0.5, 2)
  c.lookAt(focus)
  c.updateMatrixWorld()
  const cam = lens(c, focus, 2, 0),
    sub = cam.clone()
  const p = c.position.clone(),
    front = focus.clone().lerp(p, 0.74)
  let spread = 0
  for (let i = 1; i <= 32; i++) {
    sampleCamera(cam, sub, i, 1200, 900)
    const q = focus.clone().project(sub)
    assert.ok(Math.abs(q.x) * 1200 <= 1.001 && Math.abs(q.y) * 900 <= 1.001)
    spread = Math.max(spread, Math.abs(front.clone().project(sub).x) * 1200)
  }
  assert.ok(spread > 10)
  assert.deepEqual(cam.position.toArray(), p.toArray())
  assert.equal(lens(c, focus, 0, 0), c)
  for (const options of [
    { photo: 8, samples: 16 },
    { softness: 1.1 },
    { fStop: -1 },
    { photo: 1.2 },
    { focusDistance: NaN },
  ])
    assert.throws(() => checkPhoto(options))
})

test('surface fur has stable nested roots, UV inheritance, an outward winding and masked regions', () => {
  const n = fixture().nodes[0],
    g = geometry(n.geo)
  const full = furGeometry(g, n.fur),
    preview = furGeometry(g, n.fur, 0.5)
  assert.equal(full.index.count, 52 * 9)
  assert.equal(preview.index.count, 26 * 9)
  const p = full.attributes.position
  for (let i = 0; i < 26; i++) {
    const root = (geo) =>
      new T.Vector3()
        .fromBufferAttribute(geo.attributes.position, 5 * i)
        .lerp(new T.Vector3().fromBufferAttribute(geo.attributes.position, 5 * i + 1), 0.5)
    assert.ok(root(full).distanceTo(root(preview)) < 1e-6)
    assert.ok(Math.abs(full.attributes.uv.getX(5 * i) - root(full).x) < 1e-6)
    assert.ok(Math.abs(full.attributes.uv.getY(5 * i) + full.attributes.uv1.getY(5 * i) - 1) < 1e-6)
    assert.ok(Math.abs(full.morphAttributes.position[0].getY(5 * i + 3) - 0.15) < 1e-6)
  }
  const point = (i) => new T.Vector3().fromBufferAttribute(p, full.index.getX(i))
  const normal = new T.Triangle(point(0), point(1), point(2)).getNormal(new T.Vector3())
  assert.ok(normal.z > 0)
  g.attributes.owcomb.array.fill(0)
  assert.equal(furGeometry(g, n.fur).index.count, 0)
})

test('coat follows linked expressions, parent visibility and transforms without entering the export mesh', () => {
  const doc = fixture(),
    m = build(doc),
    base = m.objects.Face
  const coat = coatLayer(m.root, doc.nodes, true)
  base.position.x = 0.35
  base.morphTargetInfluences[0] = 0.8
  m.root.visible = false
  m.root.updateMatrixWorld()
  coat.sync()
  const hair = coat.layer.children[0]
  assert.equal(hair.visible, false)
  assert.equal(hair.matrix.elements[12], 0.35)
  assert.equal(hair.morphTargetInfluences[0], 0.8)
  m.root.visible = true
  coat.sync()
  assert.equal(hair.visible, true)
  assert.equal(base.children.length, 0)
  const posed = staticMeshes(m.root)
  assert.ok(Math.abs(posed.children[0].geometry.attributes.position.getY(0) - 0.12) < 1e-5)
  coat.dispose()
  dispose(m)
})

test('RGBA, tangents, second UV set and comb directions survive supported surface edits', () => {
  const doc = fixture(),
    n = doc.nodes[0]
  Object.assign(doc.materials.Porcelain, {
    sheen: 0.4,
    sheenRoughness: 0.2,
    alphaTest: 0.15,
    normalGainY: -1,
  })
  const model = build(doc)
  const obj = model.objects.Face
  assert.equal(obj.material.vertexColors, true)
  assert.equal(obj.material.sheenRoughness, 0.2)
  assert.equal(obj.material.normalScale.y, -1)
  assert.equal(obj.geometry.attributes.tangent.getW(1), -1)
  const refined = applyOps(doc, [{ op: 'refine', id: 'Face', levels: 1 }])
  const g = geometry(refined.nodes[0].geo)
  for (const k of ['color', 'owcomb', 'uv1']) assert.equal(g.attributes[k].count, 6)
  assert.equal(g.attributes.color.itemSize, 4)
  n.geo.colors.pop()
  assert.throws(() => geometry(n.geo))
  n.fur.count = 10000000
  assert.throws(() => validate(doc))
  dispose(model)
})
