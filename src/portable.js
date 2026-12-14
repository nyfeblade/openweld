import { principalMotion } from './cache.js'
// Convert simulation tracks on a throwaway document. The native data,
// construction recipe, original weights and the live pose are untouched.
export function portableScene(model, sample) {
  const report = [],
    doc = model.doc
  const nodes = doc.nodes.slice(),
    clips = doc.clips.map((c) => ({ ...c, keys: { ...c.keys } }))
  for (const [i, n] of doc.nodes.entries()) {
    if (!n.simulation) continue
    const player = model.players.find((p) => p.sim === n.simulation)
    const channel = n.simulation
    const { w, shapes, average, error } = principalMotion(
      player,
      n.motionBudget ?? (channel.binding.guide ? 48 : n.skin ? 13 : 84),
      n.motionTolerance ?? 0.00042,
    )
    report.push({ id: n.id, rank: shapes.length, meanRmsMM: average * 1000, maxRmsMM: error * 1000 })
    let targets = (n.geo.shapes || []).slice()
    nodes[i] = { ...n, simulation: undefined, geo: { ...n.geo, shapes: targets } }
    if (!shapes.length) continue
    const zero = shapes.map(() => 0)
    if (n.w) nodes[i].w = n.w.concat(zero)
    shapes.forEach((delta, j) => targets.push({ name: n.id + '_Motion_' + j, delta: Array.from(delta) }))
    for (let c of clips) {
      const active = c.name === channel.clip
      if (!active && !c.keys[n.id]) continue
      const keys = new Map((c.keys[n.id] || []).map((k) => [k.f, { ...k, w: k.w?.concat(zero) }]))
      for (let f = 0; f <= c.end; f++) {
        const previous = sample(n, c, f).w || []
        keys.set(f, { ...keys.get(f), f, w: previous.concat(active ? w[f] : zero) })
      }
      c.keys[n.id] = Array.from(keys.values()).sort((a, b) => a.f - b.f)
    }
  }
  return { doc: { ...doc, nodes, clips }, report }
}
