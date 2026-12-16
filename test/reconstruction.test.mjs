import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraFrame, withPortraitPose } from '../src/realism/portrait.js'
import { marks, vec, fitCranium, neutral, sculpt, basePoint } from '../src/realism/cranium.js'
import { reconstruct } from '../src/realism/reconstruct.js'
import { trackPins, compareRender } from '../src/realism/landmarks.js'
import { build, dispose, staticMeshes } from '../src/engine.js'
import { furGeometry } from '../src/realism/fur.js'
const photo = (w = 240, h = 240, dx = 0, dy = 0) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i - dx,
        y = j - dy,
        value =
          113 + 52 * Math.sin(0.013 * x * y + 0.04 * y) + 28 * Math.sin(0.3 * x) + 29 * Math.cos(0.31 * y)
      data.set([value, value * 0.84, value * 0.71, 255], (i + j * w) * 4)
    }
  return { width: w, height: h, data }
}
function setup() {
  const w = neutral()
  w[7] = 0.67
  w[10] = 0.49
  w[4] = -0.63
  return [-32, 29, 7].map((yaw, i) => {
    const v = {
      width: 240,
      height: 240,
      check: i === 2,
      name: 'Photo ' + i,
      seed: [yaw, 20, 0, 0, 0, 17, 52],
      pixels: {},
    }
    const f = cameraFrame(v, [yaw + 2, 18, 2, 0.15, 0.1, 17, 55])
    for (const [k, p] of Object.entries(marks)) v.pixels[k] = f.pixel(vec(sculpt(p, w)))
    return v
  })
}
test('geometry refinement descends, excludes check frames and rejects trivial baselines', () => {
  const v = setup(),
    r = fitCranium(v)
  assert.ok(r.cloud.length > 6)
  assert.ok(r.history.length >= 2)
  assert.ok(r.history.slice(1).every((x, k) => x < r.history[k]))
  for (const item of r.views.slice(0, 2)) assert.ok(item.before.pins > item.after.pins)
  v[2].pixels.Chin[0] += 28
  const r2 = fitCranium(v)
  assert.deepEqual(r.w, r2.w)
  assert.ok(r2.views[2].after.pins > r.views[2].after.pins)
  assert.throws(() => fitCranium([v[0], v[0]]), /different angles/)
  assert.throws(() => fitCranium([v[0]]), /two/)
  const p = basePoint(1.6, -3),
    a = neutral()
  a[2] = 1
  assert.ok(sculpt(p, a)[2] > p[2] + 0.36)
  assert.deepEqual(sculpt(marks['Nose tip'], a), marks['Nose tip'])
})
test('head from photos with no input mesh loads, carries colour and expressions and snapshots without reference images', () => {
  const views = setup(),
    im = photo()
  const doc = reconstruct(views, [im, im, null], { resolution: 44, density: 0.01 })
  assert.ok(doc.reconstruction.coverage.covered > 200)
  assert.equal(doc.reconstruction.coverage.levels.length, 2)
  assert.equal(doc.portrait.views[2].pose.Expression_2, 0)
  const copy = JSON.parse(JSON.stringify(doc)),
    m = build(copy)
  try {
    for (const obj of Object.values(m.objects))
      if (obj.isMesh)
        for (const a of Object.values(obj.geometry.attributes)) assert.ok(a.array.every(Number.isFinite))
    const iris = m.objects.Iris_L,
      original = iris.geometry.attributes.color.array
    const posed = withPortraitPose(m.root, doc.portrait.views[1].pose, () => staticMeshes(m.root))
    const values = posed.getObjectByName('Iris_L').geometry.attributes.color.array
    assert.ok(values.some((x, i) => Math.abs(x - original[i]) > 0.0001))
    assert.equal(iris.morphTargetInfluences[0], 0)
    const g = m.objects.Head.geometry,
      s = doc.nodes[0].fur
    const a = furGeometry(g, s),
      b = furGeometry(g, { ...s, gravity: 0 })
    assert.notDeepEqual(a.attributes.position.array, b.attributes.position.array)
    assert.equal(a.attributes.position.count, b.attributes.position.count)
    assert.throws(() => furGeometry(g, { ...s, gravity: 2 }), /gravity/)
    a.dispose()
    b.dispose()
    posed.traverse((o) => o.geometry?.dispose())
  } finally {
    dispose(m)
  }
})
test('track a translated feature, skip flat areas and detect rendered differences inside the mask', () => {
  const a = photo(),
    b = photo(240, 240, 6, -4)
  const points = trackPins(a, b, { nose: [96, 112] })
  assert.deepEqual(points.nose?.slice(0, 2), [102, 108])
  const flat = photo()
  flat.data.fill(118)
  assert.deepEqual(trackPins(flat, b, { nose: [110, 90] }), {})
  assert.ok(compareRender(a, a).gradient > 0.9999)
  assert.ok(compareRender(a, b).gradient < 0.8)
  assert.throws(() => compareRender(a, photo(120)), /dimensions/)
})
