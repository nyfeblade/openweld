// Periodic directional spectrum for fine surface waves. Fourier modes fit
// the tile in space and the loop in time. Derive height, both slopes and
// curvature analytically before packing for trilinear interpolation.
const { sin, cos, hypot, round, exp, PI, sqrt, max, min } = Math
const tau = PI * 2
const byte = (v) => max(0, min(255, round(128 + v * 127)))
export function oceanTile({
  size = 96,
  frames = 48,
  span = 26,
  period = 6,
  wind = -0.62,
  seed = 37,
  steepness = 0.156,
} = {}) {
  if (
    ![size, frames, seed].every(Number.isSafeInteger) ||
    size < 16 ||
    size > 160 ||
    frames < 12 ||
    frames > 96 ||
    ![span, period, wind, steepness].every(Number.isFinite) ||
    span < 2 ||
    span > 200 ||
    period < 1 ||
    period > 30 ||
    steepness < 0 ||
    steepness > 0.45
  )
    throw Error('Invalid ocean tile')
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const modes = []
  const side = size * size
  let variance = 0
  const count = min(192, Math.floor(134217728 / side / frames))
  for (let i = 0; i < count; i++) {
    const r = 2 * Math.pow(size * 0.19, rand()),
      a = wind + (rand() + rand() + rand() - 1.5) * 1.24
    const m = round(cos(a) * r),
      n = round(sin(a) * r)
    const kx = (m * tau) / span,
      kz = (n * tau) / span,
      k = hypot(kx, kz)
    const w = round((sqrt(9.81 * k) * period) / tau)
    if (w < 1 || w >= frames * 0.46) continue
    const amplitude = ((0.15 + rand()) * exp(-0.09 / k ** 2)) / k ** 1.24
    variance += 0.5 * (k * amplitude) ** 2
    modes.push({ m, n, kx, kz, k, w, phase: tau * rand(), amplitude })
  }
  if (!modes.length) throw Error('Ocean loop needs a higher temporal sample rate')
  const inv = steepness / sqrt(variance)
  const tile = new Float32Array(side * frames * 4)
  const C = new Float64Array(size),
    S = new Float64Array(size)
  for (const { m, n, kx, kz, k, w, phase, amplitude } of modes) {
    const h = amplitude * inv
    for (let x = 0; x < size; x++) {
      C[x] = h * cos(phase + (tau * m * x) / size)
      S[x] = h * sin(phase + (tau * m * x) / size)
    }
    for (let f = 0, idx = 0; f < frames; f++)
      for (let z = 0; z < size; z++) {
        const p = tau * ((n * z) / size - (w * f) / frames),
          c = cos(p),
          s = sin(p)
        for (let x = 0; x < size; x++) {
          const height = C[x] * s + S[x] * c,
            dx = C[x] * c - S[x] * s
          tile[idx++] += dx * kx
          tile[idx++] += dx * kz
          tile[idx++] += height
          tile[idx++] += height * k * k
        }
      }
  }
  const rgba = new Uint8Array(tile.length)
  for (let i = 0; i < tile.length; i += 4) {
    rgba[i] = byte(tile[i] * 2.15)
    rgba[i + 1] = byte(tile[i + 1] * 2.15)
    rgba[i + 2] = byte(tile[i + 2] * 1.45)
    rgba[i + 3] = byte(tile[i + 3] * 0.58)
  }
  return { rgba, size, frames, period, span, modes: modes.length }
}
// Long waves move the actual vertices and the contact points of floating objects.
export const waveTrain = [
  [0.147, 0.206, 1.74, 0.3],
  [-0.32, 0.16, -2.21, 0.153],
  [0.49, -0.37, 2.69, 0.072],
  [0.073, 0.052, 0.938, 0.116],
  [-0.247, 0.371, -2.09, 0.053],
  [0.629, 0.408, 2.715, 0.037],
  [-0.581, 0.683, -2.967, 0.028],
  [0.813, -0.198, 2.864, 0.021],
]
export function elevation(x, z, time, scale = 1) {
  let h = 0
  for (let i = 0; i < waveTrain.length; i++) {
    const k = waveTrain[i]
    h += k[3] * sin(k[0] * x + k[1] * z + k[2] * time)
  }
  return scale * h
}
