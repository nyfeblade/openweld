import { Box3, Vector3 } from 'three'

// Exclude construction helpers and geometry hidden anywhere up its hierarchy.
export function visibleBox(o) {
  const box = new Box3()
  for (let p = o.parent; p; p = p.parent) if (!p.visible) return box
  o.updateWorldMatrix(true, true)
  o.traverseVisible((child) => {
    if (!child.isMesh) return
    const target = child.isSkinnedMesh ? child : child.geometry
    if (!target.boundingBox) target.computeBoundingBox()
    box.union(target.boundingBox.clone().applyMatrix4(child.matrixWorld))
  })
  return box
}

const assert = (condition, message) => {
  if (!condition) throw Error(message)
}
export const smooth = (x) => {
  x = Math.min(1, Math.max(0, x))
  return x * x * x * (10 + x * (6 * x - 15))
}
const vector = (x) => Array.isArray(x) && x.length === 3 && x.every(Number.isFinite)
const label = (id) => id.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2')

// Default to the first branching level. Subtrees travel together.
// Explicit offsets are in the immediate parent's coordinate system.
export function deriveParts(model, parent = null, axis = 'radial') {
  const { objects, root } = model
  let group = parent ? objects[parent] : root
  assert(group?.isObject3D, 'Unknown assembly root')
  let parts
  while (group) {
    parts = group.children.map((o) => ({ o, box: visibleBox(o) })).filter((p) => !p.box.isEmpty())
    if (parts.length !== 1 || parent || group.isMesh) break
    group = parts[0].o
  }
  if (parts.length < 2) {
    const error = Error('Choose a group with at least two separate parts, or split your mesh first.')
    error.code = 'NEED_PARTS'
    throw error
  }
  assert(parts.length <= 128, 'Group the parts into at most 128 subassemblies first.')
  const inverse = group.matrixWorld.clone().invert()
  const all = new Box3()
  for (const p of parts) {
    all.union(p.box)
    p.center = p.box.getCenter(new Vector3()).applyMatrix4(inverse)
  }
  const center = all.getCenter(new Vector3()).applyMatrix4(inverse)
  const span = all.clone().applyMatrix4(inverse).getSize(new Vector3())
  const size = Math.max(...span.toArray(), 1e-6)
  if (axis === 'radial') {
    // Fit one evenly spaced ring to the original angular order. Merely
    // normalizing directions leaves coaxial parts on top of one another.
    const step = (2 * Math.PI) / parts.length
    for (const p of parts) {
      const v = p.center.clone().sub(center)
      p.angle = Math.atan2(v.y, v.x)
      const dim = p.box.clone().applyMatrix4(inverse).getSize(new Vector3())
      p.radius = Math.hypot(dim.x, dim.y) * 0.5
    }
    const ring = parts.slice().sort((a, b) => a.angle - b.angle)
    let sine = 0,
      cosine = 0,
      radius = size * 0.57
    ring.forEach((p, i) => {
      sine += Math.sin(p.angle - i * step)
      cosine += Math.cos(p.angle - i * step)
      for (let j = 0; j < i; j++) {
        const chord = 2 * Math.sin(((i - j) * step) / 2)
        radius = Math.max(radius, (p.radius + ring[j].radius + size * 0.088) / chord)
      }
    })
    const rotation = Math.hypot(sine, cosine) < 1e-5 ? 0 : Math.atan2(sine, cosine)
    ring.forEach((p, i) => {
      const a = rotation + i * step
      p.offset = [
        center.x + radius * 1.3 * Math.cos(a) - p.center.x,
        center.y + radius * Math.sin(a) - p.center.y,
        0,
      ]
    })
  } else {
    assert(['x', 'y', 'z'].includes(axis), 'Choose radial, x, y or z')
    parts.sort((a, b) => a.center[axis] - b.center[axis])
    const widths = parts.map((p) => p.box.clone().applyMatrix4(inverse).getSize(new Vector3())[axis])
    const gap = size * 0.28
    let cursor = center[axis] - (widths.reduce((sum, n) => sum + n, 0) + gap * (parts.length - 1)) * 0.5
    parts.forEach((p, i) => {
      const v = new Vector3()
      v[axis] = cursor + 0.5 * widths[i] - p.center[axis]
      p.offset = v.toArray()
      cursor += widths[i] + gap
    })
  }
  return parts.map(({ o, offset }) => ({ id: o.name, label: label(o.name), offset }))
}

export function phase(t, index, total, stagger = 0.22) {
  const q = total === 1 ? 0 : (total - 1 - index) / (total - 1)
  const ramp = (x) => smooth((x - q * stagger) / (1 - stagger))
  return ramp((t - 0.105) / 0.214) * ramp((0.908 - t) / 0.207)
}

export function makeAssembly(model, options = {}) {
  const s = model.doc
  const { name = 'Exploded view', seconds = 12, fps = 30, distance = 1, stagger = 0.22 } = options
  assert(typeof name === 'string' && name.trim() && name.length <= 100, 'Enter a clip name')
  const existing = s.clips.findIndex((c) => c.name === name)
  assert(existing < 0 || (options.replace === true && s.clips[existing].assembly), 'Choose a new clip name')
  assert(Number.isFinite(seconds) && seconds >= 2 && seconds <= 60, 'Duration must be 2–60 seconds')
  assert(Number.isInteger(fps) && fps >= 12 && fps <= 60, 'Frame rate must be 12–60 fps')
  assert(Number.isFinite(distance) && distance > 0 && distance <= 20, 'Separation must be between 0 and 20')
  assert(Number.isFinite(stagger) && stagger >= 0 && stagger <= 0.75, 'Stagger must be between 0 and 0.75')
  const plan =
    options.parts ||
    (!options.parent && !options.axis ? s.product?.parts : null) ||
    deriveParts(model, options.parent, options.axis)
  assert(Array.isArray(plan) && plan.length >= 2 && plan.length <= 128, 'Choose 2–128 parts')
  const ids = new Set(plan.map((p) => p.id))
  assert(ids.size === plan.length, 'List each part once')
  const parts = plan.map((p) => {
    const o = model.objects[p.id]
    assert(o?.isObject3D && vector(p.offset) && !visibleBox(o).isEmpty(), 'Invalid part or offset for ' + p.id)
    for (let parent = o.parent; parent; parent = parent.parent)
      assert(!ids.has(parent.name), 'Nested parts would move twice')
    assert(p.anchor == null || vector(p.anchor), 'Supply a local point for the anchor')
    return {
      id: p.id,
      label: String(p.label || label(p.id)),
      caption: String(p.caption || ''),
      offset: [...p.offset],
      ...(p.anchor ? { anchor: [...p.anchor] } : {}),
    }
  })
  const end = Math.round(fps * seconds)
  const clip = { name, end, fps, keys: {}, assembly: { parts, distance, stagger } }
  const source = options.motion ?? s.product?.motion
  if (source) {
    clip.assembly.motion = source
    const take = s.clips.find((c) => c.name === source)
    assert(take && !take.assembly, 'Unknown base motion')
    for (const [id, keys] of Object.entries(take.keys)) {
      assert(!ids.has(id), 'Keep moving details under a separate assembly group')
      const dest = (clip.keys[id] = [])
      for (const key of keys) {
        const f = Math.round((key.f / take.end) * end)
        if (dest.at(-1)?.f === f) dest.pop()
        dest.push({ ...structuredClone(key), f })
      }
    }
  }
  for (const [i, part] of parts.entries()) {
    const base = model.objects[part.id].position.toArray(),
      keys = (clip.keys[part.id] = [])
    for (let f = 0; f <= end; f++) {
      const v = phase(f / end, i, parts.length, stagger)
      if (
        f > 0 &&
        f < end &&
        (v === 0 || v === 1) &&
        [f - 1, f + 1].every((g) => phase(g / end, i, parts.length, stagger) === v)
      )
        continue
      keys.push({ f, p: base.map((n, j) => n + v * distance * part.offset[j]) })
    }
  }
  if (existing < 0) s.clips.push(clip)
  else s.clips[existing] = clip
  return clip
}
