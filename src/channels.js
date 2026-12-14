// Named controls can affect several shapes. Each target retains all channels
// not explicitly edited and a clip with independent transform keys stays intact.
export function channelBindings(doc) {
  const out = new Map()
  for (const node of doc.nodes)
    for (const [index, shape] of (node.geo?.shapes || []).entries()) {
      if (shape.baked || !shape.name || node.correctives?.some((rule) => rule.target === shape.name)) continue
      if (!out.has(shape.name)) out.set(shape.name, [])
      out.get(shape.name).push([node.id, index])
    }
  return out
}
export function editChannels(doc, clip, operation, { key, sample }) {
  const bindings = channelBindings(doc),
    { f, values } = operation
  if (!clip || !Number.isInteger(f) || f < 0 || f > clip.end) throw Error('Select a frame in the clip')
  if (!values || !Object.keys(values).length) throw Error('Supply channel values')
  const changes = new Map()
  for (const [channel, value] of Object.entries(values)) {
    if (!bindings.has(channel)) throw Error('Unknown channel ' + channel)
    if (!Number.isFinite(value) || value < 0 || value > 1) throw Error('Channel values must be between 0 and 1')
    for (const [id, i] of bindings.get(channel)) {
      if (!changes.has(id)) {
        const node = doc.nodes.find((n) => n.id === id)
        changes.set(id, sample(node, clip, f).w.slice())
      }
      changes.get(id)[i] = value
    }
  }
  for (let [id, w] of changes) key(clip, id, { f, w })
}
