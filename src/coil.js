// Construct a swept hair twist in an oriented local frame. Each child
// strip follows the winding path with a different cross-sectional phase.
import { Vector3 as V } from 'three'
const TAU = Math.PI * 2
export function coilGuides({
  center,
  axis = [0, 0, -1],
  up = [0, 1, 0],
  radius = 0.032,
  thickness = 0.015,
  winding = 1.64,
  twist = 1.9,
  start = 0,
  offset = 0,
  count = 90,
  steps = 38,
  seed = 15,
}) {
  if (
    ![center, axis, up].every((a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)) ||
    ![radius, thickness, winding, twist, start, offset].every(Number.isFinite) ||
    radius <= 0 ||
    thickness <= 0 ||
    winding <= 0 ||
    ![seed, count, steps].every(Number.isSafeInteger) ||
    steps < 4 ||
    count < 2 ||
    steps > 500 ||
    count * steps > 350000
  )
    throw Error('Invalid coil parameters')
  const W = new V(...axis).normalize(),
    X = new V(...up).cross(W).normalize(),
    Y = W.clone().cross(X)
  if (!X.lengthSq()) throw Error('Choose independent coil axes')
  const { sin, cos } = Math
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const point = new V()
  return Array.from({ length: count + 1 }, (_, i) => {
    const phase = offset + (TAU * i) / count,
      slip = 0.24 * (rand() - 0.5),
      loft = 0.93 + 0.12 * rand(),
      q = rand() * TAU
    return Array.from({ length: steps + 1 }, (_, k) => {
      const t = k / steps,
        a = start + TAU * t * winding + slip * 0.32,
        mid = sin(Math.PI * t)
      const v = phase + TAU * t * twist + 0.09 * sin(a * 2.1 + q) + slip
      const minor =
        thickness *
        (loft + 0.054 * sin(q + 7 * a) + 0.044 * cos(7 * v + 2 * a)) *
        (0.4 + 0.6 * Math.min(1, mid * 4))
      const r =
        radius * (0.43 + 0.57 * Math.min(1, mid * 3.5) + 0.049 * cos(3 * a) + 0.066 * sin(2 * a - 0.7)) +
        minor * cos(v)
      const z =
        thickness * (1.08 * sin(a * 2 + 0.27) + 0.34 * cos(a * 3) - 0.75) +
        minor * sin(v) +
        thickness * (0.81 * mid - 1.3 * (1 - mid) ** 4)
      return point
        .fromArray(center)
        .addScaledVector(X, 1.09 * r * cos(a))
        .addScaledVector(Y, 0.96 * r * sin(a))
        .addScaledVector(W, z)
        .toArray()
    })
  })
}
