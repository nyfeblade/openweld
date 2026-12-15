import { blank } from '../engine.js'
import { production } from '../studio/plan.js'
export const pi = Math.PI,
  tau = pi * 2,
  { sin, cos, pow } = Math
export const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i, i / n, (i * tau) / n))
export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
export function stage(name, seconds, bpm) {
  const doc = blank()
  doc.materials = {}
  doc.name = name
  const clip = doc.clips[0]
  Object.assign(clip, { name, fps: 24, end: 24 * seconds, interpolation: 'monotone' })
  const p = (doc.production = production(doc, {
    seconds,
    mode: 'director',
    bpm,
    tracks: [],
    shots: [],
    grade: {},
  }))
  function mat(id, color, metalness = 0.03, roughness = 0.45, props = {}) {
    doc.materials[id] = { color, metalness, roughness, ...props }
    return id
  }
  function ink(id, color, glow = 1, props = {}) {
    return mat(id, '#000000', 0, 1, { emissive: color, glow, double: true, ...props })
  }
  function mesh(id, mat, geo, p = [0, 0, 0], parent = null, r, s) {
    doc.nodes.push({ kind: geo ? 'mesh' : 'group', id, p, r, s, parent, mat, geo })
    return id
  }
  const group = (id, p, parent, r, s) => mesh(id, undefined, undefined, p, parent, r, s)
  function key(id, t, props) {
    ;(clip.keys[id] ??= []).push({ f: Math.round(t * 24), ...props })
  }
  function shot(time, aim, field, yaw, tilt, roll, extra = {}) {
    p.shots.push({ time, aim, field, yaw, tilt, roll, ...extra })
  }
  function copies(id, mat, source, copies, ...args) {
    return mesh(id, mat, { type: 'array', source, copies }, ...args)
  }
  return { doc, p, mat, ink, mesh, group, key, shot, copies }
}
