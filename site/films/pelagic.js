import { stage, series, sin, cos, random } from '../../src/collection/stage.js'
import { shark } from './shark.js'
import { plankton, surface } from './ocean.js'
import { sequence } from './takes.js'

export function pelagic() {
  const film = stage('Pelagic', 16, 90)
  const { doc, p, mat, copies, group, key } = film
  shark(doc)
  p.grade = {
    cinema: true,
    zenith: '#29829a',
    horizon: '#08435c',
    nadir: '#011d29',
    mist: '#0b495f',
    density: 0.106,
    ambient: 0.42,
    keyTint: '#b4e2ee',
    rimTint: '#6acfe9',
    azimuth: -23,
    key: 2.05,
    edge: 2.77,
    shafts: 0.72,
    caustics: 0.62,
    contrast: 1.065,
    saturation: 0.77,
    grain: 0.016,
    bloom: 0.27,
    vignette: 0.74,
    drift: 0.33,
    contact: 1.13,
    shadows: false,
  }
  surface(film, 2.69)
  plankton(film)
  // A school breaks line behind the dorsal fin. Bodies and caudal fins are
  // separate batches so the tails can beat without changing body length.
  const rand = random(4165)
  const flash = mat('Silversides', '#689dad', 0.58, 0.31, { double: true })
  for (let j = 0; j < 4; j++) {
    const id = group('Shoal' + j)
    const fish = series(35, () => {
      const r = 0.09 + rand() * 0.14
      return {
        p: [(rand() - 0.5) * 4, (rand() - 0.5) * 0.64, (rand() - 0.5) * 1.27],
        s: [r, r, r],
        r: [0, rand() * 18 - 9, rand() * 8 - 4],
      }
    })
    copies(
      'Fish' + j,
      flash,
      {
        type: 'mesh',
        vertices: [
          -0.65, 0, 0, -0.14, 0.13, 0, 0.45, 0, 0, -0.114, -0.114, 0, -0.12, 0, 0.106, -0.14, 0, -0.075,
        ],
        indices: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 0, 5, 1, 1, 5, 2, 2, 5, 3, 3, 5, 0],
      },
      fish,
      [0, 0, 0],
      id,
    )
    const tails = group('Fins' + j, [0, 0, 0], id)
    copies(
      'Forks' + j,
      flash,
      {
        type: 'mesh',
        vertices: [0, 0, 0, 0.23, 0.16, 0, 0.136, 0, 0, 0.22, -0.15, 0],
        indices: [0, 1, 2, 0, 2, 3],
      },
      fish.map(({ p, s }) => ({ p: [p[0] + s[0] * 0.39, p[1], p[2]], s })),
      [0, 0, 0],
      tails,
    )
    for (let i = 0; i <= 16; i++)
      key(id, i, {
        p: [2.9 - j * 2 + i * 0.34, 0.7 - j * 0.47 + 0.34 * sin(0.92 * i + j), -3 - j * 0.89],
        r: [0, 156 + 28 * sin(0.91 * i + j), 5 * cos(i + j)],
      })
    for (let i = 0; i <= 128; i++) key(tails, i / 8, { s: [1, 1 + 0.33 * cos(i * 2 + j), 1] })
  }
  sequence(p, [
    [
      0,
      [[-0.9, -0.03, 0], 3.57, -53, -15, -5, 0.012, 0.94, 42],
      [[-0.57, 0.025, 0], 3.34, -24, -9, 1, 0.008, 0.96, 36],
    ],
    [
      4,
      [[-2.16, 0.014, 0.225], 0.766, -52, 8, -5, 0.021, 0.984, 34],
      [[-1.49, 0.047, 0.27], 0.868, -9, 7, -1, 0.023, 0.98, 31],
    ],
    [
      6.667,
      [[-1.97, -0.093, 0.068], 1.41, -72, -12, 4, 0.021, 0.94, 39],
      [[-1.86, -0.13, 0.18], 1.27, -45, -7, -4, 0.019, 0.92, 38],
    ],
    [
      8.667,
      [[0.7, 0.04, 0], 2.27, 37, 20, -6, 0.011, 0.96, 46],
      [[1.51, 0.083, 0.08], 2.69, 64, 12, 5, 0.015, 0.95, 44],
    ],
    [
      10.667,
      [[-0.13, 0.1, 0], 3.73, -16, -12, -5, 0.01, 0.969, 40],
      [[0.017, 0.08, 0], 3.69, 9, -9, 0, 0.012, 0.978, 33],
    ],
    [
      13.333,
      [[0.08, 0, 0], 3.74, 24, -9, 1, 0.009, 0.952, 35],
      [[0.58, 0.06, 0], 5.51, 52, -14, 6, 0.013, 0.99, 36],
    ],
  ])
  return doc
}
