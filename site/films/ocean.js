import { series, random, sin, cos } from '../../src/collection/stage.js'
import { fabric, noise } from './takes.js'

// A second, slower current carries suspended particles behind the subject.
// A few large out-of-focus particles pass close to the lens.
export function plankton({ copies, ink, group, key }, speed = 1) {
  const rand = random(433)
  for (let j = 0; j < 3; j++) {
    const id = group('Tide' + j)
    const pale = ink('Snow' + j, ['#5a9dc1', '#94d2e6', '#6aaabf'][j], 0.48, {
      opacity: [0.47, 0.52, 0.27][j],
      additive: true,
    })
    copies(
      'Drift' + j,
      pale,
      { type: 'ico', radius: 1, detail: 0 },
      series([2100, 1340, 310][j], () => {
        const r = (0.002 + rand() ** 5 * 0.009) * (j === 2 ? 1.5 : 1)
        return {
          p: [rand() * 16 - 10, rand() * 9 - 4.7, rand() * [7, 4, 3][j] + [-8, -1, 3][j]],
          s: [r, r * (1 + rand() * 0.9), r],
        }
      }),
      [0, 0, 0],
      id,
    )
    for (let i = 0; i <= 16; i++)
      key(id, i, {
        p: [i * (0.18 + j * 0.088) * speed, 0.113 * sin(i * 0.9 + j) - 0.027 * i, 0.21 * cos(i * 0.5 + j)],
        r: [1.4 * sin(i * 0.6), 0, 1.8 * sin(i * 0.41 + j)],
      })
  }
}

export function surface({ mesh, mat, key }, height) {
  const sea = mat('Swell', '#83cfde', 0.16, 0.34, {
    double: true,
    transparent: true,
    opacity: 0.79,
    emissive: '#206983',
    glow: 0.39,
  })
  // Tessellate the moving underside of the swell. The specular horizon is
  // broken up at three wavelengths, not a camera-locked screen texture.
  mesh(
    'Sunlit_surface',
    sea,
    fabric(246, 159, (u, v) => {
      const x = (u - 0.5) * 32,
        z = (v - 0.5) * 24
      const swell =
        0.114 * sin(2 * x + 2.71 * z + sin(x * 0.84)) +
        0.066 * cos(6 * z - 1.8 * x) +
        0.024 * sin(9 * z + x * 7)
      const r = noise(x * 2, z * 2) + 0.55 * noise(x * 5, z * 8)
      const k = 0.08 + 0.94 * Math.pow(Math.abs(sin(7 * r + 0.48 * x + z)), 6)
      return [x, swell + 0.13 * r, z, [k * 0.37, k * 0.77, k, Math.max(0, 1 - (x * x + z * z) / 112)]]
    }),
    [0, height, 0],
  )
  for (let i = 0; i <= 16; i++)
    key('Sunlit_surface', i, {
      p: [0.3 * i - 2.4, height + 0.052 * sin(i * 1.7), 0.18 * i],
      r: [1.3 * sin(i), 2 * i, 0.64 * sin(i * 0.7)],
    })
}
