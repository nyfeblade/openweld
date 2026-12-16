// One closed contour in local XY, with millimetres shared by the preview,
// analytic extrusion and DXF. Positive Z is the depth of the extrusion.
export const demo = {
  shape: 'rectangle',
  width: 96,
  height: 56,
  radius: 6,
  depth: 6,
  holes: [
    [-36, -17, 6],
    [36, -17, 6],
    [36, 17, 6],
    [-36, 17, 6],
    [0, 0, 24],
  ],
}
export function check(ok, msg) {
  if (!ok) throw Error(msg)
}
const scalar = (x) => Number.isFinite(x) && Math.abs(x) <= 100000
const length = (x) => scalar(x) && x >= 0.01
const cross = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x)
function distance([x, y], [u, v], [a, b]) {
  const dx = a - u,
    dy = b - v,
    t = Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - u - t * dx, y - v - t * dy)
}
export function edges(pts) {
  return pts.map((p, i) => [p, pts[(i + 1) % pts.length]])
}
function inside(profile, [x, y]) {
  if (profile.shape === 'circle') return profile.diameter / 2 - Math.hypot(x, y)
  if (profile.shape === 'rectangle') {
    const r = profile.radius,
      dx = Math.abs(x) - profile.width / 2 + r,
      dy = Math.abs(y) - profile.height / 2 + r
    return r - Math.hypot(Math.max(0, dx), Math.max(0, dy)) - Math.min(Math.max(dx, dy), 0)
  }
  let odd = false,
    min = Infinity
  for (const [a, b] of edges(profile.points)) {
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd
    min = Math.min(min, distance([x, y], a, b))
  }
  return odd ? min : -min
}
export function profile(raw) {
  check(raw && typeof raw === 'object', 'Supply a profile with shape and depth in mm')
  const { shape, depth, holes = [] } = raw
  const p = { shape, depth, holes }
  check(length(depth), 'Extrusion depth must be 0.01–100000 mm')
  if (shape === 'rectangle') {
    const { width, height, radius = 0 } = raw
    check(length(width) && length(height), 'Set positive width and height in mm')
    check(
      scalar(radius) && radius >= 0 && radius < Math.min(width, height) / 2,
      'Corner radius must be less than half the shorter edge',
    )
    Object.assign(p, { width, height, radius })
  } else if (shape === 'circle') {
    check(length(raw.diameter), 'Set a positive diameter in mm')
    p.diameter = raw.diameter
  } else {
    check(shape === 'polygon', 'Choose rectangle, circle or polygon')
    const pts = raw.points
    check(
      Array.isArray(pts) &&
        pts.length >= 3 &&
        pts.length <= 256 &&
        pts.every((v) => Array.isArray(v) && v.length === 2 && v.every(scalar)),
      'Use 3–256 XY points without a repeated closing point',
    )
    const e = edges(pts)
    for (const [i, [a, b]] of e.entries()) {
      check(Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.001, 'Remove duplicate profile points')
      check(Math.abs(cross(a, b, pts[(i + 2) % pts.length])) > 1e-8, 'Remove collinear profile points')
      for (let j = i + 2; j < e.length; j++) {
        if (i === 0 && j === e.length - 1) continue
        const [c, d] = e[j]
        check(
          !(
            (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
            Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b)) < 1e-6
          ),
          'Profile edges intersect',
        )
      }
    }
    p.points = pts
  }
  check(Array.isArray(holes) && holes.length <= 64, 'Use up to 64 through holes')
  for (const [i, h] of holes.entries()) {
    check(
      Array.isArray(h) && h.length === 3 && h.every(scalar) && length(h[2]),
      'Enter each hole as X, Y, diameter in mm',
    )
    check(inside(p, h) > h[2] / 2 + 0.0001, 'Hole ' + (i + 1) + ' crosses the edge')
    for (const [a, b, d] of holes.slice(0, i))
      check(Math.hypot(h[0] - a, h[1] - b) > (d + h[2]) / 2 + 0.0001, 'Through holes must be separate')
  }
  return p
}
export function limits(p) {
  if (p.shape === 'polygon') {
    const x = p.points.map((a) => a[0]),
      y = p.points.map((a) => a[1])
    return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]
  }
  const a = (p.width ?? p.diameter) / 2,
    b = (p.height ?? p.diameter) / 2
  return [-a, -b, a, b]
}
