// Shape-preserving cubic Hermite interpolation on uneven time intervals.
// Never send a monotonic morph segment outside its keyed range.
export function monotone(list, i, k, j, t) {
  const l = list[i - 2],
    a = list[i - 1],
    b = list[i],
    r = list[i + 1]
  const u = a[k][j],
    v = b[k][j],
    dt = b.f - a.f,
    d = (v - u) / dt
  if (!d) return u
  const slope = (x, y, h, g) => (x * y <= 0 ? 0 : (3 * (h + g)) / ((2 * g + h) / x + (g + 2 * h) / y))
  const m = l ? slope((u - l[k][j]) / (a.f - l.f), d, a.f - l.f, dt) : d
  const n = r ? slope(d, (r[k][j] - v) / (r.f - b.f), dt, r.f - b.f) : d
  const s = 1 - t
  return u + (v - u) * t * t * (3 - 2 * t) + dt * t * s * (m * s - n * t)
}
// Follow the inertial lag of a flexible attachment. Relative angles in
// degrees. A damped spring is integrated in small semi-implicit steps.
export function lagAngles(samples, fps, { frequency = 3.3, damping = 0.49, gain = 0.43 } = {}) {
  if (
    ![frequency, damping, gain, fps].every(Number.isFinite) ||
    frequency <= 0 ||
    frequency > 100 ||
    fps < 1 ||
    damping < 0 ||
    damping > 2 ||
    !samples.length ||
    samples.some((p) => p?.length !== 3 || !p.every(Number.isFinite))
  )
    throw Error('Invalid lag parameters')
  const w = frequency * 2 * Math.PI,
    n = Math.max(1, Math.ceil((9 * w) / fps)),
    h = 1 / (n * fps),
    x = [0, 0, 0],
    v = x.slice()
  return samples.map((p, i) =>
    p.map((a, j) => {
      const acceleration = i < 2 ? 0 : (a - 2 * samples[i - 1][j] + samples[i - 2][j]) * fps * fps
      for (let s = 0; s < n; s++) {
        v[j] -= h * (gain * acceleration + 2 * damping * w * v[j] + w * w * x[j])
        x[j] += h * v[j]
      }
      return x[j]
    }),
  )
}
// Blink time is expressed in clip frames. Fast closing, a brief contact
// and a slower return with a decelerating tail.
export function lidPulse(f, close, hold, release) {
  if (![f, close, hold, release].every(Number.isFinite) || close <= 0 || hold < 0 || release <= 0)
    throw Error('Invalid blink')
  if (f <= 0 || f >= close + hold + release) return 0
  if (f < close) {
    const t = f / close
    return t * t * (3 - 2 * t)
  }
  if (f <= close + hold) return 1
  const t = (f - close - hold) / release
  return (1 - t) ** 3 * (1 + 3 * t)
}
