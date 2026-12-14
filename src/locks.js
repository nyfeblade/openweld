import { Vector3, CatmullRomCurve3 } from 'three'
// All coordinates are in object space. Width is a radius. Parallel
// transport a flattened, rotating cross section down a freehand spline.
// Spiral sampling keeps neighbouring child strips in the same lock.
export function lockGuides({
  path,
  width,
  count = 80,
  steps = 32,
  twist = 0,
  phase = 0,
  aspect = 0.69,
  seed = 11,
  escape = 0.1,
}) {
  if (
    !Array.isArray(path) ||
    path.length < 3 ||
    path.some((p) => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) ||
    ![width, twist, phase, aspect, escape].every(Number.isFinite) ||
    width <= 0 ||
    aspect <= 0 ||
    escape < 0 ||
    !Number.isSafeInteger(seed) ||
    ![steps, count].every((i) => Number.isInteger(i) && i >= 3 && i <= 4096) ||
    steps * count > 1000000
  )
    throw Error('Invalid lock geometry')
  const spline = new CatmullRomCurve3(path.map((p) => new Vector3(...p)))
  if (spline.getLength() < 1e-7) throw Error('Collapsed lock')
  const pts = spline.getSpacedPoints(steps),
    { normals, binormals } = spline.computeFrenetFrames(steps, false)
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const { PI, sin, cos, sqrt } = Math
  return Array.from({ length: count + 1 }, (_, i) => {
    const k = i / count,
      a = k * PI * 9 + 0.14 * rand(),
      radius = sqrt(k) * (0.94 + 0.13 * rand()),
      q = rand() * 2 * PI
    const stray = escape * (rand() < 0.07 ? 2.8 : 0.45) * rand()
    return pts.map((p, j) => {
      const t = j / steps,
        mid = sin(t * PI),
        b = a + 0.19 * sin(t * 7 + 3 * k) + 0.06 * sin(t * 13 + q)
      const size = width * (0.53 + 0.54 * mid + 0.064 * sin(8 * t + phase)) * (1 - 0.54 * t ** 6)
      const r = radius * size * (1 + 0.087 * cos(a * 3 + t * 8))
      const turn = phase + twist * t,
        x = r * cos(b) + width * stray * mid * sin(q + t * 9),
        y = aspect * r * sin(b) + width * stray * mid * cos(q + t * 7)
      return p
        .clone()
        .addScaledVector(normals[j], x * cos(turn) - y * sin(turn))
        .addScaledVector(binormals[j], x * sin(turn) + y * cos(turn))
        .toArray()
    })
  })
}
