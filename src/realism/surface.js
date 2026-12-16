// CPU texture compiler for both the agent and the browser. UV origin is
// bottom left. Shading is derived after compositing, never painted into color.
import * as T from 'three'
const { min, max, abs, sqrt, floor, round, cos, sin } = Math
const sat = (x) => min(1, max(0, x))
export const finishes = ['Alloy', 'Enamel', 'Carbon', 'Brushed', 'Rubber', 'Ceramic']
export function checkSurface({
  style = 'Alloy',
  size = 512,
  seed = 17,
  wear = 0.3,
  relief = 1,
  grain = 0.5,
  layers = [],
}) {
  if (
    !finishes.includes(style) ||
    ![128, 256, 512, 1024, 2048].includes(size) ||
    !Number.isSafeInteger(seed) ||
    ![wear, grain, relief].every(Number.isFinite) ||
    min(wear, grain, relief) < 0 ||
    max(wear, grain) > 1 ||
    relief > 4 ||
    !Array.isArray(layers) ||
    layers.length > 256
  )
    throw Error('Invalid surface recipe')
  let work = 0
  for (const l of layers) {
    const {
      from,
      to = from,
      width,
      height = 0,
      roughness = 0.5,
      metalness = 0,
      color = '#ffffff',
      count = 1,
      opacity = 1,
    } = l
    if (
      ![from, to].every(
        (p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
      ) ||
      ![width, height, roughness, metalness, opacity].every(Number.isFinite) ||
      min(roughness, metalness, opacity) < 0 ||
      max(roughness, metalness, opacity) > 1 ||
      abs(height) > 12 ||
      width <= 0 ||
      width > 1 ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 256 ||
      !/^#[a-f0-9]{6}$/i.test(color)
    )
      throw Error('Check layer endpoints, width, height, PBR values and color')
    work += count === 1 ? (abs(from[0] - to[0]) + width) * (abs(from[1] - to[1]) + width) : count * width ** 2
  }
  if (work > 28) throw Error('Reduce surface layer overdraw')
}
function layout(style) {
  const list = []
  const line = (from, to, width, height, color, roughness = 0.6, metalness = 0.22, opacity = 1, count = 1) =>
    list.push({ from, to, width, height, color, roughness, metalness, opacity, count })
  if (style === 'Enamel' || style === 'Alloy') {
    const joint = (a, b) => {
      line(a, b, 0.016, -0.35, '#65686b', 0.6, 0.36, 0.34)
      line(a, b, 0.005, -1.65, '#252829', 0.77, 0.2, 0.94)
    }
    for (const y of [0.08, 0.57]) {
      joint([0, y], [1, y])
      for (const s of [-1, 1])
        line([0.017, y + s * 0.018], [0.983, y + s * 0.018], 0.007, -0.89, '#777779', 0.41, 0.88, 0.85, 29)
    }
    for (const x of [0.14, 0.69]) {
      joint([x, 0.08], [x, 0.48])
      joint([x, 0.48], [x + 0.09, 0.57])
      line([x + 0.018, 0.103], [x + 0.018, 0.46], 0.007, -0.84, '#686869', 0.42, 0.87, 0.81, 12)
    }
    for (const x of [0.38, 0.84]) {
      joint([x, 0.57], [x, 1])
      joint([x, 0], [x, 0.08])
      line([x - 0.018, 0.6], [x - 0.018, 0.99], 0.007, -0.9, '#606469', 0.33, 0.86, 0.8, 12)
    }
    if (style === 'Alloy') {
      const hatch = [
        [0.21, 0.21],
        [0.24, 0.18],
        [0.424, 0.18],
        [0.45, 0.206],
        [0.45, 0.379],
        [0.21, 0.379],
        [0.21, 0.21],
      ]
      for (let i = 1; i < hatch.length; i++) joint(hatch[i - 1], hatch[i])
      for (let i = 0; i < 6; i++)
        line([0.273, 0.224 + i * 0.021], [0.389, 0.224 + i * 0.021], 0.011, -2.52, '#292d30', 0.75, 0.14)
      for (const x of [0.234, 0.427]) line([x, 0.216], [x, 0.359], 0.012, -1.15, '#777b7e', 0.27, 0.95, 1, 3)
      for (let i = 0; i < 4; i++)
        line(
          [0.42, 0.623 + i * 0.009],
          [0.42 + (i ? 0.05 : 0.076), 0.623 + i * 0.009],
          0.004,
          0.06,
          '#353536',
        )
    }
  }
  return list
}
export function surfaceMaps(opts = {}) {
  checkSurface(opts)
  const { style = 'Alloy', size: n = 512, seed = 17, wear = 0.3, relief = 1, grain = 0.5, layers = [] } = opts
  let state = seed | 0
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  const count = n * n,
    h = new Float32Array(count),
    base = new Uint8ClampedArray(count * 4),
    orm = new Uint8ClampedArray(count * 4),
    normal = new Uint8ClampedArray(count * 4)
  const [r, m] = [
    [0.39, 0.53],
    [0.33, 0.12],
    [0.28, 0.35],
    [0.31, 0.94],
    [0.8, 0.01],
    [0.24, 0.01],
  ][finishes.indexOf(style)]
  const grid = Float32Array.from({ length: 4096 }, () => random() - 0.5)
  function noise(x, y, n) {
    x *= n
    y *= n
    const i = floor(x),
      j = floor(y),
      a = i % n,
      b = (i + 1) % n,
      c = (j % n) * 64,
      d = ((j + 1) % n) * 64
    x -= i
    y -= j
    return (grid[a + c] * (1 - x) + grid[b + c] * x) * (1 - y) + (grid[a + d] * (1 - x) + grid[b + d] * x) * y
  }
  const scale = n / 1024
  for (let y = 0; y < n; y++) {
    const row = random() - 0.5
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        k = i * 4,
        u = x / n,
        v = y / n
      const spots = noise(u, v, 8) + noise(u, v, 32) * 0.6,
        fine = random() - 0.5
      const weft = style === 'Carbon' ? cos((u + v) * 201.062) * cos((u - v) * 201.062) : 0
      const direction = style === 'Brushed' ? row : 0
      const speck = grain * (fine + direction * 2.5)
      const value = 238 + spots * (8 + wear * 34) + speck * 20 + weft * 56 - (style === 'Carbon' ? 54 : 0)
      base[k] = base[k + 1] = base[k + 2] = value
      h[i] = speck * 0.09 + scale * (spots * 0.24 + weft * 0.21)
      orm[k] = base[k + 3] = orm[k + 3] = normal[k + 3] = 255
      orm[k + 1] = 255 * r + speck * 37 + spots * 45 + weft * 14
      orm[k + 2] = m * 255
    }
  }
  function stroke(ax, ay, bx, by, radius, z, rgb, rough, metal, opacity) {
    const dx = bx - ax,
      dy = by - ay,
      len = dx * dx + dy * dy || 1
    const left = max(0, floor(min(ax, bx) - radius - 1)),
      right = min(n - 1, max(ax, bx) + radius + 1)
    const bottom = max(0, floor(min(ay, by) - radius - 1)),
      top = min(n - 1, max(ay, by) + radius + 1)
    for (let y = bottom; y <= top; y++)
      for (let x = left; x <= right; x++) {
        const a = x + 0.5 - ax,
          b = y + 0.5 - ay,
          t = sat((a * dx + b * dy) / len)
        const d = sqrt((a - t * dx) ** 2 + (b - t * dy) ** 2) - radius
        if (d >= 0.5) continue
        const i = y * n + x,
          k = i * 4,
          mask = sat(0.5 - d),
          edge = sat(1 - abs(d) / 1.3)
        const chip = z < 0 && random() < edge * wear * 0.24,
          alpha = mask * opacity
        h[i] += scale * (z * mask + (chip ? -0.26 : 0))
        for (let j = 0; j < 3; j++) base[k + j] += alpha * ((chip ? 253 : rgb[j]) - base[k + j])
        orm[k + 1] += alpha * ((chip ? 68 : rough) - orm[k + 1])
        orm[k + 2] += alpha * ((chip ? 247 : metal) - orm[k + 2])
      }
  }
  for (let j = 0; j < wear * 310; j++) {
    const x = random() * n,
      y = random() * n,
      len = random() ** 3 * n * 0.092,
      a = random() * 6.28
    stroke(
      x,
      y,
      x + cos(a) * len,
      y + sin(a) * len,
      scale * (0.2 + random() * 0.65),
      -0.34,
      [156, 152, 148],
      94,
      234,
      0.43,
    )
  }
  for (const l of [...layout(style), ...layers]) {
    const {
      from: [u, v],
      to: [a, b] = l.from,
      width,
      color = '#ffffff',
      height = 0,
      roughness = 0.5,
      metalness = 0,
      count = 1,
      opacity = 1,
    } = l
    const rgb = color
      .slice(1)
      .match(/../g)
      .map((s) => parseInt(s, 16))
    for (let j = 0; j < count; j++) {
      const t = j / max(1, count - 1),
        x = n * (u + t * (a - u)),
        y = n * (v + t * (b - v))
      stroke(
        x,
        y,
        count === 1 ? n * a : x,
        count === 1 ? n * b : y,
        (width * n) / 2,
        height,
        rgb,
        255 * roughness,
        255 * metalness,
        opacity,
      )
    }
  }
  for (let i = 0; i < count; i++) {
    const k = i * 4,
      x = i % n
    const l = h[x ? i - 1 : i + n - 1],
      r = h[x === n - 1 ? i - n + 1 : i + 1],
      b = h[(i - n + count) % count],
      t = h[(i + n) % count]
    const dx = (l - r) * 0.5 * relief,
      dy = (b - t) * 0.5 * relief,
      inv = 127.5 / sqrt(1 + dx * dx + dy * dy)
    normal[k] = 127.5 + dx * inv
    normal[k + 1] = 127.5 + dy * inv
    normal[k + 2] = 127.5 + inv
    orm[k] = 255 - 120 * sat(((l + r + b + t) * 0.25 - h[i]) * relief)
  }
  return { size: n, base, orm, normal }
}
const cache = new Map()
export function applySurface(mat, m, supplied) {
  if (!m.surface) return mat
  const key = JSON.stringify(m.surface)
  let maps = supplied || cache.get(key)
  if (!maps) {
    maps = surfaceMaps(m.surface)
    if (maps.size <= 1024) {
      if (cache.size >= 4) cache.delete(cache.keys().next().value)
      cache.set(key, maps)
    }
  }
  const tex = (name) => {
    const t = new T.DataTexture(new Uint8Array(maps[name].buffer), maps.size, maps.size)
    t.flipY = m.flipY === false
    t.name = 'OpenWeld ' + name
    if (name === 'base') t.colorSpace = T.SRGBColorSpace
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 8
    t.repeat.fromArray(m.repeat || [1, 1])
    t.offset.fromArray(m.offset || [0, 0])
    t.rotation = ((m.rotation || 0) * Math.PI) / 180
    t.needsUpdate = true
    return t
  }
  mat.map ??= tex('base')
  mat.normalMap ??= tex('normal')
  let orm
  for (const k of ['roughnessMap', 'metalnessMap', 'aoMap']) mat[k] ??= (orm ??= tex('orm'))
  if (!m.roughnessMap) mat.roughness = m.roughness ?? 1
  if (!m.metalnessMap) mat.metalness = m.metalness ?? 1
  return mat
}
