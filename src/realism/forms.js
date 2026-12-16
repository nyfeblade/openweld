import { atlasSource } from './atlas.js'
import * as T from 'three'
const { sin, cos, PI, exp, min, max } = Math
export const V = (...p) => new T.Vector3(...p),
  tau = 2 * PI
export const clamp = (t) => min(1, max(t, 0)),
  smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
export function spline(rows, t) {
  const a = clamp(t) * (rows.length - 1),
    i = min(Math.floor(a), rows.length - 2),
    u = a - i
  return rows[i].map((b, j) => {
    const start = rows[max(0, i - 1)][j],
      end = rows[min(rows.length - 1, i + 2)][j],
      c = rows[i + 1][j]
    return b + u * 0.5 * (c - start + u * (2 * start - 5 * b + 4 * c - end + u * (3 * (b - c) + end - start)))
  })
}
// UV grids can be joined into a single skinned mesh without merging UV seams.
export function patch(rows, sides, point, { flip = false, cap = false, wrap = true } = {}) {
  if (![rows, sides].every((x) => Number.isInteger(x) && x > 0 && x <= 2048) || rows * sides > 1000000)
    throw Error('Invalid surface resolution')
  const vertices = [],
    uv = [],
    indices = []
  const tri = (a, b, c) => (flip ? indices.push(a, c, b) : indices.push(a, b, c))
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= sides; j++) {
      const u = i / rows,
        v = j / sides,
        k = i * (sides + 1) + j
      const p = point(u, wrap && j === sides ? 0 : v, i, j)
      vertices.push(...p.toArray().map((n) => Math.round(n * 1e7) / 1e7))
      uv.push(j / sides, i / rows)
      if (i && j) {
        const a = k - sides - 2
        tri(a, a + 1, k)
        tri(a, k, k - 1)
      }
    }
  if (cap) {
    for (let i of [0, rows]) {
      const base = i * (sides + 1),
        center = V(),
        k = vertices.length / 3
      for (let j = 0; j < sides; j++) center.add(V().fromArray(vertices, (base + j) * 3))
      vertices.push(...center.multiplyScalar(1 / sides).toArray())
      uv.push(0.5, i / rows)
      for (let j = 0; j < sides; j++)
        if (i) tri(k, base + j, base + j + 1)
        else tri(k, base + j + 1, base + j)
    }
  }
  return { type: 'mesh', vertices, indices, uv }
}
export function combine(parts) {
  const geo = { type: 'mesh', vertices: [], indices: [], uv: [] }
  for (const p of parts) {
    const offset = geo.vertices.length / 3
    for (const n of p.indices) geo.indices.push(n + offset)
    for (const key of ['vertices', 'uv']) for (const n of p[key]) geo[key].push(n)
  }
  return geo
}
// Parallel transport keeps the cross section from snapping at bends.
export function sweep(points, radii, rows = 36, sides = 12, options = {}) {
  if (
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 2048 ||
    !points.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) ||
    !Array.isArray(radii) ||
    radii.length < 2 ||
    radii.length > 2048 ||
    !radii.every((n) => Number.isFinite(n) && n > 0)
  )
    throw Error('Sweep requires XYZ points and positive radii')
  const path = new T.CatmullRomCurve3(points.map((p) => V(...p)))
  const sizes = radii.map((n) => [n])
  let origin, along, right, up, radius
  return patch(
    rows,
    sides,
    (u, v, i, j) => {
      if (!j) {
        const d = path.getTangent(u)
        if (!i)
          right = V()
            .crossVectors(d, Math.abs(d.y) < 0.9 ? V(0, 1, 0) : V(0, 0, 1))
            .normalize()
        else right.applyQuaternion(new T.Quaternion().setFromUnitVectors(along, d)).normalize()
        along = d
        up = V().crossVectors(d, right).normalize()
        origin = path.getPoint(u)
        radius = max(0.000001, spline(sizes, u)[0])
      }
      return origin
        .clone()
        .addScaledVector(right, radius * cos(tau * v))
        .addScaledVector(up, radius * sin(tau * v))
    },
    { cap: true, ...options },
  )
}
export function anatomy({ rings, forms = [], segments = 64, rows = 84, caps = true }) {
  if (
    !Array.isArray(rings) ||
    rings.length < 2 ||
    rings.length > 1024 ||
    !rings.every(
      (r) =>
        Array.isArray(r) && r.length >= 3 && r.length <= 5 && r.every(Number.isFinite) && r[1] > 0 && r[2] > 0,
    )
  )
    throw Error('Use [height, radiusX, radiusZ, centerX?, centerZ?] sections')
  if (
    !Array.isArray(forms) ||
    forms.length > 128 ||
    !forms.every((f) => Array.isArray(f) && f.length === 5 && f.every(Number.isFinite) && f[2] > 0 && f[3] > 0)
  )
    throw Error('Forms use [height fraction, turn fraction, height spread, turn spread, relief]')
  const sections = rings.map(([y, x, z, a = 0, b = 0]) => [y, x, z, a, b])
  let ring
  return patch(
    rows,
    segments,
    (u, v, i, j) => {
      if (!j) ring = spline(sections, u)
      const [y, rx, rz, cx, cz] = ring
      let relief = 0
      for (const [h, t, s, w, k] of forms) {
        const arc = v - t - Math.round(v - t)
        relief += k * exp(-(((h - u) / s) ** 2 + (arc / w) ** 2))
      }
      return V(cx + max(0.00001, rx + relief) * sin(tau * v), y, cz + max(0.00001, rz + relief) * cos(tau * v))
    },
    { cap: caps, flip: rings[0][0] > rings.at(-1)[0] },
  )
}

// Estimate smooth weights by projecting each rest vertex onto the closest chain span.
export function rigChain(
  s,
  model,
  clip,
  { id, points, meshes, axis = 1, degrees = 12, cycles = 1, phase = 0.7 },
) {
  if (
    !clip ||
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 64 ||
    !points.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) ||
    !Array.isArray(meshes) ||
    !meshes.length ||
    ![0, 1, 2].includes(axis) ||
    ![degrees, phase].every(Number.isFinite) ||
    !Number.isInteger(cycles) ||
    cycles < 1 ||
    cycles > 20 ||
    typeof id !== 'string' ||
    !id
  )
    throw Error('Supply a chain id, 2–64 world points, mesh IDs and a rotation axis')
  const bones = points.map((p, i) => id + '_' + i),
    positions = points.map((p) => V(...p)),
    spans = positions.slice(1).map((p, i) => new T.Line3(positions[i], p))
  if (spans.some((l) => l.distanceSq() < 1e-14)) throw Error('Distinct chain points required')
  for (let [i, b] of bones.entries()) {
    const p = i
      ? positions[i]
          .clone()
          .sub(positions[i - 1])
          .toArray()
      : points[i]
    s.nodes.push({ id: b, kind: 'bone', parent: bones[i - 1] || null, p })
    const nSteps = Math.min(clip.end, cycles * 24)
    clip.keys[b] = Array.from({ length: nSteps + 1 }, (_, k) => {
      const f = Math.round((k * clip.end) / nSteps),
        r = [0, 0, 0]
      r[axis] = ((degrees * (i + 1)) / bones.length) * sin((tau * cycles * f) / clip.end - i * phase)
      return { f, r }
    })
  }
  const v = V(),
    closest = V()
  for (const name of meshes) {
    const n = s.nodes.find((n) => n.id === name),
      obj = model.objects[name]
    if (!obj?.isMesh || n.skin || n.parent || n.simulation || s.clips.some((c) => c.keys[name]))
      throw Error('Use unbound root meshes without motion tracks for rigChain')
    const p = atlasSource(obj.geometry)?.sourcePosition ?? obj.geometry.attributes.position
    n.skin = {
      bones,
      weights: Array.from({ length: p.count }, (_, k) => {
        v.fromBufferAttribute(p, k).applyMatrix4(obj.matrixWorld)
        let dist = Infinity,
          at,
          weight
        for (let [j, line] of spans.entries()) {
          const u = line.closestPointToPointParameter(v, true),
            d = line.at(u, closest).distanceToSquared(v)
          if (d < dist) {
            dist = d
            at = j
            weight = smooth(u)
          }
        }
        return [
          [at, 1 - weight],
          [at + 1, weight],
        ]
      }),
    }
  }
}

// Estimate chord error from second differences along each smooth grid direction.
// Measures use world units so a scaled hero surface gets more samples than a small prop.
export function gridResolution(o, geo, unitsPerPixel) {
  const rows = geo.rows ?? (geo.type === 'anatomy' ? 84 : 36),
    sides = geo.segments ?? (geo.type === 'anatomy' ? 64 : 40)
  const p = atlasSource(o.geometry)?.sourcePosition ?? o.geometry.attributes.position
  if (p.count < (rows + 1) * (sides + 1)) return null
  const spans = [0, 0],
    v = V(),
    diff = V()
  const measure = (j, k, d) => {
    diff
      .fromBufferAttribute(p, k - d)
      .add(v.fromBufferAttribute(p, k + d))
      .addScaledVector(v.fromBufferAttribute(p, k), -2)
    const e = diff.applyMatrix3(linear).length() / 8 / unitsPerPixel
    spans[j] = Math.max(spans[j], e)
  }
  const linear = new T.Matrix3().setFromMatrix4(o.matrixWorld)
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j < sides; j++) {
      const k = i * (sides + 1) + j
      if (i && i < rows) measure(0, k, sides + 1)
      if (j) measure(1, k, 1)
    }
  const target = (n, e) => (e > 1.25 ? Math.max(n, Math.min(384, Math.ceil(n * Math.sqrt(e / 0.95)))) : n)
  return { error: Math.max(...spans), rows: target(rows, spans[0]), segments: target(sides, spans[1]) }
}

// Filter the index buffer only. Vertex, UV, morph and skin rows retain their indices.
export function cleanFaces(n, g) {
  if (n?.geo?.type !== 'mesh' || n.geo.subdivide || n.geo.smooth || n.geo.flat || n.simulation)
    throw Error('Use a direct triangle mesh without topology modifiers')
  const p = g.attributes.position,
    idx = g.index?.array,
    count = idx?.length ?? p.count,
    keep = []
  const x = V(),
    y = V(),
    z = V(),
    limit = (g.boundingBox.getSize(x).length() * 1e-7) ** 4
  for (let k = 0; k < count; k += 3) {
    const a = idx ? idx[k] : k,
      b = idx ? idx[k + 1] : k + 1,
      c = idx ? idx[k + 2] : k + 2
    x.fromBufferAttribute(p, a)
    y.fromBufferAttribute(p, b)
    z.fromBufferAttribute(p, c)
    if (y.sub(x).cross(z.sub(x)).lengthSq() > limit) keep.push(a, b, c)
  }
  if (!keep.length) throw Error('The surface has no usable faces')
  n.geo.indices = keep
  delete n.geo.faces
}
