import * as T from 'three'
// Replace selected materials for one exposure. Keeps original geometry,
// pose, depth tests, deformed normals and back-face policy. Restore on error.
export function withMatte(model, palette, draw) {
  const saved = new Map(),
    swatches = new Map()
  try {
    for (const [id, obj] of Object.entries(model.objects)) {
      if (!obj.isMesh) continue
      const color = palette[id] ?? palette[obj.material.name] ?? palette['*']
      if (color === undefined) continue
      const key = color + ':' + obj.material.side
      if (!swatches.has(key))
        swatches.set(key, new T.MeshBasicMaterial({ color, side: obj.material.side, toneMapped: false }))
      saved.set(obj, obj.material)
      obj.material = swatches.get(key)
    }
    return draw()
  } finally {
    for (const [o, m] of saved) o.material = m
    for (const m of swatches.values()) m.dispose()
  }
}
