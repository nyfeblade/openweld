// Checkpoints keep a common ancestor. Merge ID-addressed collections and plain fields,
// but treat vertex buffers and other positional arrays as indivisible.
export function mergeProjects(base, local, incoming) {
  const conflicts = []
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  function visit(a, b, c, path) {
    if (same(b, c) || same(a, c)) return b
    if (same(a, b)) return c
    const all = [a, b, c]
    if (all.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
      const values = []
      for (const k of new Set(all.flatMap(Object.keys))) {
        const [v, w, u] = all.map((o) => (Object.hasOwn(o, k) ? o[k] : undefined))
        const value = visit(v, w, u, path + '.' + k)
        if (value !== undefined) values.push([k, value])
      }
      return Object.fromEntries(values)
    }
    if (all.every(Array.isArray)) {
      const field = path === 'scene.clips' ? 'name' : path.endsWith('.shots') ? 'time' : 'id'
      if (
        all.every(
          (x) =>
            x.every((v) => v && typeof v === 'object' && Object.hasOwn(v, field)) &&
            new Set(x.map((v) => v[field])).size === x.length,
        )
      ) {
        const maps = all.map((x) => new Map(x.map((v) => [v[field], v])))
        const rows = Array.from(new Set(maps.flatMap((x) => Array.from(x.keys()))), (key) =>
          visit(...maps.map((m) => m.get(key)), path + '[' + key + ']'),
        ).filter((x) => x !== undefined)
        if (field === 'time') rows.sort((x, y) => x.time - y.time)
        return rows
      }
    }
    conflicts.push(path)
    return b
  }
  const doc = visit(base, local, incoming, 'scene')
  return { doc: structuredClone(doc), conflicts }
}
export async function vault(action, id, value) {
  const db = await new Promise((ok, no) => {
    const req = indexedDB.open('OpenWeld.projects', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('versions')
    req.onsuccess = () => ok(req.result)
    req.onerror = () => no(req.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('versions', action === 'list' || action === 'read' ? 'readonly' : 'readwrite')
      const store = tx.objectStore('versions')
      const req =
        action === 'list'
          ? store.getAllKeys()
          : action === 'read'
            ? store.get(id)
            : action === 'save'
              ? store.add(value, id)
              : store.delete(id)
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error ?? Error('Project storage is full'))
    })
  } finally {
    db.close()
  }
}
