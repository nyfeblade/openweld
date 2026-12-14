// Optical depth of a group of locks in the same local coordinates.
// Accumulate fibre length, then diffuse separably to integrate a finite
// cone of light. Moving the parent doesn't invalidate this field.
export function fibreDensity(grooms, { size = 64, extent = 0.128 } = {}) {
  if (!Number.isInteger(size) || size < 8 || size > 128 || !Number.isFinite(extent) || extent <= 0)
    throw Error('Invalid hair volume')
  const scale = size / extent
  let a = new Float32Array(size ** 3),
    b = a.slice()
  for (const g of grooms) {
    const weight = ((g.density ?? 12) * (g.radius ?? 0.000045) * scale) / 3
    for (const line of g.guides)
      for (let i = 1; i < line.length; i++) {
        const p = line[i - 1],
          q = line[i],
          delta = p.map((v, j) => (q[j] - v) * scale),
          dist = Math.hypot(...delta)
        const n = Math.max(1, Math.ceil(dist * 1.5)),
          v = (weight * dist) / n
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n
          const x = Math.floor(size / 2 + p[0] * scale + t * delta[0]),
            y = Math.floor(size / 2 + p[1] * scale + t * delta[1]),
            z = Math.floor(size / 2 + p[2] * scale + t * delta[2])
          if (x >= 0 && x < size && y >= 0 && y < size && z >= 0 && z < size) a[x + size * (y + size * z)] += v
        }
      }
  }
  for (let i = 0; i < 5; i++)
    for (const stride of [1, size, size * size]) {
      for (let j = 0; j < a.length; j++) {
        const coord = Math.floor(j / stride) % size
        b[j] = 0.5 * a[j] + 0.25 * ((coord ? a[j - stride] : 0) + (coord < size - 1 ? a[j + stride] : 0))
      }
      const tmp = b
      b = a
      a = tmp
    }
  return Uint8Array.from(a, (x) => Math.round(255 * (1 - Math.exp(-x * 0.37))))
}
