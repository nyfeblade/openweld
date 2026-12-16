// Local-space weather bake. Preserve source paint and tangent orientation,
// then add pigments, microrelief, exposure and cavity shading on unique UVs.
import { projectPrints } from './press.js'
import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { surfaceMaps } from './surface.js'
import { atlasSource, checkAtlas } from './atlas.js'
import { pad } from './transfer.js'
const { abs, max, min, floor, ceil, cos, sin, sqrt, exp } = Math
const sat = (x) => max(0, min(1, x))
const blend = (a, b, t) => a + (b - a) * t
const vec = () => new T.Vector3()
const read = (attr, i) => vec().fromBufferAttribute(attr, i)
function noiseField(seed) {
  let state = seed | 0
  const lattice = Float32Array.from(
    { length: 32768 },
    () => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296,
  )
  function plane(x, y, z, a, b) {
    const p = x & 31,
      q = (x + 1) & 31,
      r = (y & 31) * 32,
      s = ((y + 1) & 31) * 32,
      u = (z & 31) * 1024
    return blend(
      blend(lattice[p + r + u], lattice[q + r + u], a),
      blend(lattice[p + s + u], lattice[q + s + u], a),
      b,
    )
  }
  return (x, y, z) => {
    const i = floor(x),
      j = floor(y),
      k = floor(z),
      a = x - i,
      b = y - j
    return blend(plane(i, j, k, a, b), plane(i, j, k + 1, a, b), z - k)
  }
}
// Prefilter minified, tiled source maps before bilinear lookup. The normals
// are rotated and normalized after sampling.
function pyramid(source) {
  const levels = [source]
  while (source.size > 8) {
    const size = source.size >> 1,
      next = { size }
    for (const name of ['base', 'orm', 'normal']) {
      const s = source[name],
        d = (next[name] = new Uint8ClampedArray(size * size * 4))
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const o = 4 * (x + y * size),
            i = 8 * (x + 2 * y * size),
            j = i + 8 * size
          for (let k = 0; k < 4; k++) d[o + k] = (s[i + k] + s[i + 4 + k] + s[j + k] + s[j + 4 + k]) * 0.25
        }
    }
    levels.push(next)
    source = next
  }
  return levels
}
function sample(out, i, src, x, y) {
  const n = src.size
  x = (x - floor(x)) * n - 0.5
  y = (y - floor(y)) * n - 0.5
  const l = floor(x),
    b = floor(y),
    m = n - 1
  const a = ((l & m) + (b & m) * n) * 4,
    c = (((l + 1) & m) + (b & m) * n) * 4,
    d = ((l & m) + ((b + 1) & m) * n) * 4,
    e = (((l + 1) & m) + ((b + 1) & m) * n) * 4
  x -= l
  y -= b
  for (const key of ['base', 'orm', 'normal']) {
    const arr = src[key],
      dest = out[key]
    for (let k = 0; k < 3; k++)
      dest[i + k] = blend(blend(arr[a + k], arr[c + k], x), blend(arr[d + k], arr[e + k], x), y)
    dest[i + 3] = 255
  }
}
function rotation(g, data, j) {
  if (!data.oldTangent) return [1, 0, 1]
  const { tangent, normal } = g.attributes
  const t = read(tangent, j),
    old = read(data.oldTangent, j),
    w = tangent.getW(j)
  if (old.lengthSq() < 0.5 || t.lengthSq() < 0.5) return [1, 0, 1]
  return [t.dot(old), read(normal, j).cross(t).dot(old) * w, data.oldTangent.getW(j) * w]
}
function hemisphere(g, samples, span, reach) {
  if (!samples) return () => 0
  const tree = new MeshBVH(g, { indirect: true }),
    ray = new T.Ray(),
    u = vec(),
    v = vec()
  const r = span * reach
  return (p, n, normal, i) => {
    u.set(abs(n.y) > 0.97 ? 1 : 0, abs(n.y) > 0.97 ? 0 : 1, 0)
      .cross(n)
      .normalize()
    v.crossVectors(n, u)
    ray.origin.copy(p).addScaledVector(normal, span * 1e-6)
    let dark = 0
    for (let j = 0; j < samples; j++) {
      const t = (j + 0.5) / samples,
        a = 2.39996323 * (j + i * 13)
      ray.direction
        .copy(n)
        .multiplyScalar(sqrt(1 - t))
        .addScaledVector(u, cos(a) * sqrt(t))
        .addScaledVector(v, sin(a) * sqrt(t))
      if (ray.direction.dot(normal) < 0) continue
      const hit = tree.raycastFirst(ray, T.DoubleSide, span * 1e-7, r)
      if (hit) dark += 1 - hit.distance / r
    }
    return dark / samples
  }
}
function average(ao, mask, x, y, n, radius) {
  let count = 0,
    s = 0
  for (let v = max(y - radius, 0); v <= min(y + radius, n - 1); v++)
    for (let u = max(0, x - radius); u <= min(n - 1, x + radius); u++) {
      const j = v * n + u
      if (!mask[j] || ao[j] < 0) continue
      const weight = (radius + 1 - abs(u - x)) * (radius + 1 - abs(v - y))
      count += weight
      s += ao[j] * weight
    }
  return s / (count || 1)
}
// Extra occluders are transformed into receiver-local coordinates once.
// Exclude skinning and dynamic poses. This is a rest-space contact bake.
function field(g, blockers) {
  if (!blockers.length) return g
  const all = [{ geometry: g }, ...blockers]
  const count = all.reduce((k, { geometry: x }) => k + (x.index || x.attributes.position).count, 0)
  if (count > 900000) throw Error('Use fewer than 300,000 triangles for the AO field')
  const a = new Float32Array(count * 3),
    p = vec()
  let i = 0
  for (const { geometry: x, matrix } of all) {
    const pos = x.attributes.position
    for (let j = 0; j < (x.index || pos).count; j++) {
      p.fromBufferAttribute(pos, x.index ? x.index.getX(j) : j)
      if (matrix) p.applyMatrix4(matrix)
      p.toArray(a, i)
      i += 3
    }
  }
  return new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(a, 3))
}
function buildMaps(g, recipe, a, blockers) {
  checkAtlas(a)
  const data = atlasSource(g)
  if (!data) throw Error('Weathering requires packed geometry')
  const { edges = 0.62, grime = 0.45, reach = 0.08, samples = 4, seed = 47, stride = 1 } = a.weather
  const prints = a.weather.prints
  const press = prints?.length ? projectPrints(prints) : null
  const { span, oldUV, bends } = data
  const n = recipe.size ?? 512,
    count = n * n
  if (ceil(n / stride) ** 2 * samples > 4194304)
    throw Error('Reduce the AO ray count or texture resolution to stay within 4,194,304 rays')
  const levels = pyramid(surfaceMaps(recipe))
  const { position, uv, normal } = g.attributes
  if (!g.attributes.tangent) g.computeTangents()
  const noise = noiseField(seed),
    occlude = hemisphere(samples ? field(g, blockers) : g, samples, span, reach)
  const base = new Uint8ClampedArray(4 * count),
    orm = new Uint8ClampedArray(4 * count),
    norm = new Uint8ClampedArray(4 * count)
  const maps = { size: n, base, orm, normal: norm },
    mask = new Uint8Array(count)
  const ao = new Float32Array(count),
    chip = new Float32Array(count),
    patina = new Float32Array(count),
    relief = press ? new Float32Array(count) : null
  const p = vec(),
    N = vec(),
    axis = vec(),
    side = vec()
  let work = 0,
    covered = 0,
    overlap = 0,
    subpixelFaces = 0
  for (let f = 0; f < g.index.count; f += 3) {
    const ids = [0, 1, 2].map((k) => g.index.getX(f + k))
    const [A, B, C] = ids.map((j) => new T.Vector2().fromBufferAttribute(uv, j).multiplyScalar(n))
    B.sub(A)
    C.sub(A)
    const det = B.cross(C)
    const minX = max(0, floor(A.x + min(0, B.x, C.x))),
      maxX = min(n, ceil(A.x + max(0, B.x, C.x)))
    const minY = max(0, floor(A.y + min(0, B.y, C.y))),
      maxY = min(n, ceil(A.y + max(0, B.y, C.y)))
    work += (maxX - minX) * (maxY - minY)
    if (work > n * n * 64 + 1e6)
      throw Error('Atlas rasterization exceeded its work budget. Split long triangles.')
    const points = ids.map((j) => read(position, j)),
      normals = ids.map((j) => read(normal, j))
    axis.subVectors(points[1], points[0]).cross(side.subVectors(points[2], points[0]))
    const area = axis.length()
    axis.normalize()
    const altitudes = points.map((p, j) => area / p.distanceTo(points[(j + 1) % 3]) / span)
    const rot = ids.map((j) => rotation(g, data, j))
    const start = covered
    let src = levels[0],
      source
    if (oldUV) {
      source = ids.map((j) => new T.Vector2().fromBufferAttribute(oldUV, j))
      const [a, b, c] = source
      b.sub(a)
      c.sub(a)
      const footprint = sqrt(abs(b.cross(c)) / det) * n
      src = levels[min(levels.length - 1, max(0, Math.round(Math.log2(footprint || 1))))]
    }
    for (let y = minY; y < maxY; y++)
      for (let x = minX; x < maxX; x++) {
        const dx = x + 0.5 - A.x,
          dy = y + 0.5 - A.y,
          v = (dx * C.y - dy * C.x) / det,
          w = (B.x * dy - B.y * dx) / det,
          u = 1 - v - w
        if (min(u, v, w) < -1e-8) continue
        const i = x + y * n,
          k = i * 4
        if (mask[i]) {
          if (min(u, v, w) > 1e-7) overlap++
          continue
        }
        mask[i] = 1
        covered++
        p.copy(points[0]).multiplyScalar(u).addScaledVector(points[1], v).addScaledVector(points[2], w)
        N.copy(normals[0])
          .multiplyScalar(u)
          .addScaledVector(normals[1], v)
          .addScaledVector(normals[2], w)
          .normalize()
        if (N.lengthSq() < 0.5) N.copy(axis)
        if (source) {
          const [a, b, c] = source
          sample(maps, k, src, a.x + b.x * v + c.x * w, a.y + b.y * v + c.y * w)
        } else sample(maps, k, src, (x + 0.5) / n, (y + 0.5) / n)
        const cr = u * rot[0][0] + v * rot[1][0] + w * rot[2][0],
          sr = u * rot[0][1] + v * rot[1][1] + w * rot[2][1]
        const sign = u * rot[0][2] + v * rot[1][2] + w * rot[2][2] < 0 ? -1 : 1
        const len = sqrt(cr * cr + sr * sr) || 1,
          tx = norm[k] - 127.5,
          ty = (norm[k + 1] - 127.5) * sign
        norm[k] = 127.5 + (tx * cr - ty * sr) / len
        norm[k + 1] = 127.5 + (tx * sr + ty * cr) / len
        ao[i] = x % stride === 0 && y % stride === 0 ? occlude(p, N, axis, i) : -1
        const X = p.x / span,
          Y = p.y / span,
          Z = p.z / span
        const grit = noise(X * 514, Y * 514, Z * 514)
        if (press) relief[i] = press(p, N, maps, k, grit)
        const flecks = noise(X * 121, Y * 121, Z * 121)
        const streak = noise(X * 91, Y * 12, Z * 91)
        const mottled = noise(X * 13, Y * 13, Z * 13)
        let edge = 0,
          cavity = 0
        for (let j = 0; j < 3; j++) {
          const dist = (j === 0 ? u : j === 1 ? v : w) * altitudes[(j + 1) % 3]
          const bend = bends[f + j]
          if (bend > 0.075) edge = max(edge, Math.pow(bend - 0.075, 0.72) * exp(-dist * 278))
          else cavity = max(cavity, -bend * exp(-dist * 119))
        }
        const fractured = sat((0.65 * grit + 0.35 * flecks - 0.22) * 2.2)
        chip[i] = sat(edges * 3.1 * edge * fractured)
        patina[i] = grime * (cavity * 0.6 + 0.14 * sat((streak - 0.44) * 3) + 0.18 * mottled + 0.07 * flecks)
      }
    if (covered === start) subpixelFaces++
  }
  if (!covered || overlap)
    throw Error('Invalid atlas coverage. Check the mesh for folded or collapsed triangles.')
  let exposed = 0,
    occluded = 0
  for (let i = 0; i < count; i++) {
    const k = 4 * i
    if (!mask[i]) {
      norm[k] = norm[k + 1] = 128
      norm[k + 2] = norm[k + 3] = 255
      base[k + 3] = orm[k] = orm[k + 3] = 255
      continue
    }
    const x = i % n,
      y = floor(i / n)
    const shade = samples ? average(ao, mask, x, y, n, stride) : 0
    const dirt = sat(patina[i] + 0.88 * grime * shade),
      wear = chip[i]
    if (wear > 0.1) exposed++
    if (shade > 0.05) occluded++
    for (let j = 0; j < 3; j++) base[k + j] = blend(blend(base[k + j], 75 - j * 13, dirt), 239 + j * 5, wear)
    orm[k] *= 1 - shade * 0.84
    orm[k + 1] = blend(blend(orm[k + 1], 236, dirt), 57, wear)
    orm[k + 2] = blend(orm[k + 2] * (1 - dirt), 248, wear)
    const h = chip[i]
    const dx = (mask[i + 1] ? chip[i + 1] : h) - (mask[i - 1] ? chip[i - 1] : h)
    const dy = (mask[i + n] ? chip[i + n] : h) - (mask[i - n] ? chip[i - n] : h)
    // A height derivative in the new atlas follows its tangent basis even
    // where islands are rotated. Only use covered neighbours at chart edges.
    const origin = relief?.[i] ?? 0
    const du = relief
      ? (x > 0 && mask[i - 1] ? relief[i - 1] : origin) - (x < n - 1 && mask[i + 1] ? relief[i + 1] : origin)
      : 0
    const dv = relief
      ? (y > 0 && mask[i - n] ? relief[i - n] : origin) - (y < n - 1 && mask[i + n] ? relief[i + n] : origin)
      : 0
    const a = norm[k] - 127.5 + dx * 19 + du * 40,
      b = norm[k + 1] - 127.5 + dy * 19 + dv * 40,
      c = max(1, norm[k + 2] - 127.5)
    const inv = 127.5 / sqrt(a * a + b * b + c * c)
    norm[k] = 127.5 + inv * a
    norm[k + 1] = 127.5 + inv * b
    norm[k + 2] = 127.5 + inv * c
  }
  // Extend the nearest island colors to guard mip sampling across seams.
  pad([base, orm, norm], mask, n, min(32, max(2, ceil(((a.gutter ?? 4) * n) / 512) + 1)))
  maps.report = {
    ...g.userData.atlas,
    size: n,
    samples,
    stride,
    covered,
    subpixelFaces,
    exposed,
    occluded,
    ...(press ? { prints: prints.length, marks: prints.reduce((n, p) => n + p.marks.length, 0) } : {}),
  }
  return maps
}
// The editor rebuilds the scene after unrelated changes. Keep CPU maps only,
// keyed by the complete generator and surface recipe, never by object ID.
const cache = new Map()
let bytes = 0
export function weatherMaps(g, surface, geo, blockers = []) {
  const key =
    geo.vertices?.length > 200000
      ? null
      : JSON.stringify([surface, geo, blockers.map((b) => [b.geo, b.matrix.elements])])
  if (key && cache.has(key)) return cache.get(key)
  const maps = buildMaps(g, surface, geo.atlas, blockers)
  if (key) {
    bytes += maps.size ** 2 * 12 + key.length * 2
    cache.set(key, maps)
    while (bytes > 104 * 1024 * 1024) {
      const k = cache.keys().next().value
      bytes -= cache.get(k).size ** 2 * 12 + k.length * 2
      cache.delete(k)
    }
  }
  return maps
}

const generated = new WeakMap()
export function bakedMaps(geometry) {
  return generated.get(geometry)
}
export function bakeWeather(scene, objects, materials, applySurface) {
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]))
  for (const node of scene.nodes) {
    const weather = node.geo?.atlas?.weather
    if (!weather) continue
    const target = objects[node.id],
      mat = materials[node.mat],
      m = scene.materials[node.mat]
    const inverse = target.matrixWorld.clone().invert()
    const blockers = (weather.occluders || []).map((id) => ({
      geo: nodes.get(id).geo,
      geometry: objects[id].geometry,
      matrix: inverse.clone().multiply(objects[id].matrixWorld),
    }))
    const maps = weatherMaps(target.geometry, m.surface, node.geo, blockers)
    generated.set(target.geometry, maps)
    mat.userData.atlas = { ...maps.report, occluders: blockers.length }
    applySurface(mat, m, maps)
  }
}
