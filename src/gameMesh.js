import { measureAtlas } from './realism/atlas.js'
import { MeshoptSimplifier as simplify } from 'meshoptimizer/meshopt_simplifier.module.js'
import { BufferAttribute, BufferGeometry } from 'three'
import { build, dispose, exportAsset } from './engine.js'

// Only index existing vertices. Joint indices, weights, UV seams, normals,
// tangents and colors follow the same remap. Keep morph topology unchanged.
export function reduceMesh(g, goal) {
  const attrs = Object.values(g.attributes)
  const { position, normal, uv, skinIndex, skinWeight } = g.attributes
  if (
    (Object.keys(g.morphAttributes).length && !g.userData.flex) ||
    !g.index ||
    g.groups.length > 1 ||
    attrs.some((a) => a.isInterleavedBufferAttribute || a.count !== position.count) ||
    position.count < 24 ||
    g.index.count <= 3 * goal
  )
    return g
  const ids = Uint32Array.from(g.index.array)
  const bones = skinIndex ? [...new Set(skinIndex.array)].slice(0, 24) : []
  // Include each modal displacement in the simplification error metric.
  // Rest-pose position alone would collapse stations across a flat panel.
  // Permanent hinge modes need higher weighting near the crease. Eight
  // 3D channels plus UV and normals fit the simplifier's attribute budget.
  const modes = g.userData.flex ? g.morphAttributes.position : []
  const weights = [
    ...modes.flatMap((_, i) => Array(3).fill(i < 2 ? 0.16 : i < 4 ? 0.065 : i < 6 ? 0.04 : 0.23)),
    ...(normal ? [0.08, 0.08, 0.08] : []),
    ...(uv ? [0.04, 0.04] : []),
    ...bones.map(() => 0.25),
  ]
  const data = new Float32Array(position.count * weights.length)
  for (let i = 0; i < position.count; i++) {
    let k = i * weights.length
    for (const mode of modes) for (let j = 0; j < 3; j++) data[k++] = mode.getComponent(i, j)
    if (normal) for (let j = 0; j < 3; j++) data[k++] = normal.getComponent(i, j)
    if (uv) for (let j = 0; j < 2; j++) data[k++] = uv.getComponent(i, j)
    if (skinIndex)
      for (let j = 0; j < 4; j++) {
        const n = bones.indexOf(skinIndex.getComponent(i, j))
        if (n >= 0) data[k + n] += skinWeight.getComponent(i, j)
      }
  }
  const target = Math.max(12, goal * 3)
  const run = (locked) =>
    weights.length
      ? simplify.simplifyWithAttributes(
          ids,
          position.array,
          3,
          data,
          weights.length,
          weights,
          locked,
          target,
          0.035,
          ['LockBorder'],
        )
      : simplify.simplify(ids, position.array, 3, target, 0.035, ['LockBorder'])
  let [kept] = run(null)
  if (g.userData.atlas) {
    // Geometry error alone can hide a reversed UV triangle. Lock the original
    // one-ring around each fold, then solve again from the untouched mesh.
    const locks = new Uint8Array(position.count)
    for (let pass = 0; ; pass++) {
      const ring = new Set()
      const { folds } = measureAtlas(uv, kept, (a, b, c) => ring.add(a).add(b).add(c))
      if (!folds) break
      if (pass === 3) return g
      for (let i = 0; i < ids.length; i += 3) {
        const a = ids[i],
          b = ids[i + 1],
          c = ids[i + 2]
        if (ring.has(a) || ring.has(b) || ring.has(c)) locks[a] = locks[b] = locks[c] = 1
      }
      ;[kept] = run(locks)
    }
  }
  if (!kept.length || kept.length === ids.length) return g
  const [map, count] = simplify.compactMesh(kept)
  const reduced = new BufferGeometry()
  function compact(a) {
    const n = a.itemSize
    const array = new a.array.constructor(n * count)
    for (let i = 0; i < map.length; i++) {
      if (map[i] >= count) continue
      for (let j = 0; j < n; j++) array[n * map[i] + j] = a.array[n * i + j]
    }
    const out = new BufferAttribute(array, n, a.normalized)
    out.name = a.name
    return out
  }
  for (const [key, a] of Object.entries(g.attributes)) reduced.setAttribute(key, compact(a))
  // Analytic flex uses the same vertex map for every position and normal.
  if (g.userData.flex) {
    reduced.morphTargetsRelative = true
    reduced.userData.flex = true
    for (const key of ['position', 'normal'])
      reduced.morphAttributes[key] = g.morphAttributes[key].map(compact)
  }
  reduced.setIndex(new BufferAttribute(count < 65535 ? Uint16Array.from(kept) : kept, 1))
  if (g.userData.atlas) reduced.userData.atlas = { ...g.userData.atlas }
  return reduced
}

// Keep the live stage and its cached geometry intact even if export fails.
export async function gameBinary(model, budget, reduce) {
  if (!Number.isInteger(budget) || budget < 1) throw Error('Set a positive integer triangle budget')
  const nodes = model.doc.nodes.filter((n) => n.kind === 'mesh')
  const triangles = (g) => (g.index ?? g.attributes.position).count / 3
  const total = nodes.reduce((sum, n) => sum + triangles(model.objects[n.id].geometry), 0)
  if (!reduce || total <= budget || model.players?.length) {
    const skip = reduce && total > budget ? 'Cached simulations keep their full topology.' : null
    return { raw: await exportAsset(model, 'glb'), total, skip }
  }
  if (!simplify.supported)
    throw Error('Mesh reduction needs WebAssembly. Turn off mesh reduction to continue.')
  await simplify.ready
  const temp = build(model.doc)
  try {
    // Locked borders and small meshes can absorb an entire first pass.
    // Retry from the source with the measured deficit, never from a lossy LOD.
    let ratio = (budget / total) * 0.97
    let previous = total
    for (let pass = 0; pass < 4; pass++) {
      const reduced = new Map()
      let count = 0
      for (const n of nodes) {
        const src = model.objects[n.id],
          dst = temp.objects[n.id],
          g = src.geometry
        if (!reduced.has(g)) {
          const result = reduceMesh(g, Math.floor(triangles(g) * ratio))
          reduced.set(g, result === g ? g.clone() : result)
        }
        dst.geometry.dispose()
        dst.material = src.material
        dst.geometry = reduced.get(g)
        count += triangles(dst.geometry)
      }
      if (count <= budget || (count >= previous && pass > 0)) break
      previous = count
      ratio *= (0.97 * budget) / count
    }
    return { raw: await exportAsset(temp, 'glb'), total }
  } finally {
    dispose(temp)
  }
}
