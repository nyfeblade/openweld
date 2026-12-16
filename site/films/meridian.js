import { meridian as watch } from '../../src/examples.js'
import { stage, series, tau, sin, cos } from '../../src/collection/stage.js'
import { sequence, fabric } from './takes.js'

export function meridian() {
  const { doc, p, mesh, mat, key, copies } = stage('Meridian 36', 16, 120)
  const base = watch()
  // Preserve the editable product and its independent exploded-view clip.
  Object.assign(doc, { product: base.product, nodes: base.nodes, materials: base.materials })
  // stage's mesh and mat helpers refer to the document, not the old arrays.
  doc.clips.push(...base.clips)
  const find = (id) => doc.nodes.find((n) => n.id === id),
    m = doc.materials
  Object.assign(m.Dial, {
    color: '#0b5347',
    roughness: 0.335,
    metalness: 0.79,
    amount: 0.46,
    normalGain: 0.24,
  })
  Object.assign(m.Champagne, { color: '#ebbf7c', metalness: 0.91, roughness: 0.24 })
  Object.assign(m.Brass, { color: '#d09a59', metalness: 0.86, roughness: 0.32 })
  Object.assign(m.Enamel, { color: '#f1e7ce', emissive: '#f8ecc6', glow: 0.21, roughness: 0.5 })
  Object.assign(m.Ruthenium, { color: '#69717d', metalness: 0.77, roughness: 0.41 })
  Object.assign(m.Leather, {
    color: '#231b16',
    finish: 'Pebble grain',
    normalGain: 1.4,
    amount: 0.57,
    repeat: [2, 3],
  })
  Object.assign(m.Ceramic, { color: '#091616', metalness: 0.17, roughness: 0.24, clearcoat: 0.46 })
  Object.assign(m.Thread, { color: '#a38b63' })
  const axis = [90, 0, 0]
  const cut = mat('Gilt_edge', '#ffdaa1', 0.96, 0.16)
  const dark = mat('Date_well', '#091913', 0.25, 0.48)
  const chrome = mat('Palladium', '#c2c2bc', 0.95, 0.19)
  const ruby = mat('Garnet', '#b81a16', 0.32, 0.22, { clearcoat: 1 })
  const zring = (id, m, r, b, z, parent) =>
    mesh(id, m, { type: 'torus', radius: r, tube: b, sides: 10, segments: 192 }, [0, 0, z], parent)
  const disk = (id, m, r, h, z, parent) =>
    mesh(id, m, { type: 'cylinder', radius: r, height: h, segments: 96 }, [0, 0, z], parent, axis)
  // A gently domed sapphire and an anti-reflective inner face.
  const crystal = find('Crystal')
  crystal.geo = {
    type: 'lathe',
    points: series(61, (i) => [0.82 * (1 - i / 60), 0.032 * (1 - (1 - i / 60) ** 2)]),
    segments: 192,
  }
  mat('Coating', '#13355a', 0.5, 0.069, { opacity: 0.055, iridescence: 0.68, double: true })
  mesh('Inner_sapphire', 'Coating', crystal.geo, [0, 0, 0.361], 'Bezel_unit', axis)
  zring('Crystal_seat', chrome, 0.814, 0.006, 0.363, 'Bezel_unit')
  for (let i = 0; i < 5; i++)
    zring('Rehaut_line' + i, i === 2 ? cut : dark, 0.79 + i * 0.003, 0.001, 0.19 + i * 0.003, 'Chapter')
  for (let i = 0; i < 3; i++) zring('Chapter_track' + i, cut, 0.566 + i * 0.006, 0.001, 0.001, 'Chapter')
  // Minute and subsecond graduations, applied batons and a recessed date frame.
  const marks = []
  for (let i = 0; i < 300; i++) {
    const a = (i * tau) / 300
    if (i % 5 === 0) continue
    marks.push({ p: [0.776 * sin(a), 0.776 * cos(a), 0.002], r: [0, 0, -i * 1.2] })
  }
  copies('Divisions', 'Enamel', { type: 'box', size: [0.002, 0.014, 0.002] }, marks, [0, 0, 0], 'Chapter')
  for (let i = 0; i < 60; i += 5) {
    if (i === 15) continue
    const index = find('Index' + i),
      lume = find('Lume' + i)
    index.mat = cut
    const w = i % 15 === 0 ? 0.076 : 0.053
    index.geo.size[0] = w
    lume.geo.size[0] = w * 0.52
    lume.geo.size[1] *= 0.87
    lume.p[2] = 0.027
  }
  find('Calendar').mat = cut
  mesh(
    'Inner_frame',
    dark,
    { type: 'round', radius: 0.004, size: [0.162, 0.124, 0.006] },
    [0.66, 0, 0.026],
    'Chapter',
  )
  find('Day').geo.fontSize = 0.061
  find('Logo').geo.fontSize = 0.042
  find('Wordmark').geo.fontSize = 0.029
  find('Movement').geo.fontSize = 0.024
  find('FineLine').geo.segments = 192
  // A polished bevel on each hand catches the strip light as it crosses the dial.
  for (const name of ['Hour', 'Minute']) {
    const insert = find(name + 'Insert')
    const w = insert.geo.size[0] * 0.49,
      y = insert.geo.size[1] * 0.5
    insert.geo.size[0] *= 0.64
    for (const d of [-1, 1])
      mesh(
        name + 'Facet' + (d + 1),
        d === 1 ? chrome : cut,
        fabric(1, 1, (u, v) => [d * (w * (0.67 + 0.44 * u)), (2 * v - 1) * y, 0.016 - 0.006 * u]),
        [0, insert.p[1], 0],
        name,
      )
  }
  disk('Ferrule', chrome, 0.06, 0.009, 0.341, 'Handset')
  disk('Chaton', cut, 0.037, 0.012, 0.348, 'Handset')
  disk('Seconds_jewel', ruby, 0.018, 0.004, 0.356, 'Handset')
  zring('Crown_inlay', cut, 0.11, 0.005, 0.0, 'Case')
  const crown = find('Crown_inlay')
  crown.p = [1.222, 0, 0]
  crown.r = [0, 90, 0]
  // Running train, sweep second and balance. These keep running through the macro cuts.
  for (const [id, rate, start] of [
    ['Hour', -1 / 120, 55],
    ['Minute', -0.1, -60],
    ['Seconds', -6, 253],
    ['Center', -6, 0],
    ['Barrel', 150 / 41, 4.3],
    ['Transfer', 150 / 24, 4.2],
    ['Escape', -150 / 19, 0],
    ['Intermediate', 150 / 24, 0],
    ['Train', 150 / 23, 0],
  ]) {
    for (let t = 0; t <= 16; t++) key(id, t, { r: [0, 0, start + rate * t] })
  }
  for (let i = 0; i <= 384; i++) key('Balance', i / 24, { r: [0, 0, 49 * sin((i * tau) / 8)] })
  // One short opening to see the train in motion, followed by a return to the sealed case.
  for (const [j, id] of ['Display', 'Handset', 'Bezel_unit'].entries()) {
    for (const [t, z] of [
      [0, 0],
      [5.92 - j * 0.125, 0],
      [7.83 - j * 0.125, 2.32 + j * 0.71],
      [10, 2.32 + j * 0.71],
      [11.52 + j * 0.125, 0],
      [16, 0],
    ])
      key(id, t, { p: [0, 0, z] })
  }
  p.grade = {
    cinema: true,
    zenith: '#151613',
    horizon: '#46443b',
    nadir: '#0e0f0e',
    ambient: 0.83,
    key: 1.26,
    edge: 1.34,
    azimuth: -47,
    keyTint: '#fff1d8',
    rimTint: '#d9efff',
    contact: 1.28,
    grain: 0.012,
    bloom: 0.29,
    contrast: 1.065,
    saturation: 0.94,
    vignette: 0.61,
  }
  sequence(p, [
    [0, [[0, 0.28, 0.21], 0.665, 23, 22, -19, 0.02], [[0.024, 0.183, 0.22], 0.823, -15, 16, -7, 0.024]],
    [2, [[0.855, 0.01, 0.214], 0.83, 63, 12, 17, 0.033], [[0.763, -0.058, 0.207], 0.975, 39, 21, 6, 0.024]],
    [4, [[0, 0, 0.22], 2.28, -14, 7, 10, 0.019], [[0, 0, 0.12], 2.96, -32, 16, 5, 0.016]],
    [6, [[0, 0, 0.38], 3.22, 48, 12, 4, 0.01], [[0, 0, 1.68], 3.63, 64, 14, 3, 0.009]],
    [
      8,
      [[0.327, -0.263, 0.033], 0.709, -8, 8, -12, 0.023, 1, 34],
      [[-0.15, 0.084, 0.024], 0.97, 20, 18, 7, 0.026, 1, 37],
    ],
    [10, [[0, 0, 1.63], 3.65, -62, 8, -6, 0.009], [[0, 0, 0.26], 2.91, -46, 14, -12, 0.01]],
    [
      12,
      [[0.13, -0.16, 0.245], 1.235, -22, -24, 19, 0.024],
      [[0.024, -0.077, 0.232], 1.74, 3, -11, 7, 0.019],
    ],
    [14, [[0, 0, 0.06], 3.41, 25, 9, -11, 0.014], [[0, 0, 0.08], 4.25, 14, 5, -8, 0.016]],
  ])
  return doc
}
