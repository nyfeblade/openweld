// Relax displacements on a chart of the skin. A band pulls its insertion
// toward its origin. 'pin' resists sliding over bone. Closed boundaries.
// All lengths, including thickness and excursion, use the chart's units.
const sq = (x) => Math.exp(-x * x)
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
export function tissueField({
  bounds,
  step = 4,
  bands,
  thickness = 30,
  pin = () => 0,
  shear = 3.4,
  iterations = 30,
}) {
  if (
    !Array.isArray(bounds) ||
    bounds.length !== 4 ||
    !bounds.every(Number.isFinite) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    !Number.isFinite(thickness) ||
    thickness < 0 ||
    !Number.isFinite(shear) ||
    shear < 0 ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 200
  )
    throw Error('Invalid tissue grid')
  const [x0, y0, x1, y1] = bounds,
    w = Math.ceil((x1 - x0) / step) + 1,
    h = Math.ceil((y1 - y0) / step) + 1
  if (w < 3 || h < 3 || w * h > 2000000 || !bands?.length) throw Error('Check tissue extents and pull bands')
  const pulls = bands.map(({ origin, insertion, width, distance, falloff = 1 }) => {
    if (
      ![origin, insertion].every((p) => p?.length === 2 && p.every(Number.isFinite)) ||
      ![width, distance, falloff].every(Number.isFinite) ||
      width <= 0 ||
      falloff <= 0
    )
      throw Error('Invalid muscle band')
    let [x, y] = insertion,
      dx = origin[0] - x,
      dy = origin[1] - y,
      length = Math.hypot(dx, dy)
    if (length < step * 0.5) throw Error('Muscle requires a distinct origin and insertion')
    return { x, y, i: dx / length, j: dy / length, length, width, distance, falloff }
  })
  const plane = () => new Float64Array(w * h)
  let u = plane(),
    v = plane(),
    un = plane(),
    vn = plane()
  const rx = plane(),
    ry = plane(),
    support = plane(),
    bulge = plane()
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      let x = x0 + step * i,
        y = y0 + step * j,
        k = j * w + i
      for (let p of pulls) {
        let a = x - p.x,
          b = y - p.y,
          t = a * p.i + b * p.j
        const axial = t < 0 ? sq(t / (p.width * 0.94)) : sq(t / (p.length * p.falloff))
        const pull = p.distance * axial * sq((a * p.j - b * p.i) / (p.width * (1 + 0.13 * clamp(t / p.length))))
        rx[k] += p.i * pull
        ry[k] += p.j * pull
      }
      support[k] = 1 / (1 + 4 * shear + 45 * clamp(pin(x, y)))
      u[k] = rx[k]
      v[k] = ry[k]
    }
  for (let n = 0; n < iterations; n++) {
    for (let j = 1; j < h - 1; j++)
      for (let k = j * w + 1; k < (j + 1) * w - 1; k++) {
        un[k] = (rx[k] + shear * (u[k - 1] + u[k + 1] + u[k - w] + u[k + w])) * support[k]
        vn[k] = (ry[k] + shear * (v[k - 1] + v[k + 1] + v[k - w] + v[k + w])) * support[k]
      }
    ;[un, u] = [u, un]
    ;[vn, v] = [v, vn]
  }
  // Estimate local area strain. Compression thickens the pad, extension
  // thins it. Limit large compression before sampling the normal response.
  for (let j = 1; j < h - 1; j++)
    for (let k = j * w + 1; k < (j + 1) * w - 1; k++) {
      const ux = (u[k + 1] - u[k - 1]) / (2 * step),
        uy = (u[k + w] - u[k - w]) / (2 * step)
      const vx = (v[k + 1] - v[k - 1]) / (2 * step),
        vy = (v[k + w] - v[k - w]) / (2 * step)
      const area = (1 + ux) * (1 + vy) - uy * vx
      bulge[k] = thickness * clamp(1 / Math.max(0.58, area) - 1, -0.38, 0.6)
    }
  return (x, y) => {
    const a = (x - x0) / step,
      b = (y - y0) / step
    if (x <= x0 || y <= y0 || x >= x1 || y >= y1) return [0, 0, 0]
    const i = Math.floor(a),
      j = Math.floor(b),
      k = j * w + i,
      s = a - i,
      t = b - j
    const read = (arr) =>
      (1 - t) * (arr[k] * (1 - s) + arr[k + 1] * s) + t * (arr[k + w] * (1 - s) + arr[k + w + 1] * s)
    return [read(u), read(v), read(bulge)]
  }
}
// Solve first-order activation and release at the clip's actual frame rate.
// A fractional onset delay samples a linearly interpolated input signal.
export function recruitment(signal, fps, { rise = 62, fall = 128, delay = 0, gain = 1, bias = 0 } = {}) {
  if (
    ![rise, fall, delay, gain, bias, fps].every(Number.isFinite) ||
    Math.min(rise, fall, delay) < 0 ||
    fps <= 0 ||
    !signal.length ||
    !signal.every(Number.isFinite)
  )
    throw Error('Invalid recruitment envelope')
  let level = clamp(signal[0] * gain + bias)
  return signal.map((_, i) => {
    const t = Math.max(0, i - delay * fps * 0.001),
      j = Math.floor(t),
      a = t - j
    const input = clamp((signal[j] + a * ((signal[j + 1] ?? signal[j]) - signal[j])) * gain + bias)
    const tau = input > level ? rise : fall
    level += (input - level) * (tau === 0 ? 1 : -Math.expm1(-1000 / (fps * tau)))
    return level
  })
}
export function recruit(doc, clip, op, { bindings, sample, key }) {
  const { from = 0, to = clip?.end, links } = op
  if (
    !clip ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to > clip.end ||
    to < from ||
    !Array.isArray(links) ||
    !links.length
  )
    throw Error('Select muscle links and a valid frame range')
  const targets = new Set(),
    outputs = []
  const byName = new Map(doc.nodes.map((n) => [n.id, n]))
  for (const link of links) {
    const { source, target, mix = 1 } = link
    if (
      !bindings.has(target) ||
      !bindings.has(source) ||
      targets.has(target) ||
      target === source ||
      !Number.isFinite(mix) ||
      mix < 0 ||
      mix > 1
    )
      throw Error('Invalid or duplicate muscle link')
    const [id, i] = bindings.get(source)[0],
      node = byName.get(id)
    targets.add(target)
    const signal = Array.from({ length: to + 1 }, (_, f) => sample(node, clip, f).w[i])
    outputs.push({ target, mix, values: recruitment(signal, clip.fps, link) })
  }
  const edits = new Map()
  for (const { target, mix, values } of outputs)
    for (const [id, i] of bindings.get(target)) {
      if (!edits.has(id))
        edits.set(
          id,
          Array.from({ length: to - from + 1 }, (_, f) => sample(byName.get(id), clip, f + from).w.slice()),
        )
      edits.get(id).forEach((w, j) => {
        w[i] += mix * (values[j + from] - w[i])
      })
    }
  for (const [id, rows] of edits) rows.forEach((w, i) => key(clip, id, { f: from + i, w }))
}
