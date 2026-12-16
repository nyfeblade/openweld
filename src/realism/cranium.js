import { Vector3 as V } from 'three'
import { cameraFrame, intersectRays, optimize, calibrate, cameraRanges, prior } from './portrait.js'

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const bell = (t) => Math.exp(-t * t)
export function fade(a, b, v) {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)
export const vec = (p) => new V(...p)
const sides = [-1, 1]
export const sideName = (s) => (s < 0 ? 'Left ' : 'Right ')
export const mobile = ['upper lid', 'lower lid', 'pupil', 'ear tip', 'ear outside', 'ear inside'].flatMap(
  (n) => sides.map((s) => sideName(s) + n),
)
export const fixed = [
  'Left outer',
  'Left inner',
  'Right inner',
  'Right outer',
  'Nose tip',
  'Left nostril',
  'Right nostril',
  'Mouth',
  'Chin',
  'Left pad',
  'Right pad',
]
export const controls = [
  'Cheek width',
  'Cheek depth',
  'Pad volume',
  'Muzzle width',
  'Muzzle depth',
  'Chin height',
  'Crown',
  'Eye spacing',
  'Eye tilt',
  'Bridge',
  'Eye size',
  'Nose width',
]
// Catmull-Hermite loft in the median plane. At each height the first
// dimension controls breadth and the last three locate the parietal,
// occipital and facial surfaces. The muzzle has its own paired lobes.
const rings = [
  [-4.6, 0, 4.32, 4.32, 4.32],
  [-4.45, 1.4, 4, 3.1, 5.33],
  [-4, 2.75, 3.15, 0.25, 5.65],
  [-3.4, 3.87, 2.05, -1.5, 5.66],
  [-2.5, 4.8, 1.05, -3.13, 5.3],
  [-1.4, 5.37, 0.28, -4.02, 5.02],
  [-0.2, 5.52, -0.13, -4.45, 4.94],
  [0.9, 5.32, -0.27, -4.6, 4.99],
  [2, 4.91, -0.44, -4.39, 4.87],
  [3.35, 4.05, -0.43, -3.85, 4.15],
  [4.25, 2.72, -0.27, -2.77, 3.01],
  [4.8, 1.4, -0.05, -1.5, 1.64],
  [4.97, 0, 0.07, 0.07, 0.07],
]
export function section(y) {
  let i = 0
  while (i < rings.length - 2 && y > rings[i + 1][0]) i++
  const a = rings[i],
    b = rings[i + 1],
    prev = rings[i - 1] || a,
    next = rings[i + 2] || b
  const h = b[0] - a[0],
    t = clamp((y - a[0]) / h)
  return a.slice(1).map((v, k) => {
    const j = k + 1
    if (!i && j === 1) return b[1] * Math.sqrt(t)
    if (i === rings.length - 2 && j === 1) return v * Math.sqrt(1 - t)
    return (
      v +
      (b[j] - v) * t * t * (3 - 2 * t) +
      h *
        t *
        (1 - t) *
        (((1 - t) * (b[j] - prev[j])) / (b[0] - prev[0]) - (t * (next[j] - v)) / (next[0] - a[0]))
    )
  })
}
export function basePoint(x, y, back = false, row = section(y)) {
  const [w, edge, rear, fore] = row,
    a = Math.abs(x),
    c = Math.sqrt(clamp(1 - (a / Math.max(0.001, w)) ** 2))
  if (back) return [x, y, edge + (rear - edge) * c]
  const socket = bell((a - 2.22) / 1.14) * bell((y - 0.08) / 0.86)
  const cheek = bell((a - 3.53) / 1.53) * bell((y + 1.23) / 1.58)
  const pad = bell((a - 1.24) / 1.28) * bell((y + 3.16) / 0.88)
  const leather = bell(x / 0.98) * bell((y + 2.24) / 1.5)
  const cleft = bell(x / 0.21) * bell((y + 3.38) / 0.54)
  const lip = bell((y + 3.86 - 0.14 * a) / 0.136) * bell(x / 2)
  const z =
    edge +
    c * (fore - edge) +
    fade(0.03, 0.69, c) *
      (0.65 * cheek -
        0.29 * socket +
        0.83 * pad +
        1.17 * leather -
        0.114 * cleft -
        0.13 * lip +
        0.28 * bell((y + 2.36) / 1.42) * bell(a / 2.54))
  return [x, y, z]
}
// Evaluate smooth, anatomically limited displacements in rest coordinates.
// The two whisker pads can be made fuller independently of nose projection.
export function sculpt([x, y, z], w) {
  const a = Math.abs(x),
    front = fade(-2, 3.5, z)
  const cheek = bell((y + 1.3) / 2.2) * fade(2.25, 4.98, a) * fade(-3, 0.2, z)
  const pad = bell((a - 1.5) / 1.31) * bell((y + 3.2) / 1.02) * front * fade(0.45, 1.1, a)
  const muzzle = bell((y + 3.05) / 1.8) * bell(a / 2.26) * front
  const socket = bell((a - 2.2) / 1.6) * bell(y / 1.27) * front
  const snout = bell((y + 2.55) / 0.64) * bell(x / 0.92) * front
  const bridge = bell((y + 0.9) / 1.45) * bell(x / 1.04) * front
  const jaw = fade(-2.45, -4.55, y)
  const sign = Math.sign(x)
  return [
    x +
      sign *
        (0.63 * cheek * w[0] +
          0.24 * pad * w[2] +
          0.48 * fade(0.36, 1.6, a) * muzzle * w[3] +
          socket * (0.39 * w[7] + 0.37 * (a - 2.2) * w[10]) +
          0.39 * a * snout * w[11]),
    y -
      0.11 * cheek * w[0] -
      0.18 * pad * w[2] -
      0.55 * jaw * w[5] +
      0.76 * fade(0.48, 4.9, y) * w[6] +
      0.44 * (a - 2.2) * socket * w[8] -
      0.25 * muzzle * w[4],
    z +
      0.77 * cheek * w[1] +
      0.52 * pad * w[2] +
      0.76 * muzzle * w[4] +
      0.51 * bridge * w[9] -
      0.27 * socket * (a - 2.2) * w[10],
  ]
}
export const neutral = () => controls.map(() => 0)
export const marks = {
  'Nose tip': basePoint(0, -3.14),
  Chin: basePoint(0, -4.48),
  Mouth: basePoint(0, -3.79),
}
for (const s of sides) {
  const l = sideName(s)
  marks[l + 'outer'] = basePoint(3.21 * s, 0.324)
  marks[l + 'inner'] = basePoint(1.18 * s, -0.37)
  marks[l + 'nostril'] = basePoint(0.515 * s, -2.77)
  marks[l + 'pad'] = basePoint(1.63 * s, -3.36)
}
const shell = []
for (let j = 0; j <= 54; j++) {
  const y = -4.6 + (9.57 * j) / 54,
    r = section(y)
  for (let i = 0; i < 84; i++) {
    const a = (i * Math.PI) / 42
    shell.push(basePoint(r[0] * Math.sin(a), y, Math.cos(a) < 0, r))
  }
}
// Contour contacts slide with the camera. Update supporting vertices between
// solves rather than treating silhouettes as corresponding skin features.
function contacts(v, c, w) {
  if (!v.edges?.length) return []
  const f = cameraFrame(v, c)
  const pp = shell.map((p) => f.pixel(vec(sculpt(p, w))))
  return v.edges.map(([u, t, dx, dy, weight = 0.48], k) => {
    const r = Math.hypot(dx, dy)
    if (!Number.isFinite(r + u + t + weight) || !r || weight <= 0) throw Error('Invalid silhouette mark')
    let best = -Infinity,
      point
    pp.forEach(([x, y], i) => {
      const d = x * dx + y * dy
      if (d > best) {
        best = d
        point = shell[i]
      }
    })
    return { name: 'Outline ' + (k + 1), target: [u, t], normal: [dx / r, dy / r], weight, point }
  })
}
function pins(v) {
  return fixed
    .filter((k) => v.pixels[k])
    .map((name) => {
      const [x, y, weight = 1] = v.pixels[name]
      if (!Number.isFinite(x + y + weight) || weight <= 0 || x < 0 || y < 0 || x >= v.width || y >= v.height)
        throw Error('Invalid pin ' + name)
      return { name, target: [x, y], weight, point: marks[name] }
    })
}
function register(v, rows, w) {
  return calibrate(
    v,
    rows.map((r) => ({ ...r, sample: () => vec(sculpt(r.point, w)) })),
    {},
  )
}
function measure(v, c, w, rows) {
  const frame = cameraFrame(v, c)
  return rows.map(({ name, target, weight, point, normal }) => {
    let [x, y] = frame.pixel(vec(sculpt(point, w)))
    if (normal) {
      const dist = (x - target[0]) * normal[0] + (y - target[1]) * normal[1]
      x = target[0] + normal[0] * dist
      y = target[1] + normal[1] * dist
    }
    const dx = x - target[0],
      dy = y - target[1]
    return { name, target, pixel: [x, y], weight, dx, dy, error: Math.hypot(dx, dy), edge: !!normal }
  })
}
function triangulate(views, cams) {
  const frames = views.map((v, i) => cameraFrame(v, cams[i]))
  return fixed.flatMap((name) => {
    const rays = views.flatMap((v, i) => {
      const obs = v.pixels[name]
      if (!obs || v.check) return []
      return [{ origin: frames[i].origin, dir: frames[i].ray(obs), weight: obs[2] ?? 1 }]
    })
    const hit = intersectRays(rays)
    return hit ? [{ name, ...hit }] : []
  })
}
export function fitCranium(views, { steps = 5, offset = neutral() } = {}) {
  const train = views.map((v, i) => i).filter((i) => !views[i].check)
  if (train.length < 2 || views.length > 8)
    throw Error('Use two to eight views including two different fit angles')
  const rows = views.map(pins)
  let w = neutral()
  const baseline = views.map((v, i) => register(v, rows[i], w))
  const cams = baseline.slice()
  const n = w.length
  const limits = [...w.map(() => [0.34, -1, 1]), ...train.flatMap((i) => cameraRanges(views[i]))]
  let cloud = triangulate(views, cams)
  if (cloud.length < 5 || Math.max(...cloud.map((x) => x.angle)) < 10)
    throw Error('Use different angles with five or more shared points')
  let cost = Infinity
  const history = []
  function objective(params, active, priorCloud) {
    const a = params.slice(0, n),
      loss = a.map((x) => 4.2 * x)
    for (const { name, point, angle } of priorCloud) {
      const delta = vec(sculpt(marks[name], a)).sub(vec(point)).clampLength(0, 1.5)
      loss.push(...delta.multiplyScalar(3 * clamp(angle / 42)).toArray())
    }
    train.forEach((i, t) => {
      const v = views[i],
        c = params.slice(n + t * 7, n + t * 7 + 7)
      loss.push(...prior(v, c))
      for (const row of measure(v, c, a, active[i])) {
        const scale = 500 / Math.max(v.width, v.height)
        const gain = scale * Math.sqrt(row.weight / Math.hypot(1, (row.error * scale) / 10))
        loss.push(row.dx * gain, row.dy * gain)
      }
    })
    return loss
  }
  const activeSet = (w, c) => views.map((v, i) => (v.check ? [] : [...rows[i], ...contacts(v, c[i], w)]))
  const score = (p, set) => objective(p, set, []).reduce((a, x) => a + x * x, 0)
  let active = activeSet(w, cams)
  let params = [...w, ...train.flatMap((i) => cams[i])]
  cost = score(params, active)
  history.push(cost)
  for (let step = 0; step < steps; step++) {
    const next = optimize(params, limits, (x) => objective(x, active, cloud), 12)
    let accepted = false
    for (const amount of [1, 0.5, 0.25, 0.125]) {
      const p = mix(params, next, amount),
        wc = p.slice(0, n),
        cc = cams.slice()
      train.forEach((i, t) => {
        cc[i] = p.slice(n + 7 * t, n + 7 * t + 7)
      })
      const set = activeSet(wc, cc),
        value = score(p, set)
      if (value >= cost - 1e-5) continue
      for (const i of train) cams[i] = cc[i]
      params = p
      cost = value
      active = set
      w = wc
      cloud = triangulate(views, cams)
      history.push(cost)
      accepted = true
      break
    }
    if (!accepted) break
  }
  w = w.map((a, k) => clamp(a + offset[k], -1.35, 1.35))
  views.forEach((v, i) => {
    if (v.check) cams[i] = register({ ...v, seed: cams[i] }, rows[i], w)
    else if (offset.some(Boolean)) {
      for (let pass = 0; pass < 3; pass++) {
        const set = [...rows[i], ...contacts(v, cams[i], w)]
        cams[i] = optimize(
          cams[i],
          cameraRanges(v),
          (c) => [
            ...prior(v, c),
            ...measure(v, c, w, set).flatMap((r) => {
              const s = 500 / Math.max(v.width, v.height)
              const k = s * Math.sqrt(r.weight / Math.hypot(1, (r.error * s) / 10))
              return [k * r.dx, k * r.dy]
            }),
          ],
          8,
        )
      }
    }
  })
  const results = views.map((v, i) => {
    const report = (c, w) => {
      const all = measure(v, c, w, [...rows[i], ...contacts(v, c, w)])
      const rms = (rs) => (rs.length ? Math.sqrt(rs.reduce((t, r) => t + r.error ** 2, 0) / rs.length) : null)
      return {
        rows: all,
        pins: rms(all.filter((r) => !r.edge)),
        contour: rms(all.filter((r) => r.edge)),
        focus: rms(all.filter((r) => /nostril|tip|pad|Chin|Mouth/.test(r.name))),
      }
    }
    return {
      name: v.name,
      check: !!v.check,
      baseline: baseline[i],
      camera: cams[i],
      before: report(baseline[i], neutral()),
      after: report(cams[i], w),
    }
  })
  return { w, history, views: results, cloud: triangulate(views, cams) }
}
