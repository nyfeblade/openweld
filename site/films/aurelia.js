import { stage, series, sin, cos, pi, tau, random } from '../../src/collection/stage.js'
import { abyss } from '../../src/collection/music.js'
import { sequence, fabric, noise } from './takes.js'
import { plankton } from './ocean.js'

// Two phase-shifted shapes carry a wave down a flexible ribbon. Displacements
// are zero at the root so the oral arms never detach when the bell contracts.
function drift(geo, length, frequency, seed, strength) {
  const vertices = geo.vertices
  geo.shapes = [0, pi / 2].map((shift, i) => {
    const delta = []
    for (let n = 0; n < vertices.length; n += 3) {
      const u = Math.max(0, -vertices[n + 1] / length),
        a = seed + shift - frequency * u
      delta.push(+(strength * sin(a) * u).toFixed(5), 0, +(strength * 0.69 * cos(a) * u).toFixed(5))
    }
    return { name: 'current' + i, delta }
  })
  return geo
}
export function aurelia() {
  const scene = stage('Aurelia', 16, 90)
  const { doc, p, mat, ink, group, mesh, copies, key } = scene
  const rand = random(243)
  p.grade = {
    cinema: true,
    zenith: '#094262',
    horizon: '#04203a',
    nadir: '#010a19',
    mist: '#041934',
    density: 0.103,
    ambient: 0.36,
    key: 0.94,
    edge: 2.1,
    azimuth: 22,
    keyTint: '#8fd8f6',
    rimTint: '#c5efff',
    shadows: false,
    shafts: 0.31,
    caustics: 0.082,
    drift: 0.26,
    bloom: 0.54,
    grain: 0.016,
    contrast: 1.04,
    contact: 0.69,
    vignette: 0.65,
  }
  const opal = mat('Mesoglea', '#99bedf', 0.04, 0.21, {
    clearcoat: 0.48,
    iridescence: 0.41,
    emissive: '#204363',
    glow: 0.47,
    opacity: 0.45,
    double: true,
    additive: true,
  })
  const under = mat('Endoderm', '#b798b3', 0.13, 0.39, {
    emissive: '#722a47',
    glow: 0.42,
    opacity: 0.36,
    additive: true,
    double: true,
  })
  const ruffle = mat('Chiffon', '#dec2ad', 0.05, 0.45, {
    emissive: '#a2493b',
    glow: 0.45,
    opacity: 0.67,
    additive: true,
    double: true,
  })
  const veil = mat('Lappets', '#72c0df', 0.05, 0.29, {
    emissive: '#226cb4',
    glow: 0.73,
    opacity: 0.46,
    additive: true,
    double: true,
  })
  const pearl = ink('Margin', '#a3f8ff', 1.37, { opacity: 0.55, additive: true })
  const nerve = ink('Nerve', '#72d4fa', 0.98, { opacity: 0.39, additive: true })
  const spawn = mat('Apricot', '#ff8a58', 0.02, 0.36, {
    emissive: '#ff6427',
    glow: 1.11,
    opacity: 0.77,
    double: true,
  })
  const light = ink('Bioluminescence', '#5bdeff', 1.72, { opacity: 0.61, additive: true })
  const rose = ink('Coral', '#ffc593', 1.27, { opacity: 0.66, additive: true })
  const body = group('Medusa'),
    bell = group('Bell', [0, 0, 0], body),
    arms = group('Oral_arms', [0, 0.273, 0], body)
  const tube = (id, m, points, r, parent = bell, closed = false) =>
    mesh(
      id,
      m,
      {
        type: 'tube',
        segments: Math.min(460, points.length * 2),
        sides: 6,
        radius: r,
        closed,
        points: points.map((pt) => pt.map((a) => +a.toFixed(5))),
      },
      [0, 0, 0],
      parent,
    )
  function dome(a, u, scale = 1) {
    const t = u * 1.79
    const scallop = 0.022 * cos(a * 16 + 0.38 * sin(a * 8)) + 0.007 * cos(a * 48) + 0.003 * cos(129 * a)
    const r = scale * sin(t) * (1 + scallop * u ** 3 + 0.014 * cos(3 * a))
    return [
      r * cos(a),
      scale *
        (0.705 * cos(t) +
          0.16 +
          u ** 5 * (0.02 * cos(8 * a) + 0.013 * cos(24 * a) + 0.018 * sin(5 * a) + 0.004 * sin(96 * a))),
      r * sin(a),
    ]
  }
  const cap = fabric(260, 54, (x, u) => {
    const a = x * tau
    const k = 0.45 + noise(13 * sin(a) * u, 13 * cos(a) * u) * 0.45 + 0.17 * rand()
    const radial = 0.72 + 0.13 * sin(32 * a + u * 5) + 0.07 * cos(91 * a - u * 12)
    const opacity = (0.34 + 0.16 * cos(9 * u) + 0.38 * u ** 4) * k + 0.35 * Math.pow(1 - u, 7)
    return [...dome(a, u), [radial * 0.62, radial * 0.87, radial * 1.4, opacity]]
  })
  mesh('Outer_bell', opal, cap, [0, 0, 0], bell)
  mesh(
    'Velum',
    under,
    fabric(180, 24, (x, u) => {
      const [a, b, c] = dome(x * tau, u, 0.94)
      const m = 0.45 + 0.22 * cos(32 * x * tau + u * 5)
      return [a, b * 0.77, c, [0.92 * m, 0.37 * m, 0.71 * m, 0.5 + 0.42 * sin(u * 8)]]
    }),
    [0, 0, 0],
    bell,
  )
  // Frilled margin with a ring canal and short radiating branches.
  for (let k = 0; k < 2; k++)
    tube(
      'Ring' + k,
      k ? nerve : pearl,
      series(310, (_, x, a) => dome(a, 0.985 - k * 0.054, 1 - k * 0.018)),
      k ? 0.003 : 0.006,
      bell,
      true,
    )
  for (let j = 0; j < 16; j++) {
    const a = (tau * j) / 16
    const bend = (u) => a + 0.017 * sin(u * 11 + j) + 0.012 * cos(u * 26 + 2 * j)
    tube(
      'Canal' + j,
      nerve,
      series(53, (i) => dome(bend(i / 52), 0.16 + (0.811 * i) / 52, 0.986)),
      0.0031,
    )
    for (const d of [-1, 1]) {
      const start = 0.32 + 0.22 * rand()
      tube(
        'Branch' + j + '_' + (d + 1),
        nerve,
        series(36, (i, x) => {
          const u = start + (0.975 - start) * x
          return dome(bend(u) + d * (0.16 * x + 0.01 * sin(x * 13)), u, 0.982)
        }),
        0.0018,
      )
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = (pi * i) / 2 + 0.34
    const loop = (u, r = 0.122) => {
      const b = (u - 0.5) * 5.29
      const x = 0.231 + r * cos(b),
        z = r * 1.1 * sin(b)
      return [x * cos(a) - z * sin(a), 0.566 - (0.17 * cos(b) * r) / 0.33, z * cos(a) + x * sin(a)]
    }
    tube(
      'Horseshoe' + i,
      spawn,
      series(69, (j) => loop(j / 68)),
      0.028,
    )
    tube(
      'Pearls' + i,
      rose,
      series(69, (j) => loop(j / 68, 0.149)),
      0.005,
    )
    copies(
      'Ova' + i,
      rose,
      { type: 'ico', radius: 1, detail: 0 },
      series(120, () => {
        const point = loop(rand(), 0.094 + 0.06 * rand()),
          r = 0.003 + 0.008 * rand()
        point[1] += 0.029 * rand()
        return { p: point, s: [r, r, r] }
      }),
      [0, 0, 0],
      bell,
    )
  }
  copies(
    'Photocytes',
    light,
    { type: 'ico', radius: 1, detail: 0 },
    series(2850, () => {
      const a = rand() * tau,
        u = 0.07 + 0.93 * rand() ** 0.37,
        r = 0.0012 + 0.0053 * rand() ** 5
      return { p: dome(a, u, 1.002), s: [r, r * 1.22, r] }
    }),
    [0, 0, 0],
    bell,
  )
  const swim = (id, phase) => {
    for (let i = 0; i <= 64; i++) {
      const a = i * 0.25 * 2.28 + phase
      key(id, i / 4, { w: [sin(a), cos(a)] })
    }
  }
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8,
      len = 1.32 + 0.97 * rand()
    function silk(x, u) {
      const t = u * 6.19 + a + 0.31 * sin(u * 16 + j)
      const r = 0.083 + 0.33 * u + 0.064 * sin(11 * u + j),
        f = x * 2 - 1
      const wave = 0.64 * sin(115 * u + 1.9 * f + j) + 0.44 * cos(189 * u + 1.3 * f)
      const w =
        f * (0.16 + 0.077 * sin(8 * u - j) + wave * 0.064) * (0.4 + 0.6 * sin(pi * u) ** 0.6) * (1 - u ** 5)
      const edge = Math.abs(f) ** 2
      return [
        r * cos(t) + w * cos(1.9 * t) + 0.2 * u * u,
        -len * u + 0.045 * edge * wave,
        r * sin(t) + w * sin(1.9 * t),
        [0.85, 0.61 + 0.23 * u, 0.68 + u, 0.29 + 0.66 * edge],
      ]
    }
    const id = mesh(
      'Ruffle' + j,
      j % 3 === 0 ? ruffle : veil,
      drift(fabric(10, 138, silk), len, 7, j, 0.26),
      [0, 0, 0],
      arms,
    )
    swim(id, 1.79 * j)
  }
  // Fine marginal tentacles. Each strip has a tapered cross section and a
  // travelling transverse wave delayed by its length.
  for (let j = 0; j < 100; j++) {
    const a = (j * tau) / 100,
      long = j % 5 === 0,
      len = long ? 1.34 + 1.7 * rand() : 0.22 + 0.74 * rand()
    const phase = rand() * 6.28,
      width = long ? 0.004 : 0.0024,
      f = 6 + rand() * 9
    const g = fabric(3, long ? 60 : 24, (x, u) => {
      const w = width * (1 - 0.84 * u),
        s = u * len
      const r = 0.073 * sin(u * f + a) * u + 0.035 * u * sin(18 * u + j) - 0.065 * s
      return [
        r * cos(a) + 0.079 * s * s + 0.09 * u * sin(phase + u * f) + w * sin(x * tau),
        -s,
        r * sin(a) + 0.087 * u * cos(phase + u * f) + w * cos(x * tau),
      ]
    })
    const id = mesh(
      'Thread' + j,
      long ? (j % 10 ? rose : pearl) : nerve,
      drift(g, len, f, phase, 0.14 * len),
      dome(a, 1),
      bell,
    )
    swim(id, phase)
  }
  for (let i = 0; i <= 96; i++) {
    const t = i / 6,
      a = (t * 3 * pi) / 4
    const push = ((1 - cos(a)) * 0.5) ** 2
    key(bell, t, { s: [1 - 0.162 * push, 1 + 0.117 * push, 1 - 0.162 * push] })
    key(body, t, {
      p: [
        0.056 * sin(0.67 * t) + 0.06 * sin(a - 0.6),
        0.118 * sin(a - 0.53) + 0.107 * sin(0.51 * t),
        0.056 * cos(0.59 * t),
      ],
      r: [10 * sin(0.44 * t) + 5, 7 * t, -34 + 8 * sin(0.56 * t)],
    })
    key(arms, t, {
      r: [3 * cos(a), 4 * sin(0.42 * t), 4 * sin(a - 0.48)],
      s: [1, 1 + 0.043 * sin(a - 1.4), 1],
    })
  }
  plankton(scene, 0.45)
  sequence(p, [
    [
      0,
      [[-0.31, -0.37, 0], 3.95, -13, 11, 4, 0.01, 0.97, 33],
      [[0.04, 0.065, 0], 2.81, 18, 20, 1, 0.014, 0.94, 32],
    ],
    [
      4,
      [[0.28, 0.36, 0.01], 1.69, 63, 46, -16, 0.021, 0.9, 38],
      [[0.11, 0.41, 0], 1.41, 98, 34, 1, 0.017, 0.95, 42],
    ],
    [
      6.667,
      [[0, -0.237, 0.21], 1.67, -12, -12, -6, 0.022, 0.92, 39],
      [[-0.31, -0.6, 0.24], 2.56, -41, -25, -3, 0.013, 0.97, 37],
    ],
    [
      9.333,
      [[0.056, 0.164, 0.24], 2.42, 13, -13, 4, 0.014, 0.95, 38],
      [[0.16, 0.184, 0.06], 2.67, 48, 14, 8, 0.014, 0.954, 38],
    ],
    [
      12,
      [[-0.18, -0.209, 0], 3.17, 11, 12, 3, 0.01, 0.965, 32],
      [[-0.47, -0.51, 0], 4.86, -21, -9, -6, 0.012, 0.975, 36],
    ],
  ])
  abyss(p)
  return doc
}
