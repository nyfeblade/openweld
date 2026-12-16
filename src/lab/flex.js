import { Matrix3, Vector3, BufferAttribute } from 'three'

// The original pair stays valid. An elastic axis adds a second bending
// coordinate and a torsional coordinate for each side of the assembly.
export const flexChannels = (f) => (f.yield ? 8 : f.elastic ? 6 : 2)
const axes = ['x', 'y', 'z']
export function validateFlex(n) {
  const f = n.flex
  if (
    n.kind !== 'mesh' ||
    n.skin ||
    n.simulation ||
    n.geo?.shapes?.length ||
    !axes.includes(f.axis) ||
    !axes.includes(f.bend) ||
    f.axis === f.bend ||
    ![f.root, f.tip, f.center ?? 0].every(Number.isFinite) ||
    f.root < 0 ||
    f.tip - f.root < 1e-5
  )
    throw Error(n.id + ' needs a rigid mesh, distinct flex axes and 0 ≤ root < tip')
  if (
    f.elastic != null &&
    !(
      Array.isArray(f.elastic) &&
      f.elastic.length === 2 &&
      f.elastic.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
    )
  )
    throw Error(n.id + ' needs two flex axis points [height,chord] at root and tip')
  if (f.yield != null) {
    const { station, radius, skew = 0 } = f.yield
    if (
      !f.elastic ||
      ![station, radius, skew].every(Number.isFinite) ||
      station < 0.14 ||
      station > 0.84 ||
      radius < 0.018 ||
      radius > 0.25 ||
      Math.abs(skew) > 0.5 ||
      radius > Math.min(station, 1 - station)
    )
      throw Error(
        n.id +
          ' needs flex.elastic and flex.yield with station .14–.84, radius .018–.25 within the span and skew ±.5',
      )
  }
  if (f.segments != null && (!Number.isInteger(f.segments) || f.segments < 2 || f.segments > 32))
    throw Error(n.id + ' needs 2–32 flex segments')
}

// Long triangles would otherwise cut straight across a curved panel. Bisect
// the longest projected edge first; neighbors share midpoint indices while
// real UV and hard-normal seams retain their distinct attributes.
function refine(mesh, f) {
  const g = mesh.geometry,
    attr = g.attributes,
    pos = attr.position
  const width = (f.tip - f.root) / f.segments
  const v = new Vector3()
  if (pos.count > 200000) throw Error('Subdivide a smaller flex mesh')
  const span = Array.from(
    { length: pos.count },
    (_, i) => v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix)[f.axis] - (f.center ?? 0),
  )
  const columns = Object.entries(attr).map(([name, a]) => ({ name, a, list: Array.from(a.array) }))
  const edges = new Map(),
    out = []
  function midpoint(i, j) {
    const key = Math.min(i, j) * 1e6 + Math.max(i, j)
    if (edges.has(key)) return edges.get(key)
    const id = span.length
    if (id > 240000) throw Error('Reduce flex segment count')
    span.push((span[i] + span[j]) / 2)
    edges.set(key, id)
    for (const { list, a } of columns) {
      const n = a.itemSize
      for (let k = 0; k < n; k++) list.push((list[n * i + k] + list[n * j + k]) * 0.5)
    }
    return id
  }
  function cut(i, j, k) {
    const x = span[i],
      y = span[j],
      z = span[k]
    const a = Math.abs(y - x),
      b = Math.abs(z - y),
      c = Math.abs(x - z)
    if (
      Math.max(a, b, c) <= width ||
      Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) <= f.root ||
      Math.min(x, y, z) >= f.tip ||
      Math.max(x, y, z) <= -f.tip
    ) {
      out.push(i, j, k)
      return
    }
    if (b > a && b >= c) [i, j, k] = [j, k, i]
    else if (c > a && c > b) [i, j, k] = [k, i, j]
    const m = midpoint(i, j)
    cut(i, m, k)
    cut(m, j, k)
  }
  const indices = g.index?.array || Array.from({ length: pos.count }, (_, i) => i)
  for (let i = 0; i < indices.length; i += 3) cut(indices[i], indices[i + 1], indices[i + 2])
  if (!edges.size) return
  for (const { name, a, list } of columns) {
    const n = new BufferAttribute(new a.array.constructor(list), a.itemSize, a.normalized)
    if (name === 'normal' || name === 'tangent') {
      for (let i = pos.count; i < n.count; i++) {
        v.fromBufferAttribute(n, i).normalize()
        n.setXYZ(i, v.x, v.y, v.z)
        if (name === 'tangent') n.setW(i, n.getW(i) < 0 ? -1 : 1)
      }
    }
    g.setAttribute(name, n)
  }
  g.clearGroups()
  g.setIndex(out)
}
// The yield station is measured along the rest span. Integrate a smooth
// slope ramp around that station to obtain a rounded permanent hinge.
// A swept crease shifts along the chord while keeping the tip at unit set.
// Derivatives include the moving station and normalization at the tip.
export function creaseProfile(f) {
  const { station, radius, skew = 0 } = f.yield
  const ref = f.elastic[0][1] + (f.elastic[1][1] - f.elastic[0][1]) * station
  return {
    axis: f.axis,
    bend: f.bend,
    center: f.center ?? 0,
    root: f.root,
    tip: f.tip,
    station,
    radius,
    skew,
    ref,
  }
}
export function creaseField(profile, u, chord) {
  const { station, radius: r, skew, ref, root, tip } = profile
  const d = skew / (tip - root),
    raw = station + (chord - ref) * d
  const at = Math.max(r, Math.min(1 - r, raw))
  const t = u - at,
    x = 1 / (1 - at)
  if (t <= -r) return { height: 0, slope: 0, gradient: 0 }
  const ramp = t >= r ? 1 : (t + r) / (2 * r)
  const height = (t >= r ? t : r * ramp * ramp) * x
  return { height, slope: ramp * x, gradient: at === raw ? (height - ramp) * x * d : 0 }
}
export function bindFlex(mesh, f) {
  mesh.updateMatrix()
  // An atlas is baked on the unrefined rest surface first. Its chart
  // seams use distinct indices, so midpoint UVs remain inside each chart.
  if (f.segments) refine(mesh, f)
  const crease = f.yield ? creaseProfile(f) : null
  if (crease) mesh.userData.openweldYield = crease
  const { position, normal } = mesh.geometry.attributes
  const morphs = { position: [], normal: [] }
  const basis = new Matrix3().setFromMatrix4(mesh.matrix)
  const inverse = basis.clone().invert()
  const transpose = basis.transpose()
  const chord = axes.find((a) => a !== f.axis && a !== f.bend)
  function unit(axis, matrix) {
    const v = new Vector3()
    v[axis] = 1
    return v.applyMatrix3(matrix)
  }
  // Offsets transform as displacements, gradients as covectors. This keeps
  // nonuniformly scaled and rotated parts on the same parent-space field.
  const lift = unit(f.bend, inverse),
    aft = unit(chord, inverse)
  const dx = unit(f.axis, transpose),
    dy = unit(f.bend, transpose),
    dz = unit(chord, transpose)
  const p = new Vector3(),
    n = new Vector3(),
    offset = new Vector3(),
    delta = new Vector3()
  const width = f.tip - f.root
  for (let channel = 0; channel < flexChannels(f); channel++) {
    const sign = channel % 2 ? 1 : -1,
      mode = channel >> 1
    const dp = new BufferAttribute(new Float32Array(position.count * 3), 3)
    const dn = new BufferAttribute(new Float32Array(position.count * 3), 3)
    dp.name = dn.name = ['Flex', 'Bow', 'Twist', 'Set'][mode] + (sign < 0 ? 'Negative' : 'Positive')
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix)
      const span = sign * (p[f.axis] - (f.center ?? 0))
      if (span <= f.root) continue
      const u = Math.min(1, (span - f.root) / width)
      const du = span > f.tip ? 0 : sign / width
      n.fromBufferAttribute(normal, i)
      const ny = n.dot(lift)
      if (mode === 3) {
        const { height, slope, gradient } = creaseField(crease, u, p[chord])
        offset.copy(lift).multiplyScalar(height)
        delta
          .copy(dx)
          .multiplyScalar(-ny * slope * du)
          .addScaledVector(dz, -ny * gradient)
      } else if (mode < 2) {
        const height = mode === 0 ? u * u * (3 - u) * 0.5 : 16 * u * u * (1 - u) * (1 - u)
        const slope = mode === 0 ? 1.5 * u * (2 - u) : 32 * u * (1 - u) * (1 - 2 * u)
        offset.copy(lift).multiplyScalar(height)
        delta.copy(dx).multiplyScalar(-ny * slope * du)
      } else {
        // Infinitesimal signed twist about a swept axis. Apply -J^T n
        // for the normal, including axis sweep and twist gradient.
        const [[h0, z0], [h1, z1]] = f.elastic
        const h = h1 - h0,
          z = z1 - z0
        const y = p[f.bend] - h0 - u * h,
          c = p[chord] - z0 - u * z
        const a = u * u * (3 - 2 * u),
          slope = 6 * u * (1 - u),
          nz = n.dot(aft)
        offset
          .copy(lift)
          .multiplyScalar(-c * a)
          .addScaledVector(aft, y * a)
        delta
          .copy(dx)
          .multiplyScalar(du * (ny * (c * slope - z * a) - nz * (y * slope - h * a)))
          .addScaledVector(dy, -nz * a)
          .addScaledVector(dz, ny * a)
      }
      dp.setXYZ(i, offset.x, offset.y, offset.z)
      dn.setXYZ(i, delta.x, delta.y, delta.z)
    }
    morphs.position.push(dp)
    morphs.normal.push(dn)
  }
  mesh.geometry.morphTargetsRelative = true
  mesh.geometry.morphAttributes = morphs
  mesh.geometry.userData.flex = true
  mesh.geometry.boundingBox = mesh.geometry.boundingSphere = null
  mesh.updateMorphTargets()
}
