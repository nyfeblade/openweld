import { assert, production, validateProduction } from './plan.js'
const copy = structuredClone
export const categories = ['track', 'cue', 'graphic', 'effect', 'material', 'model', 'motion']
function collection(p, type, track) {
  return type === 'cue'
    ? p.tracks.find((t) => t.id === track)?.cues
    : p[{ track: 'tracks', effect: 'effects', graphic: 'graphics' }[type]]
}
export function capture(s, { id, kind, source, track, name }) {
  const p = (s.production ??= production(s))
  assert(categories.includes(kind), 'Choose an asset type')
  let data
  if (kind === 'material') data = s.materials[source]
  else if (kind === 'motion') data = s.clips.find((c) => c.name === source)
  else if (kind === 'model') {
    const ids = new Set([source])
    for (let n = -1; n !== ids.size;) {
      n = ids.size
      for (const node of s.nodes) if (ids.has(node.parent)) ids.add(node.id)
    }
    const nodes = s.nodes.filter((n) => ids.has(n.id))
    assert(nodes.length, 'Select a model root')
    assert(
      !nodes.some((n) => n.skin || n.simulation),
      'Capture static parts or export the whole animated project',
    )
    const materials = Object.fromEntries(nodes.filter((n) => n.mat).map((n) => [n.mat, s.materials[n.mat]]))
    data = { root: source, nodes, materials }
  } else data = collection(p, kind, track)?.find((a) => a.id === source)
  assert(data && typeof data === 'object', 'No ' + kind + ' named ' + source)
  assert(!p.library.some((a) => a.id === id), 'Choose a unique library ID')
  p.library.push({ id, kind, name: name || source, data: copy(data) })
}
export function instantiate(s, { id, to, track, time, node }) {
  const p = (s.production ??= production(s))
  const a = p.library.find((a) => a.id === id)
  assert(a && categories.includes(a.kind), 'Missing library item')
  assert(
    typeof to === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(to) && !(to in Object.prototype),
    'Choose a valid new ID',
  )
  const d = copy(a.data)
  if (a.kind === 'material') {
    assert(!Object.hasOwn(s.materials, to), 'Material already exists')
    s.materials[to] = d
    if (node) {
      const target = s.nodes.find((n) => n.id === node && n.kind === 'mesh')
      assert(target, 'Choose a mesh for the material')
      target.mat = to
    }
  } else if (a.kind === 'motion') {
    assert(!s.clips.some((c) => c.name === to), 'Clip already exists')
    s.clips.push({ ...d, name: to })
  } else if (a.kind === 'model') {
    const map = new Map(d.nodes.map((n) => [n.id, n.id === d.root ? to : to + '_' + n.id]))
    for (const [id, mat] of Object.entries(d.materials)) {
      assert(!Object.hasOwn(s.materials, to + '_' + id), 'Choose a different model ID')
      s.materials[to + '_' + id] = mat
    }
    for (const n of d.nodes) {
      const dest = { ...n, id: map.get(n.id), parent: n.id === d.root ? (node ?? null) : map.get(n.parent) }
      if (n.mat) dest.mat = to + '_' + n.mat
      s.nodes.push(dest)
    }
  } else {
    const arr = collection(p, a.kind, track)
    assert(arr, 'Select a destination track')
    if (time != null && a.kind !== 'track') Object.assign(d, { time, trigger: 'time' })
    if (node && a.kind !== 'track') d.node = node
    arr.push({ ...d, id: to })
  }
}
export function libraryJSON(p) {
  return JSON.stringify({ format: 'OpenWeld.Library', version: 1, items: p.library })
}
export function importLibrary(p, json) {
  const doc = JSON.parse(json)
  assert(
    ['OpenWeld.Library', 'Voidweld.Library'].includes(doc?.format) &&
      doc.version === 1 &&
      Array.isArray(doc.items),
    'Choose a OpenWeld library',
  )
  for (const item of doc.items)
    assert(
      item && categories.includes(item.kind) && item.data && typeof item.data === 'object',
      'Invalid asset',
    )
  return validateProduction({ ...p, library: [...p.library, ...doc.items] })
}
export function inspection(s, plan, report = {}, stats = {}) {
  const issues = [...(report.issues ?? plan.issues)]
  const unused = new Set(Object.keys(s.materials))
  const nodes = new Set(s.nodes.map((n) => n.id))
  for (const n of s.nodes) if (n.mat) unused.delete(n.mat)
  for (const c of s.clips)
    for (const part of c.assembly?.parts ?? [])
      if (!nodes.has(part.id)) issues.push('Rebuild ' + c.name + ' after removing ' + part.id)
  for (const g of plan.graphics) {
    const ext = ['title', 'label'].includes(g.kind) ? g.text.length * 0.32 : g.kind === 'panel' ? 1.36 : 0.5
    if (
      Math.min(g.x ?? 0.5, 1 - (g.x ?? 0.5)) * 1920 < ext * (g.size ?? 48) ||
      Math.min(g.y ?? 0.5, 1 - (g.y ?? 0.5)) * 1080 < (g.size ?? 48) * 0.55
    )
      issues.push(g.id + ' may extend past the frame')
  }
  for (const item of plan.tracks.flatMap((t) => t.cues))
    if (item.time + item.duration > plan.seconds + 0.02 && !plan.loop)
      issues.push(item.id + ' extends past the edit')
  return {
    scene: s.name,
    clip: plan.clip,
    mode: plan.mode,
    seconds: plan.seconds,
    tracks: plan.tracks.length,
    cues: plan.tracks.reduce((n, t) => n + t.cues.length, 0),
    effects: plan.effects.length,
    graphics: plan.graphics.length,
    nodes: nodes.size,
    materials: Object.keys(s.materials).length,
    unusedMaterials: [...unused],
    triangles: stats.triangles,
    vertices: stats.vertices,
    peakDB: report.peakDB,
    rmsDB: report.rmsDB,
    trimDB: report.trimDB,
    clipped: report.clipped,
    balanceDB: report.balanceDB,
    correlation: report.correlation,
    dcDB: report.dcDB,
    audible: report.audible,
    issues: [...new Set([...issues, ...(stats.issues ?? [])])],
  }
}
