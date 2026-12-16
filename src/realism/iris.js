import { pngURI } from './transfer.js'
import * as T from 'three'

// Project the iris in the optical axis of the eye. Reflections are produced
// by the outer surface, so there are no painted highlights in the pigment.
export function irisPigment(eye, frame, side, { colour = [139, 137, 95], pupil = 0.455, seed = 219 } = {}) {
  const n = 512,
    map = new Uint8ClampedArray(4 * n * n)
  const inv = new T.Quaternion(...frame.rotation).invert(),
    origin = new T.Vector3(...frame.center)
  const uv = eye.geo.vertices.map((v) => {
    const p = new T.Vector3(...v).sub(origin).applyQuaternion(inv).divideScalar(frame.unit)
    return [0.5 + (p.x - side * 2.215) / 2.62, 0.5 - (p.y - 0.105) / 2.62]
  })
  const gauss = (x) => Math.exp(-x * x)
  function fade(a, b, x) {
    let t = Math.max(0, Math.min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const phase = side * 1.48
  const blend = (a, b, t) => a * (1 - t) + b * t
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 2.62,
        y = (0.5 - (j + 0.5) / n) * 2.62
      const angle = Math.atan2(y, x) + phase,
        r = Math.hypot(x, y),
        rho = Math.hypot(x / pupil, y / (pupil * 1.19))
      const wave = (k, a = 1) => Math.sin(k * angle + a * Math.sin(9 * angle + 5 * r) + 2 * r)
      const noise = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
      const streak =
        0.084 * wave(88, 3) +
        0.046 * wave(127) +
        0.068 * wave(31) +
        0.055 * wave(207, 3) +
        0.063 * wave(9) +
        0.108 * noise
      const crypt = gauss((rho - 1.24 - 0.035 * wave(23)) / 0.12)
      const stroma = (0.86 + streak - 0.14 * wave(4) * r + 0.16 * crypt) * (1 - 0.49 * fade(0.04, 0.57, y))
      const outer = fade(0.666, 0.995, r + streak * 0.078)
      const border = fade(0.985, 1.04, rho + 0.016 * wave(51))
      const rim = gauss((rho - 1.05) / 0.083)
      const index = (j * n + i) * 4
      for (let k = 0; k < 3; k++) {
        const tint = colour[k] * stroma * (1 - rim * 0.45)
        const iris = blend(tint, [30, 24, 22][k], outer)
        map[index + k] = blend([13, 11, 15][k], iris, border)
      }
      map[index + 3] = 255
    }
  return { uv, map: pngURI(map, n, false) }
}
