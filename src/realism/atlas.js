// Seam-aware rest-pose mesh atlas. Projection cones limit stretch. A narrow-phase
// triangle test rejects folds even when the mesh curves back over itself.
// Geometry is always built from the original recipe, never a previous unwrap.
import { checkPrints } from './press.js'
import * as T from 'three'
const { abs, min, max, cos, sin, PI, floor, round, sqrt } = Math
const sourceData = new WeakMap()
export function atlasSource(g) {
  return sourceData.get(g)
}
function plain(v) {
  return v && typeof v === 'object' && !Array.isArray(v)
}
export function checkAtlas(a) {
  if (!plain(a)) throw Error('Expected atlas settings')
  const { angle = 52, gutter = 4, weather } = a
  if (
    !Number.isFinite(angle) ||
    angle < 10 ||
    angle > 72 ||
    !Number.isInteger(gutter) ||
    gutter < 1 ||
    gutter > 16
  )
    throw Error('Use a projection angle of 10–72° and a gutter of 1–16 per 512 pixels')
  if (weather !== undefined) {
    if (!plain(weather)) throw Error('Expected weather settings')
    if (weather.prints !== undefined) checkPrints(weather.prints)
    const {
      edges = 0.62,
      grime = 0.45,
      reach = 0.08,
      samples = 4,
      seed = 47,
      stride = 1,
      occluders = [],
    } = weather
    if (
      !Array.isArray(occluders) ||
      occluders.length > 32 ||
      occluders.some((k) => typeof k !== 'string') ||
      !Number.isInteger(stride) ||
      stride < 1 ||
      stride > 4
    )
      throw Error('Specify up to 32 occluder mesh IDs and AO spacing of 1–4 pixels')
    if (
      ![edges, grime, reach].every(Number.isFinite) ||
      min(edges, grime) < 0 ||
      max(edges, grime) > 1 ||
      reach < 0.001 ||
      reach > 1 ||
      !Number.isInteger(samples) ||
      samples < 0 ||
      samples > 32 ||
      !Number.isSafeInteger(seed)
    )
      throw Error('Use weather edges and grime 0–1, reach .001–1, 0–32 AO rays and an integer seed')
  }
}
const vec = () => new T.Vector3()
function topology(g, span) {
  const pos = g.attributes.position,
    n = (g.index || pos).count / 3
  if (!n || n > 120000 || pos.count > 360000)
    throw Error('Atlas supports up to 120,000 triangles and 360,000 vertices per mesh')
  if (g.attributes.skinWeight || Object.keys(g.morphAttributes).length)
    throw Error('Unwrap before binding or creating motion targets')
  const points = [],
    ids = [],
    weld = new Map(),
    scale = 1e7 / span
  for (let i = 0; i < pos.count; i++) {
    const p = vec().fromBufferAttribute(pos, i)
    points.push(p)
    const k = round(p.x * scale) + ',' + round(p.y * scale) + ',' + round(p.z * scale)
    if (!weld.has(k)) weld.set(k, weld.size)
    ids.push(weld.get(k))
  }
  const faces = [],
    edges = new Map(),
    v = vec()
  for (let i = 0; i < n; i++) {
    const index = [0, 1, 2].map((j) => (g.index ? g.index.getX(3 * i + j) : 3 * i + j))
    const [a, b, c] = index.map((j) => points[j])
    const normal = vec().subVectors(b, a).cross(v.subVectors(c, a)),
      area = normal.length()
    if (area <= span * span * 1e-15) throw Error('Collapsed triangles. Clean faces before unwrapping.')
    normal.multiplyScalar(1 / area)
    const f = { index, id: i, normal, area, neighbors: [], bend: [0, 0, 0] }
    faces.push(f)
    for (let k = 0; k < 3; k++) {
      // Slot k is the edge opposite the kth vertex.
      const l = ids[index[(k + 1) % 3]],
        r = ids[index[(k + 2) % 3]]
      const key = min(l, r) * pos.count + max(l, r)
      if (!edges.has(key)) edges.set(key, { f, k, l })
      else {
        const other = edges.get(key)
        edges.set(key, null)
        if (!other || other.l === l) continue
        const h = other.f
        h.neighbors.push(f)
        f.neighbors.push(h)
        const sign = Math.sign(
          -v.subVectors(points[h.index[other.k]], points[index[(k + 1) % 3]]).dot(normal),
        )
        const curvature = sign * sqrt(max(0, (1 - normal.dot(h.normal)) * 0.5))
        f.bend[k] = h.bend[other.k] = curvature
      }
    }
  }
  return { faces, points }
}
// Both triangles are counterclockwise. A common vertex or collinear edge
// has no interior area and can belong to the same chart.
function separated(a, b) {
  for (let k = 0; k < 3; k++) {
    const p = a[k],
      q = a[(k + 1) % 3],
      dx = q.x - p.x,
      dy = q.y - p.y
    let outside = true
    for (const r of b)
      if (dx * (r.y - p.y) - dy * (r.x - p.x) > 1e-14) {
        outside = false
        break
      }
    if (outside) return true
  }
  return false
}
function chartsOf(faces, points, span, angle) {
  const charts = [],
    order = faces.slice().sort((a, b) => b.area - a.area)
  // Grid cell size is bounded to keep long, thin triangles from exploding memory.
  const cells = min(200, max(6, round(sqrt(faces.length) * 0.7)))
  let work = 0
  for (const seed of order) {
    if (seed.chart) continue
    if (charts.length >= 2400) throw Error('Too many UV charts. Increase angle or split the mesh.')
    const n = seed.normal,
      axis = vec().set(0, 1, 0)
    if (abs(n.y) > 0.88) axis.set(1, 0, 0)
    const u = axis.cross(n).normalize(),
      v = vec().crossVectors(n, u)
    const chart = { map: new Map(), faces: [] },
      bins = new Map(),
      queue = [seed],
      seen = new Set(queue)
    charts.push(chart)
    const origin = points[seed.index[0]],
      tmp = vec()
    for (let i = 0; i < queue.length; i++) {
      const f = queue[i]
      if (f.chart || n.dot(f.normal) < cos((angle * PI) / 180)) continue
      const tri = f.index.map((j) => {
        if (chart.map.has(j)) return chart.map.get(j)
        tmp.subVectors(points[j], origin).multiplyScalar(1 / span)
        return new T.Vector2(tmp.dot(u), tmp.dot(v))
      })
      const [a, b, c] = tri
      const x0 = floor(min(a.x, b.x, c.x) * cells),
        x1 = floor(max(a.x, b.x, c.x) * cells)
      const y0 = floor(min(a.y, b.y, c.y) * cells),
        y1 = floor(max(a.y, b.y, c.y) * cells)
      const keys = []
      let conflict = false
      outer: for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          if (++work > 1.5e7) throw Error('Atlas overlap check exceeded its work budget. Split the mesh.')
          const k = y * 1024 + x
          keys.push(k)
          const bin = bins.get(k)
          if (!bin) continue
          for (const other of bin) {
            if (++work > 1.5e7) throw Error('Atlas overlap check exceeded its work budget. Split the mesh.')
            if (other.last === f) continue
            other.last = f
            if (!separated(tri, other) && !separated(other, tri)) {
              conflict = true
              break outer
            }
          }
        }
      if (conflict) continue
      for (const k of keys) {
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k).push(tri)
      }
      f.chart = chart
      chart.faces.push(f)
      for (let j = 0; j < 3; j++) chart.map.set(f.index[j], tri[j])
      for (const h of f.neighbors)
        if (!seen.has(h) && !h.chart) {
          queue.push(h)
          seen.add(h)
        }
    }
    orient(chart)
  }
  return charts
}
// Approximate the minimum-area enclosing rectangle with 24 orientations.
// One common density is used across all charts, including slender ones.
function orient(chart) {
  let best = Infinity
  for (let i = 0; i < 24; i++) {
    const a = (i * PI) / 48,
      s = sin(a),
      c = cos(a)
    let l = Infinity,
      b = Infinity,
      r = -Infinity,
      t = -Infinity
    for (const p of chart.map.values()) {
      const x = c * p.x - s * p.y,
        y = s * p.x + c * p.y
      l = min(l, x)
      r = max(r, x)
      b = min(b, y)
      t = max(t, y)
    }
    const w = r - l,
      h = t - b
    if (w * h < best) {
      best = w * h
      Object.assign(chart, { l, b, w, h, s, c })
    }
  }
  const { l, b, w, h, s, c } = chart
  for (const p of chart.map.values()) {
    const x = c * p.x - s * p.y - l,
      y = s * p.x + c * p.y - b
    if (w > h) p.set(y, w - x)
    else p.set(x, y)
  }
  chart.w = min(w, h)
  chart.h = max(w, h)
}
function fit(charts, gap, optional = false) {
  charts.sort((a, b) => b.h - a.h || b.w - a.w)
  function pack(scale) {
    const shelves = []
    let top = 0
    for (const c of charts) {
      const w = c.w * scale + 2 * gap,
        h = c.h * scale + 2 * gap
      if (w > 1 || h > 1) return false
      let shelf,
        best = Infinity
      for (const q of shelves) {
        if (q.end + w > 1) continue
        const loss = (q.height - h) * w + (1 - q.end - w) * q.height * 0.15
        if (loss < best) {
          shelf = q
          best = loss
        }
      }
      if (!shelf) {
        if (top + h > 1) return false
        shelves.push((shelf = { y: top, height: h, end: 0 }))
        top += h
      }
      c.x = shelf.end + gap
      c.y = shelf.y + gap
      shelf.end += w
    }
    return true
  }
  let lo = 0,
    hi = 1 / charts[0].h
  for (let i = 0; i < 22; i++) {
    const scale = (lo + hi) * 0.5
    if (pack(scale)) lo = scale
    else hi = scale
  }
  if (!lo && optional) return 0
  if (!lo || !pack(lo)) throw Error('UV islands do not fit. Reduce the gutter or increase the angle.')
  return lo
}
// A single long chart can dictate texel density for a whole fuselage.
// Test cross-cuts between triangles and keep them only when useful.
function layout(charts, gap) {
  let best = fit(charts, gap),
    selected = charts
  for (let count = 2; count <= 4; count++) {
    if (charts[0].h * best < 0.7 || charts.length > 400) break
    const trial = []
    for (const c of charts) {
      const parts = min(count, Math.ceil((c.h / charts[0].h) * count - 0.15))
      if (parts < 2 || c.h < 2 * c.w || c.faces.length < 24) {
        trial.push(c)
        continue
      }
      const bands = Array.from({ length: parts }, () => ({ map: new Map(), faces: [] }))
      for (const f of c.faces) {
        const center = f.index.reduce((total, j) => total + c.map.get(j).y, 0) / 3
        const band = bands[min(parts - 1, floor((center * parts) / c.h))]
        band.faces.push(f)
        for (const j of f.index) if (!band.map.has(j)) band.map.set(j, c.map.get(j).clone())
      }
      for (const band of bands)
        if (band.faces.length) {
          orient(band)
          trial.push(band)
        }
    }
    if (trial.length === charts.length) break
    const k = fit(trial, gap, true)
    if (k > best * 1.055) {
      best = k
      selected = trial
    }
  }
  for (const c of selected) for (const f of c.faces) f.chart = c
  return { charts: selected, scale: fit(selected, gap) }
}
export function unwrap(g, opts = {}) {
  checkAtlas(opts)
  const { angle = 52, gutter = 4 } = opts
  g.computeBoundingBox()
  const span = g.boundingBox.getSize(vec()).length()
  if (!(span > 0)) throw Error('No area to unwrap')
  const { faces, points } = topology(g, span)
  const { charts, scale } = layout(chartsOf(faces, points, span, angle), gutter / 512)
  const ids = [],
    indices = [],
    uv = [],
    bends = new Float32Array(faces.length * 3)
  for (const chart of charts) chart.remap = new Map()
  for (const f of faces) {
    bends.set(f.bend, f.id * 3)
    const c = f.chart
    for (const j of f.index) {
      if (!c.remap.has(j)) {
        c.remap.set(j, ids.length)
        ids.push(j)
        const p = c.map.get(j)
        uv.push(p.x * scale + c.x, p.y * scale + c.y)
      }
      indices.push(c.remap.get(j))
    }
  }
  const result = new T.BufferGeometry()
  result.setIndex(indices)
  const coords = new T.Float32BufferAttribute(uv, 2)
  result.setAttribute('uv', coords)
  function remap(a) {
    const data = new a.array.constructor(ids.length * a.itemSize)
    for (let j = 0; j < ids.length; j++)
      data.set(a.array.subarray(ids[j] * a.itemSize, (ids[j] + 1) * a.itemSize), j * a.itemSize)
    return new T.BufferAttribute(data, a.itemSize, a.normalized)
  }
  for (const [key, attr] of Object.entries(g.attributes))
    if (!['tangent', 'uv'].includes(key)) result.setAttribute(key, remap(attr))
  // Keep source UVs and tangent orientation private. Only the packed UV set
  // and the replacement tangents belong in the game asset.
  const src = g.attributes.uv
  let oldUV, oldTangent
  if (src && opts.weather) {
    if (!src.array.every(Number.isFinite)) throw Error('Check the original texture coordinates')
    const clone = g.clone()
    if (!clone.index) clone.setIndex(Array.from({ length: clone.attributes.position.count }, (_, i) => i))
    clone.computeTangents()
    oldUV = remap(src)
    oldTangent = remap(clone.attributes.tangent)
    clone.dispose()
  }
  const { coverage, folds } = measureAtlas(coords, indices)
  if (folds) throw Error('A chart collapsed at float precision. Clean or split the mesh.')
  result.userData.atlas = { charts: charts.length, coverage, angle, gutter, triangles: faces.length }
  sourceData.set(result, {
    span,
    bends,
    oldUV,
    oldTangent,
    sourceIndices: Uint32Array.from(ids),
    sourcePosition: g.attributes.position,
  })
  return result
}

// Packed charts are strictly counterclockwise. Checking signs in texture
// space catches folds that pass a position-only simplification check.
export function measureAtlas(uv, indices, invalid) {
  if (!uv || !uv.array.every((v) => v >= 0 && v <= 1)) throw Error('Missing single-tile atlas coordinates')
  const count = indices?.length ?? uv.count
  let folds = 0,
    coverage = 0
  for (let i = 0; i < count; i += 3) {
    const a = indices?.[i] ?? i,
      b = indices?.[i + 1] ?? i + 1,
      c = indices?.[i + 2] ?? i + 2
    const det =
      (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) -
      (uv.getY(b) - uv.getY(a)) * (uv.getX(c) - uv.getX(a))
    if (!(det > 0)) {
      folds++
      invalid?.(a, b, c)
    }
    coverage += det * 0.5
  }
  return { triangles: count / 3, folds, coverage }
}
