import { Vector3, Raycaster, Box3 } from 'three'
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh'
import { cameraAt } from '../director.js'
import { build, pose, dispose } from '../engine.js'
const V = (...v) => new Vector3(...v)
const degree = Math.PI / 180
const rounded = (v) => Math.round(v * 1000) / 1000
// Test all candidate positions against each evaluated pose once. Nothing is written until apply.
export function reviewCamera(
  doc,
  { samples = 9, repair = false, subject, angles = [0, 12, -12, 28, -28, 52, -52, 90, -90, 155] } = {},
) {
  const keys = doc.production?.shots
  if (doc.production?.mode !== 'director') throw Error('Switch the production to Director mode')
  if (!keys?.length) throw Error('Set Director camera keys first')
  if (
    !Number.isInteger(samples) ||
    samples < 2 ||
    samples > 32 ||
    !Array.isArray(angles) ||
    angles.length > 20 ||
    !angles.every((v) => Number.isFinite(v) && Math.abs(v) <= 360)
  )
    throw Error('Choose 2–32 samples and up to 20 candidate angles')
  const model = build(doc),
    clip = doc.clips.find((c) => c.name === doc.production.clip) ?? doc.clips[0]
  try {
    const entries = [],
      ops = [],
      cast = new Raycaster()
    cast.firstHitOnly = true
    const obstacles = []
    model.root.traverseVisible((o) => {
      if (!o.isMesh || o.material.transparent || o.isSkinnedMesh || o.morphTargetInfluences) return
      if (o.geometry.attributes.position.count > 900 && !o.geometry.boundsTree)
        o.geometry.boundsTree = new MeshBVH(o.geometry)
      o.raycast = acceleratedRaycast
      obstacles.push(o)
    })
    for (let i = 0; i < keys.length;) {
      let end = i + 1
      while (end < keys.length && !keys[end].cut) end++
      const target = subject || keys[i].follow,
        actor = target && Object.hasOwn(model.objects, target) && model.objects[target]
      if (!actor) {
        if (target) throw Error('Unknown camera target ' + target)
        i = end
        continue
      }
      const start = keys[i].time,
        stop = keys[end]?.time ?? doc.production.seconds
      const ignore = new Set()
      actor.traverse((o) => ignore.add(o))
      const occluders = obstacles.filter((o) => !ignore.has(o))
      const trials = [...new Set([0, ...angles])].map((angle) => ({ angle, blocked: [], framing: 0 }))
      for (let j = 0; j < samples; j++) {
        const t = start + ((stop - start) * (j + 0.13)) / samples
        pose(model, clip, (t * clip.end) / doc.production.seconds)
        model.root.updateMatrixWorld(true)
        const center = actor.getWorldPosition(V())
        const k = cameraAt(keys, t, null, (id) => model.objects[id]?.getWorldPosition?.(V()).toArray())
        const d = k.field / (2 * Math.tan((k.fov * degree) / 2)),
          tilt = k.tilt * degree
        const box = new Box3().setFromObject(actor)
        for (const trial of trials) {
          const y = (k.yaw + trial.angle) * degree
          const eye = V(Math.sin(y) * Math.cos(tilt), Math.sin(tilt), Math.cos(y) * Math.cos(tilt))
            .multiplyScalar(d)
            .add(V(...k.aim))
          const delta = center.clone().sub(eye)
          cast.near = d * 0.03
          cast.far = delta.length()
          cast.set(eye, delta.normalize())
          const hit = cast.intersectObjects(occluders, false)[0]
          if (hit) trial.blocked.push([rounded(t), hit.object.name])
          if (!box.isEmpty() && box.getSize(V()).y > k.field * 0.96) trial.framing++
        }
      }
      const current = trials[0],
        best = trials.reduce((a, b) => (b.blocked.length < a.blocked.length ? b : a))
      if (repair && best.angle)
        for (const q of keys.slice(i, end)) {
          const { time, ...props } = q
          ops.push({ op: 'shot', time, props: { ...props, yaw: (q.yaw ?? 0) + best.angle } })
        }
      entries.push({
        time: start,
        target,
        blocked: current.blocked,
        nearCrop: current.framing,
        offset: best.angle,
        remaining: best.blocked.length,
      })
      i = end
    }
    return { samples, entries, ops }
  } finally {
    dispose(model)
  }
}
