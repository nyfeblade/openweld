// Surface perfusion is an artistic response model in material coordinates.
// Cache area change on a compact chart so temporal effects survive scrubbing,
// camera cuts, a reverse seek and out-of-order rendering.
export const skinDefaults = {
  circulation: 1,
  recovery: 0.78,
  pulse: 0.66,
  rate: 69,
  oil: 0.93,
  texture: 1,
  scatter: 1,
}
export function skinSettings(options = {}) {
  const s = { ...skinDefaults, ...options }
  for (const [k, v] of Object.entries(s)) {
    const [a, b] = k === 'rate' ? [35, 160] : k === 'recovery' ? [0.1, 4] : [0, 2]
    if (!Object.hasOwn(skinDefaults, k) || !Number.isFinite(v) || v < a || v > b)
      throw Error('Invalid skin setting ' + k)
  }
  return s
}
const clip = (v, a, b) => Math.min(b, Math.max(a, v))
export function bloodResponse(pressure, drive, nx, ny, fps, settings) {
  const { recovery, rate } = skinSettings(settings)
  const count = nx * ny
  if (
    ![nx, ny].every((n) => Number.isInteger(n) && n >= 2 && n <= 128) ||
    !Number.isFinite(fps) ||
    fps < 1 ||
    !pressure.length ||
    drive.length !== pressure.length ||
    !pressure.every((row) => row.length === count && row.every(Number.isFinite)) ||
    !drive.every((row) => row.length === 4 && row.every(Number.isFinite))
  )
    throw Error('Bad circulation signals')
  let fill = new Float64Array(count),
    refill = fill.slice(),
    load = fill.slice(),
    heat = fill.slice()
  const approach = (dt, tau) => -Math.expm1(-dt / tau),
    dt = 1 / fps
  const out = [],
    beats = []
  let cycle = 0.21,
    low = 0,
    high = 0,
    maxPressure = 0
  for (let frame = 0; frame < pressure.length; frame++) {
    const [left, right, jaw, breath] = drive[frame]
    cycle += (dt * (rate + 2.75 * Math.sin(frame * dt * 1.62) + 3.2 * breath + 2 * (left + right))) / 60
    const phase = cycle % 1
    const lump = (c, w) => Math.exp(-(((phase - c) / w) ** 2))
    beats.push(lump(0.22, 0.104) + 0.32 * lump(0.484, 0.101) - 0.243)
    const next = fill.slice()
    for (let j = 0; j < count; j++) {
      const x = j % nx,
        y = Math.floor(j / nx),
        u = (x + 0.5) / nx,
        v = (y + 0.5) / ny
      const cheek = Math.exp(-(((Math.abs(u - 0.5) - 0.22) / 0.159) ** 2 + ((v - 0.57) / 0.172) ** 2))
      const mouth = Math.exp(-(((u - 0.5) / 0.19) ** 2 + ((v - 0.747) / 0.121) ** 2))
      const activation = cheek * (u > 0.5 ? left : right) + jaw * mouth
      const squeeze = clip(pressure[frame][j], -0.4, 0.6)
      maxPressure = Math.max(maxPressure, squeeze)
      const target = clip(2.86 * squeeze, 0, 1)
      const last = load[j]
      load[j] += (target - last) * approach(dt, 0.059)
      refill[j] = refill[j] * Math.exp(-dt / recovery) + Math.max(0, last - load[j]) * 0.71
      heat[j] += (activation - heat[j]) * approach(dt, activation > heat[j] ? 0.58 : 1.5 * recovery)
      const perfusion = 0.72 * heat[j] - 0.49 * load[j] + 0.63 * refill[j] - 0.139 * Math.max(0, -squeeze)
      const local =
        ((x ? fill[j - 1] : fill[j]) +
          (x < nx - 1 ? fill[j + 1] : fill[j]) +
          (y ? fill[j - nx] : fill[j]) +
          (y < ny - 1 ? fill[j + nx] : fill[j])) *
        0.25
      next[j] = clip(
        fill[j] + (perfusion - fill[j]) * approach(dt, 0.105) + 0.17 * (local - fill[j]),
        -0.99,
        0.99,
      )
      low = Math.min(low, next[j])
      high = Math.max(high, next[j])
    }
    fill = next
    out.push(Uint8Array.from(fill, (v) => Math.round(128 + 127 * v)))
  }
  return { out, beats, stats: { low, high, maxPressure } }
}
// Assemble two tangent edges per sampled triangle. Morph vectors add in
// material space before taking the deformed cross product.
function area(v) {
  return Math.hypot(v[1] * v[5] - v[2] * v[4], v[2] * v[3] - v[0] * v[5], v[0] * v[4] - v[1] * v[3])
}
const edges = (p, a, b, c) => [
  p[b][0] - p[a][0],
  p[b][1] - p[a][1],
  p[b][2] - p[a][2],
  p[c][0] - p[a][0],
  p[c][1] - p[a][1],
  p[c][2] - p[a][2],
]
export function bakeDermis(doc, clip, settings, { sample }) {
  const nodes = ['Brow_and_lids', 'Midface', 'Lower_lip_and_jaw'].map((id) =>
    doc.nodes.find((n) => n.id === id),
  )
  if (!clip || clip.end > 3600 || nodes.some((n) => !n?.geo?.shapes))
    throw Error('Use a compatible three-surface face with a clip up to 3600 frames')
  settings = skinSettings({ ...doc.performance?.skin?.settings, ...settings })
  const nx = 32,
    ny = 44,
    grid = Array.from({ length: nx * ny }, () => [])
  nodes.forEach(({ geo: { vertices: p, indices } }, id) => {
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k],
        b = indices[k + 1],
        c = indices[k + 2]
      if (p[a][2] < 0.037) continue
      const x = ((p[a][0] + 0.072) * nx) / 0.144,
        y = ((0.12 - p[a][1]) * ny) / 0.198
      if (x < 0 || y < 0 || x >= nx || y >= ny) continue
      const ix = Math.floor(x),
        iy = Math.floor(y),
        bucket = grid[ix + nx * iy]
      const dist = (x - ix - 0.5) ** 2 + (y - iy - 0.5) ** 2
      if (bucket.length === 3 && dist >= bucket[2].dist) continue
      const rest = edges(p, a, b, c),
        scale = area(rest)
      if (scale < 1e-9) continue
      bucket.push({ id, a, b, c, dist, rest, scale })
      bucket.sort((u, v) => u.dist - v.dist)
      if (bucket.length > 3) bucket.pop()
    }
  })
  for (const cell of grid)
    for (const q of cell) {
      q.deltas = []
      nodes[q.id].geo.shapes.forEach(({ delta }, i) => {
        const d = edges(delta, q.a, q.b, q.c)
        if (d.some(Boolean)) q.deltas.push([i, d])
      })
    }
  const pressure = [],
    drive = [],
    v = new Float64Array(6)
  const names = nodes[1].geo.shapes.map((q) => q.name)
  for (let f = 0; f <= clip.end; f++) {
    const weights = nodes.map((n) => sample(n, clip, f).w)
    const level = (k) => weights[1][names.indexOf(k)] || 0
    drive.push([
      ...['L', 'R'].map((k) => 0.68 * level('Cheek_' + k) + 0.32 * level('Smile_' + k)),
      level('Jaw'),
      level('Breath'),
    ])
    const row = Float64Array.from(grid, (cell) => {
      let sum = 0
      for (const { rest, scale, deltas, id } of cell) {
        v.set(rest)
        for (const [i, d] of deltas) {
          const w = weights[id][i]
          for (let k = 0; k < 6; k++) v[k] += w * d[k]
        }
        sum += clipRange(1 - area(v) / scale)
      }
      return sum / Math.max(1, cell.length)
    })
    pressure.push(row)
  }
  const { out, beats, stats } = bloodResponse(pressure, drive, nx, ny, clip.fps, settings)
  const maps = out.map((bytes) => btoa(String.fromCharCode(...bytes)))
  const skin = {
    settings,
    nx,
    ny,
    clip: clip.name,
    fps: clip.fps,
    maps,
    beats,
    stats: { ...stats, triangles: grid.reduce((n, c) => n + c.length, 0) },
  }
  doc.performance = { ...doc.performance, skin }
  return skin.stats
}
function clipRange(x) {
  return Math.max(-0.4, Math.min(0.6, x))
}
