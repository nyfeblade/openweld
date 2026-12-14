import * as T from 'three'
// Green transition triangles connect the refined zone to the coarse region.
// Mark by welded position, but allocate by index so UV seams remain split.
export function regionSelector(points, idx, region) {
  const { center, radius } = region
  if (
    !Array.isArray(center) ||
    center.length !== 3 ||
    !center.every(Number.isFinite) ||
    !Number.isFinite(radius) ||
    radius <= 0
  )
    throw Error('Use a local XYZ center and a positive radius')
  const N = points.length,
    vertices = new Map(),
    weld = new Uint32Array(N)
  points.forEach((p, i) => {
    const v = p.map((c) => Math.round(c * 1e7)).join('/')
    if (!vertices.has(v)) vertices.set(v, vertices.size)
    weld[i] = vertices.get(v)
  })
  const key = (a, b) => Math.min(weld[a], weld[b]) * N + Math.max(weld[a], weld[b])
  const marked = new Set(),
    p = new T.Vector3(...center),
    triangle = new T.Triangle(),
    near = new T.Vector3()
  for (let j = 0; j < idx.length; j += 3) {
    const a = idx[j],
      b = idx[j + 1],
      c = idx[j + 2]
    triangle.a.fromArray(points[a])
    triangle.b.fromArray(points[b])
    triangle.c.fromArray(points[c])
    triangle.closestPointToPoint(p, near)
    if (p.distanceToSquared(near) > radius * radius) continue
    marked.add(key(a, b)).add(key(b, c)).add(key(c, a))
  }
  if (!marked.size) throw Error('The brush missed this surface. Check its local center and radius.')
  return (a, b) => marked.has(key(a, b))
}
export function transition(out, a, b, c, d, e, f) {
  // d, e, f bisect ab, bc, ca. Winding follows the parent triangle.
  if (d < 0 && e < 0 && f < 0) {
    out.push(a, b, c)
    return
  }
  if (d >= 0 && e >= 0 && f >= 0) {
    out.push(a, d, f, d, b, e, f, e, c, d, e, f)
    return
  }
  if (d < 0 || (e < 0 && f >= 0)) return transition(out, b, c, a, e, f, d)
  if (e < 0) {
    out.push(a, d, c, d, b, c)
    return
  }
  out.push(a, d, c, d, e, c, d, b, e)
}
export function radial(point, region) {
  if (!region) return 1
  const d = Math.hypot(...point.map((x, i) => x - region.center[i])) / region.radius
  const t = Math.min(1, Math.max(0, (1 - d) / 0.26))
  return t * t * (3 - 2 * t)
}
