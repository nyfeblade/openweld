// Each lane cycles independently. A three-step accent over a sixteen-step
// rhythm should keep its phase when the note pattern wraps.
export const laneRanges = {
  velocity: [0, 2],
  timing: [-0.45, 0.45],
  gate: [0.02, 4],
  cutoff: [0, 1],
  resonance: [0, 1],
  slide: [0, 1],
  accent: [0, 1],
}
export function validateLocks(locks) {
  if (!locks || typeof locks !== 'object' || Array.isArray(locks))
    throw new Error('Supply step locks as a map of lane names to numbers or arrays')
  for (const [name, value] of Object.entries(locks)) {
    if (!Object.hasOwn(laneRanges, name)) throw new Error('Unknown step lane ' + name)
    const [lo, hi] = laneRanges[name]
    const lane = Array.isArray(value) ? value : [value]
    if (!lane.length || lane.length > 128 || !lane.every((v) => Number.isFinite(v) && v >= lo && v <= hi))
      throw new Error(name + ' expects 1–128 values in ' + lo + ' to ' + hi)
  }
}
export function stepAt(locks, index, step, previous) {
  const out = { index, step, previous, velocity: 1, timing: 0 }
  if (locks)
    for (const [name, v] of Object.entries(locks)) out[name] = Array.isArray(v) ? v[index % v.length] : v
  return out
}
