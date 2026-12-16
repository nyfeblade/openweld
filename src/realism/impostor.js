// Directional impostor baker. Render a group of static BufferGeometry objects
// in one local coordinate frame, without requiring a browser or a GPU.
import { Box3, Vector3 } from 'three'
const { max, min, floor, ceil, cos, sin, PI } = Math
const byte = (x) => max(0, min(255, Math.round(x)))
const fract = (x) => x - floor(x)
const valid = (ok, msg) => {
  if (!ok) throw Error(msg)
}
function draw(part, basis, pixel, center, depth, diameter, rgba, normalMap, n) {
  const { geometry: g, map, tint = [1, 1, 1], cutoff = 0.45 } = part
  const { position, normal, uv } = g.attributes
  const pos = position.array,
    ns = normal.array,
    tex = uv?.array,
    index = g.index?.array
  const [xx, xz, yx, yy, yz, zx, zy, zz] = basis
  const v = new Float32Array(pos.length)
  for (let i = 0; i < v.length; i += 3) {
    const x = pos[i] - center.x,
      y = pos[i + 1] - center.y,
      z = pos[i + 2] - center.z
    v[i] = n * 0.5 + pixel * (x * xx + z * xz)
    v[i + 1] = n * 0.5 - pixel * (x * yx + y * yy + z * yz)
    v[i + 2] = (x * zx + y * zy + z * zz) / diameter
  }
  const len = index?.length ?? position.count
  for (let t = 0; t < len; t += 3) {
    const A = index ? index[t] : t,
      B = index ? index[t + 1] : t + 1,
      C = index ? index[t + 2] : t + 2
    const a = A * 3,
      b = B * 3,
      c = C * 3
    const x0 = v[a],
      y0 = v[a + 1],
      x1 = v[b],
      y1 = v[b + 1],
      x2 = v[c],
      y2 = v[c + 1]
    const left = max(0, ceil(min(x0, x1, x2) - 0.5)),
      right = min(n - 1, floor(max(x0, x1, x2) - 0.5))
    const top = max(0, ceil(min(y0, y1, y2) - 0.5)),
      bottom = min(n - 1, floor(max(y0, y1, y2) - 0.5))
    if (right < left || bottom < top) continue
    const dx1 = x1 - x0,
      dy1 = y1 - y0,
      dx2 = x2 - x0,
      dy2 = y2 - y0
    const den = dx1 * dy2 - dx2 * dy1
    if (Math.abs(den) < 1e-8) continue
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const rx = x + 0.5 - x0,
          ry = y + 0.5 - y0
        const l1 = (rx * dy2 - ry * dx2) / den,
          l2 = (ry * dx1 - rx * dy1) / den,
          l0 = 1 - l1 - l2
        if (min(l0, l1, l2) < -1e-6) continue
        const z = l0 * v[a + 2] + l1 * v[b + 2] + l2 * v[c + 2],
          j = y * n + x
        if (depth[j] >= z) continue
        let red = 255,
          green = 255,
          blue = 255
        if (map) {
          const u = tex[2 * A] * l0 + tex[2 * B] * l1 + tex[2 * C] * l2,
            w = tex[2 * A + 1] * l0 + tex[2 * B + 1] * l1 + tex[2 * C + 1] * l2
          const off =
            (floor(fract(u) * map.width) + floor(fract(map.flipY ? 1 - w : w) * map.height) * map.width) * 4
          if (map.data[off + 3] < cutoff * 255) continue
          red = map.data[off]
          green = map.data[off + 1]
          blue = map.data[off + 2]
        }
        let nx = ns[a] * l0 + ns[b] * l1 + ns[c] * l2,
          ny = ns[a + 1] * l0 + ns[b + 1] * l1 + ns[c + 1] * l2,
          nz = ns[a + 2] * l0 + ns[b + 2] * l1 + ns[c + 2] * l2
        const inv =
          (nx * zx + ny * zy + nz * zz < 0 ? -1 : 1) / max(0.0001, Math.sqrt(nx * nx + ny * ny + nz * nz))
        nx *= inv
        ny *= inv
        nz *= inv
        depth[j] = z
        const o = j * 4
        rgba[o] = byte(red * tint[0])
        rgba[o + 1] = byte(green * tint[1])
        rgba[o + 2] = byte(blue * tint[2])
        rgba[o + 3] = 255
        normalMap[o] = byte(127.5 + 127.5 * (nx * xx + nz * xz))
        normalMap[o + 1] = byte(127.5 + 127.5 * (nx * yx + ny * yy + nz * yz))
        normalMap[o + 2] = byte(127.5 + 127.5 * (nx * zx + ny * zy + nz * zz))
        normalMap[o + 3] = byte(127.5 + 255 * z)
      }
  }
}
function resolve(color, normals, dim, xoff, yoff, width, rgba, detail, samples) {
  const side = dim / samples
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const target = 4 * ((y + yoff) * width + x + xoff)
      let count = 0,
        r = 0,
        g = 0,
        b = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        d = 0
      for (let iy = 0; iy < samples; iy++)
        for (let ix = 0; ix < samples; ix++) {
          const i = 4 * ((y * samples + iy) * dim + x * samples + ix)
          if (!color[i + 3]) continue
          count++
          r += color[i]
          g += color[i + 1]
          b += color[i + 2]
          nx += normals[i] - 127.5
          ny += normals[i + 1] - 127.5
          nz += normals[i + 2] - 127.5
          d += normals[i + 3]
        }
      if (!count) continue
      rgba[target] = byte(r / count)
      rgba[target + 1] = byte(g / count)
      rgba[target + 2] = byte(b / count)
      rgba[target + 3] = byte((255 * count) / (samples * samples))
      const len = max(1, Math.hypot(nx, ny, nz))
      detail[target] = byte(127.5 + (127.5 * nx) / len)
      detail[target + 1] = byte(127.5 + (127.5 * ny) / len)
      detail[target + 2] = byte(127.5 + (127.5 * nz) / len)
      detail[target + 3] = byte(d / count)
    }
}
// Each column is an azimuth in +Y, rows are elevations in degrees.
// rgba contains straight coverage. detail holds view-space normals and depth.
export function impostor(parts, { size = 256, views = 4, elevations = [0, 45, 90], samples = 2 } = {}) {
  valid(
    [size, views, samples].every(Number.isInteger) &&
      size >= 16 &&
      size <= 2048 &&
      views >= 1 &&
      views <= 32 &&
      samples >= 1 &&
      samples <= 4 &&
      Array.isArray(elevations) &&
      elevations.length >= 1 &&
      elevations.length <= 16 &&
      elevations.every((e) => Number.isFinite(e) && Math.abs(e) <= 90),
    'Invalid impostor layout',
  )
  const width = size * views,
    height = size * elevations.length,
    dim = size * samples
  valid(width * height <= 16777216 && dim <= 4096, 'Impostor exceeds atlas budget')
  const box = new Box3()
  valid(Array.isArray(parts) && parts.length > 0, 'Supply at least one mesh')
  for (const { geometry: g, map } of parts) {
    const { position, normal, uv } = g.attributes
    valid(
      position?.count > 0 &&
        position.itemSize === 3 &&
        normal?.count === position.count &&
        normal.itemSize === 3 &&
        !normal.isInterleavedBufferAttribute &&
        !position.isInterleavedBufferAttribute,
      'Expected dense positions and normals',
    )
    valid(
      (g.index?.count ?? position.count) % 3 === 0 &&
        (!g.index || g.index.array.every((i) => i >= 0 && i < position.count)),
      'Invalid triangle indices',
    )
    if (map)
      valid(
        uv?.count === position.count &&
          uv.itemSize === 2 &&
          !uv.isInterleavedBufferAttribute &&
          map.width > 0 &&
          map.height > 0 &&
          map.data?.length === map.width * map.height * 4,
        'Expected UVs and RGBA pixels',
      )
    g.computeBoundingBox()
    box.union(g.boundingBox)
  }
  const center = box.getCenter(new Vector3()),
    extent = box.getSize(new Vector3()),
    diameter = extent.length() * 1.04
  valid(diameter > 0 && Number.isFinite(diameter), 'Degenerate bounds')
  const rgba = new Uint8Array(width * height * 4),
    detail = new Uint8Array(width * height * 4)
  const color = new Uint8Array(dim * dim * 4),
    normals = new Uint8Array(dim * dim * 4),
    depth = new Float32Array(dim * dim)
  for (let row = 0; row < elevations.length; row++)
    for (let col = 0; col < views; col++) {
      const a = (col * 2 * PI) / views,
        b = (elevations[row] * PI) / 180
      const basis = [
        cos(a),
        -sin(a),
        -sin(a) * sin(b),
        cos(b),
        -cos(a) * sin(b),
        sin(a) * cos(b),
        sin(b),
        cos(a) * cos(b),
      ]
      depth.fill(-Infinity)
      color.fill(0)
      for (const part of parts)
        draw(part, basis, dim / diameter, center, depth, diameter, color, normals, dim)
      resolve(color, normals, dim, col * size, row * size, width, rgba, detail, samples)
    }
  return {
    rgba,
    detail,
    layout: {
      width,
      height,
      size,
      views,
      elevations,
      center: center.toArray(),
      extent: extent.toArray(),
      diameter,
    },
  }
}
