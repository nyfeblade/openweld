import { flexChannels } from './flex.js'
import { Euler, Vector3, Quaternion } from 'three'
import { newBody, advance, airframe, trim, parameters } from './airframe.js'
const deg = 180 / Math.PI
const round = (n) => Math.round(n * 10000) / 10000
function number(x, low, high) {
  if (!Number.isFinite(x) || x < low || x > high) throw Error('Expected a number from ' + low + ' to ' + high)
  return x
}
function vector(a, bound) {
  if (!Array.isArray(a) || a.length !== 3) throw Error('Expected a 3D vector')
  return a.map((n) => number(n, -bound, bound))
}
// Choose the closest equivalent XYZ representation at each frame, including
// through the Euler branch cut. Existing clips interpolate degrees.
function angles(q, last) {
  const a = new Euler()
    .setFromQuaternion(q, 'XYZ')
    .toArray()
    .slice(0, 3)
    .map((n) => n * deg)
  const near = (v) => v.map((n, i) => n + 360 * Math.round((last[i] - n) / 360))
  const score = (v) => v.reduce((s, n, i) => s + (last[i] - n) ** 2, 0)
  const first = near(a),
    alt = near([a[0] + 180, 180 - a[1], a[2] + 180])
  return score(first) < score(alt) ? first : alt
}
function run(options, count, fps, initial, record) {
  const cfg = airframe(options.profile)
  const wind = new Vector3(...vector(options.wind ?? [0, 0, 0], 50))
  const speed = number(options.speed ?? 72, 18, 200)
  const steps = options.controls ?? [{}]
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 120)
    throw Error('Provide 1–120 control segments')
  if (
    steps.some((o) => !o || typeof o !== 'object' || Array.isArray(o) || (o.roll != null && o.bank != null))
  )
    throw Error('Each control segment can set either bank or roll')
  for (const o of steps) {
    if (o.manual != null && typeof o.manual !== 'boolean') throw Error('Choose manual true or false')
    if (o.manual && (o.bank != null || o.load != null))
      throw Error('Manual controls use roll, pitch, rudder and trim')
    if (!o.manual && (o.pitch != null || o.trim != null)) throw Error('Set manual true for pitch or trim')
  }
  const keys = steps.map((o) => ({
    manual: !!o.manual,
    pitch: number(o.pitch ?? 0, -1, 1),
    trim: o.trim == null ? undefined : number(o.trim, -1, 1),
    at: number(o.at ?? 0, 0, 120),
    bank: o.roll == null ? number(o.bank ?? 0, -180, 180) / deg : null,
    roll: number(o.roll ?? 0, -1, 1),
    rudder: number(o.rudder ?? 0, -1, 1),
    tipGust: number(o.tipGust ?? 0, -12, 12),
    load: number(o.load ?? 1, -4, 8),
    power: o.power == null ? undefined : number(o.power, 0, 1.4),
    flaps: !!o.flaps,
    gear: !!o.gear,
    brake: !!o.brake,
  }))
  if (keys[0].at !== 0 || keys.some((k, i) => i && keys[i - 1].at >= k.at))
    throw Error('Begin at zero and order segment times')
  const start = new Vector3(...initial.p)
  const q = new Quaternion().setFromEuler(new Euler(...initial.r.map((n) => n / deg)))
  const b = newBody(cfg, start, q, speed)
  if (keys[0].manual) {
    // Start a manual level pass at the steady angle of attack. Wind
    // changes ground track without changing the initial air velocity.
    b.q.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), b.alpha))
    b.trim = keys[0].trim ?? b.trim
  }
  b.velocity.add(wind)
  const sub = Math.ceil(120 / fps),
    dt = 1 / (sub * fps)
  let cursor = 0,
    stalled = 0,
    peak = 0,
    peakRoll = 0,
    peakMach = b.mach,
    peakPressure = b.dynamicPressure,
    peakSlip = 0,
    peakLiftSplit = 0,
    peakFlex = Math.max(Math.abs(b.flexLeft), Math.abs(b.flexRight)),
    peakBow = 0,
    peakTwist = 0,
    low = speed
  record(b, 0)
  for (let i = 1; i <= count; i++) {
    for (let j = 0; j < sub; j++) {
      while (keys[cursor + 1]?.at <= ((i - 1) * sub + j) * dt) cursor++
      if (keys[cursor].trim != null) b.trim = keys[cursor].trim
      advance(cfg, b, keys[cursor], wind, dt)
      peakMach = Math.max(peakMach, b.mach)
      peakPressure = Math.max(peakPressure, b.dynamicPressure)
      peakSlip = Math.max(peakSlip, Math.abs(b.beta * deg))
      if (b.stall > 0.32) stalled += dt
      low = Math.min(low, b.airspeed)
      peak = Math.max(peak, Math.abs(b.gLoad))
      peakRoll = Math.max(peakRoll, Math.abs(b.rollRate) * deg)
      peakLiftSplit = Math.max(peakLiftSplit, Math.abs(b.leftLift - b.rightLift))
      peakFlex = Math.max(peakFlex, Math.abs(b.flexLeft), Math.abs(b.flexRight))
      peakBow = Math.max(peakBow, Math.abs(b.bowLeft), Math.abs(b.bowRight))
      peakTwist = Math.max(peakTwist, Math.abs(b.twistLeft), Math.abs(b.twistRight))
    }
    record(b, i)
  }
  return {
    profile: cfg,
    trimThrottle: round(trim(cfg, speed, start.y).throttle),
    peakG: round(peak),
    peakMach: round(peakMach),
    peakPressurePa: round(peakPressure),
    peakSlipDegrees: round(peakSlip),
    trimSetting: round(trim(cfg, speed, start.y).trim),
    damage: [b.structure.left.damage, b.structure.right.damage].map(round),
    peakRollDegreesPerSecond: round(peakRoll),
    peakLiftSplitN: round(peakLiftSplit),
    peakFlexM: round(peakFlex),
    peakBowM: round(peakBow),
    peakTwistDegrees: round(peakTwist * deg),
    minSpeed: round(low),
    stallSeconds: round(stalled),
    heightChange: round(b.pos.y - start.y),
  }
}
export function flightReport(a = {}) {
  const trace = []
  const seconds = number(a.seconds ?? 8, 0.1, 120),
    count = Math.round(seconds * 20)
  const summary = run(
    a,
    count,
    20,
    { p: [0, number(a.altitude ?? 100, 0, 9000), 0], r: [0, 0, 0] },
    (b, f) => {
      if (f % Math.ceil(count / 24) === 0 || f === count)
        trace.push(
          [
            f / 20,
            ...b.pos.toArray(),
            b.airspeed,
            b.gLoad,
            b.alpha * deg,
            b.bank * deg,
            b.leftLift,
            b.rightLift,
            b.leftStall,
            b.rightStall,
            b.rollRate * deg,
            b.aileron * deg,
            b.elevator * deg,
            b.rudder * deg,
            b.flexLeft,
            b.flexRight,
            b.bowLeft,
            b.bowRight,
            b.twistLeft * deg,
            b.twistRight * deg,
            b.ias,
            b.mach,
            b.dynamicPressure,
            b.beta * deg,
            b.temperatureK,
            b.trim,
            b.structure.left.damage,
            b.structure.right.damage,
            b.structure.left.bend,
            b.structure.right.bend,
          ].map(round),
        )
    },
  )
  return {
    ...summary,
    columns: [
      'seconds',
      'x',
      'y',
      'z',
      'airspeed',
      'g',
      'incidenceDegrees',
      'bankDegrees',
      'leftLiftN',
      'rightLiftN',
      'leftSeparation',
      'rightSeparation',
      'rollDegreesPerSecond',
      'aileronDegrees',
      'elevatorDegrees',
      'rudderDegrees',
      'leftFlexM',
      'rightFlexM',
      'leftBowM',
      'rightBowM',
      'leftTwistDegrees',
      'rightTwistDegrees',
      'indicatedSpeed',
      'mach',
      'dynamicPressurePa',
      'sideslipDegrees',
      'temperatureK',
      'trim',
      'leftDamage',
      'rightDamage',
      'leftSetM',
      'rightSetM',
    ],
    trace,
    fields: Object.keys(parameters),
  }
}
// Map simulated motion to local hinge angles. A mixer can combine e.g.
// elevator and differential aileron on the same swept-wing control surface.
// Leave translation, scale and morph animation on the hinge untouched.
const inputs = [
  'elevator',
  'aileron',
  'rudder',
  'flaps',
  'gear',
  'brake',
  'flexLeft',
  'flexRight',
  'bowLeft',
  'bowRight',
  'twistLeft',
  'twistRight',
]
function surfaces(doc, root, clip, a, count) {
  const links = a.links ?? []
  if (!Array.isArray(links) || links.length > 24 || links.length * (count + 1) > 72000)
    throw Error('Choose up to 24 surface links and 72000 linked frames')
  const seen = new Set()
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]))
  return links.map((link) => {
    const node = nodes.get(link?.id)
    const axis = ['x', 'y', 'z'].indexOf(link?.axis ?? 'x')
    if (!node || axis < 0 || seen.has(node.id))
      throw Error('Choose unique surface nodes and a local x, y or z axis')
    seen.add(node.id)
    let parent = nodes.get(node.parent)
    for (let hops = 0; parent && parent !== root && hops < nodes.size; hops++)
      parent = nodes.get(parent.parent)
    if (parent !== root) throw Error('Surface ' + node.id + ' must be under ' + root.id)
    const gains = inputs.map((key, i) => {
      const limit = i < 3 || i >= 10 ? 10 : 360
      return number(link[key] ?? 0, -limit, limit)
    })
    if (!gains.some(Boolean)) throw Error('Assign a control input to ' + node.id)
    const limit = number(link.limit ?? 180, 0, 360)
    const old = clip.keys[node.id] || []
    if (!a.overwrite && old.some((k) => k.r)) throw Error('Flight overlaps existing rotation on ' + node.id)
    const frames = new Map(old.map(({ r, ...k }) => [k.f, k]))
    const base = vector(node.r ?? [0, 0, 0], 1e6)
    return {
      record(b, f) {
        let delta = 0
        for (let i = 0; i < inputs.length; i++)
          delta += gains[i] * b[inputs[i]] * (i < 3 || i >= 10 ? deg : 1)
        const r = base.slice()
        r[axis] = round(r[axis] + Math.max(-limit, Math.min(limit, delta)))
        frames.set(f, { ...frames.get(f), f, r })
      },
      save() {
        clip.keys[node.id] = [...frames.values()].sort((a, b) => a.f - b.f)
      },
    }
  })
}
export function bakeFlight(doc, clip, a) {
  const n = doc.nodes.find((node) => node.id === a.id)
  if (!n || n.parent || !clip) throw Error('Flight needs a root node and an animation clip')
  const fps = number(clip.fps, 1, 240),
    count = Math.floor(number(clip.end, 1, Math.min(fps * 120, 7200)))
  const links = surfaces(doc, n, clip, a, count)
  const old = clip.keys[n.id] || []
  if (!a.overwrite && old.some((k) => k.p || k.r))
    throw Error('Flight overlaps existing motion. Choose a clean clip or set overwrite.')
  const keys = new Map(
    old.map((k) => {
      const { p, r, ...rest } = k
      return [k.f, rest]
    }),
  )
  const scale = number(a.unitsPerMeter ?? 1, 0.0001, 100)
  // Collect one modal state per frame. Merge after the hinge tracks so rotation
  // and morph weights can coexist on the same panel without erasing keys.
  const panels = a.flex === false ? [] : doc.nodes.filter((node) => node.parent === n.id && node.flex)
  if (panels.length * (count + 1) > 144000)
    throw Error('Shorten the clip or disable flex to stay under 144000 panel frames')
  for (const panel of panels) {
    if (!a.overwrite && clip.keys[panel.id]?.some((k) => k.w))
      throw Error('Flight overlaps existing flex weights on ' + panel.id)
  }
  const weights = []
  const origin = vector(n.p || [0, 0, 0], 1e6)
  let last = vector(n.r || [0, 0, 0], 1e6)
  run(a, count, fps, { p: [0, number(a.altitude ?? 100, 0, 9000), 0], r: last }, (b, f) => {
    for (const link of links) link.record(b, f)
    if (panels.length)
      weights.push([
        b.flexLeft * scale,
        b.flexRight * scale,
        b.bowLeft * scale,
        b.bowRight * scale,
        b.twistLeft,
        b.twistRight,
        b.structure.left.bend * scale,
        b.structure.right.bend * scale,
      ])
    last = angles(b.q, last)
    const p = b.pos.toArray().map((v, i) => origin[i] + scale * (v - (i === 1 ? (a.altitude ?? 100) : 0)))
    keys.set(f, { ...keys.get(f), f, p, r: last.map(round) })
  })
  for (const link of links) link.save()
  for (const panel of panels) {
    const prior = clip.keys[panel.id] || []
    const frames = new Map(prior.map(({ w, ...k }) => [k.f, k]))
    weights.forEach((state, f) =>
      frames.set(f, { ...frames.get(f), f, w: state.slice(0, flexChannels(panel.flex)) }),
    )
    clip.keys[panel.id] = [...frames.values()].sort((a, b) => a.f - b.f)
  }
  clip.keys[n.id] = Array.from(keys.values()).sort((a, b) => a.f - b.f)
}
