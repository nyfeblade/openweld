import { Box3 } from 'three'
// Inflate each obstacle by the mover radius and half a cell. Cardinal moves between
// free cell centres are then clear even at corners. Obstacles use their rest pose.
export function navigate(
  doc,
  clip,
  {
    id,
    to,
    avoid = [],
    clearance = 0.5,
    cell = 0.5,
    padding = 8,
    start = 0,
    end = clip.end,
    overwrite = false,
  },
  model,
) {
  const node = doc.nodes.find((n) => n.id === id)
  const from = node?.p ?? [0, 0, 0]
  if (!node || node.parent || !Array.isArray(to) || to.length !== 2 || !to.every(Number.isFinite))
    throw Error('Choose a root object and a destination [x,z]')
  if (
    ![clearance, cell, padding, start, end].every(Number.isFinite) ||
    cell < 0.001 ||
    clearance < 0 ||
    padding < 1 ||
    padding > 160 ||
    start < 0 ||
    end > clip.end ||
    end <= start ||
    !Array.isArray(avoid) ||
    avoid.length > 256
  )
    throw Error('Check navigation settings')
  const w = Math.ceil(Math.abs(from[0] - to[0]) / cell + 2 * padding) + 1,
    h = Math.ceil(Math.abs(from[2] - to[1]) / cell + 2 * padding) + 1
  if (w * h > 65536) throw Error('Use a coarser navigation grid')
  const x0 = Math.min(from[0], to[0]) - padding * cell,
    z0 = Math.min(from[2], to[1]) - padding * cell
  const index = (x, z) => Math.round((x - x0) / cell) + w * Math.round((z - z0) / cell)
  const point = (k) => [x0 + (k % w) * cell, from[1], z0 + Math.floor(k / w) * cell]
  const blocked = new Uint8Array(w * h)
  for (const name of avoid) {
    if (!Object.hasOwn(model.objects, name) || name === id) throw Error('Unknown or self obstruction')
    const box = new Box3().setFromObject(model.objects[name]).expandByScalar(clearance + cell * 0.501)
    if (box.isEmpty() || box.min.y > from[1] || box.max.y < from[1]) continue
    const lo = Math.max(0, Math.ceil((box.min.x - x0) / cell)),
      hi = Math.min(w - 1, Math.floor((box.max.x - x0) / cell))
    for (
      let j = Math.max(0, Math.ceil((box.min.z - z0) / cell));
      j <= Math.min(h - 1, Math.floor((box.max.z - z0) / cell));
      j++
    )
      if (lo <= hi) blocked.fill(1, j * w + lo, j * w + hi + 1)
  }
  const startCell = index(from[0], from[2]),
    goal = index(...to)
  if (blocked[startCell] || blocked[goal]) throw Error('Destination or starting point is occupied')
  const prev = new Int32Array(w * h).fill(-1),
    queue = [startCell]
  prev[startCell] = startCell
  for (let j = 0; j < queue.length && prev[goal] < 0; j++) {
    const v = queue[j]
    for (const n of [v + w, v - w, ...(v % w ? [v - 1] : []), ...(v % w === w - 1 ? [] : [v + 1])]) {
      if (prev[n] !== -1 || blocked[n]) continue
      prev[n] = v
      queue.push(n)
    }
  }
  if (prev[goal] < 0) throw Error('No clear path. Increase padding or move obstacles.')
  const path = [[to[0], from[1], to[1]]]
  for (let i = goal; i !== startCell; i = prev[i]) {
    if (i === goal || i - prev[i] !== prev[i] - prev[prev[i]] || prev[i] === startCell) path.push(point(i))
  }
  path.push(point(startCell), from)
  const route = path
    .reverse()
    .filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[2] - a[i - 1][2]) > 1e-8)
  if (route.length < 2) throw Error('Choose a different destination')
  const lengths = [0]
  for (let i = 1; i < route.length; i++)
    lengths.push(lengths[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][2] - route[i - 1][2]))
  const keys = clip.keys[id] ?? []
  if (!overwrite && keys.some((k) => k.p && k.f >= start && k.f <= end))
    throw Error('This range already has motion. Set overwrite to replace it.')
  const frames = new Map(keys.map((k) => [k.f, k]))
  for (const k of keys) if (k.f >= start && k.f <= end) delete k.p
  route.forEach((p, i) => {
    const f = i === route.length - 1 ? end : start + ((end - start) * lengths[i]) / lengths.at(-1)
    frames.set(f, { ...frames.get(f), f, p: p.slice() })
  })
  clip.keys[id] = [...frames.values()].sort((a, b) => a.f - b.f)
}
