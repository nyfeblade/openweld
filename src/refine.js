import { regionSelector, transition, radial } from './adaptive.js'
import * as T from 'three'
// Midpoint subdivision keeps the original sample points, including UV splits.
// Blend skin influences on each edge, pruning to four before normalizing.
const rows = (a) =>
  Array.from({ length: a.count }, (_, i) => Array.from({ length: a.itemSize }, (_, j) => a.getComponent(i, j)))
function blend(a, b) {
  const m = new Map()
  for (let [id, w] of [...a, ...b]) m.set(id, (m.get(id) || 0) + w)
  const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4),
    total = top.reduce((sum, x) => sum + x[1], 0)
  return top.map(([id, v]) => [id, v / total])
}
function mid(p, q) {
  return p.map((x, i) => (x + q[i]) * 0.5)
}
function sample(data, w, h, u, v) {
  const a = u * w - 0.5,
    b = v * h - 0.5,
    x = Math.floor(a),
    y = Math.floor(b)
  const get = (i, j) => data[(((j % h) + h) % h) * w + (((i % w) + w) % w)] / 255
  const mix = (a, b, v) => a * (1 - v) + b * v
  return mix(mix(get(x, y), get(x + 1, y), a - x), mix(get(x, y + 1), get(x + 1, y + 1), a - x), b - y)
}
export function refine(
  node,
  material,
  g,
  { levels = 1, height, strength = 0.001, midlevel = 0.5, region } = {},
) {
  if (
    region &&
    (!Array.isArray(region.center) ||
      region.center.length !== 3 ||
      !region.center.every(Number.isFinite) ||
      !(region.radius > 0) ||
      !Number.isFinite(region.radius))
  )
    throw Error('Invalid local brush')
  const count = (g.index || g.attributes.position).count
  if (!Number.isInteger(levels) || levels < 0 || levels > (region ? 7 : 4) || (!levels && !height))
    throw Error('Use 1–' + (region ? 7 : 4) + ' subdivision passes, or 0 with a height map')
  if (!region && count * 4 ** levels > 4500000) throw Error('Refine a smaller panel or use fewer passes')
  const points = rows(g.attributes.position),
    uv = g.attributes.uv && rows(g.attributes.uv)
  const channels = {}
  for (const [attr, key] of [['owcomb','comb'],['color','colors'],['uv1','uv1']])
    if (g.attributes[attr]) channels[key] = rows(g.attributes[attr])
  const extra = Object.values(channels)
  const shapes = (g.morphAttributes.position || []).map((a, i) => ({
    name: a.name,
    delta: rows(a),
    ...(node.geo.shapes?.[i]?.baked ? { baked: true } : {}),
  }))
  const weights = node.skin?.weights
  if (weights && weights.length !== points.length) throw Error('Check the starting skin weights')
  let idx = g.index ? Array.from(g.index.array) : points.map((_, i) => i)
  for (let j = 0; j < levels; j++) {
    const next = [],
      cache = new Map(),
      N = points.length
    const selected = region && regionSelector(points, idx, region)
    const midpoint = (a, b) => {
      if (selected && !selected(a, b)) return -1
      const key = Math.min(a, b) * N + Math.max(a, b)
      if (cache.has(key)) return cache.get(key)
      let i = points.length
      points.push(mid(points[a], points[b]))
      if (uv) uv.push(mid(uv[a], uv[b]))
      for (const channel of extra) channel.push(mid(channel[a],channel[b]))
      if (weights) weights.push(blend(weights[a], weights[b]))
      for (let s of shapes) s.delta.push(mid(s.delta[a], s.delta[b]))
      cache.set(key, i)
      return i
    }
    for (let j = 0; j < idx.length; j += 3) {
      let a = idx[j],
        b = idx[j + 1],
        c = idx[j + 2],
        d = midpoint(a, b),
        e = midpoint(b, c),
        f = midpoint(c, a)
      transition(next, a, b, c, d, e, f)
      if (next.length > 4500000)
        throw Error('Refinement exceeds 1.5 million triangles on one mesh. Reduce the brush size or depth.')
    }
    idx = next
  }
  if (height) {
    const { width: w, height: h, data } = height
    if (!uv) throw Error('Choose a UV projection before baking relief')
    if (
      !Number.isFinite(strength) ||
      !Number.isFinite(midlevel) ||
      !Number.isInteger(w) ||
      !Number.isInteger(h) ||
      w < 1 ||
      h < 1 ||
      data.length !== w * h ||
      !data.every((v) => Number.isFinite(v) && v >= 0 && v <= 255)
    )
      throw Error('Expected a grayscale image with values from 0 to 255')
    const buf = new T.BufferGeometry()
    buf.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3))
    buf.setIndex(idx)
    buf.computeVertexNormals()
    const normal = buf.attributes.normal,
      tex = new T.Texture()
    tex.repeat.fromArray(material.repeat || [1, 1])
    tex.offset.fromArray(material.offset || [0, 0])
    tex.rotation = ((material.rotation || 0) * Math.PI) / 180
    tex.flipY = material.flipY ?? true
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.updateMatrix()
    const seam = new Map(),
      keys = [],
      q = new T.Vector2(),
      axis = new T.Vector3()
    for (let i = 0; i < points.length; i++) {
      const key = points[i].map((x) => Math.round(x * 1e7)).join('/')
      keys.push(key)
      if (!seam.has(key)) seam.set(key, { dir: new T.Vector3(), total: 0, n: 0 })
      const group = seam.get(key)
      tex.transformUv(q.fromArray(uv[i]))
      group.dir.add(axis.fromBufferAttribute(normal, i))
      group.total += radial(points[i], region) * (sample(data, w, h, q.x, q.y) - midlevel)
      group.n++
    }
    for (const v of seam.values()) v.dir.normalize().multiplyScalar((strength * v.total) / v.n)
    for (let i = 0; i < points.length; i++)
      points[i] = axis.fromArray(points[i]).add(seam.get(keys[i]).dir).toArray()
    buf.dispose()
    tex.dispose()
  }
  node.geo = {
    type: 'mesh',
    vertices: points,
    ...channels,
    indices: idx,
    ...(uv ? { uv } : {}),
    ...(shapes.length ? { shapes } : {}),
  }
}
