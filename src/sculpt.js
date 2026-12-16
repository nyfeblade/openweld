import { regionField } from './realism/feline.js'
import * as T from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// A negative signed distance denotes a point inside a stroke.
function distance(s) {
  const [a, b, c] = s.p || [0, 0, 0],
    r = s.radius ?? 0.25
  if (s.end) {
    const [x, y, z] = s.end,
      u = x - a,
      v = y - b,
      w = z - c,
      len = Math.max(1e-9, u * u + v * v + w * w)
    return (x, y, z) => {
      x -= a
      y -= b
      z -= c
      const h = Math.min(1, Math.max(0, (x * u + y * v + z * w) / len))
      return Math.sqrt((x - u * h) ** 2 + (y - v * h) ** 2 + (z - w * h) ** 2) - r - h * ((s.tip ?? r) - r)
    }
  }
  const [u, v, w] = s.radii || [r, r, r],
    k = Math.min(u, v, w)
  if (s.box)
    return (x, y, z) => {
      const dx = Math.abs(x - a) - u,
        dy = Math.abs(y - b) - v,
        dz = Math.abs(z - c) - w
      return (
        Math.min(0, Math.max(dx, dy, dz)) +
        Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2 + Math.max(dz, 0) ** 2) -
        (s.round || 0)
      )
    }
  return (x, y, z) => (Math.sqrt(((x - a) / u) ** 2 + ((y - b) / v) ** 2 + ((z - c) / w) ** 2) - 1) * k
}
export function volume(d) {
  const n = d.resolution || 56,
    span = d.extent || 1
  if (!Number.isInteger(n) || n < 12 || n > 164 || !d.strokes?.length || d.strokes.length * n ** 3 > 240000000)
    throw Error(
      'Sculpt requires strokes and resolution 12–164. Reduce stroke count or resolution for large volumes.',
    )
  const budget = Math.min(650000, 32 * n * n)
  const mc = new MarchingCubes(n, new T.MeshBasicMaterial(), false, false, budget)
  mc.isolation = 0
  mc.reset()
  const smooth = (a, b, t) => {
    const f = Math.max(0, t - Math.abs(a - b))
    return t > 0 ? Math.min(a, b) - (f * f) / (4 * t) : Math.min(a, b)
  }
  const strokes = d.strokes.map((s) => ({
    sd: distance(s),
    k: s.blend ?? d.blend ?? 0.09,
    op: s.op,
    sym: s.symmetric,
  }))
  let i = 0
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const a = ((2 * x) / n - 1) * span,
          b = ((2 * y) / n - 1) * span,
          c = ((2 * z) / n - 1) * span
        let f = 1e10
        for (let s of strokes) {
          let v = s.sd(a, b, c)
          if (s.sym) v = smooth(v, s.sd(-a, b, c), s.k)
          f =
            s.op === 'subtract'
              ? -smooth(-f, v, s.k)
              : s.op === 'intersect'
                ? -smooth(-f, -v, s.k)
                : smooth(f, v, s.k)
        }
        mc.field[i++] = -f
      }
  mc.update()
  if (mc.count > budget * 3 || !mc.count)
    throw Error('Sculpt is empty or overly complex. Check the extent and resolution.')
  const g = new T.BufferGeometry()
  for (let k of ['position', 'normal'])
    g.setAttribute(k, new T.BufferAttribute(mc.geometry.attributes[k].array.slice(0, mc.count * 3), 3))
  g.scale(span, span, span)
  g.normalizeNormals()
  mc.geometry.dispose()
  mc.material.dispose()
  return mergeVertices(g, 1e-5)
}
export function addShapes(g, shapes) {
  const p = g.attributes.position
  g.morphTargetsRelative = true
  g.morphAttributes.position = shapes.map((s, j) => {
    let arr = new Float32Array(p.count * 3)
    if (s.region) {
      const sample = regionField(s.region)
      for (let i = 0; i < p.count; i++) sample(p, i).toArray(arr, 3 * i)
    }
    if (s.delta) {
      const v = s.delta.flat()
      if (v.length !== arr.length || !v.every(Number.isFinite))
        throw Error('Morph delta needs three numbers per vertex')
      arr.set(v)
    }
    for (const { center, radius, move } of s.brushes || []) {
      if (!(radius > 0 && move?.length === 3 && center?.length === 3))
        throw Error('Use center, radius and move on each morph brush')
      for (let i = 0; i < p.count; i++) {
        let w = Math.max(
          0,
          1 -
            ((p.getX(i) - center[0]) ** 2 + (p.getY(i) - center[1]) ** 2 + (p.getZ(i) - center[2]) ** 2) /
              radius ** 2,
        )
        for (let k = 0; k < 3; k++) arr[i * 3 + k] += w * w * move[k]
      }
    }
    if (!arr.every(Number.isFinite)) throw Error('Non-finite morph')
    let attr = new T.BufferAttribute(arr, 3)
    attr.name = s.name || 'Shape_' + j
    return attr
  })

  // Changes in pupil dilation and lid shadow also affect the pigment field.
  if (shapes.some(s => s.colorDelta)) {
    if (g.attributes.color?.itemSize !== 3) throw Error('Colour shapes require RGB vertices')
    g.morphAttributes.color = shapes.map((s, j) => {
      const raw = s.colorDelta?.flat() ?? new Float32Array(p.count * 3)
      if (raw.length !== p.count * 3 || !raw.every(Number.isFinite)) throw Error('Invalid colour shape')
      const attr = new T.Float32BufferAttribute(raw, 3)
      attr.name = g.morphAttributes.position[j].name
      return attr
    })
  }

  // Rebuild the deformed tangent plane for morphing cloth and facial tissue.
  // Difference against the recomputed rest normal preserves authored seams.
  const temp = new T.BufferGeometry()
  temp.setIndex(g.index)
  const pp = new T.BufferAttribute(new Float32Array(p.array), 3)
  temp.setAttribute('position', pp)
  temp.computeVertexNormals()
  const rest = temp.attributes.normal.array.slice()
  g.morphAttributes.normal = g.morphAttributes.position.map((a) => {
    for (let j = 0; j < pp.array.length; j++) pp.array[j] = p.array[j] + a.array[j]
    temp.computeVertexNormals()
    const delta = temp.attributes.normal.array.map((q, i) => q - rest[i])
    const normal = new T.BufferAttribute(delta, 3)
    normal.name = a.name
    return normal
  })
  temp.dispose()
}
