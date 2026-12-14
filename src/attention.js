import * as T from 'three'
const forward = new T.Vector3(0, 0, 1)
const deg = 180 / Math.PI
// Solve each eye separately in its own parent's moving reference system.
// Return rotations in Voidweld's intrinsic XYZ order, preserving forward +Z.
export function fixation(eye, target, weight = 1) {
  const local = eye.parent.worldToLocal(new T.Vector3(...target)).sub(eye.position)
  if (local.lengthSq() < 1e-12) throw Error('Focus cannot be at the eye origin')
  if (local.z <= 0) throw Error('Choose a point in front of the eye rig')
  const q = new T.Quaternion().setFromUnitVectors(forward, local.normalize())
  return new T.Euler()
    .setFromQuaternion(eye.quaternion.clone().slerp(q, weight), 'XYZ')
    .toArray()
    .slice(0, 3)
    .map((x) => deg * x)
}
export function aim(
  model,
  clip,
  { from = 0, to = clip?.end, eyes = ['Eye_L', 'Eye_R'], fade = 0, target },
  { pose, key },
) {
  if (
    !clip ||
    ![from, to, fade].every(Number.isInteger) ||
    from < 0 ||
    from > to ||
    to > clip.end ||
    fade < 0 ||
    2 * fade > to - from
  )
    throw Error('Invalid focus interval')
  if (!Array.isArray(eyes) || !eyes.length || eyes.some((id) => !model.objects[id]?.isBone))
    throw Error('Select eye bones')
  const frames = []
  for (let f = from; f <= to; f++) {
    pose(model, clip, f)
    const p = typeof target === 'function' ? target(f, model) : target
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
      throw Error('A world-space point is required')
    const u = fade ? Math.min(1, (f - from) / fade, (to - f) / fade) : 1
    for (let id of eyes) frames.push([id, { f, r: fixation(model.objects[id], p, u * u * (3 - 2 * u)) }])
  }
  for (const [id, k] of frames) key(clip, id, k)
}

// Upper-lid follow is coupled to the eyeballs in the animated parent frame.
// Blink still owns full closure. The velocity response is evaluated before
// writing keys so looking down and then blinking has no feedback loop.
export function followLids(
  doc,
  clip,
  { eyes = ['Eye_L', 'Eye_R'], target = 'Look_down', from = 0, to = clip?.end, lag = 36, strength = 1 },
  api,
) {
  const { sample, key, bindings } = api
  if (
    !eyes.length ||
    eyes.some((id) => !doc.nodes.some((n) => n.id === id && n.kind === 'bone')) ||
    !bindings.has(target)
  )
    throw Error('Expected eye joints and a lid-follow shape')
  if (
    !clip ||
    ![from, to].every(Number.isInteger) ||
    from < 0 ||
    to < from ||
    to > clip.end ||
    ![lag, strength].every(Number.isFinite) ||
    lag < 0 ||
    strength < 0 ||
    strength > 2
  )
    throw Error('Invalid lid follow')
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]))
  const closure = ['Blink_L', 'Blink_R'].map((name) => bindings.get(name)?.[0]).filter(Boolean)
  const result = []
  let lid = 0
  for (let f = 0; f <= to; f++) {
    const pitch = eyes.reduce((s, id) => s + sample(nodes.get(id), clip, f).r[0], 0) / eyes.length
    const blink = closure.reduce((b, [id, j]) => Math.max(b, sample(nodes.get(id), clip, f).w[j]), 0)
    const desired = Math.max(0, Math.min(1, strength * (0.12 + 0.077 * pitch)))
    lid += (desired - lid) * (f && lag ? -Math.expm1(-1000 / (clip.fps * lag)) : 1)
    result.push(lid * Math.max(0, 1 - blink))
  }
  for (const [id, i] of bindings.get(target)) {
    const node = nodes.get(id)
    const keys = result.slice(from).map((v, j) => {
      const w = sample(node, clip, j + from).w.slice()
      w[i] = v
      return { f: j + from, w }
    })
    for (const k of keys) key(clip, id, k)
  }
}
