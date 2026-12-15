import { Vector3 as V } from 'three'
import { track, production, cue, surfaces } from '../studio/plan.js'

const number = (x, min, max) => {
  if (!Number.isFinite(x) || x < min || x > max) throw Error('Physics parameter out of bounds')
  return x
}
function vector(a) {
  if (!Array.isArray(a) || a.length !== 3 || !a.every((x) => Number.isFinite(x) && Math.abs(x) <= 10000))
    throw Error('Use three finite simulation components')
  return new V(...a)
}
// Semi-implicit Euler with sphere contacts, buoyancy, breakable springs and a static ground plane.
// Simulation becomes ordinary position keys. Material contacts become independent cues.
export function simulate(
  doc,
  clip,
  {
    bodies,
    springs = [],
    gravity = [0, -9.81, 0],
    floor = 0,
    fluid,
    flow = [0, 0, 0],
    drag = 0.018,
    duration = clip.end / clip.fps,
    start = 0,
    sound = 'contacts',
    overwrite = false,
  },
) {
  number(floor, -1e4, 1e4)
  number(drag, 0, 40)
  number(start, 0, clip.end / clip.fps)
  number(duration, 0.01, Math.min(180, clip.end / clip.fps - start) + 1e-8)
  const g = vector(gravity),
    wind = vector(flow),
    water = fluid === undefined ? -Infinity : number(fluid, -1e4, 1e4)
  if (
    !Array.isArray(bodies) ||
    !bodies.length ||
    bodies.length > 128 ||
    !Array.isArray(springs) ||
    springs.length > 384 ||
    duration * bodies.length ** 2 > 250000
  )
    throw Error('Use a smaller simulation')
  const fps = clip.fps,
    steps = Math.ceil(120 / fps),
    dt = 1 / (fps * steps)
  const startFrame = Math.round(start * fps),
    last = Math.round((start + duration) * fps)
  if (last <= startFrame || bodies.length * (last - startFrame) > 160000)
    throw Error('Check simulation frame count')
  const registry = new Map()
  for (const {
    id,
    radius = 0.5,
    mass = 1,
    v = [0, 0, 0],
    p,
    restitution = 0.46,
    friction = 0.21,
    density = 1,
    material = 'wood',
  } of bodies) {
    const n = doc.nodes.find((n) => n.id === id)
    if (!n || n.parent || registry.has(id) || !surfaces.includes(material))
      throw Error('Choose distinct root nodes and known surface materials')
    const keys = clip.keys[id] || []
    if (!overwrite && keys.some((k) => k.p && k.f >= startFrame && k.f <= last))
      throw Error('This range already has position keys. Set overwrite to replace them.')
    number(radius, 0.001, 100)
    number(mass, 0, 1e4)
    number(restitution, 0, 1)
    number(friction, 0, 1)
    number(density, 0.01, 100)
    const existing = new Map(keys.map((k) => [k.f, k]))
    if (overwrite) for (const k of keys) if (k.f >= startFrame && k.f <= last) delete k.p
    registry.set(id, {
      id,
      radius,
      inv: mass ? 1 / number(mass, 0.0001, 1e4) : 0,
      p: vector(p ?? n.p ?? [0, 0, 0]),
      v: mass ? vector(v) : new V(),
      restitution,
      friction,
      density,
      material,
      keys: existing,
    })
  }
  const items = [...registry.values()]
  const links = springs.map(({ a, b, rest, stiffness = 80, damping = 2, breakRatio = 10 }) => {
    const A = registry.get(a),
      B = registry.get(b)
    if (!A || !B || A === B) throw Error('Invalid spring endpoints')
    return {
      A,
      B,
      rest: number(rest ?? A.p.distanceTo(B.p), 0.0001, 1e5),
      k: number(stiffness, 0, 800),
      c: number(damping, 0, 60),
      limit: number(breakRatio, 1, 10000),
    }
  })
  const hits = [],
    log = new Map()
  const v = new V(),
    normal = new V()
  function contact(a, b, speed, time) {
    const id = a.id + ' ' + (b?.id ?? ''),
      last = log.get(id) ?? -1
    if (!sound || speed < 0.55 || time - last < 0.07 || hits.length >= 500) return
    log.set(id, time)
    const source = a.inv ? a : b
    hits.push(
      cue('hit' + hits.length, 'impact', time, 0.54, {
        node: source.id,
        material: source.material,
        velocity: Math.min(1.7, speed * 0.19),
        pitch: Math.max(-24, Math.min(24, -8 * Math.log2(source.radius / 0.3))),
      }),
    )
  }
  for (let f = startFrame; f <= last; f++) {
    for (const a of items) a.keys.set(f, { ...a.keys.get(f), f, p: a.p.toArray() })
    if (f === last) break
    for (let step = 1; step <= steps; step++) {
      const t = (f + step / steps) / fps
      for (const link of links) {
        if (link.broken) continue
        const { A, B, rest, k, c, limit } = link
        normal.subVectors(B.p, A.p)
        const d = normal.length()
        if (d > rest * limit) {
          link.broken = true
          continue
        }
        normal.normalize()
        const impulse =
          (dt * (k * (d - rest) + c * v.subVectors(B.v, A.v).dot(normal))) /
          (1 + (c + k * dt) * (A.inv + B.inv) * dt)
        A.v.addScaledVector(normal, impulse * A.inv)
        B.v.addScaledVector(normal, -impulse * B.inv)
      }
      for (const a of items)
        if (a.inv) {
          const h = Math.max(0, Math.min(2, 1 + (water - a.p.y) / a.radius))
          const sub = (h * h * (3 - h)) / 4
          a.v.addScaledVector(g, dt * (1 - sub / a.density))
          a.v.lerp(wind, 1 - Math.exp(-(drag + sub * 1.75) * dt))
          a.p.addScaledVector(a.v, dt)
          if (a.p.y < floor + a.radius) {
            a.p.y = floor + a.radius
            if (a.v.y < 0) {
              contact(a, null, -a.v.y, t)
              a.v.y = -a.v.y * a.restitution
              a.v.x *= 1 - a.friction
              a.v.z *= 1 - a.friction
            }
          }
        }
      for (let i = 0; i < items.length; i++)
        for (let j = 0; j < i; j++) {
          const a = items[i],
            b = items[j],
            w = a.inv + b.inv
          if (!w) continue
          normal.subVectors(a.p, b.p)
          const d = normal.length(),
            depth = a.radius + b.radius - d
          if (depth <= 0) continue
          if (d) normal.divideScalar(d)
          else normal.set(1, 0, 0)
          a.p.addScaledVector(normal, (depth * a.inv) / w)
          b.p.addScaledVector(normal, (-depth * b.inv) / w)
          const speed = v.subVectors(b.v, a.v).dot(normal)
          if (speed <= 0) continue
          contact(a, b, speed, t)
          const impulse = ((1 + Math.min(a.restitution, b.restitution)) * speed) / w
          a.v.addScaledVector(normal, impulse * a.inv)
          b.v.addScaledVector(normal, -impulse * b.inv)
        }
    }
  }
  for (const a of items) clip.keys[a.id] = [...a.keys.values()].sort((a, b) => a.f - b.f)
  if (sound && hits.length) {
    doc.production ??= production(doc, {
      tracks: [],
      mode: 'director',
      clip: clip.name,
      seconds: Math.max(2, clip.end / fps),
    })
    const p = doc.production
    if (p.clip !== clip.name || Math.abs(p.seconds - clip.end / fps) > 0.001)
      throw Error('Match the production duration and clip to the simulation or set sound to false')
    const pos = p.tracks.findIndex((t) => t.id === sound)
    if (pos !== -1 && !overwrite) throw Error('Choose a new sound track ID')
    const t = track(sound, 'Surface contacts', hits, { send: 0.32 })
    if (pos !== -1) p.tracks[pos] = t
    else p.tracks.push(t)
  }
}
