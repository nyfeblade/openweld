// Pass only the driven mesh and transform tracks into a dedicated worker.
// Closing the dialog cancels work. The previous bake persists until commit.
export function simulateAsync(state, op, dialog) {
  const script = new Blob([__DRAPE_SOURCE__], { type: 'text/javascript' }),
    url = URL.createObjectURL(script)
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  const coupled = state.nodes.find((n) => n.id === op.id)?.muscles?.surfaces
  const targets = new Set(op.op === 'muscles' && coupled ? coupled.map((t) => t.id) : [op.id])
  const doc = {
    ...state,
    nodes: state.nodes.map((n) =>
      targets.has(n.id)
        ? n
        : n.kind === 'mesh'
          ? { id: n.id, kind: 'group', p: n.p, r: n.r, s: n.s, parent: n.parent }
          : n,
    ),
    clips: state.clips.map((c) => ({
      ...c,
      keys: Object.fromEntries(
        Object.entries(c.keys).map(([id, arr]) => [
          id,
          targets.has(id) ? arr : arr.map(({ w, ...key }) => key),
        ]),
      ),
    })),
  }
  if (op.op === 'muscles') {
    doc.nodes = doc.nodes
      .filter((n) => targets.has(n.id))
      .map((n) => ({
        ...n,
        geo: {
          vertices: n.geo.vertices,
          shapes: n.geo.shapes.map(({ delta, ...s }) => s),
        },
      }))
    doc.clips = doc.clips.map((c) => ({
      ...c,
      keys: Object.fromEntries(Object.entries(c.keys).filter(([k]) => targets.has(k))),
    }))
    delete doc.textures
    delete doc.materials
  }
  let cancel
  return new Promise((resolve, reject) => {
    cancel = () => resolve(null)
    dialog.addEventListener('close', cancel)
    worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.simulation))
    worker.onerror = (e) => reject(Error(e.message || 'Cloth worker failed'))
    worker.postMessage({ doc, op })
  }).finally(() => {
    worker.terminate()
    dialog.removeEventListener('close', cancel)
  })
}
