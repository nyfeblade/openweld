// A formed sheet. Cut and bevel the flat blank first, then bend through the
// neutral axis. Splitting at the same X stations keeps adjacent faces aligned.
import * as T from 'three'
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
function outline(x, y, w, h, r) {
  const p = new T.Shape()
  const l = x - w / 2,
    b = y - h / 2,
    t = b + h,
    a = l + w
  p.moveTo(l + r, b)
  p.lineTo(a - r, b)
  p.quadraticCurveTo(a, b, a, b + r)
  p.lineTo(a, t - r)
  p.quadraticCurveTo(a, t, a - r, t)
  p.lineTo(l + r, t)
  p.quadraticCurveTo(l, t, l, t - r)
  p.lineTo(l, b + r)
  p.quadraticCurveTo(l, b, l + r, b)
  return p
}
function split(points, x, dir) {
  const out = []
  let a = points.at(-1)
  for (const b of points) {
    if ((a[0] - x) * (b[0] - x) < 0) {
      const t = (x - a[0]) / (b[0] - a[0])
      out.push([x, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t])
    }
    if ((b[0] - x) * dir >= 0) out.push(b)
    a = b
  }
  return out
}
export function panel({
  size = [2, 1, 0.06],
  radius = 0.08,
  bevel = 0.01,
  bend = 0,
  slots = [],
  detail = 5,
  steps = 32,
}) {
  const [w, h, d] = size
  if (
    ![w, h, d, radius, bevel, bend].every(Number.isFinite) ||
    Math.min(w, h, d) <= 0 ||
    Math.abs(bend) > 330 ||
    (((Math.abs(bend) * Math.PI) / 180) * d) / 2 >= w ||
    bevel < 0 ||
    bevel * 2 >= Math.min(d, h, w) ||
    radius < 0 ||
    radius * 2 > Math.min(w, h) ||
    !Number.isInteger(detail) ||
    detail < 1 ||
    detail > 16 ||
    !Number.isInteger(steps) ||
    steps < 2 ||
    steps > 128 ||
    !Array.isArray(slots) ||
    slots.length > 64
  )
    throw Error('Check formed panel dimensions, bevel, bend or segments')
  const shape = outline(0, 0, w - 2 * bevel, h - 2 * bevel, Math.max(0, radius - bevel))
  for (let i = 0; i < slots.length; i++) {
    const [x, y, a, b, r = Math.min(a, b) / 2] = slots[i]
    if (
      ![x, y, a, b, r].every(Number.isFinite) ||
      Math.min(a, b) <= 0 ||
      r < 0 ||
      2 * r > Math.min(a, b) ||
      Math.abs(x) * 2 + a + 4 * bevel >= w ||
      Math.abs(y) * 2 + b + 4 * bevel >= h ||
      slots
        .slice(0, i)
        .some(
          ([u, v, c, e]) =>
            2 * Math.abs(x - u) < a + c + 4 * bevel && 2 * Math.abs(y - v) < b + e + 4 * bevel,
        )
    )
      throw Error('Panel slot ' + i + ' needs clearance')
    const dx = Math.max(0, Math.abs(x) + a / 2 - r - w / 2 + radius),
      dy = Math.max(0, Math.abs(y) + b / 2 - r - h / 2 + radius)
    if ((dx || dy) && Math.hypot(dx, dy) + r + 2 * bevel >= radius) throw Error('Slot near rounded corner')
    shape.holes.push(outline(x, y, a, b, r))
  }
  const mesh = new T.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel,
    curveSegments: detail,
    bevelSegments: Math.min(5, detail),
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelEnabled: !!bevel,
  })
  mesh.translate(0, 0, bevel - d / 2)
  const src = mesh.attributes.position.array
  const pos = [],
    uv = [],
    k = (bend * Math.PI) / 180 / w
  function emit(points) {
    for (let i = 1; i + 1 < points.length; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]]
      if (new T.Triangle(...[a, b, c].map((p) => new T.Vector3(...p))).getArea() < 1e-13) continue
      for (const [x, y, z] of [a, b, c]) {
        uv.push(x / w + 0.5, y / h + 0.5)
        if (k)
          pos.push(
            (1 / k + z) * Math.sin(x * k),
            y,
            z * Math.cos(x * k) - (2 * Math.sin((x * k) / 2) ** 2) / k,
          )
        else pos.push(x, y, z)
      }
    }
  }
  for (let i = 0; i < src.length; i += 9) {
    let points = [0, 3, 6].map((j) => src.subarray(i + j, i + j + 3))
    if (k) {
      const lo = Math.min(...points.map((p) => p[0])),
        hi = Math.max(...points.map((p) => p[0]))
      for (let s = 1; s < steps; s++) {
        const x = w * (s / steps - 0.5)
        if (x <= lo || x >= hi) continue
        emit(split(points, x, -1))
        points = split(points, x, 1)
      }
    }
    emit(points)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return mergeVertices(toCreasedNormals(g, 0.88), 1e-6)
}
// Project separate triangles before welding, so perpendicular faces get
// independent, non-collapsed UVs with a uniform scene-space density.
export function boxUV(geometry, period) {
  if (!(period > 0 && Number.isFinite(period))) throw Error('UV period must be positive')
  const g = geometry.index ? geometry.toNonIndexed() : geometry,
    p = g.attributes.position
  const uv = [],
    a = new T.Vector3(),
    b = a.clone(),
    c = a.clone()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    b.sub(a).cross(c.sub(a))
    const x = Math.abs(b.x),
      y = Math.abs(b.y),
      z = Math.abs(b.z)
    for (let j = i; j < i + 3; j++) {
      const u = x > y && x > z ? -p.getZ(j) : p.getX(j),
        v = y >= x && y > z ? -p.getZ(j) : p.getY(j)
      uv.push(u / period + 0.5, v / period + 0.5)
    }
  }
  g.deleteAttribute('tangent')
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return mergeVertices(g, 1e-6)
}
// Monotone Hermite interpolation on non-uniformly spaced cross sections.
// Radius extrema use zero slope to keep thin shells from folding at a tip.
export function shell({ stations, segments = 64, steps = 4, exponent = 1, caps = true, tiles = [1, 1] }) {
  if (
    !Array.isArray(tiles) ||
    tiles.length !== 2 ||
    !tiles.every((v) => Number.isFinite(v) && v > 0 && v <= 1000)
  )
    throw Error('Shell tiles must be positive')
  if (
    !Array.isArray(stations) ||
    stations.length < 2 ||
    stations.length > 256 ||
    !Number.isInteger(segments) ||
    segments < 8 ||
    segments > 256 ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > 32 ||
    !Number.isFinite(exponent) ||
    exponent < 0.25 ||
    exponent > 2 ||
    steps * segments * stations.length > 500000
  )
    throw Error('Invalid shell resolution or shape')
  const rows = stations.map(([z, w, y, h, x = 0]) => [z, w, y, h, x])
  for (const [i, r] of rows.entries())
    if (!r.every(Number.isFinite) || r[1] <= 0 || r[3] <= 0 || (i && r[0] <= rows[i - 1][0]))
      throw Error('Use ascending shell stations [z, halfWidth, centerY, halfHeight, centerX?]')
  const slope = (i, j) => (rows[i + 1][j] - rows[i][j]) / (rows[i + 1][0] - rows[i][0])
  const derivative = (i, j) => {
    if (!i) return slope(i, j)
    if (i === rows.length - 1) return slope(i - 1, j)
    const l = slope(i - 1, j),
      r = slope(i, j)
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r)
  }
  const pos = [],
    uv = [],
    idx = [],
    n = segments + 1,
    end = (rows.length - 1) * steps
  const power = (v) => (Math.abs(v) < 1e-12 ? 0 : Math.sign(v) * Math.abs(v) ** exponent)
  for (let i = 0; i <= end; i++) {
    const s = Math.min(Math.floor(i / steps), rows.length - 2),
      t = i / steps - s,
      a = rows[s],
      b = rows[s + 1],
      dz = b[0] - a[0]
    const [z, w, y, h, x] = a.map(
      (v, j) =>
        v +
        (b[j] - v) * t * t * (3 - 2 * t) +
        dz * t * (1 - t) * ((1 - t) * derivative(s, j) - t * derivative(s + 1, j)),
    )
    for (let j = 0; j < n; j++) {
      const angle = Math.PI * 2 * (j / segments - 0.25)
      pos.push(x + w * power(Math.cos(angle)), y + h * power(Math.sin(angle)), z)
      uv.push((tiles[0] * j) / segments, (tiles[1] * (z - rows[0][0])) / (rows.at(-1)[0] - rows[0][0]))
      const k = i * n + j
      if (i && j) idx.push(k - n - 1, k - n, k, k, k - 1, k - n - 1)
    }
  }
  if (caps)
    for (const i of [0, end]) {
      const start = pos.length / 3
      for (let j = 0; j < segments; j++) {
        const k = (i * n + j) * 3,
          t = Math.PI * 2 * (j / segments - 0.25)
        pos.push(pos[k], pos[k + 1], pos[k + 2])
        uv.push(0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t))
        if (j > 1) idx.push(start, start + j - (i ? 1 : 0), start + j - (i ? 0 : 1))
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const norm = g.attributes.normal,
    v = new T.Vector3(),
    u = v.clone()
  for (let i = 0; i <= end * n; i += n) {
    v.fromBufferAttribute(norm, i)
      .add(u.fromBufferAttribute(norm, i + segments))
      .normalize()
    norm.setXYZ(i, ...v)
    norm.setXYZ(i + segments, ...v)
  }
  return g
}
