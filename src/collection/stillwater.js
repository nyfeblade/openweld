import { dusk } from './music.js'
import { stage, series, sin, cos, random } from './stage.js'
export function stillwater() {
  const { doc, p, mat, ink, mesh, group, key, shot, copies } = stage('Stillwater', 16, 75)
  const rand = random(34271)
  p.grade = {
    zenith: '#704680',
    horizon: '#ffad58',
    nadir: '#431e48',
    key: 0,
    edge: 0,
    ambient: 0,
    bloom: 2.8,
  }
  const side = ink('Spruce', '#122042'),
    deep = ink('Silhouette', '#0b142d'),
    gold = ink('Lantern', '#ffac34', 5)
  mesh(
    'Lake',
    mat('Ripple', '#352967', 0, 0.15, { water: true, ripple: 1.23, emissive: '#39254d', glow: 0.61 }),
    { type: 'plane', segments: 4, size: [48, 44] },
    [0, 0, 0],
    null,
    [-90, 0, 0],
  )
  const sun = group('Sunset', [2.48, 5.28, -15])
  mesh('Sol', ink('Amber', '#ffcb69', 4), { type: 'sphere', segments: 96, radius: 2.31 }, [0, 0, 0], sun)
  for (let i = 0; i < 16; i++)
    mesh(
      'Flare' + i,
      ink('Light' + i, '#ff792c', 1.4, { opacity: 0.047, additive: true }),
      { type: 'cylinder', radius: 2.4 + i * 0.26, height: 0.01, segments: 112 },
      [0, 0, -0.04 * i],
      sun,
      [90, 0, 0],
    )
  key(sun, 0, { p: [2.48, 5.28, -15] })
  key(sun, 16, { p: [2.48, 4.74, -15] })
  const vapor = ink('Apricot', '#ffae68', 1.34, { opacity: 0.69 })
  for (let j = 0; j < 9; j++) {
    const x = rand() * 28 - 14,
      y = 4.7 + rand() * 4.7,
      w = 0.55 + rand() * 3
    const id = 'Cloud' + j
    copies(
      id,
      vapor,
      { type: 'sphere', radius: 1, segments: 12 },
      series(12, (_, v) => ({
        p: [w * v, 0.08 * sin(v * 4) + rand() * 0.06, rand() * 0.09],
        s: [w * (0.1 + rand() * 0.44), 0.012 + rand() ** 2 * 0.112, 0.16],
      })),
      [x, y, -11],
    )
    key(id, 0, { p: [x, y, -11] })
    key(id, 16, { p: [x + w * 0.5, y, -11] })
  }
  // Each layer has its own irregular watershed and triangulated near slope.
  function mountain(j, z, base, high, face, shade, peak) {
    const ridge = group('Ridge' + j, [0, 0, z])
    const n = 130,
      rows = 7,
      vertices = [],
      indices = [[], [], []]
    const rise = (x) =>
      base +
      high *
        (0.32 +
          0.19 * sin(x * 1.07 + j) +
          0.065 * sin(3.07 * x + 1.981 * j) +
          0.04 * cos(5 * x) +
          0.41 * Math.min(1, Math.abs(x / 8)) +
          0.77 * Math.exp(-(((x + 4.5 - j * 0.24) / 2.4) ** 2)) +
          0.49 * Math.exp(-(((x - 7.3) / 2.5) ** 2)) -
          0.39 * Math.exp(-(((x - 1.5) / 3.8) ** 2)))
    for (let r = 0; r <= rows; r++)
      for (let i = 0; i <= n; i++) {
        const u = r / rows,
          x = (i / n - 0.5) * 31 + 0.14 * rand() + u * 0.8 * sin(i * 0.1 + j)
        const y = (1 - u) * (rise(x) + high * 0.12 * (rand() - 0.52)) - u * 0.07
        const h = vertices.length / 3
        vertices.push(x, y, u * 1.34 + 0.28 * rand() + 0.19 * cos(i * 0.75))
        if (r && i) {
          const top = h - n - 1
          const lit = vertices[3 * (h - 1) + 1] - y
          const bright = lit * (x < 1 ? 1 : -1) + 0.074 * (rand() - 0.4)
          const k = y > peak * high && bright > 0 ? 2 : bright > 0.035 ? 0 : 1
          indices[k].push(h - 1, h, top)
          indices[rand() < 0.75 ? k : 1].push(h - 1, top, top - 1)
        }
      }
    for (let i = 0; i < 3; i++)
      if (indices[i].length)
        mesh(
          'Slope' + j + '_' + i,
          ink('Pigment' + j + '_' + i, [face, shade, '#ffc182'][i]),
          { type: 'mesh', vertices, indices: indices[i], flat: true },
          [0, 0, 0],
          ridge,
        )
  }
  mountain(0, -9.5, 1.73, 3.38, '#ec7460', '#b35163', 1.29)
  mountain(1, -6.5, 1.15, 2.48, '#ba4e66', '#753862', 2)
  mountain(2, -4.35, 0.67, 1.43, '#663866', '#482f60', 3)
  // A low-poly fir with uneven whorls. Reuse the same mesh for a stand of trees.
  const vertices = [],
    indices = []
  function cone(x, y, z, r, h, n) {
    const base = vertices.length / 3
    vertices.push(x, y + h, z)
    series(n, (i, u, a) => {
      const d = (0.7 + 0.3 * rand()) * r
      vertices.push(x + sin(a) * d, y + rand() * 0.047, z + cos(a) * d)
      indices.push(base, base + 1 + i, base + 1 + ((i + 1) % n))
    })
  }
  cone(0, -0.025, 0, 0.027, 0.9, 5)
  for (let i = 0; i < 8; i++) cone(0, 0.118 + i * 0.102, 0, 0.226 - i * 0.024, 0.35 - i * 0.019, 9)
  const fir = { type: 'mesh', vertices, indices }
  function bank(label, x, z, w, h, m, count, scale) {
    const shore = group(label, [x, 0, z])
    mesh(label + 'Bank', m, { type: 'sphere', radius: 1, segments: 24 }, [0, -0.06, 0], shore, undefined, [
      w,
      h,
      1.2,
    ])
    const trees = series(count, () => {
      const a = rand() * 2 - 1,
        b = (rand() - 0.5) * 1.28 * Math.sqrt(1 - a * a)
      const s = (0.19 + 0.91 * rand() ** 2) * scale
      return {
        p: [a * w, Math.max(0, h * Math.sqrt(Math.max(0, 1 - a * a - (b * b) / 1.44)) - 0.098), b],
        r: [0, rand() * 360, rand() * 8 - 4],
        s: [s * 0.91, s, s * 0.89],
      }
    })
    copies(label + 'Pines', m, fir, trees, [0, 0, 0], shore)
    copies(
      label + 'Boulders',
      m,
      { type: 'ico', radius: 1, detail: 0 },
      series(38, () => {
        const s = 0.09 + rand() * 0.2
        return { p: [w * (rand() * 2 - 1), 0.01, rand() * 1.59 - 0.13], s: [2 * s, s * 0.8, s] }
      }),
      [0, 0, 0],
      shore,
    )
  }
  bank('Western', -6.1, -1.65, 6.42, 0.31, ink('Ridge', '#342355'), 244, 1.19)
  bank('Eastern', 6.1, -0.29, 4.45, 0.33, ink('Glade', '#282550'), 164, 1.53)
  bank('Point', -6.7, 1.44, 4.91, 0.345, side, 147, 1.64)
  bank('Near', 5.8, 3.72, 3.3, 0.38, deep, 121, 2.76)
  bank('Pines', -6.2, 5.57, 2.85, 0.42, deep, 67, 3.77)
  // A skiff crossing the last light.
  const boat = group('Skiff', [-0.83, 0.085, 2.48])
  mesh(
    'Hull',
    deep,
    {
      type: 'loft',
      segments: 32,
      rings: [
        [-0.141, 0.46, 0.087],
        [-0.083, 0.61, 0.133],
        [0.023, 0.736, 0.153],
        [0.06, 0.754, 0.141],
      ],
    },
    [0, 0, 0],
    boat,
  )
  mesh(
    'Gunwale',
    ink('Trim', '#c56243'),
    {
      type: 'loft',
      segments: 32,
      rings: [
        [0.056, 0.755, 0.147],
        [0.071, 0.753, 0.147],
      ],
    },
    [0, 0, 0],
    boat,
  )
  const line = (id, m, pts, radius, parent) =>
    mesh(id, m, { type: 'tube', points: pts, radius, sides: 6, segments: 12 }, [0, 0, 0], parent)
  line(
    'Lamp_hook',
    deep,
    [
      [0.47, 0.069, 0],
      [0.47, 0.391, 0],
      [0.553, 0.392, 0],
      [0.557, 0.33, 0],
    ],
    0.01,
    boat,
  )
  mesh(
    'Lamp',
    gold,
    { type: 'cylinder', height: 0.128, radius: 0.048, segments: 12 },
    [0.557, 0.265, 0],
    boat,
  )
  mesh(
    'Lantern_cap',
    deep,
    { type: 'cone', radius: 0.078, height: 0.06, segments: 8 },
    [0.557, 0.346, 0],
    boat,
  )
  mesh(
    'Coat',
    deep,
    {
      type: 'loft',
      segments: 18,
      rings: [
        [0.034, 0.115, 0.112],
        [0.179, 0.099, 0.098],
        [0.314, 0.086, 0.099, 0.028],
        [0.361, 0.059, 0.056, 0.028],
      ],
    },
    [-0.107, 0, 0],
    boat,
  )
  mesh('Head', deep, { type: 'sphere', radius: 0.078, segments: 14 }, [-0.063, 0.399, 0], boat)
  mesh(
    'Straw_hat',
    deep,
    { type: 'cone', radius: 0.163, height: 0.091, segments: 14 },
    [-0.064, 0.482, 0],
    boat,
    [0, 0, -4],
  )
  line(
    'Sleeve',
    deep,
    [
      [-0.097, 0.28, 0.063],
      [0.02, 0.172, 0.109],
      [0.151, 0.224, 0.152],
    ],
    0.036,
    boat,
  )
  line(
    'Oar',
    deep,
    [
      [0.17, 0.238, 0.147],
      [-0.15, 0.045, 0.451],
      [-0.42, -0.069, 0.704],
    ],
    0.014,
    boat,
  )
  for (let i = 0; i <= 32; i++) key('Oar', i / 2, { r: [12 * sin(i * 1.24), 23 * cos(i * 1.24), 0] })
  key(boat, 0, { p: [-0.98, 0.085, 2.48], ease: 'linear' })
  for (let j = 1; j <= 16; j++)
    key(boat, j, {
      p: [-0.98 + j * 0.115, 0.085 + 0.011 * sin(j * 1.5), 2.48 - j * 0.042],
      r: [2 * sin(j * 1.36), -14 + 8 * cos(j * 0.48), cos(j * 2)],
    })
  const flock = group('Swifts')
  for (let j = 0; j < 8; j++) {
    const bird = group('Swift' + j, [rand() * 3, rand() * 1.27, rand() * 1.2], flock)
    for (const d of [-1, 1]) {
      const id = 'Wing' + j + '_' + (d + 1)
      mesh(
        id,
        side,
        {
          type: 'mesh',
          vertices: [
            [0, 0, 0],
            [0.1 * d, 0.038, 0.03],
            [0.236 * d, 0.045, -0.061],
            [0.076 * d, 0.006, -0.056],
            [0, -0.034, -0.059],
          ],
          indices: [0, 1, 3, 0, 3, 4, 1, 2, 3],
        },
        [0, 0, 0],
        bird,
      )
      for (let i = 0; i <= 48; i++) key(id, i / 3, { r: [0, 0, d * 26 * sin(i * 2 + j)] })
    }
  }
  key(flock, 0, { p: [-7, 2.4, -4], ease: 'linear' })
  key(flock, 16, { p: [5.1, 3.05, -5.9] })
  shot(0, [-1.46, 1.49, 0], 7.4, -5, 3, 0, { fov: 38, blur: 0.002, ease: 'linear' })
  shot(6.375, [0.6, 1.36, 0], 6.21, 4, 5, 0, { fov: 34, blur: 0.001 })
  shot(6.4, [-0.15, 0.42, 2.16], 2.45, 7, 7, 0, { fov: 18, blur: 0.012, cut: true, ease: 'linear' })
  shot(10.375, [0.32, 0.55, 2.06], 2.77, -2, 6, 0, { fov: 19, blur: 0.008 })
  shot(10.416, [0.69, 1.52, 0], 6.47, 6, 4, 0, { fov: 33, blur: 0.001, cut: true })
  shot(16, [0.03, 1.18, 0], 8.18, -4, 4, 0, { fov: 39, blur: 0.002 })
  dusk(p)
  return doc
}
