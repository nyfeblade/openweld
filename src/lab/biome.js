import { erode } from './erosion.js'
import { irradiance } from './irradiance.js'
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
function check(ok) {
  if (!ok) throw Error('Check procedural world parameters')
}
export function terrain({
  size = [20, 20],
  seed = 42,
  segments = 96,
  relief = 2,
  span: scale = 4,
  ridge = 0,
  lighting,
  elevation,
  erosion,
}) {
  check(
    Array.isArray(size) &&
      size.length === 2 &&
      size.every((x) => Number.isFinite(x) && x > 0) &&
      segments <= 512 &&
      [seed, scale, relief, ridge].every(Number.isFinite) &&
      scale > 0,
  )
  if (elevation !== undefined)
    check(
      Array.isArray(elevation) &&
        elevation.length === (segments + 1) ** 2 &&
        elevation.every(Number.isFinite),
    )
  const rand = random(seed),
    a = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      soft = (t) => t * t * (3 - 2 * t)
    const u = soft(x - i),
      v = soft(y - j)
    const row = (k) => a[(i & 255) + 256 * (k & 255)] * (1 - u) + a[((i + 1) & 255) + 256 * (k & 255)] * u
    return row(j) * (1 - v) + row(j + 1) * v
  }
  const g = new T.PlaneGeometry(...size, segments, segments).rotateX(-Math.PI / 2),
    p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i)
    if (elevation) {
      p.setY(i, elevation[i])
      continue
    }
    let d = 0
    for (let j = 1; j <= 32; j *= 2) d += noise((x * j) / scale + 5 * j, (z * j) / scale + 19 * j) / j
    p.setY(i, relief * d + ridge * Math.abs((x * 2) / size[0]) ** 2)
  }
  if (erosion !== undefined) {
    check(erosion && typeof erosion === 'object' && !Array.isArray(erosion))
    const source = Float32Array.from({ length: p.count }, (_, i) => p.getY(i))
    const result = erode(source, segments + 1, segments + 1, {
      ...erosion,
      dx: size[0] / segments,
      dz: size[1] / segments,
    })
    for (let i = 0; i < p.count; i++) p.setY(i, result.elevation[i])
  }
  g.computeVertexNormals()
  if (lighting !== undefined) {
    const { sun, bounces = 2, strength = 0.8, albedo = [0.36, 0.31, 0.22] } = lighting ?? {}
    check(
      lighting &&
        typeof lighting === 'object' &&
        !Array.isArray(lighting) &&
        Array.isArray(albedo) &&
        albedo.length === 3 &&
        albedo.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
        Number.isFinite(strength) &&
        strength >= 0 &&
        strength <= 1,
    )
    const heights = Float32Array.from({ length: p.count }, (_, i) => p.getY(i))
    const reflectance = Float32Array.from({ length: 3 * p.count }, (_, i) => albedo[i % 3])
    const { sky, direct, bounce } = irradiance({
      heights,
      width: segments + 1,
      depth: segments + 1,
      dx: size[0] / segments,
      dz: size[1] / segments,
      albedo: reflectance,
      sun,
      bounces,
    })
    const colors = new Float32Array(3 * p.count)
    for (let i = 0; i < p.count; i++) {
      for (let c = 0; c < 3; c++) {
        const light = 0.58 * (sky[i] + bounce[i * 3 + c]) + 0.42 * direct[i]
        colors[i * 3 + c] = 1 - strength * (1 - Math.min(1, light))
      }
    }
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
  }
  return g
}
// Each fork is a tapered frustum aligned to the tangent. Flat terminal cuts are deliberate.
export function arbor({ seed = 13, levels = 5, height = 2, radius = 0.12, fan = 0.68, spread = 0.64 }) {
  check(
    [seed, height, radius, fan, spread].every(Number.isFinite) &&
      radius > 0 &&
      height > 0 &&
      Number.isInteger(levels) &&
      levels >= 1 &&
      levels <= 9,
  )
  const out = [],
    rand = random(seed)
  function limb(p, dir, r, len, depth) {
    const end = p.clone().addScaledVector(dir, len)
    const g = new T.CylinderGeometry(r * 0.67, r, len, 6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir))
    const mid = p.clone().lerp(end, 0.5)
    g.translate(...mid.toArray())
    out.push(g)
    if (depth > 1)
      for (const sign of [-1, 1]) {
        const v = dir
          .clone()
          .add(new T.Vector3(sign * spread * (0.41 + rand()), 0.13, (rand() - 0.5) * fan * 2))
          .normalize()
        limb(end, v, r * 0.69, len * (0.59 + 0.24 * rand()), depth - 1)
      }
  }
  limb(new T.Vector3(), new T.Vector3(0, 1, 0), radius, height * 0.35, levels)
  const mesh = mergeGeometries(out)
  out.forEach((o) => o.dispose())
  return mesh
}
export function scatter({
  count = 80,
  seed = 42,
  region = [10, 2, 10],
  pattern = 'field',
  gap = 0,
  min = 0.5,
  max = 1.4,
}) {
  check(
    Number.isInteger(count) &&
      count >= 1 &&
      count <= 12000 &&
      Array.isArray(region) &&
      region.length === 3 &&
      region.every((v) => Number.isFinite(v) && v >= 0) &&
      [min, max, gap, seed].every(Number.isFinite) &&
      min > 0 &&
      max >= min,
  )
  check(['field', 'street', 'shoal', 'ring'].includes(pattern))
  const rand = random(seed),
    [w, h, d] = region
  return Array.from({ length: count }, (_, i) => {
    const v = min + (max - min) * rand(),
      a = (i * 2 * Math.PI) / count
    let p = [w * (rand() - 0.5), h * rand(), d * (rand() - 0.5)],
      r = [0, rand() * 360, 0],
      s = [v, v, v]
    if (pattern === 'street') {
      const y = v * (0.16 + rand() ** 2) * h
      p = [(i % 2 ? 1 : -1) * (gap + (w * rand()) / 2), y / 2, p[2]]
      r = [0, 0, 0]
      s = [v, y, v]
    } else if (pattern === 'shoal') {
      const x = p[0] / (w || 1)
      p[1] += 0.28 * h * Math.sin(x * 5)
      r = [rand() * 17, rand() * 32 - 16, rand() * 18 - 9]
    } else if (pattern === 'ring') {
      p = [w * 0.5 * Math.cos(a), d * 0.5 * Math.sin(a), 0]
      r = [0, 0, (360 * i) / count]
    }
    return { p, r, s }
  })
}
