// Local, non-recursive pose-space drivers. Morph names are resolved per
// surface so a lid and its lash strip can share the same control.
const clamp = (x) => Math.min(1, Math.max(0, x))
const compiled = new WeakMap()
export function compileDrivers(node) {
  if (!node.correctives?.length) return []
  const shapes = node.geo?.shapes || [],
    targets = new Set(node.correctives.map((x) => x.target))
  const index = (s) => shapes.findIndex((q) => q.name === s)
  if (targets.size !== node.correctives.length) throw Error('Each corrective needs its own target')
  const list = node.correctives.map((rule) => {
    if (
      !['arc', 'product', 'inverse', 'union'].includes(rule.mode) ||
      !Array.isArray(rule.inputs) ||
      !rule.inputs.length ||
      index(rule.target) < 0 ||
      rule.inputs.some((k) => targets.has(k) || index(k) < 0)
    )
      throw Error('Invalid or recursive driver on ' + node.id)
    if (['arc', 'inverse'].includes(rule.mode) && rule.inputs.length !== 1)
      throw Error('Arc and inverse drivers use one input')
    return { slot: index(rule.target), indices: rule.inputs.map(index), mode: rule.mode }
  })
  compiled.set(node, list)
  return list
}
export function resolvePose(node, pose) {
  if (!node.correctives?.length || !pose.w) return pose
  const w = pose.w.slice()
  for (const { slot, indices, mode } of compiled.get(node) || compileDrivers(node)) {
    const first = clamp(w[indices[0]])
    if (mode === 'arc') w[slot] = 4 * first * (1 - first)
    else if (mode === 'inverse') w[slot] = 1 - first
    else if (mode === 'union') w[slot] = 1 - indices.reduce((a, i) => a * (1 - clamp(w[i])), 1)
    else w[slot] = indices.reduce((a, i) => a * clamp(w[i]), 1)
  }
  return { ...pose, w }
}
// Overlay a bounded motion without flattening the rest of the performance.
// A single snapshot is sampled for every frame before any keys are written.
export function gesture(
  doc,
  clip,
  { f, attack = 3, hold = 1, release = 5, values, offsets = {} },
  { bindings, sample, key },
) {
  const pairs = Object.entries(values || {})
  if (
    !clip ||
    !pairs.length ||
    ![f, attack, hold, release].every(Number.isInteger) ||
    f < 0 ||
    attack < 1 ||
    release < 1 ||
    hold < 0
  )
    throw Error('Supply a frame, channel values and a positive attack and release')
  const end = attack + hold + release
  const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
  const edits = new Map()
  for (const [name, value] of pairs) {
    const at = f + (offsets[name] ?? 0)
    if (!bindings.has(name) || !Number.isFinite(value) || value < 0 || value > 1)
      throw Error('Invalid gesture channel ' + name)
    if (!Number.isInteger(at) || at < 0 || at + end > clip.end) throw Error('Gesture extends beyond the clip')
    for (const [id, index] of bindings.get(name)) {
      const node = doc.nodes.find((n) => n.id === id)
      let frames = edits.get(id)
      if (!frames) edits.set(id, (frames = new Map()))
      for (let t = 0; t <= end; t++) {
        const time = at + t
        const w = frames.get(time) || sample(node, clip, time).w.slice()
        const a = smooth(t / attack) * smooth((end - t) / release)
        w[index] += (value - w[index]) * a
        frames.set(time, w)
      }
    }
  }
  for (const [id, frames] of edits) for (const [f, w] of frames) key(clip, id, { f, w })
}
