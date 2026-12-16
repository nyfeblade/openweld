// Acoustic geometry in metres. No renderer dependency. This module also
// runs in Riftcoast, where the boxes come from the live map.
export const soundMaterials = {
  concrete: [0.74, 0.09, 3900],
  metal: [0.81, 0.13, 8200],
  wood: [0.52, 0.25, 2850],
  glass: [0.67, 0.39, 6200],
  textile: [0.14, 0.47, 950],
  foam: [0.055, 0.18, 510],
  water: [0.69, 0.11, 5400],
}
const { min, max, abs, hypot } = Math
const dist = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export function validateStage(s) {
  if (s == null) return
  if (!Array.isArray(s.listener) || !s.listener.length || s.listener.length > 256)
    throw Error('Set 1–256 listener keys')
  let prev
  for (const key of s.listener) {
    if (
      !Array.isArray(key) ||
      key.length !== 5 ||
      !key.every(Number.isFinite) ||
      key[0] < 0 ||
      key[0] > 180 ||
      key.slice(1, 4).some((x) => abs(x) > 400) ||
      abs(key[4]) > 3600
    )
      throw Error('Listener keys are [seconds,x,y,z,yaw in degrees] within ±400 metres')
    if (
      prev &&
      (prev[0] >= key[0] ||
        dist(prev.slice(1), key.slice(1)) > 150 * (key[0] - prev[0]) ||
        abs(key[4] - prev[4]) > 720 * (key[0] - prev[0]))
    )
      throw Error('Use ascending listener keys up to 150 m/s and 720 degrees/s')
    prev = key
  }
  if (!Array.isArray(s.boxes) || s.boxes.length > 48) throw Error('Use an array of up to 48 acoustic boxes')
  for (const b of s.boxes) {
    if (
      !b ||
      ![b.min, b.max].every(
        (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && abs(n) <= 500),
      ) ||
      b.min.some((n, i) => n >= b.max[i]) ||
      typeof b.material !== 'string' ||
      !Object.hasOwn(soundMaterials, b.material)
    )
      throw Error('Set min, max and material for each acoustic box')
  }
}
// Segment/slab intersection. Suppress self-occlusion at a reflecting face.
function crossing(a, b, box) {
  let enter = 0,
    leave = 1
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k]
    if (abs(d) < 1e-8) {
      if (a[k] <= box.min[k] || a[k] >= box.max[k]) return 0
    } else {
      const p = (box.min[k] - a[k]) / d,
        q = (box.max[k] - a[k]) / d
      enter = max(enter, min(p, q))
      leave = min(leave, max(p, q))
      if (enter >= leave) return 0
    }
  }
  return leave - enter
}
export function transmission(a, b, boxes, ignore = -1) {
  let gain = 1,
    cutoff = 21000
  const length = dist(a, b)
  for (let i = 0; i < boxes.length; i++) {
    if (i === ignore) continue
    const amount = crossing(a, b, boxes[i])
    if (amount <= 0) continue
    const [, pass, hz] = soundMaterials[boxes[i].material]
    const coverage = min(1, (amount * length) / 0.11)
    gain *= 1 - (1 - pass) * coverage
    cutoff = min(cutoff, 21000 * (1 - coverage) + coverage * (300 + 0.19 * hz))
  }
  return { gain, cutoff }
}
export function reflected(a, b, boxes, face) {
  const index = Math.floor(face / 6),
    axis = face % 3,
    high = face % 6 >= 3,
    box = boxes[index],
    plane = (high ? box.max : box.min)[axis]
  const point = a.slice()
  point[axis] = 2 * plane - a[axis]
  const distance = dist(point, b)
  const result = { face, point, distance, gain: 0, cutoff: 0 }
  if ((high ? 1 : -1) * (a[axis] - plane) <= 0 || (high ? 1 : -1) * (b[axis] - plane) <= 0) return result
  const f = (plane - b[axis]) / (point[axis] - b[axis])
  const hit = []
  let edge = 1
  for (let k = 0; k < 3; k++) {
    hit[k] = b[k] + f * (point[k] - b[k])
    if (k !== axis) edge = min(edge, 2 * (hit[k] - box.min[k]), 2 * (box.max[k] - hit[k]))
  }
  if (edge <= 0) return result
  const [strength, , hz] = soundMaterials[box.material]
  const before = transmission(a, hit, boxes, index),
    after = transmission(hit, b, boxes, index)
  result.gain = edge * strength * before.gain * after.gain
  result.cutoff = min(hz, before.cutoff, after.cutoff)
  return result
}
export function reflections(a, b, boxes, maxDistance = 110) {
  const out = []
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i]
    for (let k = 0; k < 3; k++) {
      const high = b[k] > box.max[k]
      if (!high && b[k] >= box.min[k]) continue
      const offset = high ? b[k] - box.max[k] : box.min[k] - b[k]
      if (offset > maxDistance * 0.5) continue
      const path = reflected(a, b, boxes, i * 6 + k + (high ? 3 : 0))
      if (path.distance <= maxDistance && path.gain > 0.01) out.push(path)
    }
  }
  return out.sort((x, y) => y.gain / (2 + y.distance) - x.gain / (2 + x.distance))
}
export function listenerAt(keys, sec) {
  let lo = 0,
    hi = keys.length - 1
  while (hi - lo > 1) {
    const i = (hi + lo) >> 1
    if (keys[i][0] > sec) hi = i
    else lo = i
  }
  const a = keys[lo],
    b = keys[hi],
    t = lo === hi ? 0 : max(0, min(1, (sec - a[0]) / (b[0] - a[0])))
  const vals = []
  for (let i = 1; i <= 4; i++) vals.push(a[i] + (b[i] - a[i]) * t)
  return vals
}
// Solve arrival time against the moving receiver. The receiver's heading
// is evaluated when sound reaches it. Mirrored positions remain continuous
// even while a reflection is outside its finite face.
export function arrive(point, stage, time, face = -1) {
  const { boxes, listener } = stage
  let position = point
  if (face >= 0) {
    const axis = face % 3,
      b = boxes[Math.floor(face / 6)]
    position = point.slice()
    position[axis] = 2 * (face % 6 >= 3 ? b.max : b.min)[axis] - point[axis]
  }
  let ear = listenerAt(listener, time),
    distance = dist(position, ear)
  if (listener.length > 1)
    for (let i = 0; i < 12; i++) {
      ear = listenerAt(listener, time + distance / 343)
      const d = dist(position, ear)
      const converged = abs(distance - d) < 0.0001
      distance = d
      if (converged) break
    }
  const m = face < 0 ? transmission(point, ear, boxes) : reflected(point, ear, boxes, face)
  const yaw = (ear[3] * Math.PI) / 180,
    x = position[0] - ear[0],
    z = position[2] - ear[2]
  return {
    distance,
    // Fold the mirrored outgoing vector back to the original source.
    direction: [
      x * (face % 3 === 0 ? 1 : -1),
      (position[1] - ear[1]) * (face % 3 === 1 ? 1 : -1),
      z * (face % 3 === 2 ? 1 : -1),
    ],
    side: (x * Math.cos(yaw) - z * Math.sin(yaw)) / max(0.72, distance),
    gain: m.gain,
    cutoff: m.cutoff,
  }
}
