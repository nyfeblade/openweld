import { Vector3 } from 'three'
import { bindings } from './director.js'
import { rate, renderTrack } from './studio/synth.js'
import { envelope } from './studio/dialogue.js'

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const point = () => new Vector3()

// A beat is an overlapping gesture, not an override of the animation clip.
// Values are pitch, roll and lid opening in the actor's local space.
const gesture = {
  listen: [-0.025, 0.058, 0.03],
  concern: [0.094, -0.084, -0.18],
  surprise: [-0.139, 0.043, 0.25],
  resolve: [0.064, 0, -0.21],
  relief: [-0.043, 0.093, -0.085],
  doubt: [0.02, -0.125, -0.13],
  still: [0, 0, 0],
}

// Seeking, background renders and sub-frame sampling must return the same pose.
// Derive breathing phase and blink times from the ID rather than clip order.
function rhythm(id, seconds) {
  let seed = 17
  for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const phase = next() * 6.28,
    blinks = []
  for (let t = 0.7 + 3 * next(); t < seconds; t += 2.7 + next() * 4.3) blinks.push(t)
  return { phase, blinks }
}
function voice(plan, t) {
  // Use a dry tap so that echoes don't move the mouth.
  const levels = envelope(renderTrack(plan, { ...t, send: 0, inserts: [], gain: 0, automation: [] }), rate)
  let current = 0
  for (let i = 0; i < levels.length; i++) {
    const x = clamp((levels[i] - 0.004) * 9)
    current += (x - current) * (x > current ? 0.48 : 0.19)
    levels[i] = current
  }
  return (time) => {
    const f = (time + 0.032) * 100,
      i = Math.floor(f)
    return (levels[i] ?? 0) * (1 - f + i) + (levels[i + 1] ?? 0) * (f - i)
  }
}
export function performanceLayer(plan, model, voices = new Map()) {
  if (!plan?.actors?.length || plan.mode !== 'director') return null
  const object = (id) => (model.objects[id]?.isObject3D ? model.objects[id] : null)
  const cast = plan.actors.map((a) => {
    const track = plan.tracks.find((t) => t.id === a.track)
    if (track && !voices.has(track.id)) voices.set(track.id, voice(plan, track))
    return {
      ...a,
      ...rhythm(a.id, plan.seconds),
      ...Object.fromEntries(bindings.map((k) => [k, object(a[k])])),
      beats: plan.beats.filter((b) => b.actor === a.id),
      speech: voices.get(a.track),
    }
  })
  return (time) => {
    // Snapshot targets first. Two characters can look at each other independently.
    const poses = cast.map((a) => {
      let pitch = 0,
        roll = 0,
        yaw = 0,
        lid = 1,
        still = 0
      const s = a.speech?.(time) ?? 0
      let blink = 0
      const blinkAt = (t) => {
        const dt = time - t
        blink = Math.max(blink, smooth((dt + 0.063) / 0.063) * smooth(1 - dt / 0.119))
      }
      for (const t of a.blinks) blinkAt(t)
      for (const b of a.beats) {
        const dt = time - b.time,
          d = b.duration ?? 1.6
        if (dt < -0.16 || dt > d) continue
        const w =
          smooth((dt + 0.16) / Math.min(0.54, d * 0.32 + 0.13)) *
          smooth((d - dt) / Math.min(0.63, d * 0.43)) *
          (b.strength ?? 1)
        const [x, z, h] = gesture[b.emotion ?? 'listen']
        if (b.emotion === 'still') {
          still = Math.max(still, clamp(w))
          continue
        }
        if (b.emotion === 'relief' || b.emotion === 'concern') blinkAt(b.time + 0.095)
        pitch += w * x
        roll += w * z
        lid += w * h
        const target = object(b.lookAt)
        if (a.head && target) {
          const dir = a.head.worldToLocal(target.getWorldPosition(point())).normalize()
          yaw += w * clamp(Math.atan2(dir.x, dir.z), -0.39, 0.39) * 0.56
          pitch -= w * clamp(dir.y, -0.28, 0.28) * 0.56
        }
      }
      const weight = (a.strength ?? 1) * (1 - still)
      const breath = Math.sin(time * 1.8 + a.phase + 0.45 * Math.sin(time * 1.3))
      const accent = s * Math.sin(time * 6.9 + a.phase)
      return {
        pitch: weight * clamp(pitch + 0.012 * breath + 0.043 * accent, -0.35, 0.35),
        roll: weight * clamp(roll + 0.008 * breath, -0.33, 0.33),
        yaw: weight * clamp(yaw, -0.43, 0.43),
        lid: clamp(1 + weight * (lid - 1 - 0.95 * blink), 0.047, 1.46),
        s: s * weight,
      }
    })
    cast.forEach(({ head, eyes, jaw, mouth }, i) => {
      const p = poses[i]
      if (head) {
        head.rotateY(p.yaw)
        head.rotateX(p.pitch)
        head.rotateZ(p.roll)
      }
      if (eyes) eyes.scale.y *= p.lid
      if (jaw) jaw.rotateX(0.31 * p.s)
      if (mouth) {
        mouth.scale.y *= 1 + 1.48 * p.s
        mouth.scale.x *= 1 - 0.13 * p.s
      }
    })
    model.root.updateMatrixWorld(true)
  }
}
