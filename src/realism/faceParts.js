import { sideName, sculpt, section, basePoint, clamp, fade, vec, mix, bell, marks } from './cranium.js'
import { cameraFrame } from './portrait.js'
import { linear, samples } from './coatCapture.js'

const tau = 2 * Math.PI
const { sin, cos, sqrt, abs } = Math
export function grid(w, h, sample, reverse = false) {
  const vertices = [],
    indices = [],
    colors = [],
    comb = []
  for (let j = 0; j <= h; j++)
    for (let i = 0; i <= w; i++) {
      const [p, c, f] = sample(i / w, j / h)
      if (c) colors.push(linear(c))
      if (f) comb.push(f)
      const k = vertices.push(p) - 1
      if (i && j) {
        const a = k - w - 2,
          b = k - w - 1,
          d = k - 1
        if (reverse) indices.push(a, d, b, d, k, b)
        else indices.push(a, b, d, d, b, k)
      }
    }
  return { vertices, indices, ...(colors.length ? { colors } : {}), ...(comb.length ? { comb } : {}) }
}
export function skull(w, res) {
  // Concentrate samples at the orbital, nasal and mandibular arcs.
  const g = grid(res * 2, res, (u, v) => {
    const t = 2 * u - 1,
      a = Math.PI * (0.56 * t + 0.44 * t ** 3)
    const y = -4.5999 + 9.5698 * (0.5 - 0.5 * cos(v * Math.PI))
    const r = section(y),
      x = r[0] * sin(a)
    return [sculpt(basePoint(x, y, cos(a) < 0, r), w)]
  })
  // Stitch the longitude and close the poles.
  const stride = res * 2 + 1
  for (let i = 0; i < g.indices.length; i++)
    if (g.indices[i] % stride === stride - 1) g.indices[i] -= stride - 1
  const end = res * stride
  for (let j = 1; j < stride - 2; j++) g.indices.push(0, j, j + 1, end, end + j + 1, end + j)
  return g
}
const skin = (x, y, w) => sculpt(basePoint(x, y), w)
function tube(path, radius, color, count = 24, width = 6) {
  const p = Array.from({ length: count + 1 }, (_, i) => vec(path(i / count)))
  let base = vec([0, 1, 0])
  const frames = p.map((_, i) => {
    const dir = p[Math.min(i + 1, count)]
      .clone()
      .sub(p[Math.max(i - 1, 0)])
      .normalize()
    if (abs(dir.dot(base)) > 0.99) base = vec([1, 0, 0])
    base = base.clone().projectOnPlane(dir).normalize()
    return [base, dir.cross(base)]
  })
  return grid(width, count, (u, v) => {
    const j = Math.round(v * count),
      [a, b] = frames[j],
      r = radius(v)
    return [
      p[j]
        .clone()
        .addScaledVector(a, r * cos(tau * u))
        .addScaledVector(b, r * sin(tau * u))
        .toArray(),
      color(v),
    ]
  })
}
export function join(gs) {
  const o = { vertices: [], indices: [], colors: [] }
  for (const g of gs) {
    const start = o.vertices.length
    for (const i of g.indices) o.indices.push(i + start)
    for (const p of g.vertices) o.vertices.push(p)
    for (const p of g.colors) o.colors.push(p)
  }
  return o
}
// Damped inverse mapping of a click onto the curved facial patch. The
// aperture is authored in head space so it can be inspected from any angle.
function inverse(frame, fn, target, initial, radius) {
  if (!target) return initial
  const uv = initial.slice(),
    project = (x, y) => frame.pixel(vec(fn(x, y)))
  for (let i = 0; i < 9; i++) {
    const [x, y] = uv,
      [a, b] = project(x, y)
    const [c, d] = project(x + 0.001, y),
      [e, f] = project(x, y + 0.001)
    const A = (c - a) * 1e3,
      B = (e - a) * 1e3,
      C = (d - b) * 1e3,
      D = (f - b) * 1e3
    const det = A * D - B * C
    if (abs(det) < 3) break
    const j = target[0] - a,
      k = target[1] - b
    uv[0] = initial[0] + clamp(x - initial[0] + clamp((D * j - B * k) / det, -0.22, 0.22), -radius, radius)
    uv[1] = initial[1] + clamp(y - initial[1] + clamp((A * k - C * j) / det, -0.22, 0.22), -radius, radius)
  }
  return uv
}
export function eye(s, v, c, w, options = {}) {
  const f = cameraFrame(v, c),
    l = sideName(s)
  const pin = (name) => v.pixels[l + name]
  const support = (x, y) => {
    const p = skin(x, y, w)
    p[2] += 0.021
    return p
  }
  const inner = inverse(f, support, pin('inner'), marks[l + 'inner'].slice(0, 2), 0.32)
  const outer = inverse(f, support, pin('outer'), marks[l + 'outer'].slice(0, 2), 0.32)
  const mid = mix(inner, outer, 0.5)
  function lid(key, sign) {
    const uv = inverse(f, support, pin(key), [mid[0], mid[1] + sign * 0.56], 0.59)
    const t = clamp((uv[0] - inner[0]) / (outer[0] - inner[0]), 0.18, 0.82)
    const height = (sign * (uv[1] - mix(inner, outer, t)[1])) / Math.pow(4 * t * (1 - t), 0.71)
    return clamp(height, 0.13, 1.03)
  }
  const H = lid('upper lid', 1),
    L = lid('lower lid', -1)
  function xy(u, t) {
    const [x, y] = mix(inner, outer, u)
    const arc = Math.pow(Math.max(0, 4 * u * (1 - u)), 0.71)
    return [x, y + arc * (H * t * (1.14 - 0.28 * u) - L * (1 - t) * (0.92 + 0.16 * u))]
  }
  // Sample the upper and lower margins on the face, independently of
  // the iris. Extra knots let the artist trace a non-symmetric lid.
  const outline = v.aperture?.[s < 0 ? 0 : 1]
  const margin = (key, t) => {
    if (!outline?.[key]) return null
    const pts = [pin('inner'), ...outline[key], pin('outer')]
    if (!pts.every((p) => Array.isArray(p) && p.slice(0, 2).every(Number.isFinite))) return null
    const q = t * (pts.length - 1),
      i = Math.min(pts.length - 2, Math.floor(q)),
      d = q - i
    const A = pts[i - 1] || pts[i],
      B = pts[i],
      C = pts[i + 1],
      D = pts[i + 2] || C
    return [0, 1].map(
      (j) =>
        B[j] +
        (C[j] - B[j]) * d * d * (3 - 2 * d) +
        0.5 * d * (1 - d) * ((C[j] - A[j]) * (1 - d) - (D[j] - B[j]) * d),
    )
  }
  const curve = (key, u, upper) => {
    const target = margin(key, u),
      guess = xy(u, upper)
    return target ? inverse(f, support, target, guess, 0.65) : guess
  }
  const memo = new Map()
  const surface = (u, t, h = 0) => {
    if (!memo.has(u)) memo.set(u, [curve('lower', u, 0), curve('upper', u, 1)])
    const [lower, upper] = memo.get(u)
    const [x, y] = mix(lower, upper, t),
      p = support(x, y)
    const dome = 16 * u * (1 - u) * t * (1 - t)
    p[2] += h + (0.044 + 0.094 * (H + L)) * dome
    if (options.mirror) {
      const mirror = options.mirror(u, t, h)
      const q = mix(p, [-mirror[0], mirror[1], mirror[2]], 0.54)
      // Resolve small depth residuals where the two sockets converge.
      q[2] = Math.max(q[2], p[2] - 0.16)
      return q
    }
    return p
  }
  const look = pin('pupil') || f.pixel(vec(surface(0.5, 0.58)))
  const pp = f.f / (c[6] - 4.5)
  const far = clamp((-s * c[0]) / 35)
  const relaxed = fade(1.38, 0.81, H + L)
  const radius = (options.pupil || 0.548) * (1.0 - 0.31 * relaxed + 0.15 * far)
  const middle = f.pixel(vec(surface(0.5, 0.53)))
  const pupilCentre = mix(look, middle, far * 0.26)
  const irisAxis = vec([1, 0, 0]).applyQuaternion(f.q)
  const gaze = vec(surface(0.5, 0.55)).addScaledVector(irisAxis, (pupilCentre[0] - middle[0]) / pp)
  gaze.y -= (pupilCentre[1] - middle[1]) / pp
  const iris = grid(
    96,
    58,
    (u, t) => {
      const [a, b] = f.pixel(vec(surface(u, t)))
      const pt = surface(u, t)
      const x =
          ((a - pupilCentre[0]) / (pp * (1 - 0.35 * far))) * (1 - 0.55 * far) + 0.55 * far * (pt[0] - gaze.x),
        y = (pupilCentre[1] - b) / pp,
        r = Math.hypot(x, y),
        angle = Math.atan2(y, x)
      const fibre =
        sin(91 * angle + 5 * r + sin(9 * angle)) + sin(121 * angle + 4 * r) + sin(27 * angle + 8 * r)
      const shade =
        (0.73 + 0.42 * fade(0.2, -0.62, y)) * (0.58 + 0.42 * fade(1, 0.42, t)) * (1 + 0.056 * fibre)
      const ring = mix([93, 88, 70], [147, 141, 110], fade(0.53, 0.83, r)).map(
        (c) => c * shade * (0.775 - 0.24 * relaxed - 0.18 * far),
      )
      const pupil = Math.hypot(x / radius, y / (radius * 1.12))
      const pigment = mix([36, 28, 27], ring, fade(0.88, 1.16, pupil + 0.012 * fibre))
      const margin = Math.min(1 - t, t, u * 1.9, 1.9 * (1 - u))
      const col = mix([48, 32, 27], pigment, fade(0.003, 0.16, margin) * fade(1.1, 0.77, r))
      return [surface(u, t), col]
    },
    s < 0,
  )
  const cornea = grid(
    60,
    32,
    (u, t) => [surface(u, t, 0.012 + 0.047 * 16 * u * (1 - u) * t * (1 - t))],
    s < 0,
  )
  const edge = join(
    [0, 1].map((j) =>
      tube(
        (t) => surface(t, j, 0.006),
        (t) => (0.018 + 0.061 * sin(Math.PI * t)) * (j ? 1 : 1.08),
        (t) => (j ? [48, 31, 26] : [52, 36, 32]),
        64,
      ),
    ),
  )
  // A soft transition over the lower orbital rim and into the inner corner.
  const fold = grid(
    60,
    10,
    (u, t) => {
      const p = surface(u, 0),
        a = surface(Math.min(1, u + 0.012), 0),
        b = surface(Math.max(0, u - 0.012), 0)
      const span = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1
      const radius = 0.048 + t * (0.038 + 0.117 * (1 - u) + 0.059 * sin(u * Math.PI))
      p[0] += (s * radius * (a[1] - b[1])) / span
      p[1] -= (s * radius * (a[0] - b[0])) / span
      p[2] += 0.026 + 0.041 * sin(t * Math.PI) - 0.127 * t * t
      const tint = mix([50, 31, 30], [124, 91, 73], fade(0.1, 1, t))
      return [p, tint]
    },
    s > 0,
  )
  return { iris, cornea, edge: join([edge, fold]), surface, opening: H + L }
}

// Build a pinna as a curled cup. The outer rim, tragus and back are joined
// around the edge, with the base penetrating the temporal fur.
export function pinna(s, v, c, w, image, level) {
  const f = cameraFrame(v, c),
    l = sideName(s)
  function anchor(key, fallback) {
    const p = v.pixels[l + key]
    if (!p) return fallback
    const ray = f.ray(p)
    const t = clamp((fallback[2] - f.origin.z) / ray.z, 0, 2 * c[6])
    const q = f.origin.clone().addScaledVector(ray, t).toArray()
    return fallback.map((a, i) => a + clamp(q[i] - a, -3.3, 3.3))
  }
  const tip = anchor('ear tip', [4.47 * s, 6.93, -0.51])
  const inside = anchor('ear inside', [1.78 * s, 3.03, 2.91])
  const outside = anchor('ear outside', [5.04 * s, 1.55, 0.79])
  const outerWidth = Math.min(1.12, abs(inside[0] - outside[0]) / 3.1)
  const build = (back) =>
    grid(
      84,
      82,
      (u, h) => {
        const t = 2 * u - 1,
          r = abs(t)
        const q = (h - 0.28) / 0.72
        const base = mix(inside, outside, u)
        const mid = mix(inside, outside, 0.5)
        const width = Math.max(0.008, Math.pow(Math.max(0, 1 - q), 0.49) * (1 + 0.295 * q))
        const p = mix(mid, tip, q)
        for (let k = 0; k < 3; k++) p[k] += (base[k] - mid[k]) * width
        const curl = (0.38 * bell((r - 0.86) / 0.173) + 0.23 * r - 0.27 * bell(t / 0.74)) * (1 - 0.76 * h)
        const fold = bell((h - 0.37 - 0.055 * sin(t * 4)) / 0.041) * bell((t - 0.16) / 0.56)
        p[2] += outerWidth * width * (back ? -0.66 + 0.43 * r * r : curl + 0.27 * fold)
        p[0] += s * width * (0.12 - 0.35 * fade(0.25, 0, h))
        const root = fade(0.52, 0.12, h)
        p[0] *= 1 - 0.175 * root
        p[2] -= 1.23 * root
        const tint = mix([74, 45, 38], [137, 102, 90], fade(0.31, 0.93, h))
        const light = fade(0.63, 0.94, r) + 0.64 * fold
        let color = back
          ? mix([109, 75, 56], [73, 45, 35], h)
          : mix(tint, [168, 130, 99], clamp(0.03 + light * 0.55))
        const [x, y] = f.pixel(vec(p))
        if (image && !back && x > 1 && x < v.width - 3 && y > 1 && y < v.height - 3) {
          const rgb = samples(image, x, y)
          if (rgb[0] > 52 && rgb[0] < 228 && rgb[0] > rgb[1] + 6 && rgb[1] > rgb[2] - 6)
            color = mix(
              color,
              rgb.map((a) => a * clamp(88 / level, 0.74, 1.16)),
              0.83,
            )
        }
        const hair = (back ? 0.78 : 0.52 + light * 0.94) * (1 - 0.41 * h)
        return [p, color, [-s * t * hair, 0.73 * hair, 0.24 * hair]]
      },
      back ? s > 0 : s < 0,
    )
  const a = build(false),
    b = build(true),
    k = a.vertices.length
  const indices = a.indices.concat(b.indices.map((i) => i + k))
  const bridge = (i, j) => indices.push(i, j, i + k, j, j + k, i + k)
  for (let j = 0; j < 82; j++) {
    bridge(j * 85, (j + 1) * 85)
    bridge((j + 1) * 85 + 84, j * 85 + 84)
  }
  for (let i = 0; i < 84; i++) bridge(82 * 85 + i, 82 * 85 + i + 1)
  return {
    vertices: a.vertices.concat(b.vertices),
    colors: a.colors.concat(b.colors),
    comb: a.comb.concat(b.comb),
    indices,
  }
}
export function nose(w) {
  const place = (u, v) => {
    const x = 0.628 * u * Math.pow(Math.max(0.001, 1 - (1 - v) ** 1.37), 0.5)
    const y = -3.14 + 0.64 * v - 0.125 * u * u * v
    const p = skin(x, y, w)
    p[2] += -0.01 + 0.046 * (1 - u * u) * sin(Math.PI * v) + 0.044 * bell((abs(u) - 0.71) / 0.21)
    return p
  }
  const leather = grid(88, 48, (t, v) => {
    const u = 2 * t - 1,
      r = abs(u)
    const groove = bell(u / 0.066)
    const pore = sin(121 * u + cos(236 * v)) * cos(v * 228 + u * 38)
    const light = clamp(0.42 + 0.31 * v - 0.21 * groove - 0.26 * r * r + 0.085 * pore)
    return [place(u, v), mix([89, 54, 43], [135, 90, 72], light)]
  })
  const slits = [-1, 1].map((s) =>
    tube(
      (t) => {
        const p = place(s * (0.43 + 0.5 * t), 0.36 + 0.21 * t + 0.091 * sin(Math.PI * t))
        p[2] += 0.006
        return p
      },
      (t) => 0.004 + 0.029 * Math.pow(sin(Math.PI * t), 1.34),
      () => [59, 34, 26],
      30,
    ),
  )
  const lips = [-1, 1].map((s) =>
    tube(
      (t) => {
        const a = t * 1.34
        const p = skin(s * a, -3.75 + 0.146 * a - 0.176 * sin(Math.PI * t), w)
        p[2] -= 0.013 * t
        return p
      },
      (t) => 0.014 - 0.012 * t,
      () => [63, 38, 31],
      56,
    ),
  )
  lips.push(
    tube(
      (t) => {
        const p = skin(0, -3.03 - 0.72 * t, w)
        p[2] += 0.006
        return p
      },
      (t) => 0.01 - 0.005 * t,
      () => [81, 50, 40],
    ),
  )
  return join([leather, ...slits, ...lips])
}
export function whiskers(w) {
  const tubes = []
  for (const s of [-1, 1])
    for (let i = 0; i < 18; i++) {
      const b = i >= 14
      const a = b ? 2.4 + 0.19 * (i - 14) : 1.08 + 0.27 * (i % 5) + 0.078 * sin(9 * i + s)
      const y = b ? 1.12 + 0.11 * (i - 14) : -2.83 - 0.27 * Math.floor(i / 5) - 0.11 * cos(i * 4)
      const p = skin(s * a, y, w)
      const length = b ? 2.8 + 0.54 * sin(3 * i) : 4.76 + 1.26 * sin(i * 71 + s) + 0.72 * cos(s * i * 2)
      const z = 0.12 + 1.4 * sin(i * 53 + s)
      tubes.push(
        tube(
          (t) => [
            p[0] + s * length * (b ? (0.42 + 0.18 * sin(i * 4)) * t : t),
            p[1] +
              (b
                ? length * t
                : (2.44 - 0.33 * i + 0.64 * cos(s * i)) * t - (1.2 + 0.64 * sin(s * 7 * i)) * t * t),
            p[2] + (b ? 0.77 * t : 2.62 * t * (1 - t) + z * t) - 0.032,
          ],
          (t) => (0.014 + 0.006 * sin(52 * i)) * (1 - 0.96 * t) * (b ? 0.65 : 1),
          (t) => mix([135, 110, 88], [222, 212, 195], fade(0, 0.56, t)),
          28,
          4,
        ),
      )
    }
  return join(tubes)
}
