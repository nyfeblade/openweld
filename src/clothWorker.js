import { bakeMuscles } from './fascia.js'
import { applyOps, sample, key } from './engine.js'
self.onmessage = ({ data: { doc, op } }) => {
  try {
    if (op.op === 'muscles') {
      // The isolated worker owns this structured clone. Rebuild only its modes.
      const result = doc
      const mesh = result.nodes.find((n) => n.id === op.id)
      const c = result.clips.find((c) => c.name === op.clip)
      bakeMuscles(doc, c, op, { sample, key })
      const buffers = []
      const links = (mesh.muscles.surfaces || [{ id: mesh.id }]).map(({ id }) => {
        const { geo } = result.nodes.find((n) => n.id === id)
        const modes = geo.shapes
          .filter((q) => q.baked && q.delta)
          .map(({ name, delta }) => {
            const values = new Float32Array(delta.length * 3)
            for (let i = 0; i < delta.length; i++) values.set(delta[i], i * 3)
            buffers.push(values.buffer)
            return { name, values }
          })
        return { id, modes, keys: c.keys[id] }
      })
      self.postMessage({ simulation: { muscles: mesh.muscles, links } }, buffers)
      return
    }
    const result = applyOps(doc, [op])
    self.postMessage({ simulation: result.nodes.find((n) => n.id === op.id).simulation })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
