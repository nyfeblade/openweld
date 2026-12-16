// OpenWeld | fixed-wing motion for original game vehicles. SI, Y up,
// aircraft forward -Z, positive pitch up, positive bank right wing down.
// A reduced-order rigid body with stability augmentation. Game use only.
import { Quaternion, Vector3 } from 'three'
import { newStructure, strain, stripDamage } from './structure.js'
const g = 9.80665,
  rad = Math.PI / 180
const { abs, exp, atan2, asin, min, max, sin, cos } = Math
const clamp = (x, lo, hi) => min(hi, max(lo, x))
const damp = (x, to, hz, dt) => x + (to - x) * (1 - exp(-hz * dt))
export const parameters = {
  mass: [2250, 400, 20000],
  area: [27, 8, 100],
  span: [12.84, 4, 30],
  washout: [2, 0, 8],
  inertiaScale: [1, 0.45, 3],
  wingCompliance: [0.062, 0, 0.18],
  bendHz: [3.3, 1, 8],
  bendDamping: [0.17, 0.05, 0.9],
  bowRatio: [0.12, 0, 0.45],
  bowHz: [9.1, 2, 18],
  twistDegrees: [0.33, 0, 1.4],
  twistHz: [5.8, 1, 15],
  twistDamping: [0.22, 0.06, 0.9],
  thrust: [20200, 1500, 160000],
  liftSlope: [4.92, 2, 7],
  stallDegrees: [16, 10, 25],
  drag: [0.036, 0.01, 0.12],
  induced: [0.059, 0.025, 0.2],
  rollRate: [160, 30, 280],
  response: [1, 0.5, 2],
  temperatureOffset: [0, -45, 45],
  criticalMach: [0.71, 0.45, 0.91],
  staticMargin: [1, 0.45, 1.8],
  rudderPower: [1, 0.35, 1.7],
}
export function airframe(values = {}) {
  if (!values || typeof values !== 'object' || Array.isArray(values))
    throw Error('Expected an airframe profile')
  for (const key of Object.keys(values))
    if (!Object.hasOwn(parameters, key)) throw Error('Unknown airframe setting ' + key)
  const cfg = {}
  for (const [key, [start, lo, hi]] of Object.entries(parameters)) {
    const n = Object.hasOwn(values, key) ? values[key] : start
    if (!Number.isFinite(n) || n < lo || n > hi) throw Error(key + ' must be between ' + lo + ' and ' + hi)
    cfg[key] = n
  }
  return Object.freeze(cfg)
}
// Dry two-layer atmosphere. Pressure altitude stays fixed when a hot or
// cold day is selected. The lower stratosphere joins continuously at 11 km.
export function atmosphere(y, offset = 0, out = {}) {
  const h = clamp(y, -500, 18000),
    t = 288.15 - 0.0065 * min(h, 11000)
  const pressure =
    101325 * (t / 288.15) ** (g / (287.05 * 0.0065)) * exp((-g * max(0, h - 11000)) / (287.05 * t))
  out.temperatureK = t + offset
  out.pressure = pressure
  out.rho = pressure / (287.05 * out.temperatureK)
  out.soundSpeed = Math.sqrt(1.4 * 287.05 * out.temperatureK)
  return out
}
export function density(y, offset = 0) {
  return atmosphere(y, offset).rho
}
const smooth = (x) => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}
export function airData(cfg, b, speed) {
  atmosphere(b.pos.y, cfg.temperatureOffset, b)
  b.airspeed = speed
  b.dynamicPressure = 0.5 * b.rho * speed * speed
  b.ias = Math.sqrt((2 * b.dynamicPressure) / 1.225)
  b.mach = speed / b.soundSpeed
  // Bounded compressibility correction and a drag rise across the
  // fictional airframe's high-subsonic envelope.
  b.compressibility = 1 + 0.17 * smooth((b.mach - 0.38) / 0.46)
  b.waveDrag = 0.078 * smooth((b.mach - cfg.criticalMach) / 0.28) * (1 - 0.36 * smooth((b.mach - 1.1) / 0.5))
  return b
}
export const elevatorGain = 0.67,
  trimRange = 0.082
export function manualElevator(pitch = 0, trim = 0) {
  return 0.16 * clamp(pitch, -1, 1) + trimRange * clamp(trim, -1, 1)
}
export function pitchTrim(cfg, alpha, flaps = 0) {
  return clamp((0.18 * cfg.staticMargin * alpha + 0.012 * flaps - 0.002) / (elevatorGain * trimRange), -1, 1)
}
export function trim(cfg, speed, y = 0, flaps = 0) {
  const a = airData(cfg, { pos: { y } }, speed)
  const q = max(0.01, (a.dynamicPressure * cfg.area) / cfg.mass)
  const thrust = (cfg.thrust / cfg.mass) * (a.rho / 1.225) ** 0.7
  let alpha = clamp((g / (q * a.compressibility) - 0.18 - 0.47 * flaps) / cfg.liftSlope, -0.23, 0.3)
  let twist = 0,
    throttle = 0
  // Solve the symmetric section loads, steady twist, tangential thrust
  // and static elevator moment together. At very low speeds this yields
  // a bounded starting estimate even when a level solution is impossible.
  for (let j = 0; j < 6; j++) {
    const hinge = 0.13 * flaps - manualElevator(0, pitchTrim(cfg, alpha, flaps))
    let lift = 0,
      drag = q * a.waveDrag,
      torque = 0
    for (const strip of strips) {
      const { eta, weight } = strip
      const phi = alpha + cfg.washout * rad * (center - eta) + twist * strip.twist
      const f = flaps * (1 + 0.52 * (center - eta))
      const polar = wing(cfg, phi, f)
      const cl = polar.cl * a.compressibility
      lift += q * weight * cl
      drag += q * weight * (polar.cd + cfg.induced * (cl * cl - polar.cl ** 2))
      torque += 0.5 * strip.twist * q * weight * ((0.78 + 0.36 * eta) * cl - hinge * 1.28)
    }
    throttle = clamp(drag / (thrust * cos(alpha)), 0, 1)
    twist = cfg.wingCompliance ? clamp((-cfg.twistDegrees * rad * torque) / twistWeight, -0.135, 0.135) : 0
    alpha = clamp(
      alpha + (g - lift - throttle * thrust * sin(alpha)) / (q * cfg.liftSlope * a.compressibility),
      -0.23,
      0.3,
    )
  }
  return { alpha, trim: pitchTrim(cfg, alpha, flaps), throttle }
}
export function newBody(cfg, position, attitude, speed) {
  const f = new Vector3(0, 0, -1).applyQuaternion(attitude)
  const { alpha, throttle, trim: initialTrim } = trim(cfg, speed, position.y)
  return airData(
    cfg,
    {
      trim: initialTrim,
      manual: false,
      structure: newStructure(),
      pos: position.clone(),
      q: attitude.clone(),
      velocity: f.multiplyScalar(speed),
      pitchRate: 0,
      yawRate: 0,
      rollRate: 0,
      alpha: clamp(alpha, -0.25, 0.25),
      beta: 0,
      flexLeft: speed > 0 ? min((0.72 * cfg.span) / 12.84, cfg.wingCompliance) : 0,
      flexRight: speed > 0 ? min((0.72 * cfg.span) / 12.84, cfg.wingCompliance) : 0,
      flexRateLeft: 0,
      flexRateRight: 0,
      bowLeft: 0,
      bowRight: 0,
      bowRateLeft: 0,
      bowRateRight: 0,
      twistLeft: 0,
      twistRight: 0,
      twistRateLeft: 0,
      twistRateRight: 0,
      elevator: 0,
      aileron: 0,
      rudder: 0,
      leftLift: 0,
      rightLift: 0,
      leftStall: 0,
      rightStall: 0,
      separation: new Float64Array(8),
      gLoad: 1,
      airspeed: speed,
      throttle,
      motor: throttle,
      stall: 0,
      flaps: 0,
      gear: 0,
      brake: 0,
      bank: 0,
      climb: 0,
    },
    speed,
  )
}
const F = new Vector3(),
  R = new Vector3(),
  U = new Vector3(),
  windSpeed = new Vector3(),
  vel = new Vector3()
const lift = new Vector3(),
  side = new Vector3(),
  force = new Vector3(),
  omega = new Vector3(),
  rot = new Quaternion()
// Equilibrium section polar. In motion separation takes time to develop and
// longer to reattach, so two sections with the same angle can differ.
export function wing(cfg, alpha, flaps = 0) {
  return section({}, cfg, alpha, flaps, 0, 0, 0)
}
function section(out, cfg, alpha, flaps, differential, previous, dt) {
  const x = alpha + (0.18 + 0.47 * flaps) / cfg.liftSlope
  const peak = cfg.stallDegrees * rad + 0.036 + 0.05 * flaps
  const target = clamp((abs(x) - peak * 0.82) / (0.17 + peak * 0.18), 0, 1)
  const stall = dt ? damp(previous, target, target > previous ? 14 : 5, dt) : target
  const fade = stall * stall * (3 - 2 * stall)
  const cl =
    cfg.liftSlope * (clamp(x, -peak, peak) * (1 - fade) + differential * (1 - 0.74 * fade)) +
    0.81 * sin(2 * x) * fade
  out.cl = cl
  out.stall = stall
  out.cd =
    cfg.drag +
    0.055 * flaps +
    cfg.induced * cl * cl +
    0.24 * differential * differential +
    fade * (0.15 + 1.06 * sin(alpha) ** 2)
  return out
}
// Four midpoint strips per side, tapered 5:1 from the root to the tip.
// The weighted twist has zero mean so the trim approximation stays useful.
// Moments and forces below are divided by body mass until telemetry output.
// A first cantilever bending mode. The root starts at 1.05 m on
// Vesper and scales with span. Use the same profile on the rendered wing.
export function bendShape(eta) {
  const x = clamp((6.42 * eta - 1.05) / 5.37, 0, 1)
  return x * x * (3 - x) * 0.5
}
const strips = [9, 7, 5, 3].map((n, i) => {
  const eta = (i + 0.5) / 4
  const u = clamp((6.42 * eta - 1.05) / 5.37, 0, 1)
  return {
    eta,
    mode: bendShape(eta),
    bow: 16 * u * u * (1 - u) * (1 - u),
    twist: u * u * (3 - 2 * u),
    weight: n / 24,
  }
})
const average = (fn) => strips.reduce((s, { eta, weight }) => s + weight * fn(eta), 0)
const center = average((x) => x)
const meanSquare = average((x) => x * x)
const modalWeight = 0.5 * g * average(bendShape)
const meanMode = (key) => strips.reduce((sum, s) => sum + s.weight * s[key], 0)
const bowWeight = 0.5 * g * meanMode('bow')
const twistWeight = 0.5 * g * meanMode('twist')
const pairs = [
  ['flexLeft', 'flexRateLeft', 'flexRight', 'flexRateRight'],
  ['bowLeft', 'bowRateLeft', 'bowRight', 'bowRateRight'],
  ['twistLeft', 'twistRateLeft', 'twistRight', 'twistRateRight'],
]
// Exact damped oscillator for constant forcing over this interval. The
// generalized load is force weighted by the deflection mode, normalized
// so a uniform 1 g lift produces the profile's nominal compliance.
function oscillator(b, dt, names, hz, loss, bound, left, right) {
  const w = 2 * Math.PI * hz
  const damping = loss * w
  const wd = Math.sqrt(w * w - damping * damping)
  const f = exp(-damping * dt),
    c = cos(wd * dt),
    s = sin(wd * dt) / wd
  for (let i = 0; i < 4; i += 2) {
    const deflection = names[i],
      rate = names[i + 1]
    const command = clamp(i === 0 ? left : right, -bound, bound)
    const x = b[deflection] - command,
      v = b[rate]
    const next = command + f * (x * (c + damping * s) + s * v)
    b[deflection] = clamp(next, -bound, bound)
    b[rate] = abs(next) > bound ? 0 : f * (v * (c - damping * s) - w * w * s * x)
  }
}
// Generalized forces arrive separately for each mode. Ground contact can
// supply a uniform support load or excite the sides independently.
export function bend(
  cfg,
  b,
  dt,
  leftG,
  rightG,
  bowL = leftG,
  bowR = rightG,
  torqueL = leftG,
  torqueR = rightG,
) {
  const bound = (0.72 * cfg.span) / 12.84
  const k = cfg.wingCompliance,
    kb = k * cfg.bowRatio,
    kt = k > 0 ? -cfg.twistDegrees * rad : 0
  oscillator(b, dt, pairs[0], cfg.bendHz, cfg.bendDamping, bound, k * leftG, k * rightG)
  oscillator(b, dt, pairs[1], cfg.bowHz, cfg.bendDamping, 0.22 * bound, kb * bowL, kb * bowR)
  oscillator(b, dt, pairs[2], cfg.twistHz, cfg.twistDamping, 0.135, kt * torqueL, kt * torqueR)
}
// The root carries both outboard bending and vertical shear. Twist may
// unload the tip while inboard sections still carry a large total force.
function structuralLoad(cfg, moment, lift) {
  const shear = (0.92 * 2 * lift) / (cfg.mass * g)
  const bend = moment / modalWeight
  return abs(shear) > abs(bend) ? shear : bend
}
const incidence = {}
function wings(cfg, b, along, up, across, beta, factor, ground, gust, dt) {
  let lift = 0,
    drag = 0,
    roll = 0,
    yaw = 0
  let leftMoment = 0,
    rightMoment = 0,
    bowL = 0,
    bowR = 0,
    torqueL = 0,
    torqueR = 0
  b.leftLift = b.rightLift = b.leftStall = b.rightStall = 0
  const half = cfg.span * 0.5
  for (let i = 0; i < 8; i++) {
    const { eta, weight, mode, bow, twist } = strips[i % 4]
    const side = i < 4 ? -1 : 1
    const x = side * half * eta
    const loss = stripDamage(b.structure, side, eta)
    // Local velocity = center velocity + omega cross radius - local wind.
    const forward = along - b.yawRate * x
    // Deformation changes the air seen by each strip. Upward motion
    // unloads that strip and the swept tip twists slightly nose-down.
    const rate = i < 4 ? b.flexRateLeft : b.flexRateRight
    const bowRate = i < 4 ? b.bowRateLeft : b.bowRateRight
    const twistAngle = i < 4 ? b.twistLeft : b.twistRight
    const twistRate = i < 4 ? b.twistRateLeft : b.twistRateRight
    const vertical = up - b.rollRate * x - gust * side * eta + rate * mode + bowRate * bow
    // Spanwise flow contributes little to the normal force. A stalled
    // section sees the full signed incidence even when the flow reverses.
    const speed2 = forward * forward + vertical * vertical + 0.08 * across * across
    const q = 0.5 * weight * factor * speed2
    const alpha =
      atan2(-vertical, forward) +
      loss.incidence +
      cfg.washout * rad * (center - eta) +
      0.043 * beta * side +
      twist * (twistAngle - (0.11 * half * twistRate) / max(24, along))
    const differential = -1.2 * b.aileron * eta * side * loss.control
    const flap = b.flaps * (1 + 0.52 * (center - eta))
    const { cl, cd, stall } = section(incidence, cfg, alpha, flap, differential, b.separation[i], dt)
    b.separation[i] = stall
    const correction = 1 + (b.compressibility - 1) * (1 - stall)
    const localLift = q * cl * correction * (1 + 0.09 * ground) * loss.lift
    const localDrag =
      q * (cd + loss.drag + cfg.induced * cl * cl * (correction * correction - 1 - 0.38 * ground))
    // Approximate the pressure-center moment about the swept support.
    // Outboard lift, a shifting pressure center at separation and the
    // load on each independent trailing surface excite twist.
    const hinge = (-b.elevator + side * b.aileron + 0.13 * b.flaps) * loss.control
    const torque = twist * ((0.78 + 0.36 * eta + 0.43 * stall) * localLift - q * hinge * 1.28)
    if (i < 4) {
      bowL += bow * localLift
      torqueL += torque
      leftMoment += mode * localLift
      b.leftLift += localLift * cfg.mass
      b.leftStall += weight * stall
    } else {
      bowR += bow * localLift
      torqueR += torque
      rightMoment += mode * localLift
      b.rightLift += localLift * cfg.mass
      b.rightStall += weight * stall
    }
    lift += localLift
    drag += localDrag
    roll -= x * localLift
    yaw += x * localDrag
  }
  strain(
    b.structure,
    dt,
    structuralLoad(cfg, leftMoment, b.leftLift),
    structuralLoad(cfg, rightMoment, b.rightLift),
  )
  bend(
    cfg,
    b,
    dt,
    leftMoment / modalWeight,
    rightMoment / modalWeight,
    bowL / bowWeight,
    bowR / bowWeight,
    torqueL / twistWeight,
    torqueR / twistWeight,
  )
  return { lift, drag, roll, yaw }
}
function actuator(angle, command, authority, hz, maxRate, dt) {
  const delta = damp(angle, clamp(command, -authority, authority), hz, dt) - angle
  return angle + clamp(delta, -maxRate * dt, maxRate * dt)
}
// Body-axis inertias per kg. Model fore-aft length relative to span for
// fictional designs. Keep a controller tuned to the base mass distribution,
// so the same inputs have more lag with greater rotational inertia.
export function inertia(cfg) {
  const lengthScale = (cfg.span / 12.84) ** 2
  return { roll: 5.3 * lengthScale, pitch: 7.8 * lengthScale, yaw: 11.8 * lengthScale }
}
export function advance(cfg, b, c, wind, dt) {
  if (!(dt > 0 && dt <= 0.05)) throw Error('Use positive steps up to 50 ms')
  const sub = Math.ceil(dt * 120 - 1e-9)
  for (let i = 0; i < sub; i++) step(cfg, b, c, wind, dt / sub)
  return b
}
function step(cfg, b, c, wind, dt) {
  F.set(0, 0, -1).applyQuaternion(b.q)
  U.set(0, 1, 0).applyQuaternion(b.q)
  R.set(1, 0, 0).applyQuaternion(b.q)
  windSpeed.copy(b.velocity).sub(wind)
  const speed = windSpeed.length(),
    along = windSpeed.dot(F)
  vel.copy(windSpeed).multiplyScalar(1 / max(0.001, speed))
  const alpha = atan2(-windSpeed.dot(U), along),
    beta = asin(clamp(vel.dot(R), -1, 1))
  airData(cfg, b, speed)
  const rho = b.rho
  const pressureScale = (0.5 * rho * cfg.area) / cfg.mass
  const factor = pressureScale * speed * speed
  b.gear = damp(b.gear, +!!c.gear, 2.3, dt)
  b.flaps = damp(b.flaps, +!!c.flaps, 2.1, dt)
  b.brake = damp(b.brake, +!!c.brake, 5, dt)
  b.motor = damp(b.motor, clamp(c.power ?? b.throttle, 0, 1.42), 1.45, dt)
  const control = clamp(factor / 19, 0.08, 1)
  const bank = atan2(-R.y, U.y)
  const turn =
    c.bank == null
      ? clamp(c.roll || 0, -1, 1)
      : clamp(atan2(sin(c.bank - bank), cos(c.bank - bank)) * 1.77, -1, 1)
  const I = inertia(cfg),
    half = 0.5 * cfg.span
  const rollCmd = turn * cfg.rollRate * rad * control * (1 - 0.64 * b.stall) - 0.33 * beta
  // Feed forward the expected negative rolling moment from differential
  // incidence. Actual roll comes only from wing loads and inertial coupling.
  const gain = cfg.liftSlope * factor * half * meanSquare
  const damping = (gain * half) / max(16, speed)
  const rollTorque = I.roll * 7.8 * cfg.response * (rollCmd - b.rollRate) + b.rollRate * damping
  const direct = !!c.manual
  const rawRoll = clamp(c.roll ?? 0, -1, 1)
  b.aileron = actuator(
    b.aileron,
    direct ? 0.194 * rawRoll : rollTorque / max(0.01, 1.2 * gain),
    0.38,
    26,
    3.9,
    dt,
  )
  const ground = 1 - clamp((c.clearance ?? 100) / 8, 0, 1)
  const wingLoad = wings(
    cfg,
    b,
    along,
    windSpeed.dot(U),
    windSpeed.dot(R),
    beta,
    pressureScale,
    ground,
    c.tipGust ?? 0,
    dt,
  )
  const stall = (b.leftStall + b.rightStall) * 0.5
  const thrust = ((cfg.thrust * b.motor) / cfg.mass) * (rho / 1.225) ** 0.7
  const drag =
    wingLoad.drag +
    factor *
      (b.waveDrag + 0.024 * b.rudder * b.rudder + 0.043 * b.gear + 0.129 * b.brake + 0.37 * beta * beta)
  const lateral = -factor * (1.13 * beta + 0.12 * b.rudder)
  lift.crossVectors(R, vel).normalize()
  side.crossVectors(vel, lift).normalize()
  force
    .copy(F)
    .multiplyScalar(thrust)
    .addScaledVector(lift, wingLoad.lift)
    .addScaledVector(vel, -drag)
    .addScaledVector(side, lateral)
  b.gLoad = damp(b.gLoad, force.dot(U) / g, 12, dt)
  force.y -= g
  const wanted = clamp(
    (((c.load ?? 1) * g) / max(1, factor * b.compressibility) - 0.18 - 0.47 * b.flaps) / cfg.liftSlope -
      ((b.twistLeft + b.twistRight) * twistWeight) / g,
    -0.33,
    0.384,
  )
  // Rate command following the flight path curvature. Pitch and yaw
  // actuators apply an aerodynamic couple, limited by dynamic pressure.
  const pitchFollow = force.dot(U) / max(speed, 18)
  const pitch =
    clamp(pitchFollow + 6.3 * (wanted - alpha), -1.3, 1.55) * control - 0.62 * stall * Math.sign(alpha)
  const yaw = clamp(4.3 * beta - (g * R.y) / max(20, speed) + 0.48 * (c.rudder || 0), -1, 1)
  const tail = factor * cfg.span * 0.34
  // The tail loses effective flow during deep separation. All modes
  // experience the same static stability, rate damping and control power.
  const blanketing = 1 - 0.5 * stall - 0.19 * smooth((abs(beta) - 0.28) / 0.65)
  const pitchGain = tail * elevatorGain * blanketing,
    yawGain = tail * 0.23 * cfg.rudderPower * blanketing
  const pitchDamping =
    tail *
    ((2.7 * b.pitchRate) / max(18, speed) +
      0.18 * cfg.staticMargin * sin(alpha) +
      0.012 * b.flaps -
      0.002 +
      0.033 * stall * sin(alpha * 2))
  const yawDamping = tail * ((3.9 * b.yawRate) / max(18, speed) - 0.225 * sin(beta))
  const elevatorCommand = direct
    ? manualElevator(c.pitch, c.trim ?? b.trim)
    : (I.pitch * 8.7 * cfg.response * (pitch - b.pitchRate) + pitchDamping) / max(0.01, pitchGain)
  const rudderCommand = direct
    ? 0.23 * clamp(c.rudder ?? 0, -1, 1)
    : (I.yaw * 7.2 * cfg.response * (yaw - b.yawRate) + yawDamping) / max(0.01, yawGain)
  b.elevator = actuator(b.elevator, elevatorCommand, 0.39, 30, 4.8, dt)
  b.rudder = actuator(b.rudder, rudderCommand, 0.47, 22, 3.6, dt)
  // Diagonal rigid-body Euler equations, body omega = [pitch,-yaw,-roll].
  // Bound accelerations and rates for extreme, out-of-envelope game profiles.
  const p = b.pitchRate,
    y = b.yawRate,
    r = b.rollRate
  const rollAcc = (wingLoad.roll / cfg.inertiaScale + (I.pitch - I.yaw) * p * y) / I.roll
  const pitchAcc =
    ((pitchGain * b.elevator - pitchDamping) / cfg.inertiaScale + (I.yaw - I.roll) * y * r) / I.pitch
  const yawAcc =
    ((yawGain * b.rudder - yawDamping + wingLoad.yaw) / cfg.inertiaScale + (I.roll - I.pitch) * p * r) / I.yaw
  b.rollRate = clamp(r + dt * clamp(rollAcc, -48, 48), -6, 6)
  b.pitchRate = clamp(p + dt * clamp(pitchAcc, -26, 26), -3, 3)
  b.yawRate = clamp(y + dt * clamp(yawAcc, -22, 22), -2.6, 2.6)
  omega.set(b.pitchRate, -b.yawRate, -b.rollRate)
  const angle = omega.length() * dt
  if (angle > 1e-9) b.q.multiply(rot.setFromAxisAngle(omega.normalize(), angle)).normalize()
  // A normal force changes direction without doing work in the air mass.
  // Rotate the relative velocity exactly for this step, and integrate
  // quadratic drag along its new direction. Euler addition of lift here
  // would create energy in loops and could diverge under large loads.
  const normalAccel = Math.hypot(wingLoad.lift, lateral)
  const theta = (normalAccel * dt) / max(speed, 1e-6)
  const attenuation = speed / max(1e-6, speed + dt * drag)
  const scale = attenuation * dt * (theta < 1e-6 ? 1 : sin(theta) / theta)
  b.velocity
    .copy(wind)
    .addScaledVector(vel, speed * attenuation * cos(theta))
    .addScaledVector(lift, scale * wingLoad.lift)
    .addScaledVector(side, scale * lateral)
    .addScaledVector(F, dt * thrust)
  b.velocity.y -= dt * g
  b.pos.addScaledVector(b.velocity, dt)
  b.alpha = alpha
  b.beta = beta
  b.stall = stall
  b.airspeed = speed
  b.bank = bank
  b.climb = b.velocity.y
}
