import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {
  cameraFrame,
  matchedCamera,
  fitPortrait,
  applyPortrait,
  intersectRays,
} from '../src/realism/portrait.js'
import { facialShapes, opticalEye } from '../src/realism/feline.js'
import { illumination } from '../src/realism/capture.js'
import { furGeometry, checkFur } from '../src/realism/fur.js'
import { addShapes } from '../src/sculpt.js'
import { snapshot } from '../src/view.js'

const basis = { unit: 1, rotation: [0, 0, 0, 1], center: [0, 0, 0] }
const points = [
  [-2, 1, 0],
  [2, 1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1.8, -1],
  [0, -2, 1.2],
  [-1.6, -0.5, -0.3],
  [1.6, -0.5, -0.3],
  [0, 0, 2],
  [2, 3, -1],
]
const V = (p) => new T.Vector3(...p)
const vertices = (ps) => new T.Float32BufferAttribute(ps.flat(), 3)
function setup() {
  const root = new T.Group(),
    g = new T.BufferGeometry()
  g.setAttribute('position', vertices(points))
  g.setIndex([0, 3, 4, 1, 4, 2, 3, 2, 8, 5, 6, 7, 4, 1, 9])
  g.computeVertexNormals()
  const delta = (i, d) => points.map((_, j) => (j === i ? d : [0, 0, 0]))
  const shapes = [
    { name: 'Chin', delta: delta(5, [0.85, -0.3, 0.5]) },
    { name: 'Ear', delta: delta(9, [0, 1, 0]) },
  ]
  addShapes(g, shapes)
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial())
  mesh.name = 'Face'
  root.add(mesh)
  const model = { root, objects: { Face: mesh } }
  const spec = {
    ...basis,
    penalty: 0.2,
    points: Object.fromEntries(points.map((_, i) => ['p' + i, ['Face', i]])),
    controls: [['Chin']],
    outline: ['Face'],
    views: [],
  }
  for (const yaw of [-27, 32, 8]) {
    const v = {
      width: 600,
      height: 560,
      name: 'View' + yaw,
      check: yaw === 8,
      seed: [yaw + 2, 4, 3, 0, 0, 9, 24],
      pixels: {},
      mobile: ['p9'],
      articulation: [['Ear']],
    }
    const f = cameraFrame(v, [yaw, 6, 1, 0.18, -0.2, 8.8, 24])
    for (const [i, p] of points.entries())
      v.pixels['p' + i] = f.pixel(
        V(p).addScaledVector(V(shapes[0].delta[i]), 0.63).addScaledVector(V(shapes[1].delta[i]), 0.35),
      )
    v.edges = [[Math.min(...Object.values(v.pixels).map((p) => p[0])), 250, -1, 0]]
    spec.views.push(v)
  }
  return { model, spec, doc: { nodes: [{ id: 'Face', w: [0.05, 0.25], geo: { shapes } }] } }
}
test('perspective registration, triangulation and independent articulation recover a known surface', () => {
  const { model, spec, doc } = setup()
  spec.focus = { name: 'Chin', points: ['p5'] }
  const r = fitPortrait(model, spec)
  assert.ok(Math.abs(r.values.Chin - 0.63) < 0.015)
  assert.equal(r.cloud.length, 9)
  for (const view of r.views) {
    assert.equal(view.after.focus, view.after.rows[5].error)
    assert.ok(view.after.pins < 0.2)
    assert.ok(view.after.contour < 0.2)
    assert.ok(Math.abs(view.pose.Ear - 0.35) < 0.015)
    assert.ok(view.after.pins < view.before.pins)
  }
  const next = applyPortrait(doc, spec, r)
  assert.deepEqual(next.nodes[0].w, [r.values.Chin, 0.25])
  assert.deepEqual(doc.nodes[0].w, [0.05, 0.25])
  spec.views[2].pixels.p5[0] += 60
  const rerun = fitPortrait(model, spec)
  assert.deepEqual(rerun.values, r.values)
  assert.deepEqual(rerun.cloud, r.cloud)
  assert.ok(rerun.views[2].after.pins > 10)
})
test('camera projection and rays agree after a change of object frame', () => {
  const { spec } = setup(),
    v = spec.views[0],
    p = V(points[2])
  const frame = cameraFrame(v, v.seed),
    pixel = frame.pixel(p)
  assert.ok(frame.ray(pixel).distanceTo(p.clone().sub(frame.origin).normalize()) < 1e-12)
  const q = new T.Quaternion().setFromAxisAngle(V([1, 0, 0]), 0.8)
  const camera = matchedCamera({ ...spec, center: [1, 2, 3], unit: 0.01, rotation: q.toArray() }, v, v.seed)
  const n = p
    .applyQuaternion(q)
    .multiplyScalar(0.01)
    .add(V([1, 2, 3]))
    .project(camera)
  assert.ok(Math.abs(((1 + n.x) * v.width) / 2 - pixel[0]) < 1e-8)
  assert.ok(Math.abs(((1 - n.y) * v.height) / 2 - pixel[1]) < 1e-8)
})
test('single view registration preserves the authored weights and rejects underconstrained views', () => {
  const { model, spec, doc } = setup()
  spec.views.length = 1
  model.objects.Face.morphTargetInfluences[0] = 0.05
  const r = fitPortrait(model, spec)
  assert.deepEqual(r.values, {})
  assert.equal(applyPortrait(doc, spec, r).nodes[0], doc.nodes[0])
  spec.views.push(structuredClone(spec.views[0]))
  assert.throws(() => fitPortrait(model, spec), /parallax/)
  spec.views[0].pixels = {}
  assert.throws(() => fitPortrait(model, spec), /six/)
  const ray = { origin: V([0, 0, 0]), dir: V([0, 0, 1]) }
  assert.equal(intersectRays([ray, ray]), null)
})
test('jaw, muzzle, cheek and pad controls exclude globes and nose leather', () => {
  assert.deepEqual(facialShapes('globe', basis), [])
  const nose = facialShapes('nose', basis)
  assert.deepEqual(
    nose.map((s) => s.region.zone),
    ['Bridge', 'Bridge', 'Nose', 'Nose', 'Ala', 'Ala'],
  )
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    vertices([
      [1.38, -3.08, 6.2],
      [-1.38, -3.08, 6.2],
      [1, 1, 2],
    ]),
  )
  addShapes(g, facialShapes('skin', basis))
  const pad = g.morphAttributes.position.find((a) => a.name === 'Fuller_pads')
  assert.ok(pad.getX(0) > 0 && pad.getX(0) === -pad.getX(1))
  assert.ok(pad.getZ(0) > 0.2)
  const src = {
    id: 'Eye_R',
    geo: { vertices: [[2.18, 0.08, 4.63]], shapes: [{ name: 'Look_up', delta: [[0.2, 0, 0]] }] },
  }
  const { iris, cornea, glass } = opticalEye(src, basis)
  assert.ok(iris.geo.vertices[0][2] < 4.63 && cornea.geo.vertices[0][2] > 4.63)
  assert.equal(glass.transmission, 1)
  assert.equal(cornea.geo.shapes, undefined)
  assert.equal(src.geo.vertices[0][2], 4.63)
})
test('a matched render pose is isolated from the current edit', () => {
  const { model } = setup()
  const root = model.root,
    face = model.objects.Face
  face.morphTargetInfluences[0] = 0.2
  const copy = snapshot(root, { Chin: 0.8 })
  assert.deepEqual(face.morphTargetInfluences, [0.2, 0])
  assert.ok(Math.abs(copy.getObjectByName('Face').geometry.attributes.position.getX(5) - 0.68) < 1e-6)
})
test('fibre coats are seeded and directional, and lighting rejects outliers', () => {
  const g = new T.PlaneGeometry(),
    settings = { count: 40, fibre: { undercoat: 0.55, clump: 0.3, scattering: 0.5 } }
  const a = furGeometry(g, settings),
    b = furGeometry(g, settings)
  assert.deepEqual(a.attributes.tangent.array, b.attributes.tangent.array)
  assert.equal(a.attributes.tangent.count, 200)
  assert.throws(() => checkFur({ ...settings, fibre: { scattering: 5 } }), /scattering/)
  const samples = Array.from({ length: 300 }, (_, i) => {
    const x = Math.cos(i),
      y = Math.sin(i)
    return { axis: [1, x, y, 0], ratio: 0.17 + 0.32 * x - 0.15 * y + (i % 20 === 0 ? 5 : 0), weight: 1 }
  })
  const fit = illumination(samples)
  assert.ok(Math.abs(fit.beta[0] - 0.17) < 0.02 && Math.abs(fit.beta[1] - 0.32) < 0.01)
})
