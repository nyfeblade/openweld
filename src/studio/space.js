import { soundstage } from './soundstage.js'
// Default source -> listener propagation. Coordinates are relative to a stationary
// listener in metres. +X is right and +Y is up. A path prescribes emission
// positions, never the arrival times heard by the listener.
const R = 48000,
  soundSpeed = 343,
  tau = 2 * Math.PI
const { min, max, floor, ceil, abs, hypot, cos, sin, exp, sqrt } = Math
const clamp = (x, a, b) => max(a, min(x, b))
// Planes are first-order image sources. [axis, signed distance, return gain].
// The late field uses eight mutually coupled, damped delay lines.
export const rooms = {
  dry: { rt: 0, walls: [] },
  cabin: {
    rt: 0.17,
    cut: 2900,
    wet: 0.12,
    walls: [
      [0, -0.67, 0.33],
      [0, 0.83, 0.3],
      [1, -1.1, 0.19],
      [1, 0.48, 0.24],
      [2, -0.93, 0.36],
      [2, 1.57, 0.27],
    ],
  },
  studio: {
    rt: 0.41,
    cut: 4600,
    wet: 0.18,
    walls: [
      [0, -2.8, 0.32],
      [0, 2.34, 0.31],
      [1, -1.37, 0.44],
      [1, 1.73, 0.28],
      [2, -2.09, 0.31],
      [2, 4.15, 0.27],
    ],
  },
  hall: {
    rt: 1.76,
    cut: 5400,
    wet: 0.27,
    walls: [
      [0, -7.1, 0.51],
      [0, 5.8, 0.46],
      [1, -1.46, 0.55],
      [1, 6.5, 0.46],
      [2, -5.58, 0.42],
      [2, 12, 0.36],
    ],
  },
  hangar: {
    rt: 2.69,
    cut: 4900,
    wet: 0.34,
    walls: [
      [0, -26, 0.57],
      [0, 14, 0.48],
      [1, -1.36, 0.54],
      [1, 13, 0.43],
      [2, -17, 0.45],
      [2, 35, 0.39],
    ],
  },
  yard: {
    rt: 0.58,
    cut: 3400,
    wet: 0.076,
    walls: [
      [1, -1.44, 0.49],
      [2, -32, 0.26],
      [0, 22, 0.18],
    ],
  },
}
const xyz = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && abs(n) <= 400)
export function validatePath(path, duration, limit = 32) {
  if (!Array.isArray(path) || path.length < 1 || path.length > limit || !path.every(xyz))
    throw Error('Set 1–' + limit + ' positions as [x,y,z] metres, within ±400 m')
  for (let i = 1; i < path.length; i++) {
    const [x, y, z] = path[i],
      [a, b, c] = path[i - 1]
    if (hypot(x - a, y - b, z - c) * (path.length - 1) > duration * 235)
      throw Error('Slow the sound path below 235 m/s or extend the duration')
  }
}
export function validateSpace(q) {
  if (q.directivity !== undefined && (!Number.isFinite(q.directivity) || abs(q.directivity) > 1))
    throw Error('Set directivity between -1 and 1')
  if (q.emissionAxis !== undefined && (!xyz(q.emissionAxis) || hypot(...q.emissionAxis) < 1e-5))
    throw Error('Set a nonzero emission axis [x,y,z]')
  if (q.space !== undefined && (typeof q.space !== 'string' || !Object.hasOwn(rooms, q.space)))
    throw Error('Choose a listening space')
  if (q.path !== undefined) validatePath(q.path, q.duration)
  if (q.listener !== undefined && !xyz(q.listener)) throw Error('Set listener as [x,y,z] metres')
  for (const k of ['follow', 'gameLoop'])
    if (q[k] !== undefined && typeof q[k] !== 'boolean') throw Error('Check ' + k)
  if (q.follow && (!q.node || q.path)) throw Error('Follow requires a linked node and an empty manual path')
  if (
    q.reflections !== undefined &&
    (!Number.isFinite(q.reflections) || q.reflections < 0 || q.reflections > 1)
  )
    throw Error('Set reflections from 0 to 1')
}
export function roomTail(q) {
  const pts = q.path ?? [[0, 0, q.distance ?? 0]]
  const seconds = (Math.max(...pts.map((x) => hypot(...x))) + (q.stageReach ?? 0)) / soundSpeed
  return seconds + ((q.reflections ?? 1) > 0 ? rooms[q.space ?? 'dry'].rt : 0)
}
function diffuse(audio, room) {
  const delay = [613, 827, 953, 1069, 1229, 1481, 1669, 1877]
  const states = new Float64Array(8)
  const buffers = delay.map((n) => new Float32Array(2 * floor(n * min(0.98, sqrt(room.rt) * 0.47)) + 1))
  const feedback = buffers.map((d) => 0.001 ** (d.length / R / room.rt))
  const cut = 1 - exp((-tau * room.cut) / R)
  for (let i = 0; i < audio.length; i += 2) {
    let sum = 0,
      l = 0,
      r = 0
    for (let j = 0; j < 8; j++) {
      const buf = buffers[j],
        k = (i >> 1) % buf.length
      states[j] += cut * (buf[k] - states[j])
      sum += states[j]
      l += j & 1 ? states[j] : -states[j]
      r += j & 2 ? states[j] : -states[j]
    }
    const input = 0.5 * (audio[i] + audio[i + 1])
    for (let j = 0; j < 8; j++) {
      const buf = buffers[j]
      // An orthogonal Householder reflection conserves energy before damping.
      buf[(i >> 1) % buf.length] = feedback[j] * (states[j] - 0.25 * sum) + input * (j & 4 ? 0.31 : -0.31)
    }
    audio[i] += l * 0.44
    audio[i + 1] += r * 0.44
  }
}
// Position, absorption and ear delays vary over the trajectory. Evaluate
// the time mapping in 32-frame pieces and interpolate at *arrival* time.
// A receding source stretches the waveform, an approaching source compresses it.
function transmit(source, path, wall, q, room, leftRight, late, field = null) {
  const { occlusion: obstacle = 0, pan = 0, reflections: reflect = 0.76, directivity = 0 } = q
  // Smooth the orientation at polyline corners. Fixed speaker axes are
  // also useful for sources that rotate independently of their motion.
  const axes = directivity
    ? path.map((_, i) => {
        const a = path[max(0, i - 1)],
          b = path[min(path.length - 1, i + 1)]
        return q.emissionAxis ?? b.map((n, j) => n - a[j])
      })
    : null
  const [axis, plane, send] = wall ?? [0, 0, 1],
    n = source.length
  function sample(i, v) {
    const t = (i / n) * (path.length - 1),
      k = floor(t),
      a = path[k],
      b = path[k + 1] ?? a
    let x = a[0] + (b[0] - a[0]) * (t - k),
      y = a[1] + (b[1] - a[1]) * (t - k),
      z = a[2] + (b[2] - a[2]) * (t - k)
    let valid = 1
    if (wall && !field) {
      const boundary = plane - [x, y, z][axis]
      valid = clamp(boundary * Math.sign(plane) * 3, 0, 1)
      if (axis === 0) x += 2 * boundary
      else if (axis === 1) y += 2 * boundary
      else z += 2 * boundary
    }
    let distance = hypot(x, y, z),
      lateral = x / max(0.72, distance),
      gain = 1,
      cutoffLimit = 22000
    let dx = wall && axis === 0 ? x : -x,
      dy = wall && axis === 1 ? y : -y,
      dz = wall && axis === 2 ? z : -z
    if (field) {
      const f = (i / n) * (field.length - 1),
        index = floor(f)
      const a = field[index],
        b = field[index + 1] ?? a,
        u = f - index
      distance = a.distance + u * (b.distance - a.distance)
      gain = a.gain + u * (b.gain - a.gain)
      lateral = a.side + u * (b.side - a.side)
      cutoffLimit = a.cutoff + u * (b.cutoff - a.cutoff)
      if (directivity) {
        dx = a.direction[0] + u * (b.direction[0] - a.direction[0])
        dy = a.direction[1] + u * (b.direction[1] - a.direction[1])
        dz = a.direction[2] + u * (b.direction[2] - a.direction[2])
      }
    }
    if (axes) {
      const lo = axes[k],
        hi = axes[k + 1] ?? lo
      const tx = lo[0] + (t - k) * (hi[0] - lo[0]),
        ty = lo[1] + (t - k) * (hi[1] - lo[1]),
        tz = lo[2] + (t - k) * (hi[2] - lo[2])
      const norm = hypot(tx, ty, tz) * hypot(dx, dy, dz)
      if (norm > 1e-6) {
        const c = clamp((tx * dx + ty * dy + tz * dz) / norm, -1, 1) * Math.sign(directivity)
        const lobe = (0.5 + 0.5 * c) ** 2
        gain *= 1 - 0.92 * abs(directivity) * (1 - lobe)
        cutoffLimit = min(cutoffLimit, 21000 * (1 - 0.88 * abs(directivity) * (1 - lobe)))
      }
    }
    const side = clamp(pan + lateral, -1, 1)
    const theta = ((1 + side * 0.88) * Math.PI) / 4
    const direct = (1 - 0.82 * obstacle) / (1 + 0.24 * distance)
    const level =
      gain * (wall ? (reflect * valid * send * (1 - 0.44 * obstacle)) / (1 + 0.18 * distance) : direct)
    const cutoff =
      min(cutoffLimit, wall && !field ? room.cut * 1.23 : 21300, 20800 / (1 + 0.012 * distance)) *
      (1 - 0.963 * obstacle)
    const arrival = i + (R * distance) / soundSpeed
    v[0] = arrival + max(0, side) * R * 0.00061
    v[1] = arrival + max(0, -side) * R * 0.00061
    v[2] = level * cos(theta)
    v[3] = level * sin(theta)
    v[4] = cutoff * (1 - 0.79 * max(0, side))
    v[5] = cutoff * (1 - 0.79 * max(0, -side))
    v[6] = wall ? 0 : (reflect * room.wet) / (1 + 0.064 * distance)
  }
  const first = new Float64Array(7),
    last = new Float64Array(7)
  sample(0, first)
  const state = [0, 0],
    step = path.length === 1 && !field ? n : 32
  for (let i = 0; i < n; i += step) {
    const stop = min(n, i + step)
    sample(stop, last)
    for (let ch = 0; ch < 2; ch++) {
      const start = first[ch],
        end = last[ch],
        rate = (stop - i) / (end - start)
      if (end <= start) continue
      const fc = max(50, min(20500 / max(1, rate), first[4 + ch]))
      const alpha = 1 - exp((-tau * fc) / R)
      const gain0 = first[2 + ch],
        gainSlope = (last[2 + ch] - gain0) / (end - start)
      const until = min(ceil(end), leftRight.length >> 1)
      let v = state[ch]
      for (let j = ceil(start); j < until; j++) {
        const x = i + (j - start) * rate,
          k = floor(x),
          u = x - k
        const z = source[k] + ((source[k + 1] ?? 0) - source[k]) * u
        v += alpha * (z - v)
        leftRight[j * 2 + ch] += v * (gain0 + gainSlope * (j - start))
        if (late && !wall) late[2 * j + ch] += v * first[6]
      }
      state[ch] = v
    }
    first.set(last)
  }
}
export function propagate(source, q, stage, at = 0) {
  const room = rooms[q.space ?? 'dry']
  const path = q.path ?? [[0, 0, q.distance ?? 0]]
  const reflections = q.reflections ?? 0.76,
    wet = room.rt && reflections
  const field = stage && q.path ? soundstage(path, stage, at, source.length / R, reflections) : null
  const tail = field ? field.seconds + (wet ? room.rt : 0) : roomTail(q)
  const n = source.length + ceil(tail * R) + ceil(0.001 * R)
  const output = new Float32Array(2 * n)
  const late = wet ? new Float32Array(output.length) : null
  transmit(source, path, null, q, room, output, late, field?.paths[0])
  if (field)
    for (const echo of field.paths.slice(1)) transmit(source, path, [0, 0, 1], q, room, output, null, echo)
  if (wet) {
    if (!field) for (const wall of room.walls) transmit(source, path, wall, q, room, output)
    diffuse(late, room)
    for (let i = 0; i < output.length; i++) output[i] += late[i]
  }
  return output
}
