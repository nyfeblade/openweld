// Cell-centred, x-fastest in XYZ order. Each ray walks face crossings,
// avoiding tunnelling through thin ceilings even with non-cubic cells.
// Packing leaves direct visibility independent of the ambient field.
const { abs, min, max, round, cos, sin, sqrt, hypot } = Math
function stencil(dir, spacing, reach) {
  const increment = dir.map((v, i) => (v === 0 ? Infinity : spacing[i] / abs(v)))
  const next = increment.map((v) => v * 0.5)
  const p = [0, 0, 0],
    steps = []
  for (let i = 0; i < reach; i++) {
    const axis = next.indexOf(min(...next))
    p[axis] += Math.sign(dir[axis])
    next[axis] += increment[axis]
    steps.push(...p)
  }
  return new Int32Array(steps)
}
export function lightVolume({
  size,
  spacing = [1, 1, 1],
  sun = [1, 1, 0],
  solid,
  albedo,
  directions = 32,
  reach = 28,
}) {
  const triple = (a, f) => Array.isArray(a) && a.length === 3 && a.every(f)
  const integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi
  if (
    !triple(size, (v) => integer(v, 2, 512)) ||
    !triple(spacing, (v) => Number.isFinite(v) && v >= 1e-5 && v <= 1e6) ||
    !triple(sun, (v) => Number.isFinite(v) && abs(v) <= 1e6) ||
    hypot(...sun) < 1e-6 ||
    !integer(directions, 8, 96) ||
    !integer(reach, 1, 128)
  )
    throw Error('Invalid light volume parameters')
  const [nx, ny, nz] = size,
    n = nx * ny * nz
  if (
    n > 2097152 ||
    n * directions * reach > 7e8 ||
    !(solid instanceof Uint8Array) ||
    solid.length !== n ||
    !(albedo instanceof Uint8Array) ||
    albedo.length !== 3 * n
  )
    throw Error('Invalid light volume data or sample budget')
  const out = new Uint8Array(n * 4),
    sunlight = new Uint8Array(n)
  const rays = []
  for (let i = 0; i < directions; i++) {
    const y = ((i + 0.5) * 2) / directions - 1,
      r = sqrt(1 - y * y),
      a = i * 2.3999632297
    rays.push({ up: y > 0, path: stencil([cos(a) * r, y, sin(a) * r], spacing, reach) })
  }
  function trace(x, y, z, path) {
    for (let j = 0; j < path.length; j += 3) {
      const i = x + path[j],
        k = y + path[j + 1],
        l = z + path[j + 2]
      if (i < 0 || i >= nx || k < 0 || k >= ny || l < 0 || l >= nz) return -1
      const hit = i + nx * (k + ny * l)
      if (solid[hit]) return hit
    }
    return -1
  }
  const beam = stencil(sun, spacing, min(384, reach * 3))
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) sunlight[i] = +(trace(x, y, z, beam) < 0)
  const scale = 255 / directions
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        if (solid[i]) continue
        let r = 0,
          g = 0,
          b = 0
        for (const { path, up } of rays) {
          const j = trace(x, y, z, path)
          if (j < 0) {
            const environment = up ? 1.42 : 0.27
            r += environment
            g += environment
            b += environment
          } else {
            const energy = (0.27 + sunlight[j] * 0.87) / 255
            r += energy * albedo[j * 3]
            g += energy * albedo[j * 3 + 1]
            b += energy * albedo[j * 3 + 2]
          }
        }
        out[i * 4] = min(255, round(r * scale))
        out[i * 4 + 1] = min(255, round(g * scale))
        out[i * 4 + 2] = min(255, round(b * scale))
        out[i * 4 + 3] = sunlight[i] * 255
      }
  // Extend exposed colours one cell inward for trilinear sampling on faces.
  const stride = nx * ny
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        if (!solid[i]) continue
        const neighbor = [
          y + 1 < ny ? i + nx : -1,
          x ? i - 1 : -1,
          x + 1 < nx ? i + 1 : -1,
          z ? i - stride : -1,
          z + 1 < nz ? i + stride : -1,
          y ? i - nx : -1,
        ]
        let count = 0,
          r = 0,
          g = 0,
          b = 0,
          a = 0
        for (const j of neighbor)
          if (j >= 0 && !solid[j]) {
            count++
            r += out[j * 4]
            g += out[j * 4 + 1]
            b += out[j * 4 + 2]
            a += out[j * 4 + 3]
          }
        if (count) out.set([r / count, g / count, b / count, a / count], 4 * i)
      }
  return out
}
