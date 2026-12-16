// Persistent deformation for a fictional game airframe. Signed input is
// each panel's generalized bending load relative to its own 1 g load.
// These response curves are gameplay tuning, not engineering allowables.
const { min, max, abs } = Math
const sat = (n) => min(1, max(0, n))
const clean = (n) => (Number.isFinite(n) ? sat(n) : 0)
function panel(data) {
  const damage = clean(data?.damage)
  return { fatigue: clean(data?.fatigue), damage, bend: (data?.bend < 0 ? -1 : 1) * damage * 0.82 }
}
export function newStructure() {
  return { left: panel(), right: panel() }
}
export function restoreStructure(saved) {
  return { left: panel(saved?.left), right: panel(saved?.right) }
}
export function condition(state) {
  const l = state?.left?.damage ?? 0,
    r = state?.right?.damage ?? 0
  const damage = max(l, r)
  const fatigue = max(state?.left?.fatigue ?? 0, state?.right?.fatigue ?? 0)
  return { damage, fatigue, side: abs(l - r) < 0.015 ? 0 : l > r ? -1 : 1, integrity: 1 - damage }
}
// Once a crease starts, later compression weakens the same seam. Reversing
// the controls cannot roll back the accumulated strain or restore the skin.
function setPanel(p, amount, sign) {
  if (!(amount > p.damage)) return
  p.damage = min(1, amount)
  p.bend = (Math.sign(p.bend) || sign) * p.damage * 0.82
}
function accumulate(p, dt, load) {
  if (!Number.isFinite(load)) return
  const level = load < 0 ? -load * 1.89 : load
  if (level <= 4.25) return
  const fatigueRate = 0.021 * (level - 4.25) ** 2
  const fatigue = sat(p.fatigue + dt * fatigueRate)
  const over = max(0, level - (6.13 - 0.66 * p.fatigue))
  const yieldRate = 0.115 * over ** 1.55
  // Repeated heavy loading also accumulates permanent set without a single
  // excursion into the peak band. No fatigue is consumed in quiet flight.
  const cyclic = 0.72 * (max(0, fatigue - 0.43) - max(0, p.fatigue - 0.43))
  p.fatigue = fatigue
  setPanel(p, p.damage + dt * yieldRate + cyclic, Math.sign(load))
}
export function strain(state, dt, leftG, rightG) {
  if (!state || !Number.isFinite(dt) || dt <= 0) return
  accumulate(state.left, dt, leftG)
  accumulate(state.right, dt, rightG)
}
// A rough touchdown distributes a short compression impulse. Off-centre
// contact concentrates it on the nearer panel. Call once per contact.
export function impact(state, side, amount) {
  if (!state || !Number.isFinite(side) || !Number.isFinite(amount)) return
  const bias = max(-1, min(1, side))
  const severity = sat(amount)
  for (const sign of [-1, 1]) {
    const p = sign < 0 ? state.left : state.right
    const dose = severity * (0.55 + 0.45 * sign * bias)
    p.fatigue = sat(p.fatigue + 0.43 * dose)
    setPanel(p, p.damage + dose, -1)
  }
  return condition(state)
}
// Local loss ramps toward the failed skin. Preserve the inboard sections,
// feeding differential torque back through the game's existing strip forces.
const sound = Object.freeze({ lift: 1, drag: 0, incidence: 0, control: 1 })
export function stripDamage(state, side, eta) {
  const p = side < 0 ? state?.left : state?.right
  if (!p?.damage) return sound
  const u = sat((eta - 0.19) / 0.68)
  const k = u * u * (3 - 2 * u)
  const loss = k * p.damage
  return {
    lift: 1 - 0.59 * loss,
    drag: 0.089 * loss + 0.034 * loss * loss,
    incidence: -0.044 * k * p.bend,
    control: 1 - 0.81 * loss,
  }
}
