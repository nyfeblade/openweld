// A soft-tissue block in the local tangent frame, in millimetres.
// Fibres shorten towards an attachment inside or outside the patch. The
// innermost layer adheres to the skull. Inertia, distance and signed-volume
// constraints transmit force to the free skin. No dependencies on the view.
import { Vector3 as Vec } from 'three'
import { recruitment } from './tissue.js'
const ok = (test, msg) => {
  if (!test) throw Error(msg)
}
const clamp = (t) => Math.max(0, Math.min(1, t))
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const xyz = (a) => a?.length === 3 && a.every(Number.isFinite)
export function contract({
  relief = null,
  size = [43, 58, 12],
  grid = [8, 10, 3],
  bands,
  signals,
  fps = 24,
  substeps = 3,
  iterations = 3,
  strength = 1,
  stiffness = 1,
  damping = 28,
}) {
  ok(
    xyz(size) &&
      size.every((x) => x >= 2 && x < 500) &&
      xyz(grid) &&
      grid.every((x) => Number.isInteger(x) && x >= 3 && x <= 48) &&
      grid[0] * grid[1] * grid[2] <= 13824,
    'Invalid tissue dimensions',
  )
  ok(
    [fps, strength, damping, stiffness].every(Number.isFinite) &&
      fps >= 1 &&
      fps <= 240 &&
      strength >= 0 &&
      strength <= 2 &&
      damping >= 0 &&
      damping <= 300 &&
      stiffness >= 0.15 &&
      stiffness <= 5,
    'Invalid muscle response',
  )
  ok(
    [substeps, iterations].every((x) => Number.isInteger(x) && x >= 1 && x <= 12) &&
      bands?.length &&
      signals?.length,
    'Missing drives or invalid integration steps',
  )
  const [nx, ny, nz] = grid,
    n = nx * ny * nz,
    N = nx * ny,
    dt = 1 / (fps * substeps)
  if (relief)
    ok(
      relief.length === N && relief.every(Number.isFinite),
      'Expected a finite relief value for each binding grid point',
    )
  const nodes = [],
    edges = [],
    cells = [],
    drivers = [],
    samples = []
  const [W, H, D] = size,
    id = (x, y, z) => x + nx * y + N * z
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const rest = new Vec(
          (W * x) / (nx - 1),
          (H * y) / (ny - 1),
          D * (z / (nz - 1) - 1) + (relief?.[id(x, y, 0)] || 0),
        )
        const weight = z && x && y && x < nx - 1 && y < ny - 1 ? 1 : 0
        nodes.push({
          rest,
          w: weight,
          p: rest.clone(),
          prev: rest.clone(),
          target: rest.clone(),
          vel: new Vec(),
          lambda: new Vec(),
        })
      }
  const U = new Vec(),
    V = new Vec(),
    Q = new Vec(),
    A = new Vec(),
    B = new Vec(),
    C = new Vec(),
    E = new Vec()
  function derivatives(a, b, c, d) {
    U.subVectors(b.p, a.p)
    V.subVectors(c.p, a.p)
    Q.subVectors(d.p, a.p)
    B.crossVectors(V, Q)
    C.crossVectors(Q, U)
    E.crossVectors(U, V)
    A.copy(B).add(C).add(E).negate()
    return U.dot(B)
  }
  function edge(i, j) {
    const a = nodes[i],
      b = nodes[j]
    if (a.w + b.w > 0) edges.push({ a, b, len: a.p.distanceTo(b.p), lambda: 0 })
  }
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const k = id(x, y, z)
        if (x) edge(k, k - 1)
        if (y) edge(k, k - nx)
        if (z) edge(k, k - N)
        if (x && y) {
          edge(k, k - 1 - nx)
          edge(k - 1, k - nx)
        }
        if (z && x) {
          edge(k, k - 1 - N)
          edge(k - 1, k - N)
        }
        if (z && y) {
          edge(k, k - nx - N)
          edge(k - nx, k - N)
        }
        if (!x || !y || !z) continue
        // Six tetrahedra around a shared body diagonal.
        const ring = [1, 1 + nx, nx, nx + N, N, N + 1],
          lo = k - 1 - nx - N
        for (let j = 0; j < 6; j++) {
          const a = nodes[lo],
            b = nodes[lo + ring[j]],
            c = nodes[lo + ring[(j + 1) % 6]],
            d = nodes[k]
          const rest = derivatives(a, b, c, d)
          cells.push({ a, b, c, d, rest, scale: Math.abs(rest) ** (4 / 3), lambda: 0 })
        }
      }
  for (const band of bands) {
    const { source, origin, insertion, width, stroke } = band
    ok(
      xyz(origin) &&
        xyz(insertion) &&
        width > 0 &&
        Number.isFinite(width) &&
        Number.isFinite(stroke) &&
        Math.abs(stroke) < 25,
      'Invalid muscle attachment',
    )
    const attach = (point) => {
      const [x, y, z] = point
      const i = Math.min(nx - 1, Math.max(0, Math.round(((nx - 1) * x) / W)))
      const j = Math.min(ny - 1, Math.max(0, Math.round(((ny - 1) * y) / H)))
      return new Vec(x, y, z + (relief?.[id(i, j, 0)] || 0))
    }
    const anchor = attach(insertion)
    const dir = attach(origin).sub(anchor),
      length = dir.length()
    ok(length > 0.01, 'Muscle attachment has zero length')
    dir.normalize()
    const weights = recruitment(
      signals.map((row) => row[source]),
      fps,
      band,
    )
    const pulls = []
    for (const particle of nodes)
      if (particle.w) {
        U.copy(particle.rest).sub(anchor)
        const axial = U.dot(dir),
          cross = U.lengthSq() - axial * axial
        const t = Math.exp(-cross / (width * width) - (axial / (axial > 0 ? 0.68 * length : width)) ** 2)
        if (t > 0.002) pulls.push({ particle, force: dir.clone().multiplyScalar(t * stroke * strength) })
      }
    drivers.push({ pulls, weights })
  }
  const tether = 0.000086 / (dt * dt),
    stretch = 0.00047 / (dt * dt * stiffness),
    bulk = 0.00000045 / (dt * dt * stiffness)
  const drag = Math.exp(-dt * damping)
  let peak = 0,
    lowest = 1,
    highest = 1
  function step(f, u) {
    for (const node of nodes)
      if (node.w) {
        node.prev.copy(node.p)
        node.p.addScaledVector(node.vel, drag * dt)
        node.target.copy(node.rest)
        node.lambda.setScalar(0)
      }
    for (const { weights, pulls } of drivers) {
      const w = (1 - u) * weights[Math.max(0, f - 1)] + u * weights[f]
      for (const { particle, force } of pulls) particle.target.addScaledVector(force, w)
    }
    for (const link of edges) link.lambda = 0
    for (const t of cells) t.lambda = 0
    for (let j = 0; j < iterations; j++) {
      for (const { p, w, target, lambda } of nodes)
        if (w) {
          U.subVectors(target, p)
            .addScaledVector(lambda, -tether)
            .multiplyScalar(1 / (1 + tether))
          lambda.add(U)
          p.add(U)
        }
      const reverse = j % 2
      for (let i = 0; i < edges.length; i++) {
        const e = edges[reverse ? edges.length - 1 - i : i],
          { a, b, len } = e
        const dist = U.subVectors(b.p, a.p).length()
        if (dist < 1e-10) continue
        const dl = (len - dist - stretch * e.lambda) / (a.w + b.w + stretch)
        e.lambda += dl
        a.p.addScaledVector(U, (-dl * a.w) / dist)
        b.p.addScaledVector(U, (dl * b.w) / dist)
      }
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[reverse ? cells.length - 1 - i : i],
          { a, b, c, d, rest, scale } = cell
        const volume = derivatives(a, b, c, d)
        const alpha = bulk * scale
        const den = a.w * A.lengthSq() + b.w * B.lengthSq() + c.w * C.lengthSq() + d.w * E.lengthSq() + alpha
        const dl = (rest - volume - alpha * cell.lambda) / den
        cell.lambda += dl
        a.p.addScaledVector(A, a.w * dl)
        b.p.addScaledVector(B, b.w * dl)
        c.p.addScaledVector(C, c.w * dl)
        d.p.addScaledVector(E, d.w * dl)
      }
    }
    for (const { p, prev, vel, w } of nodes) if (w) vel.subVectors(p, prev).multiplyScalar(1 / dt)
    for (const { a, b, c, d, rest } of cells) {
      const ratio = derivatives(a, b, c, d) / rest
      lowest = Math.min(lowest, ratio)
      highest = Math.max(highest, ratio)
    }
  }
  // Settle initial activation before recording the first sample.
  for (let s = 0; s < substeps * 6; s++) step(0, 1)
  for (let f = 0; f < signals.length; f++) {
    for (let s = 1; s <= substeps; s++) step(f, s / substeps)
    const row = new Float64Array(3 * N)
    for (let i = 0; i < N; i++) {
      const { p, rest } = nodes[n - N + i]
      U.subVectors(p, rest).toArray(row, i * 3)
      peak = Math.max(peak, U.length())
    }
    samples.push(row)
  }
  ok(
    lowest > 0 && Number.isFinite(highest) && Number.isFinite(peak),
    'Tissue inverted. Reduce contraction or increase substeps',
  )
  return {
    samples,
    stats: {
      particles: n,
      tetrahedra: cells.length,
      peakMM: peak,
      minVolumeRatio: lowest,
      maxVolumeRatio: highest,
    },
  }
}
// Orthogonal snapshot reduction keeps signed motion and an exact zero pose.
const dot = (a, b) => {
  let v = 0
  for (let i = 0; i < a.length; i++) v += a[i] * b[i]
  return v
}
export function reduceSurface(rows, rank = 6) {
  ok(Number.isInteger(rank) && rank > 0 && rank <= 32 && rows.length, 'Invalid mode count')
  const residual = rows.map((r) => Float64Array.from(r)),
    modes = [],
    weights = rows.map(() => [])
  for (let j = 0; j < rank; j++) {
    let best = 0,
      pivot = residual[0]
    for (const row of residual) {
      const q = dot(row, row)
      if (q > best) {
        best = q
        pivot = row
      }
    }
    const v = pivot.slice(),
      mag = Math.sqrt(best)
    if (mag < 1e-8) v.fill(0)
    else for (let k = 0; k < v.length; k++) v[k] /= mag
    residual.forEach((r, f) => {
      const w = dot(r, v)
      weights[f].push(mag < 1e-8 ? 0 : w / mag)
      for (let k = 0; k < r.length; k++) r[k] -= w * v[k]
    })
    modes.push(v.map((x) => x * mag))
  }
  let peak = 0,
    sq = 0
  for (const r of residual)
    for (let k = 0; k < r.length; k += 3) {
      const e = r[k] ** 2 + r[k + 1] ** 2 + r[k + 2] ** 2
      peak = Math.max(peak, e)
      sq += e
    }
  return { modes, weights, peak: Math.sqrt(peak), rms: Math.sqrt((sq * 3) / (rows.length * rows[0].length)) }
}
// Deform linked surfaces in the same chart. A single solve supplies the
// same mode weights to the entire assembly, including its boundary strips.
function bindPatch(patch, mesh, vertices) {
  const {
    grid: [nx, ny],
    size: [width, height],
    base,
    axes,
    contacts = [],
  } = patch
  ok(xyz(base) && axes?.length === 3 && axes.every(xyz), 'Invalid muscle binding')
  const [X, Y, Z] = axes.map((v) => new Vec(...v)),
    origin = new Vec(...base),
    p = new Vec()
  const indices = mesh.bindFrom,
    source = indices ? vertices[indices.source] : null
  const ref = vertices[mesh.id]
  if (indices)
    ok(
      source &&
        Number.isInteger(indices.offset) &&
        indices.offset >= 0 &&
        Number.isInteger(indices.stride) &&
        indices.stride > 0 &&
        indices.offset + indices.stride <= source.length,
      'Invalid seam binding',
    )
  if (mesh.strandStride != null)
    ok(Number.isInteger(mesh.strandStride) && mesh.strandStride >= 1, 'Invalid strand binding')
  ok(
    Array.isArray(contacts) &&
      contacts.every(
        ({ center, radii, compliance }) =>
          Array.isArray(center) &&
          center.length === 2 &&
          center.every(Number.isFinite) &&
          Array.isArray(radii) &&
          radii.length === 2 &&
          radii.every((r) => Number.isFinite(r) && r > 0) &&
          Number.isFinite(compliance) &&
          compliance >= 0 &&
          compliance <= 1,
      ),
    'Invalid contact mask',
  )
  return ref.map((row, i) => {
    // Rim extensions take the same displacement as the adjacent lip vertex.
    if (indices) row = source[indices.offset + (i % indices.stride)]
    if (mesh.strandStride) row = ref[i - (i % mesh.strandStride)]
    p.fromArray(row).sub(origin).multiplyScalar(1000)
    const z = p.dot(Z)
    let a = p.dot(X),
      b = p.dot(Y),
      k = 1
    if (!(a > 0 && a < width && b > 0 && b < height && z > 0)) return null
    for (const region of contacts) {
      const { center, radii, compliance } = region
      const r = Math.hypot((a - center[0]) / radii[0], (b - center[1]) / radii[1])
      const t = 1 - smooth((r - 0.79) / 0.55)
      if (!t) continue
      // Relax the vertical gradient at either side of a closing seam.
      k *= 1 - t * (1 - compliance)
      b += t * (center[1] - b)
    }
    const x = a / width,
      y = b / height,
      s = x * (nx - 1),
      t = y * (ny - 1),
      u = Math.floor(s),
      v = Math.floor(t)
    const gain = 0.001 * k * smooth(z / 12) * smooth(Math.min(x, 1 - x, y, 1 - y) * 10)
    return { offset: 3 * (u + v * nx), a: s - u, b: t - v, gain, x }
  })
}
export function bakeMuscles(doc, clip, op, { sample, key }) {
  const owner = doc.nodes.find((n) => n.id === op.id)
  ok(clip && owner?.muscles && owner.geo?.shapes && owner.geo.vertices, 'Choose a muscle-enabled mesh and clip')
  const { patches, surfaces = [{ id: owner.id }] } = owner.muscles
  ok(
    Array.isArray(surfaces) &&
      surfaces.some((s) => s.id === owner.id) &&
      new Set(surfaces.map((s) => s.id)).size === surfaces.length,
    'Invalid linked muscle surfaces',
  )
  const settings = { ...owner.muscles.settings }
  for (const [k, v] of Object.entries(op.settings || {})) {
    ok(
      ['strength', 'stiffness', 'damping', 'iterations', 'substeps'].includes(k) && Number.isFinite(v),
      'Unknown muscle setting',
    )
    settings[k] = v
  }
  const stats = [],
    vertices = Object.create(null),
    signals = Array.from({ length: clip.end + 1 }, () => ({}))
  const targets = surfaces.map((binding) => {
    const node = doc.nodes.find((n) => n.id === binding.id)
    ok(node?.geo?.shapes && node.geo.vertices, 'Missing a linked muscle surface')
    ok(!doc.clips.some((c) => c !== clip && c.keys[node.id]?.some((k) => k.w)), 'Keep one facial take per bake')
    const shapes = node.geo.shapes
    vertices[node.id] = node.geo.vertices
    const keys = signals.map((r, f) => {
      const row = sample(node, clip, f).w.slice()
      shapes.forEach(({ name, baked }, i) => {
        if (!baked && r[name] === undefined) r[name] = row[i]
      })
      return row
    })
    return { node, binding, keys, shapes }
  })
  for (const patch of patches) {
    const {
      grid: [nx],
      axes,
      slots,
    } = patch
    ok(slots?.length && axes?.length === 3 && axes.every(xyz), 'Invalid muscle recipe')
    const { samples, stats: report } = contract({ ...patch, ...settings, fps: clip.fps, signals })
    const { modes, weights, rms, peak } = reduceSurface(samples, slots.length)
    stats.push({ ...report, rmsErrorMM: rms, maxErrorMM: peak })
    const [X, Y, Z] = axes.map((v) => new Vec(...v)),
      p = new Vec()
    for (const { node, binding, keys, shapes } of targets) {
      const locations = bindPatch(patch, binding, vertices)
      for (let j = 0; j < slots.length; j++) {
        const i = shapes.findIndex((q) => q.name === slots[j] && q.baked)
        ok(i >= 0, 'Missing internal muscle mode on ' + node.id)
        const mode = modes[j],
          zero = [0, 0, 0]
        shapes[i].delta = locations.map((loc) => {
          if (!loc) return zero
          const { offset, a, b, gain, x } = loc
          const read = (k) => {
            const u = offset + k,
              v = u + 3 * nx
            return (
              gain *
              ((1 - b) * (mode[u] * (1 - a) + mode[u + 3] * a) + b * (mode[v] * (1 - a) + mode[v + 3] * a))
            )
          }
          const dx = read(0)
          // A conforming volume already carries the curvature term in Z.
          return p
            .copy(X)
            .multiplyScalar(dx)
            .addScaledVector(Y, read(1))
            .addScaledVector(Z, read(2) - (patch.relief ? 0 : dx * (0.2 + 0.6 * x)))
            .toArray()
        })
        keys.forEach((w, f) => (w[i] = weights[f][j]))
      }
    }
  }
  for (const { node, keys } of targets) keys.forEach((w, f) => key(clip, node.id, { w, f }))
  owner.muscles.settings = settings
  owner.muscles.stats = stats
  return stats
}
