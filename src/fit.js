// Each zone contains rest-space horizontal cross sections [height,width,depth,
// vertical correction, horizontal shift]. Sections are linear between landmarks.
// Apply to an unrotated Y-up rig before baking animation or custom bind inverses.
export function refit(doc, zones) {
  const index = new Map(doc.nodes.map((n) => [n.id, n]))
  const origin = [0, 0, 0],
    add = (p, q) => p.map((x, i) => x + q[i]),
    sub = (p, q) => p.map((x, i) => x - q[i])
  const source = new Map(),
    dest = new Map()
  function rest(n) {
    if (!n) return origin
    if (!source.has(n)) source.set(n, add(n.p || origin, rest(index.get(n.parent))))
    return source.get(n)
  }
  for (const n of doc.nodes) rest(n)
  const fields = Object.create(null)
  for (let [name, keys] of Object.entries(zones)) {
    if (
      !Array.isArray(keys) ||
      !keys.length ||
      keys.some(
        (k, i) =>
          !Array.isArray(k) ||
          k.length < 3 ||
          !k.every(Number.isFinite) ||
          k[1] <= 0 ||
          k[2] <= 0 ||
          (i && k[0] <= keys[i - 1][0]),
      )
    )
      throw Error('Invalid section in ' + name)
    fields[name] = ([x, y, z]) => {
      let i = 0
      while (i < keys.length - 1 && keys[i + 1][0] < y) i++
      const a = keys[i],
        b = keys[i + 1] || a,
        t = b === a ? 0 : Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])))
      const at = (j) => (a[j] || 0) * (1 - t) + (b[j] || 0) * t
      return [x * at(1) + at(4), y + at(3), z * at(2)]
    }
  }
  const zone = (n) => n?.fitZone
  const anchor = (n) => (n ? dest.get(n) : origin)
  function moved(n) {
    if (!n) return origin
    if (dest.has(n)) return dest.get(n)
    const parent = index.get(n.parent)
    const f = fields[zone(n)],
      p = f ? f(rest(n)) : add(moved(parent), n.p || origin)
    dest.set(n, p)
    return p
  }
  for (let n of doc.nodes) moved(n)
  for (let n of doc.nodes) {
    const f = fields[zone(n)]
    if (!f) continue
    const old = rest(n),
      now = anchor(n),
      p = sub(now, anchor(index.get(n.parent)))
    const change = sub(p, n.p || origin)
    n.p = p
    for (const c of doc.clips) for (let k of c.keys[n.id] || []) if (k.p) k.p = add(k.p, change)
    if (!n.geo || !f) continue
    const g = n.geo
    if (n.skin?.inverses) throw Error('Refit before binding imported skins')
    const map = (v) => sub(f(add(v, old)), now)
    if (g.vertices) {
      if (n.r?.some(Boolean) || n.s?.some((x) => x !== 1))
        throw Error('Bake transforms and shapes before refitting ' + n.id)
      if (!Array.isArray(g.vertices[0]))
        g.vertices = Array.from({ length: g.vertices.length / 3 }, (_, i) => g.vertices.slice(i * 3, i * 3 + 3))
      if (g.normals && Array.isArray(g.normals[0])) g.normals = g.normals.flat()
      for (let shape of g.shapes || [])
        if (shape.delta)
          shape.delta = shape.delta.map((d, i) => sub(map(add(g.vertices[i], d)), map(g.vertices[i])))
      g.vertices = g.vertices.map(map)
      if (g.normals)
        for (let i = 0; i < g.normals.length; i += 3) {
          const [x, y, z] = add(g.vertices[i / 3], now),
            dx = f([1, y, z])[0] - f([0, y, z])[0],
            dz = f([x, y, 1])[2]
          const nx = g.normals[i] / dx,
            ny = g.normals[i + 1],
            nz = g.normals[i + 2] / dz,
            len = Math.hypot(nx, ny, nz) || 1
          g.normals[i] = nx / len
          g.normals[i + 1] = ny / len
          g.normals[i + 2] = nz / len
        }
    } else if (g.points && g.type === 'tube') g.points = g.points.map(map)
    else {
      const a = n.s || [1, 1, 1]
      n.s = a.map((v, i) => v * (i === 1 ? 1 : map([1, 0, 1])[i]))
    }
  }
}

// The example human declares its landmarks in metres and labels its surfaces
// with the cage that drives them. A fitted document stays editable.
export const measures = {
  head: 'Head size',
  shoulders: 'Shoulder width',
  chest: 'Chest width',
  waist: 'Waist width',
  hips: 'Hip width',
  palms: 'Hand size',
}
export function proportions(doc, values) {
  if (!doc.figure) throw Error('Select a figure with a fitting profile')
  const old = doc.figure.values || {},
    s = {}
  for (let k in measures) {
    let value = values[k] ?? old[k] ?? 1
    if (!(Number.isFinite(value) && value >= 0.85 && value <= 1.15))
      throw Error('Use 85–115% for ' + measures[k])
    s[k] = value / (old[k] || 1)
  }
  const { waist: w, hips: h, shoulders: a, chest: c } = s
  const { hip, waist, chest, shoulder, neck, head, wrists } = doc.figure
  const zones = {
    core: [
      [hip - 0.152, 1, 1],
      [hip - 0.045, h, 1],
      [hip, h, 1],
      [waist, w, 1],
      [chest, c, 1],
      [shoulder, a, 1],
      [neck, 1, 1],
    ],
  }
  for (let x of [-1, 1]) {
    const k = x > 0 ? 'L' : 'R'
    zones['arm' + k] = [
      [hip - 0.22, 1, 1, 0, x * 0.17 * (h - 1)],
      [hip, 1, 1, 0, x * 0.17 * (h - 1)],
      [waist, 1, 1, 0, x * 0.119 * (w - 1)],
      [chest, 1, 1, 0, x * 0.156 * (c - 1)],
      [shoulder, 1, 1, 0, x * 0.16 * (a - 1)],
    ]
    zones['leg' + k] = [
      [hip - 0.37, 1, 1],
      [hip - 0.122, h, 1],
      [hip, h, 1],
    ]
  }
  refit(doc, zones)
  for (let id of [head, ...wrists]) {
    const bone = doc.nodes.find((n) => n.id === id)
    if (!bone) throw Error('Missing landmark ' + id)
    const ratio = id === head ? s.head : s.palms
    bone.s = (bone.s || [1, 1, 1]).map((v) => v * ratio)
    for (let c of doc.clips) for (let key of c.keys[id] || []) if (key.s) key.s = key.s.map((v) => v * ratio)
  }
  doc.figure.values = { ...old, ...values }
}
