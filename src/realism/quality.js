import { gridResolution } from './forms.js'
import * as T from 'three'
import { build, dispose, pose, applyOps } from '../engine.js'
import { anglerfish } from './angler.js'
import { finishes } from '../finish.js'

const profiles = {
  animal: [
    'Shape the rib cage, cranium and tapered limbs around joint landmarks. Recess sockets and continue skin across hinges.',
    'Add oriented pores, folds and wet transitions. Vary paired features and slender extremities.',
    'Check bite, eye seating, weight shifts, breathing and joint volume in extreme poses.',
  ],
  human: [
    'Place major joints and facial planes first. Check eye spacing, mouth corners and skull proportions.',
    'Layer lids, tear line, iris, follicles, fabric weave and small skin relief.',
    'Inspect blinks, lip closure, shoulder volume and cloth clearance through the action.',
  ],
  plant: [
    'Set a branching hierarchy and taper from stem to tip. Vary phyllotaxis and avoid repeated silhouettes.',
    'Add fine venation, curved edges, translucency and developing growth.',
    'Check stem junctions and tip movement with a back light.',
  ],
  product: [
    'Set scale and wall thickness. Build cutouts, mating surfaces, chamfers and fitted assemblies.',
    'Separate coatings, polished faces, grain direction and micro scratches.',
    'Check seams, bevel highlights, fastener seating and pivot clearances.',
  ],
  general: [
    'Match key cross sections and negative spaces to the brief. Place landmarks and attachment points.',
    'Separate substrate, finish, local wear, surface relief and roughness.',
    'Check support, intersections and joint positions from opposing angles.',
  ],
}
export function plan({
  subject,
  profile,
  motion,
  landmarks = [],
  contacts = [],
  proportions = [],
  focus,
  clip,
  pixels = 1800,
} = {}) {
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 500)
    throw Error('Supply a subject in 1–500 characters')
  const fish = /\b(angler[ -]?fish|black seadevil)\b/i.test(subject)
  const type =
    profile ??
    (fish ||
    /\b(animal|fish|creature|mammal|whale|cat|dog|bird|dragon|frog|lizard|shark|insect|horse|reptile|crab|gecko|octopus|snake)\b/i.test(
      subject,
    )
      ? 'animal'
      : /\b(person|portrait|face|human|woman|man)\b/i.test(subject)
        ? 'human'
        : /\b(flower|plant|stem|leaf|tree|dandelion)\b/i.test(subject)
          ? 'plant'
          : /\b(machine|product|watch|car|headphone|camera|phone|vase|chair|bottle|lamp|metal|desk|ring)\b/i.test(
                subject,
              )
            ? 'product'
            : 'general')
  if (!Object.hasOwn(profiles, type)) throw Error('Choose animal, human, product, plant or general')
  const animated =
    motion ?? (type === 'animal' || type === 'human' || /\b(animated|moving|rigged)\b/i.test(subject))
  if (typeof animated !== 'boolean') throw Error('motion must be boolean')
  const id = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(x) && !(x in Object.prototype)
  const list = (a, fn) => Array.isArray(a) && a.length <= 128 && a.every(fn)
  const point = (x) =>
    id(x?.id) && (x.vertex === undefined || (Number.isSafeInteger(x.vertex) && x.vertex >= 0))
  if (
    !list(landmarks, id) ||
    !list(contacts, (c) => point(c?.a) && point(c.b) && Number.isFinite(c.max) && c.max >= 0) ||
    !list(
      proportions,
      (c) =>
        id(c?.id) &&
        list(c.axes, (a) => ['x', 'y', 'z'].includes(a)) &&
        c.axes.length === 2 &&
        [c.min, c.max].every(Number.isFinite) &&
        c.min >= 0 &&
        c.min <= c.max,
    ) ||
    (focus != null && !id(focus)) ||
    (clip != null && typeof clip !== 'string')
  )
    throw Error('Invalid landmark, focus, contact or proportion constraint')
  if (!Number.isInteger(pixels) || pixels < 256 || pixels > 8192) throw Error('Use a 256–8192 pixel target')
  const brief = {
    subject,
    profile: type,
    motion: animated,
    landmarks,
    contacts,
    proportions,
    focus,
    clip,
    pixels,
  }
  const [form, surface, check] = profiles[type]
  return {
    brief,
    generator: fish && type === 'animal' ? 'anglerfish' : null,
    steps: [
      form,
      'Use anatomy sections with localized forms, tapered sweeps, or a custom UV mesh. Keep creases and thin membranes intentional.',
      surface,
      animated
        ? 'Bind a rig, animate the joints and check deformation in motion.'
        : 'Check contact shadows and edges in raking light.',
      check,
      'Read the findings and view the proof sheet. Fix the largest visible discrepancy first. Re-render after each change until the brief is met or report the unresolved limitation.',
    ],
    tools: {
      sections: {
        type: 'anatomy',
        rings: [
          [-1, 0.08, 0.07],
          [0, 0.54, 0.44],
          [1, 0.11, 0.08],
        ],
        forms: [[0.55, 0.25, 0.2, 0.1, 0.07]],
      },
      taper: {
        type: 'sweep',
        points: [
          [0, 0, 0],
          [0, 0.3, 0.1],
          [0.25, 0.78, 0],
        ],
        radii: [0.12, 0.07, 0.008],
      },
      rig: {
        op: 'rigChain',
        id: 'Spine',
        meshes: ['Body'],
        points: [
          [0, -1, 0],
          [0, 0, 0],
          [0, 1, 0],
        ],
        axis: 2,
        degrees: 8,
        cycles: 2,
      },
    },
    next: fish
      ? 'Use build on an empty scene to generate the procedural specimen.'
      : 'Design a subject-specific scene using operations. Supply those operations and constraints to build. Use review for an existing scene.',
  }
}

// Weld positions for inspection only. UV and hard normal splits stay in the authored mesh.
function topology(g) {
  const p = g.attributes.position,
    idx = g.index?.array,
    n = idx?.length ?? p.count
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  const diag = g.boundingBox.getSize(v).length() || 1,
    eps = diag * 1e-7
  const welded = new Uint32Array(p.count),
    map = new Map(),
    edges = new Map()
  for (let i = 0; i < p.count; i++) {
    const k =
      Math.round(p.getX(i) / eps) + ',' + Math.round(p.getY(i) / eps) + ',' + Math.round(p.getZ(i) / eps)
    if (!map.has(k)) map.set(k, map.size)
    welded[i] = map.get(k)
  }
  let collapsed = 0,
    open = 0,
    nonManifold = 0,
    reversed = 0
  const link = (x, y) => {
    const k = Math.min(x, y) * p.count + Math.max(x, y),
      e = edges.get(k) ?? 0
    edges.set(k, e + (x < y ? 65537 : 65535))
  }
  for (let i = 0; i < n; i += 3) {
    const x = idx ? idx[i] : i,
      y = idx ? idx[i + 1] : i + 1,
      z = idx ? idx[i + 2] : i + 2
    a.fromBufferAttribute(p, x)
    b.fromBufferAttribute(p, y)
    c.fromBufferAttribute(p, z)
    if (
      b.sub(a).cross(c.sub(a)).lengthSq() < eps ** 4 ||
      welded[x] === welded[y] ||
      welded[x] === welded[z] ||
      welded[y] === welded[z]
    ) {
      collapsed++
      continue
    }
    link(welded[x], welded[y])
    link(welded[y], welded[z])
    link(welded[z], welded[x])
  }
  for (const value of edges.values()) {
    const count = Math.round(value / 65536)
    if (count === 1) open++
    else if (count > 2) nonManifold++
    else if (value !== 131072) reversed++
  }
  return { collapsed, open, nonManifold, reversed }
}
const curves = ['sphere', 'cone', 'capsule', 'torus', 'tube', 'sweep', 'cylinder', 'anatomy', 'lathe', 'loft']
const primitives = ['sphere', 'ico', 'box', 'cone', 'cylinder', 'capsule', 'round', 'torus', 'plane']
function intent(n, profile) {
  const name = n.mat + ' ' + n.id
  if (/eye|lens|glass|cornea|bulb|pupil|mirror|light|chrome|liquid|enamel|water|polished/i.test(name))
    return null
  if (/leather/i.test(name)) return 'Leather'
  if (/wood|walnut|oak/i.test(name)) return 'Walnut'
  if (/steel|brushed|alumini?um|brass|metal/i.test(name)) return 'Brushed'
  if (/stone|granite|rock/i.test(name)) return 'Stone'
  if (/fabric|canvas|cloth|cotton/i.test(name)) return 'Linen'
  if (/hide|skin|body|dermis|integument/i.test(name) && profile === 'animal') return 'Mottled hide'
  if (profile === 'human' && /face|body|skin|hand/i.test(name)) return 'Skin pores'
  if (profile === 'plant' && /leaf|stem|petal/i.test(name)) return 'Cuticle'
  if (/paint|polymer|plastic|rubber/i.test(name)) return 'Scuffed'
  return null
}
function landmarks(model, clip, brief, frames, add) {
  const point = (a) => {
    const o = model.objects[a.id]
    if (!o) return null
    if (a.vertex == null) return o.getWorldPosition(new T.Vector3())
    if (!o.isMesh || a.vertex >= o.geometry.attributes.position.count) return null
    return o.getVertexPosition(a.vertex, new T.Vector3()).applyMatrix4(o.matrixWorld)
  }
  const gaps = brief.contacts.map(() => ({ gap: 0, frame: 0 }))
  let bounds
  for (const frame of frames) {
    pose(model, clip, frame)
    const bb = new T.Box3().setFromObject(model.root, true)
    if (!bb.isEmpty() && !bb.getSize(new T.Vector3()).toArray().every(Number.isFinite))
      throw Error('Nonfinite pose at frame ' + frame)
    if (frame === 0) bounds = bb
    for (const [i, test] of brief.contacts.entries()) {
      const a = point(test.a),
        b = point(test.b)
      const gap = a && b ? a.distanceTo(b) : Infinity
      if (gap > gaps[i].gap) gaps[i] = { frame, gap }
    }
  }
  for (const [i, { a, b, max }] of brief.contacts.entries()) {
    const { gap, frame } = gaps[i]
    if (gap > max)
      add(
        'contact',
        a.id + ' / ' + b.id,
        Number.isFinite(gap)
          ? 'Gap ' +
              gap.toPrecision(4) +
              ' exceeds ' +
              max +
              ' at frame ' +
              frame +
              '. Refit the junction or blend weights.'
          : 'Missing attachment or vertex. Check the binding.',
      )
  }
  pose(model, clip, 0)
  for (const { id, axes, min, max } of brief.proportions) {
    const o = model.objects[id]
    const size = o && new T.Box3().setFromObject(o, true).getSize(new T.Vector3())
    const ratio = size ? size[axes[0]] / size[axes[1]] : NaN
    if (!Number.isFinite(ratio) || ratio < min || ratio > max)
      add(
        'proportion',
        id,
        axes.join('/') +
          ' is ' +
          (Number.isFinite(ratio) ? ratio.toFixed(3) : 'undefined') +
          '. Adjust the silhouette to ' +
          min +
          '–' +
          max +
          '.',
      )
  }
  return { bounds, gaps }
}
export function assess(doc, options = doc.realism || { subject: doc.name }) {
  const { brief, steps } = plan(options)
  const model = build(doc)
  try {
    const clip = brief.clip ? doc.clips.find((c) => c.name === brief.clip) : doc.clips[0]
    if (!clip) throw Error('Unknown review clip')
    const issues = [],
      fixes = [],
      surfaces = [],
      materials = new Set()
    const add = (code, id, action, level = 'repair') => issues.push({ code, id, action, level })
    const frames = brief.motion
      ? [...new Set([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((f) => Math.round(clip.end * f)))]
      : [0]
    const { bounds, gaps } = landmarks(model, clip, brief, frames, add)
    const diagonal = bounds.getSize(new T.Vector3()).length() || 1
    for (const id of brief.landmarks)
      if (!model.objects[id]?.visible) add('landmark', id, 'Build or reveal this missing landmark.')
    let tri = 0,
      bones = 0,
      skins = 0,
      detailed = 0,
      largest = 0,
      largestPrimitive = 0,
      mapped = 0,
      checked = 0
    for (const n of doc.nodes) {
      const o = model.objects[n.id]
      if (o.isBone) bones++
      if (!o.isMesh || !o.visible) continue
      if (n.skin) skins++
      const g = o.geometry,
        id = n.id,
        m = doc.materials[n.mat],
        t = n.geo.type
      const count = (g.index || g.attributes.position).count / 3
      tri += count
      const size = new T.Box3().setFromObject(o, true).getSize(new T.Vector3()).length()
      largest = Math.max(largest, size)
      if (primitives.includes(t)) largestPrimitive = Math.max(largestPrimitive, size)
      else if (!['plane', 'text'].includes(t)) detailed = Math.max(detailed, size)
      const significant = size / diagonal > 0.126
      const surface = { id, triangles: count }
      if (count <= 350000 && checked + count <= 1100000) {
        const topo = topology(g)
        checked += count
        Object.assign(surface, topo)
        if (topo.collapsed || topo.nonManifold || topo.reversed)
          add(
            'topology',
            id,
            topo.collapsed +
              ' collapsed faces, ' +
              topo.nonManifold +
              ' non-manifold edges, ' +
              topo.reversed +
              ' winding conflicts. Repair the source mesh.',
          )
        if (
          topo.collapsed > 0 &&
          topo.collapsed < count &&
          t === 'mesh' &&
          !n.simulation &&
          !n.geo.flat &&
          !n.geo.subdivide &&
          !n.geo.smooth
        )
          fixes.push({ op: 'cleanFaces', id })
        if (topo.open && !m.double && significant)
          add(
            'boundary',
            id,
            'Inspect ' +
              topo.open +
              ' open edges. Cap solid objects or mark an intentional sheet double-sided.',
            'inspect',
          )
      } else
        add('topology-budget', id, 'Full edge audit skipped for size. Inspect in smaller parts.', 'inspect')
      surfaces.push(surface)
      if (
        !g.attributes.normal.array.every(Number.isFinite) ||
        (g.attributes.uv && !g.attributes.uv.array.every(Number.isFinite))
      )
        add('attribute', id, 'Rebuild nonfinite normals or UV coordinates.')
      const texture =
        (m.finish && m.finish !== 'Plain' && finishes.includes(m.finish)) ||
        Object.keys(m).some((k) => /map$/i.test(k) && m[k])
      if (texture && g.attributes.uv && significant) mapped++
      if (texture && !g.attributes.uv) {
        add('uv', id, 'Map the textured surface. Inspect the projection at the seam.')
        if (!n.geo.project) fixes.push({ op: 'geo', id, props: { project: 'cylindrical' } })
      }
      if (!significant) continue
      if (!texture && !materials.has(n.mat) && !m.emissive) {
        materials.add(n.mat)
        const finish = intent(n, brief.profile)
        if (finish && g.attributes.uv && (!m.finish || m.finish === 'Plain')) {
          add('material', id, 'Add subtle ' + finish + ' color and relief variation.')
          fixes.push({ op: 'material', id: n.mat, props: { finish, amount: 0.54, normalGain: 0.52 } })
        }
      }
      const pinned = brief.contacts.some(({ a, b }) => [a, b].some((pt) => pt.id === id && pt.vertex != null))
      const change =
        !pinned &&
        !n.skin &&
        !n.simulation &&
        !n.geo.shapes?.length &&
        !n.geo.subdivide &&
        !n.geo.flat &&
        !n.geo.smooth
      if (change && ['anatomy', 'sweep'].includes(t)) {
        const q = gridResolution(o, n.geo, diagonal / brief.pixels)
        if (q && q.error > 1.25) {
          surface.estimatedPixels = +q.error.toFixed(3)
          add(
            'sampling',
            id,
            'Estimated curve error is ' + surface.estimatedPixels + ' px. Refine the control sections.',
          )
          if (q.rows * q.segments <= 180000)
            fixes.push({ op: 'geo', id, props: { rows: q.rows, segments: Math.max(q.segments, 64) } })
          continue
        }
      }
      const target = size / diagonal > 0.38 ? 64 : 32
      if (curves.includes(t) && (n.geo.segments ?? 40) < target && !n.geo.subdivide) {
        add('faceting', id, 'Increase curved edge resolution to ' + target + ' segments.')
        if (change) fixes.push({ op: 'geo', id, props: { segments: target } })
      }
      if (t === 'box' && brief.profile === 'product' && change) {
        const dims = n.geo.size || [1, 1, 1]
        if (Math.min(...dims) > 0) {
          add('edge', id, 'Soften the hard edge for a visible highlight.')
          fixes.push({ op: 'geo', id, props: { type: 'round', detail: 3, radius: Math.min(...dims) * 0.027 } })
        }
      }
    }
    if (!surfaces.length) add('empty', 'Scene', 'Construct the primary volume first.')
    else {
      if (
        ['animal', 'human', 'plant'].includes(brief.profile) &&
        largestPrimitive > 0.67 * largest &&
        detailed < 0.54 * largest
      )
        add(
          'proxy',
          'Silhouette',
          'The dominant form is still a primitive. Replace it with shaped sections, sculpted volumes or a custom mesh before polishing.',
        )
      if (!mapped)
        add(
          'finish',
          'Materials',
          'No textured major surface. Establish material-specific color, roughness and fine relief or explain why a clean finish is intentional.',
          'inspect',
        )
    }
    const tracks = Object.entries(clip.keys)
      .filter(
        ([id, keys]) =>
          model.objects[id] &&
          keys.some((k) =>
            ['p', 'r', 's', 'w'].some(
              (attr) =>
                k[attr] && k[attr].some((v, i) => Math.abs(v - keys.find((k) => k[attr])[attr][i]) > 1e-6),
            ),
          ),
      )
      .map(([id]) => id)
    if (brief.motion) {
      if (!tracks.length) add('motion', clip.name, 'Add a moving clip and preview several distinct poses.')
      if (
        ['human', 'animal'].includes(brief.profile) &&
        (!bones || !skins || !tracks.some((id) => model.objects[id].isBone))
      )
        add(
          'rig',
          'Deformation',
          'Bind the deforming volume to animated bones. Use rigChain for a flexible axis and add separate hinge controls.',
        )
    }
    return {
      brief,
      frames,
      clip: clip.name,
      metrics: {
        meshes: surfaces.length,
        triangles: tri,
        trianglesChecked: checked,
        bones,
        skins,
        movingTracks: tracks.length,
        texturedMajorSurfaces: mapped,
      },
      contacts: gaps,
      surfaces,
      issues,
      fixes,
      visualChecks: steps.slice(-2),
      status: issues.some((i) => i.level === 'repair') ? 'revise' : 'inspect-views',
    }
  } finally {
    dispose(model)
  }
}

// This loop only changes topology for authored primitives without vertex bindings.
// A scene with baked motion or a custom shape retains its vertex order.
export function runQuality(source, options = {}) {
  const mode = options.action || 'review'
  if (!['build', 'plan', 'refine', 'review'].includes(mode)) throw Error('Use plan, build, review or refine')
  const request = plan({ subject: source.name, ...source.realism, ...options })
  if (mode === 'plan') return { result: request }
  let doc = source,
    brief = request.brief
  const history = []
  const operations = options.operations || []
  if (!Array.isArray(operations)) throw Error('Use an operations array')
  if (mode === 'review' && operations.length) throw Error('Review is read-only. Use refine to edit.')
  const create = mode === 'build' && request.generator && !operations.length
  if (create) {
    if (source.nodes.length || source.production)
      throw Error('Start with a blank scene to build the anglerfish. Use refine to preserve the current work.')
    const pixels = brief.pixels
    for (let level = 0; level <= 2; level++) {
      const probe = {}
      doc = anglerfish({ seed: options.seed, gape: options.gape, lure: options.lure, level }, probe)
      const deviation = (probe.deviation * pixels) / 2.56
      history.push({ stage: 'surface', level, estimatedPixels: +deviation.toFixed(3) })
      if (level && deviation <= 1.25) break
    }
    brief = {
      ...brief,
      landmarks: [
        ...new Set([
          'Body',
          'Lip',
          'OralCavity',
          'MandibularTeeth',
          'MaxillaryTeeth',
          'EyeGlass_L',
          'EyeGlass_R',
          'Illicium',
          'Esca',
          'CaudalWeb',
          ...brief.landmarks,
        ]),
      ],
      proportions: [{ id: 'Body', axes: ['x', 'y'], min: 1.15, max: 1.8 }, ...brief.proportions],
      contacts: [
        {
          a: { id: 'Illicium', vertex: doc.nodes.find((n) => n.id === 'Illicium').geo.vertices.length / 3 - 1 },
          b: { id: 'Esca' },
          max: 0.008,
        },
        ...brief.contacts,
      ],
      focus: brief.focus || 'Lip',
    }
  }
  if (mode === 'build' && !create && !operations.length && !source.nodes.length)
    throw Error('No generator for this brief. Use plan, then pass the scene operations to build.')
  if (operations.length) doc = applyOps(doc, operations)
  if (mode !== 'review') doc = { ...doc, realism: brief }
  let audit = assess(doc, brief)
  if (mode !== 'review') {
    const limit = options.passes ?? 3
    if (!Number.isInteger(limit) || limit < 1 || limit > 5) throw Error('Use 1–5 repair passes')
    for (let i = 0; i < limit && audit.fixes.length; i++) {
      const candidate = applyOps(doc, audit.fixes)
      const next = assess(candidate, brief)
      const blockers = (r) => r.issues.filter((a) => a.level === 'repair')
      const before = blockers(audit),
        after = blockers(next)
      const improved = next.surfaces.some(
        (r, i) => r.estimatedPixels && r.estimatedPixels < audit.surfaces[i]?.estimatedPixels * 0.9,
      )
      const accept =
        (after.length < before.length || (after.length === before.length && improved)) &&
        !after.some((a) => !before.some((b) => b.code === a.code && b.id === a.id))
      history.push({
        stage: 'repair',
        operations: audit.fixes,
        before: before.length,
        after: after.length,
        accepted: accept,
      })
      if (!accept) break
      doc = candidate
      audit = next
    }
  }
  if (create && history.filter((p) => p.stage === 'surface').at(-1).estimatedPixels > 1.25) {
    audit.issues.push({
      code: 'sampling',
      level: 'inspect',
      id: 'Body',
      action: 'Resolution limit reached. Inspect the silhouette at target resolution.',
    })
  }
  const { surfaces, ...result } = audit
  if (options.detail) result.surfaces = surfaces
  return {
    doc,
    result: {
      ...result,
      history,
      next:
        audit.status === 'revise'
          ? 'Resolve repair findings using refine with operations. Recheck poses and views before delivery.'
          : 'Inspect the proof sheet against the brief. Refine visible mismatches and repeat review. Technical checks cannot confirm realism.',
    },
  }
}
