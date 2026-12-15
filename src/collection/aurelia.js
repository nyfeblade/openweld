import { abyss } from './music.js'
import { stage, series, sin, cos, pi, tau, random } from './stage.js'
export function aurelia() {
  const { doc, p, mat, ink, mesh, group, key, copies, shot } = stage('Aurelia', 16, 90)
  const rand = random(9324)
  p.grade = {
    zenith: '#043352',
    horizon: '#03152a',
    nadir: '#010310',
    ambient: 0.092,
    key: 0.16,
    edge: 0.64,
    mist: '#01132b',
    density: 0.041,
    bloom: 6,
  }
  const opal = mat('Opal', '#4e8be0', 0.12, 0.22, {
    emissive: '#1b4aba',
    glow: 0.99,
    opacity: 0.21,
    additive: true,
    iridescence: 0.9,
    double: true,
  })
  const veil = mat('Silk', '#a566d4', 0.1, 0.29, {
    emissive: '#5b2ee1',
    glow: 0.72,
    opacity: 0.31,
    additive: true,
    double: true,
  })
  const cilia = ink('Cilia', '#48c9ff', 1.06, { additive: true, opacity: 0.56 })
  const lilac = ink('Lilac', '#a764fd', 1.54, { additive: true, opacity: 0.43 })
  const shell = ink('Veins', '#4b96ef', 1.25, { additive: true, opacity: 0.58 })
  const light = ink('Pulse', '#36dbff', 1.94, { additive: true, opacity: 0.86 })
  const pink = ink('Plasma', '#ff63ba', 1.1, { additive: true, opacity: 0.83 })
  const heart = ink('Heart', '#ffcda1', 1.6, { additive: true, opacity: 0.72 })
  const dust = ink('Spores', '#5fa7cf', 0.66, { additive: true, opacity: 0.56 })
  const root = group('Medusa', [0, 0, 0], null, [4, 0, -27])
  const bell = group('Bell', [0, 0, 0], root)
  function grid(id, m, n, h, point, par) {
    const vertices = [],
      indices = []
    for (let y = 0; y <= h; y++)
      for (let x = 0; x <= n; x++) {
        vertices.push(...point(x / n, y / h).map((v) => +v.toFixed(5)))
        const i = vertices.length / 3 - 1,
          a = i - n - 1
        if (y && x) indices.push(i - 1, i, a, a, a - 1, i - 1)
      }
    mesh(id, m, { type: 'mesh', vertices, indices }, [0, 0, 0], par)
  }
  function tube(id, m, pts, r, par, closed = false) {
    mesh(
      id,
      m,
      {
        type: 'tube',
        points: pts.map((a) => a.map((x) => +x.toFixed(5))),
        radius: r,
        segments: Math.min(440, 2 * pts.length),
        sides: 5,
        closed,
      },
      [0, 0, 0],
      par,
    )
  }
  function dome(a, u, k = 1) {
    const v = u * pi * 0.583,
      r =
        k *
        sin(v) *
        (1 + 0.041 * cos(16 * a) * u * u + 0.018 * cos(32 * a) * u ** 4 + 0.008 * sin(72 * a) * u ** 6)
    return [
      r * cos(a),
      0.875 * (cos(v) + 0.258) * k +
        (0.053 * sin(16 * a) + 0.018 * sin(32 * a) + 0.022 * cos(6 * a)) * u ** 5,
      r * sin(a),
    ]
  }
  grid('Mantle', opal, 256, 44, (x, y) => dome(x * tau, y), bell)
  grid('Inner_bell', veil, 192, 28, (x, y) => dome(x * tau, y, 0.89), bell)
  for (let j = 0; j < 4; j++)
    tube(
      'Crown' + j,
      [light, lilac, cilia, shell][j],
      series(220, (_, x, a) => dome(a, 1 - j * 0.016, 1 - j * 0.014)),
      0.009 - j * 0.0016,
      bell,
      true,
    )
  for (let j = 0; j < 48; j++) {
    const a = (tau * j) / 48
    tube(
      'Canal' + j,
      j % 3 ? shell : cilia,
      series(39, (i, x) =>
        dome(a + 0.018 * sin(5 * x + a) + 0.009 * sin(x * 11 + a), 0.067 + (i / 38) * 0.933),
      ),
      j % 3 ? 0.0021 : 0.0044,
      bell,
    )
  }
  for (let j = 0; j < 8; j++) {
    const a = (tau * j) / 8
    tube(
      'Rosette' + j,
      j % 2 ? pink : heart,
      series(66, (i, x, b) => dome(a + 0.28 * sin(b), 0.28 + 0.18 * cos(b), 0.832)),
      0.014,
      bell,
      true,
    )
    tube(
      'Nerve' + j,
      pink,
      series(56, (i, x, b) => dome(a + 0.089 * sin(x * 10), 0.1 + x * 0.84, 0.76)),
      0.005,
      bell,
    )
  }
  const mote = { type: 'ico', radius: 1, detail: 0 }
  copies(
    'Chromatophores',
    light,
    mote,
    series(1480, () => {
      const a = rand() * tau,
        h = 0.002 + 0.008 * rand() ** 4,
        u = 0.06 + 0.94 * rand() ** 0.52
      return { p: dome(a, u, 1.002), s: [h, h, h] }
    }),
    [0, 0, 0],
    bell,
  )
  copies(
    'Fringe',
    cilia,
    mote,
    series(960, (_, x, a) => {
      const v = dome(a, 1),
        h = rand() * 0.019 + 0.003
      v[1] -= rand() * 0.09
      return { p: v, s: [h * 0.46, h * 2, h * 0.46] }
    }),
    [0, 0, 0],
    bell,
  )
  const arms = group('Trailing_arms', [0, 0.14, 0], root)
  for (let j = 0; j < 8; j++) {
    const angle = (j * pi) / 4,
      len = 1.65 + rand() * 0.96
    const par = group('Oral_arm' + j, [0.185 * cos(angle), 0, 0.185 * sin(angle)], arms)
    function surface(x, u) {
      const a = angle + u * 5.8 + 0.34 * sin(10 * u + j),
        frill = x * 2 - 1
      const r = (0.17 + 0.133 * sin(14 * u + j) + 0.091 * sin(24 * u) + 0.3 * u) * (0.44 + 0.84 * u)
      const curl = sin(118 * u + 2 * j + frill) * 0.044 + sin(57 * u + 3 * x) * 0.073
      const f = frill * (0.19 + 0.07 * sin(18 * u + j) + curl) * (0.08 + sin(pi * u) ** 0.63)
      return [
        r * cos(a) + f * cos(u * 18 + j) + 0.34 * u * u,
        -u * len + frill * curl * 0.51,
        r * sin(a) + f * sin(u * 18 + j),
      ]
    }
    grid('Ruffle' + j, j % 2 ? opal : veil, 8, 136, surface, par)
    for (const x of [0, 1])
      tube(
        'Lace' + j + '_' + x,
        j % 3 ? lilac : pink,
        series(134, (i) => surface(x, i / 133)),
        0.0052,
        par,
      )
    for (let i = 0; i <= 24; i++)
      key(par, (i * 2) / 3, { r: [9 * sin(i * 0.78 + j), 11 * cos(j + i * 0.78), 9 * cos(i * 0.78 + j)] })
  }
  for (let j = 0; j < 52; j++) {
    const a = (j * tau) / 52,
      len = 1.1 + rand() * 2.68,
      f = 4 + rand() * 7,
      off = rand() * 4
    const v = dome(a, 1),
      par = group('Anchor' + j, v, bell)
    const path = series(56, (i, x) => {
      const radius = x * (-0.24 + 0.27 * sin(7 * x + a)) + 0.13 * sin(13 * x) * x
      return [
        radius * cos(a) + 0.85 * x * x + 0.17 * x * sin(x * f + a),
        -len * x,
        radius * sin(a) + 0.14 * x * cos(x * f + off),
      ]
    })
    tube('Filament' + j, [cilia, shell, lilac, shell, shell][j % 5], path, 0.0016 + rand() ** 4 * 0.0053, par)
    for (let i = 0; i <= 16; i++)
      key(par, i, {
        r: [5 * sin(i * 1.1 + a), 3, 8 * cos(i * 1.1 + a) + 3 * sin(i * 0.7 + off)],
        s: [1, 0.94 + 0.06 * cos(i * pi), 1],
      })
  }
  for (let i = 0; i <= 32; i++) {
    const t = i / 2,
      phase = t * pi,
      contract = (1 - cos(phase)) * 0.5
    const a = 1 - 0.129 * contract
    key(bell, t, { s: [a, 1 + 0.127 * contract, a] })
    key(arms, t, { s: [1, 1 + 0.076 * sin(phase), 1], r: [0, t * 6, 3 * cos(phase)] })
    key(root, t, {
      p: [0.12 * sin(t * 0.53), 0.108 * sin(phase - 0.6) + 0.1 * sin(t * 0.56), 0],
      r: [4 + 9 * sin(t * 0.49), t * 4, -43 + 8 * sin(t * 0.64)],
    })
  }
  const sea = group('Current')
  copies(
    'Marine_snow',
    dust,
    mote,
    series(3100, () => {
      const size = 0.001 + rand() ** 4 * 0.016
      return { p: [(rand() - 0.5) * 14, (rand() - 0.5) * 9, rand() * 8 - 5], s: [size, size * 1.18, size] }
    }),
    [0, 0, 0],
    sea,
  )
  key(sea, 0, { p: [0, -0.45, 0] })
  key(sea, 16, { p: [0.46, 0.46, -0.19] })
  shot(0, [-0.28, -0.55, 0], 4.31, -16, 4, 9, { blur: 0.0023, fov: 37, ease: 'linear' })
  shot(5.29, [0, 0.07, 0.05], 2.73, 12, -18, 3, { blur: 0.0016, fov: 32 })
  shot(5.33, [0.26, 0.45, 0.07], 1.67, 12, 32, -12, { blur: 0.0013, cut: true, focus: 0.77 })
  shot(10.625, [0.28, 0.38, 0], 2.55, 85, 6, 2, { blur: 0.0017, focus: 0.88 })
  shot(10.67, [-0.08, -0.12, 0], 3.06, -17, -25, 4, { blur: 0.0017, cut: true })
  shot(16, [-0.33, -0.41, 0], 4.36, -23, -7, 14, { blur: 0.0017 })
  abyss(p)
  return doc
}
