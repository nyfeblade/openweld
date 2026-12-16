// Periodic cell distances at three scales. The same tile works for mist,
// smoke or a cumulus field. Every neighbour index wraps before hashing.
export function cloudCells({ size = 56, seed = 3921 } = {}) {
  if (!Number.isSafeInteger(size) || size < 8 || size > 96 || !Number.isSafeInteger(seed))
    throw Error('Invalid cloud tile')
  const rgba = new Uint8Array(size ** 3 * 4)
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (const [channel, n] of [4, 8, 16].entries()) {
    const centers = Float32Array.from({ length: n ** 3 * 3 }, random)
    for (let i = 0; i < size ** 3; i++) {
      const x = ((i % size) * n) / size,
        y = ((Math.floor(i / size) % size) * n) / size,
        z = (Math.floor(i / (size * size)) * n) / size
      let best = 4
      for (let k = Math.floor(z) - 1; k <= z + 1; k++)
        for (let j = Math.floor(y) - 1; j <= y + 1; j++)
          for (let a = Math.floor(x) - 1; a <= x + 1; a++) {
            const p = 3 * (((a + n) % n) + n * (((j + n) % n) + n * ((k + n) % n)))
            const d =
              (x - a - centers[p]) ** 2 + (y - j - centers[p + 1]) ** 2 + (z - k - centers[p + 2]) ** 2
            if (d < best) best = d
          }
      rgba[4 * i + channel] = Math.round(255 * Math.max(0, 1 - Math.sqrt(best) * 0.87))
      rgba[4 * i + 3] = 255
    }
  }
  return { size, rgba }
}
