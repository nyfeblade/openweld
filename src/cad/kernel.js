import * as C from 'replicad'
import openCascade from 'replicad-opencascadejs'
import exchange from 'occt-import-js'
import { binary } from './binary.js'
import { check, profile } from './profile.js'
import { dxf } from './dxf.js'
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

let kernel, reader
function settings(reading) {
  return {
    instantiateWasm(imports, ready) {
      const module = new WebAssembly.Module(binary(reading)),
        instance = new WebAssembly.Instance(module, imports)
      ready(instance, module)
      return instance.exports
    },
    locateFile: (path) => path,
    print: () => {},
    printErr: () => {},
  }
}
async function init() {
  kernel ??= openCascade(settings(false)).then((oc) => C.setOC(oc))
  await kernel
}
function solid(p) {
  let outline
  if (p.shape === 'rectangle') outline = C.drawRoundedRectangle(p.width, p.height, p.radius)
  else if (p.shape === 'circle') outline = C.drawCircle(p.diameter / 2)
  else {
    const pen = C.draw(p.points[0])
    for (const v of p.points.slice(1)) pen.lineTo(v)
    outline = pen.close()
  }
  for (const [x, y, d] of p.holes) outline = outline.cut(C.drawCircle(d / 2).translate(x, y))
  return outline.sketchOnPlane('XY').extrude(p.depth)
}
function fingerprint(value) {
  const str = JSON.stringify(value)
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
// CAD XY is the sketch plane. The OpenWeld viewport is Y-up.
function remap(a) {
  const out = []
  for (let i = 0; i < a.length; i += 3) out.push([a[i], a[i + 2], -a[i + 1]])
  return out
}
function mesh(vertices, normals, indices) {
  check(vertices?.length && indices?.length, 'Empty CAD surface')
  return {
    type: 'mesh',
    vertices: remap(vertices),
    ...(normals?.length === vertices.length ? { normals: remap(normals) } : {}),
    indices: Array.from(indices),
  }
}
function unique(ids, source) {
  const label = (source || 'Part').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 94) || 'Part'
  let id = label,
    i = 1
  while (ids.has(id) || id in Object.prototype) id = label + '_' + i++
  ids.add(id)
  return id
}
export async function part(doc, a) {
  const p = structuredClone(profile(a.profile))
  const prev = doc.nodes.find((n) => n.id === a.id)
  if (a.id !== undefined) check(prev?.cad?.profile, 'Choose an existing parametric part to update')
  const id = prev?.id ?? unique(new Set(doc.nodes.map((n) => n.id)), a.name || 'Plate')
  const mat = prev?.mat ?? unique(new Set(Object.keys(doc.materials)), id + '_finish')
  const color = a.color ?? doc.materials[mat]?.color ?? '#72acbf'
  check(/^#[a-f0-9]{6}$/i.test(color), 'Choose an RGB color')
  if (a.position !== undefined)
    check(
      Array.isArray(a.position) && a.position.length === 3 && a.position.every(Number.isFinite),
      'Supply an XYZ position in mm',
    )
  await init()
  const s = solid(p)
  try {
    const volume = C.measureVolume(s),
      area = C.measureArea(s),
      box = s.boundingBox,
      bounds = box.bounds
    box.delete()
    check(volume > 0 && Number.isFinite(volume), 'Profile does not produce a solid')
    const m = s.mesh({ tolerance: 0.018, angularTolerance: 0.16 }),
      geo = mesh(m.vertices, m.normals, m.triangles)
    const n = {
      ...prev,
      id,
      kind: 'mesh',
      mat,
      geo,
      cad: { profile: p, volume, area, bounds, stamp: fingerprint([p, geo]) },
    }
    if (a.position) n.p = remap(a.position)[0]
    return {
      ...doc,
      materials: {
        ...doc.materials,
        [mat]: { roughness: 0.36, metalness: 0.32, ...doc.materials[mat], color },
      },
      nodes: prev ? doc.nodes.map((node) => (node === prev ? n : node)) : [...doc.nodes, n],
    }
  } finally {
    s.delete()
  }
}
function base64(bytes) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}
function assemblyStamp(doc) {
  return fingerprint(
    doc.nodes.map((n) => [n.id, n.parent, n.p, n.r, n.s, n.geo, doc.materials[n.mat]?.color]),
  )
}
// The reader flattens the STEP locations into millimetre vertex positions.
// Keep the bounds in source axes, before any user placement is applied.
function reference(geo) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const [x, y, z] of geo.vertices) {
    const xyz = [x, -z, y]
    for (let j = 0; j < 3; j++) {
      lo[j] = Math.min(lo[j], xyz[j])
      hi[j] = Math.max(hi[j], xyz[j])
    }
  }
  return { stamp: fingerprint(geo), extent: [...lo, ...hi] }
}
export async function importCAD(doc, name, bytes) {
  const ext = name.split('.').pop().toLowerCase()
  check(['step', 'stp', 'iges', 'igs'].includes(ext), 'Choose a STEP or IGES document')
  check(bytes.length > 0 && bytes.length <= 64 * 1024 * 1024, 'Choose a CAD file up to 64 MB')
  reader ??= exchange(settings(true))
  const api = await reader,
    iges = ext.startsWith('i')
  const data = api[iges ? 'ReadIgesFile' : 'ReadStepFile'](bytes, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.001,
    angularDeflection: 0.28,
  })
  check(data.success && data.meshes?.length, 'No readable STEP or IGES surfaces')
  const nodes = [],
    materials = { ...doc.materials },
    ids = new Set(),
    matIDs = new Set(Object.keys(materials)),
    seen = new Set(),
    bodies = []
  const visit = (node, parent) => {
    let group = parent
    if (node.name || parent || node.children.length) {
      group = unique(ids, node.name || 'Assembly')
      nodes.push({ id: group, kind: 'group', parent, cadLabel: node.name || group })
    }
    for (const i of node.meshes) {
      const m = data.meshes[i],
        id = unique(ids, m.name || node.name || 'Body'),
        mat = unique(matIDs, id + '_finish')
      const color = m.color
        ? '#' +
          m.color
            .slice(0, 3)
            .map((c) =>
              Math.round(c * 255)
                .toString(16)
                .padStart(2, '0'),
            )
            .join('')
        : '#a0bcca'
      materials[mat] = { color, roughness: 0.35, metalness: 0.28, double: true }
      const geo = mesh(m.attributes.position.array, m.attributes.normal?.array, m.index.array)
      const n = { id, parent: group, kind: 'mesh', mat, cadLabel: m.name || id, geo }
      if (!iges) {
        n.cadBody = bodies.length
        bodies.push(reference(geo))
      }
      nodes.push(n)
      seen.add(i)
    }
    for (const child of node.children) visit(child, group)
  }
  visit(data.root)
  const rest = data.meshes.map((_, i) => i).filter((i) => !seen.has(i))
  if (rest.length) visit({ name: 'Bodies', meshes: rest, children: [] })
  const next = { ...doc, nodes, materials, name: name.replace(/\.[^.]+$/, '') }
  next.cadSource = {
    name,
    format: iges ? 'iges' : 'step',
    original: base64(bytes),
    stamp: assemblyStamp(next),
    bodies,
  }
  return next
}
function place(s, node, doc) {
  let n = node
  const m = new Matrix4(),
    visited = new Set()
  while (n) {
    check(!visited.has(n), 'Circular assembly')
    visited.add(n)
    const q = new Quaternion().setFromEuler(new Euler(...(n.r ?? [0, 0, 0]).map((a) => (a * Math.PI) / 180)))
    m.premultiply(
      new Matrix4().compose(new Vector3(...(n.p ?? [0, 0, 0])), q, new Vector3(...(n.s ?? [1, 1, 1]))),
    )
    n = n.parent ? doc.nodes.find((x) => x.id === n.parent) : null
  }
  const toCAD = new Matrix4().makeRotationX(Math.PI / 2)
  m.premultiply(toCAD).multiply(toCAD.clone().invert())
  const pos = new Vector3(),
    rot = new Quaternion(),
    scale = new Vector3()
  m.decompose(pos, rot, scale)
  const checkMatrix = new Matrix4().compose(pos, rot, scale)
  check(
    scale.x > 0 &&
      Math.abs(scale.x - scale.y) + Math.abs(scale.x - scale.z) < 1e-7 &&
      m.elements.every((v, i) => Math.abs(v - checkMatrix.elements[i]) < 1e-6),
    'Use part dimensions instead of a mirrored, sheared or non-uniform scale',
  )
  if (Math.abs(scale.x - 1) > 1e-8) s = s.scale(scale.x, [0, 0, 0])
  const axis = new Vector3(rot.x, rot.y, rot.z)
  if (axis.length() > 1e-8)
    s = s.rotate((Math.atan2(axis.length(), rot.w) * 360) / Math.PI, [0, 0, 0], axis.normalize().toArray())
  return s.translate(pos.toArray())
}
const original = (source) => Uint8Array.from(atob(source.original), (c) => c.charCodeAt(0))

// Reload the original B-rep, never a fitted surface. Two separate readers
// can enumerate solids in different orders. Require a unique, one-to-one
// correspondence and refuse documents containing unaccounted-for faces.
async function originalSolids(source) {
  const root = await C.importSTEP(new Blob([original(source)]))
  const bodies = root.solids
  const unique =
    'STEP needs one uniquely identifiable closed solid per imported body. Save the edited scene as an OpenWeld project.'
  const faceCount = (s) => {
    const faces = s.faces
    for (const f of faces) f.delete()
    return faces.length
  }
  try {
    check(
      bodies.length === source.bodies.length &&
        faceCount(root) === bodies.reduce((sum, b) => sum + faceCount(b), 0),
      unique,
    )
    const bounds = bodies.map((b) => {
      const box = b.boundingBox
      try {
        return box.bounds.flat()
      } finally {
        box.delete()
      }
    })
    const used = new Set()
    return source.bodies.map(({ extent }) => {
      const eps = 0.0001 + 0.002 * Math.hypot(...extent.slice(0, 3).map((x, i) => extent[i + 3] - x))
      const matches = []
      for (const [i, box] of bounds.entries())
        if (box.every((v, j) => Math.abs(v - extent[j]) <= eps)) matches.push(i)
      check(matches.length === 1 && !used.has(matches[0]), unique)
      used.add(matches[0])
      return bodies[matches[0]]
    })
  } catch (err) {
    for (const b of bodies) b.delete()
    throw err
  } finally {
    root.delete()
  }
}

export async function exportCAD(doc, ext, { part: selection, dimensions = true } = {}) {
  const fmt = { stp: 'step', igs: 'iges' }[ext] ?? ext
  check(['step', 'iges', 'dxf'].includes(fmt), 'Choose STEP, IGES or DXF')
  const source = doc.cadSource
  if (!selection && source?.format === fmt && assemblyStamp(doc) === source.stamp) return original(source)
  const items = doc.nodes.filter((n) => n.kind === 'mesh' && (!selection || n.id === selection))
  check(fmt !== 'iges', 'IGES export requires an unchanged IGES source')
  check(items.length, 'Select at least one part')
  let needsSource = false
  for (const n of items) {
    if (n.cad?.profile)
      check(
        fingerprint([n.cad.profile, n.geo]) === n.cad.stamp,
        'Mesh changed. Rebuild ' + n.id + ' from its dimensions before CAD export.',
      )
    else {
      check(
        fmt === 'step' && source?.format === 'step' && source.bodies?.[n.cadBody],
        'Choose a dimensioned part or an unchanged source assembly. Mesh edits cannot be written as analytic solids.',
      )
      check(
        fingerprint(n.geo) === source.bodies[n.cadBody].stamp,
        'The imported mesh must remain unchanged. Use part transforms to reposition it.',
      )
      needsSource = true
    }
  }
  if (fmt === 'dxf') {
    check(items.length === 1, 'Select one part for profile DXF export')
    return dxf(items[0].cad.profile, dimensions)
  }
  await init()
  const shapes = [],
    bodies = needsSource ? await originalSolids(source) : []
  try {
    for (const n of items) {
      const body = n.cad?.profile ? solid(profile(n.cad.profile)) : bodies[n.cadBody].clone()
      shapes.push({ shape: place(body, n, doc), name: n.id, color: doc.materials[n.mat].color })
    }
    const blob = C.exportSTEP(shapes, { unit: 'MM', modelUnit: 'MM' })
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    for (const { shape } of shapes) shape.delete()
    for (const b of bodies) b.delete()
  }
}
