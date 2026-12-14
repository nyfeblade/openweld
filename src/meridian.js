// Meridian 36 / sectional model. +Z is the watch face normal.
import { makeAssembly } from './assembly.js'
import { build, dispose } from './engine.js'
export function dressWatch({ s, node, mesh, box, rod, mat, ring }) {
  const root = 'Meridian',
    body = 'Case',
    movement = 'Calibre',
    dial = 'Display',
    hands = 'Handset',
    bezel = 'Bezel_unit'
  const z = [90, 0, 0],
    zero = [0, 0, 0],
    tau = Math.PI * 2
  const group = (id, p = root, v = zero) => node(id, p, v, 'group')
  const lookup = (id) => s.nodes.find((n) => n.id === id)
  const disk = (id, p, x, y, h, r, d, m) => rod(id, p, [x, y, h], r, d, m, z, r, 96)
  const turn = (id, p, profile, m) =>
    mesh(id, p, zero, { type: 'lathe', points: profile.concat([profile[0]]), segments: 192 }, m, z)
  const recess = (id, p, r, R, h, H, m) =>
    turn(
      id,
      p,
      [
        [r, h],
        [R, h],
        [R, H],
        [r, H],
      ],
      m,
    )
  const arc = (id, p, r, d, h, m) => ring(id, p, [0, 0, h], r, d, m)
  for (const id of [movement, dial, hands, bezel]) group(id)
  lookup(root).r = zero
  for (let n of s.nodes) {
    if (/^(BandTop|BandBase)$/.test(n.id)) n.parent = body
    if (/^(Face|Chapter)$/.test(n.id)) n.parent = dial
    if (/^(Hour|Minute|Seconds|Pivot|Pin)$/.test(n.id)) n.parent = hands
    if (/^(Tick|Num|Flute)/.test(n.id)) n.parent = bezel
    if (/^Flute/.test(n.id)) {
      n.p[2] = 0.234
      n.geo.size = [0.038, 0.027, 0.083]
      n.mat = 'Steel'
    }
    if (/^(Tick|Num)/.test(n.id)) n.p[2] = 0.348
    if (/^Index/.test(n.id)) {
      n.geo.type = 'round'
      n.geo.detail = 2
      n.geo.radius = 0.005
    }
    if (/^Lume/.test(n.id)) {
      n.geo.type = 'round'
      n.geo.detail = 2
      n.geo.radius = 0.003
    }
  }
  s.nodes = s.nodes.filter(
    (n) => !['Lip', 'Polish', 'Chamfer', 'Gilt', 'Housing', 'Bezel', 'Depth'].includes(n.id),
  )
  const { Steel, Brushed, Leather, Dial, Ceramic, Champagne, Signal } = s.materials
  Object.assign(Steel, { color: '#c5d1db', roughness: 0.185 })
  Object.assign(Brushed, { roughness: 0.36, color: '#abb6c0', amount: 0.14, normalGain: 0.29 })
  Object.assign(Leather, { color: '#193737', roughness: 0.55, sheen: 0.28, normalGain: 0.55 })
  Object.assign(Dial, { color: '#107265', roughness: 0.37, metalness: 0.66, amount: 0.51, normalGain: 0.32 })
  Object.assign(Ceramic, { color: '#07171c', roughness: 0.25, metalness: 0.37 })
  Object.assign(Champagne, { color: '#ffd093', roughness: 0.234 })
  Object.assign(Signal, { color: '#fe4519', emissive: '#d1320b', glow: 0.21 })
  s.materials.Thread.color = '#92714c'
  mat('Glaze', '#abcdd3', 0.085, 0.12, { opacity: 0.052, ior: 1.48 })
  mat('Azurite', '#0a2531', 0.27, 0.76)
  mat('Shadow', '#0b1016', 0.48, 0.68)
  mat('Ruthenium', '#535867', 0.31, 0.94, { finish: 'Brushed', amount: 0.14, normalGain: 0.28 })
  mat('Brass', '#fabe61', 0.266, 0.91)
  mat('Jewel', '#bd123c', 0.13, 0.27, { clearcoat: 1 })
  turn(
    'Housing',
    body,
    [
      [0.854, -0.222],
      [0.965, -0.222],
      [0.991, -0.207],
      [1.013, -0.163],
      [1.02, 0.061],
      [1.017, 0.103],
      [1.008, 0.14],
      [0.974, 0.155],
      [0.874, 0.155],
      [0.854, 0.136],
    ],
    'Brushed',
  )
  turn(
    'Polish',
    body,
    [
      [1.017, 0.061],
      [1.028, 0.084],
      [1.028, 0.118],
      [1.007, 0.147],
      [0.991, 0.149],
      [1.011, 0.123],
    ],
    'Steel',
  )
  arc('Case_seam', body, 1.019, 0.007, 0.058, 'Shadow')
  arc('Back_seam', body, 0.969, 0.013, -0.214, 'Steel')
  lookup('Caseback').p[2] = -0.239
  lookup('Caseback').geo.height = 0.065
  disk('Well', body, 0, 0, -0.201, 0.845, 0.012, 'Ruthenium')
  disk('Recess', body, 0, 0, -0.194, 0.69, 0.004, 'Shadow')
  for (let i = 0; i < 14; i++) arc('Caseback_groove' + i, body, 0.698 + 0.0098 * i, 0.0023, -0.194, 'Azurite')
  arc('Back_gilt', body, 0.684, 0.004, -0.192, 'Brass')
  mesh(
    'Engraving',
    body,
    [0, 0.041, -0.19],
    { type: 'text', fontSize: 0.066, text: 'O P E N W E L D', depth: 0.003 },
    'Brushed',
  )
  mesh(
    'Serial',
    body,
    [0, -0.105, -0.19],
    { type: 'text', fontSize: 0.031, text: 'M E R I D I A N    /    3 6', depth: 0.002 },
    'Champagne',
  )
  recess('Inner_wall', body, 0.846, 0.853, -0.206, 0.126, 'Shadow')
  recess('Case_gasket', body, 0.873, 0.91, 0.152, 0.163, 'Shadow')
  arc('Crown_finish', body, 0.979, 0.004, 0.153, 'Champagne')
  rod('Crown_end', body, [1.214, 0, 0], 0.145, 0.023, 'Steel', [0, 0, 90], 0.136, 80)
  rod('Cabochon', body, [1.23, 0, 0], 0.107, 0.018, 'Azurite', [0, 0, 90], 0.091, 80)
  rod('Crown_dot', body, [1.24, 0, 0], 0.032, 0.006, 'Champagne', [0, 0, 90], 0.026, 40)
  for (const j of [-1, 1])
    for (const x of [-1, 1]) {
      const k = 'Endcap_' + (j + 1) + (x + 1)
      rod(k, body, [x * 0.595, j * 1.075, -0.058], 0.051, 0.06, 'Steel', [0, 0, 90], 0.051, 40)
      box(k + '_slot', body, [x * 0.625, j * 1.075, -0.058], [0.002, 0.064, 0.011], 0.001, 'Shadow', [31, 0, 0])
    }
  // The raised insert surrounds an actual opening. The glass sits above the hands.
  turn(
    'Bezel',
    bezel,
    [
      [0.825, 0.166],
      [0.946, 0.166],
      [0.993, 0.18],
      [0.995, 0.302],
      [0.97, 0.342],
      [0.947, 0.345],
      [0.942, 0.31],
      [0.827, 0.305],
    ],
    'Steel',
  )
  turn(
    'Insert',
    bezel,
    [
      [0.828, 0.294],
      [0.947, 0.294],
      [0.952, 0.334],
      [0.943, 0.347],
      [0.827, 0.347],
      [0.819, 0.337],
    ],
    'Ceramic',
  )
  turn(
    'Rehaut',
    bezel,
    [
      [0.811, 0.174],
      [0.836, 0.174],
      [0.836, 0.326],
      [0.814, 0.336],
      [0.811, 0.307],
    ],
    'Ruthenium',
  )
  arc('Gilt', bezel, 0.821, 0.009, 0.346, 'Champagne')
  arc('Chamfer', bezel, 0.951, 0.007, 0.344, 'Steel')
  arc('Chamfer_lower', bezel, 0.997, 0.007, 0.301, 'Brushed')
  arc('Glass_edge', bezel, 0.81, 0.0045, 0.364, 'Steel')
  disk('Crystal', bezel, 0, 0, 0.369, 0.82, 0.012, 'Glaze')
  // A small brushed lip keeps the dial legible edge-on.
  lookup('Face').geo.height = 0.044
  lookup('Face').p[2] = 0.165
  recess('Dial_edge', dial, 0.805, 0.819, 0.144, 0.184, 'Champagne')
  for (let i = 0; i < 4; i++) arc('Dial_track' + i, dial, 0.567 + i * 0.005, 0.0015, 0.19, 'Azurite')
  arc('Minute_track', dial, 0.789, 0.0026, 0.19, 'Champagne')
  const logo = lookup('Logo')
  logo.geo.fontSize = 0.049
  logo.p[1] = 0.303
  lookup('Wordmark').p[1] = 0.211
  lookup('Movement').geo.fontSize = 0.031
  const type = (id, word, y, size, color) =>
    mesh(
      id,
      'Chapter',
      [0, y, 0.01],
      { type: 'text', fontSize: size, text: word, depth: 0.003, curves: 5 },
      color,
    )
  type('Diameter', '36', -0.383, 0.043, 'Champagne')
  for (let i of [-1, 1]) {
    box('Rule' + (i + 1), 'Chapter', [i * 0.111, -0.384, 0.01], [0.092, 0.004, 0.003], 0.001, 'Champagne')
    mesh(
      'Monogram' + (i + 1),
      'Chapter',
      [0, 0.413, 0.009],
      {
        type: 'extrude',
        height: 0.006,
        points: [
          [0, 0.026],
          [i * 0.021, -0.013],
          [i * 0.04, 0.03],
          [i * 0.058, 0.04],
          [i * 0.042, -0.028],
          [i * 0.022, -0.042],
          [0, -0.005],
        ],
      },
      'Champagne',
    )
  }
  disk('Dial_post', dial, 0, 0, 0.202, 0.075, 0.037, 'Steel')
  disk('Hub_ring', hands, 0, 0, 0.321, 0.045, 0.044, 'Brass')
  disk('Sweep_tip', 'Seconds', 0, 0.682, 0.001, 0.025, 0.014, 'Signal')
  // Decorated main plate, pivots and stylised, counter-rotating wheel train.
  turn(
    'Mainplate',
    movement,
    [
      [0.001, -0.184],
      [0.771, -0.184],
      [0.821, -0.151],
      [0.821, -0.088],
      [0.776, -0.061],
      [0.001, -0.061],
    ],
    'Ruthenium',
  )
  arc('Calibre_rim', movement, 0.8, 0.017, -0.069, 'Steel')
  arc('Calibre_gilt', movement, 0.76, 0.007, -0.057, 'Champagne')
  for (let i = 0; i < 64; i++) {
    const a = (tau * i) / 64
    box(
      'Rim_facet' + i,
      movement,
      [0.783 * Math.sin(a), 0.783 * Math.cos(a), -0.05],
      [0.016, 0.019, 0.019],
      0.002,
      'Brushed',
      [0, 0, (-360 * i) / 64],
    )
  }
  const sweep = s.clips[0]
  const track = (id, speed, start = 0) =>
    (sweep.keys[id] = Array.from({ length: 13 }, (_, j) => ({ f: j * 30, r: [0, 0, start + j * speed] })))
  const point = (r, a, x = 0, y = 0) => [x + r * Math.cos(a), y + r * Math.sin(a)]
  function screw(id, p, x, y, h, r = 0.033, jewel = false) {
    disk(id + 'Seat', p, x, y, h, r * 1.27, 0.014, 'Shadow')
    disk(id + 'Rim', p, x, y, h + 0.009, r * 1.09, 0.014, jewel ? 'Brass' : 'Steel')
    disk(id + 'Cap', p, x, y, h + 0.017, r * 0.83, 0.012, jewel ? 'Jewel' : 'Azurite')
    if (!jewel)
      box(id + 'Slot', p, [x, y, h + 0.023], [r * 1.33, r * 0.22, 0.003], 0.001, 'Steel', [
        0,
        0,
        (x * 500 + y * 160) % 170,
      ])
  }
  function wheel(id, x, y, n, speed, h, metal, phase = 0) {
    const r = n * 0.00735,
      part = group(id, movement, [x, y, h])
    const points = [],
      holes = []
    for (let j = 0; j < n; j++)
      for (const [f, q] of [
        [0, -0.008],
        [0.2, 0.0085],
        [0.48, 0.0085],
        [0.69, -0.008],
      ]) {
        points.push(point(r + q, ((j + f) * tau) / n))
      }
    for (let i = 0; i < 6; i++) {
      const s = (tau * i) / 6 + 0.085,
        e = (tau * (i + 1)) / 6 - 0.085
      let hole = []
      for (let j = 0; j <= 9; j++) hole.push(point(r * 0.804, s + ((e - s) * j) / 9))
      for (let j = 0; j <= 5; j++) hole.push(point(r * 0.285, e - 0.1 - ((e - s - 0.2) * j) / 5))
      holes.push(hole)
    }
    mesh(
      id + 'Teeth',
      part,
      zero,
      { type: 'extrude', points, holes, height: 0.016, bevel: 0.0017, detail: 1 },
      metal,
    )
    arc(id + 'Rib', part, r * 0.865, 0.004, 0.008, 'Champagne')
    arc(id + 'Boss', part, r * 0.256, 0.005, 0.011, 'Steel')
    disk(id + 'Axle', part, 0, 0, 0.013, r * 0.18, 0.04, 'Brass')
    screw(id, part, 0, 0, 0.032, r * 0.13, true)
    track(id, speed, phase)
  }
  const radius = 0.00735
  for (const [i, v] of [
    [0, 0],
    [-0.485, 0],
    [0.36, 0],
    [0.36, 0.316],
    [0, -0.36],
    [0, 0.353],
    [0.39, -0.36],
  ].entries()) {
    disk('Bearing' + i, movement, ...v, -0.03, 0.038, i === 6 ? 0.154 : 0.078, 'Ruthenium')
    arc('Pivot_ring' + i, movement, Math.hypot(...v) + 0.07, 0.0013, -0.058, 'Steel')
  }
  wheel('Center', 0, 0, 25, -6, -0.011, 'Brass')
  wheel('Barrel', -radius * 66, 0, 41, (6 * 25) / 41, -0.011, 'Champagne', 4.3)
  wheel('Transfer', radius * 49, 0, 24, (6 * 25) / 24, -0.011, 'Brass', 4.2)
  wheel('Escape', radius * 49, radius * 43, 19, (-6 * 25) / 19, -0.011, 'Champagne')
  wheel('Intermediate', 0, -radius * 49, 24, (6 * 25) / 24, -0.011, 'Champagne')
  wheel('Train', 0, radius * 48, 23, (6 * 25) / 23, -0.011, 'Brass')
  const balance = group('Balance', movement, [0.39, -0.36, 0.047])
  arc('Balance_wheel', balance, 0.174, 0.011, 0, 'Brass')
  for (let i = 0; i < 3; i++)
    box('Crossbar' + i, balance, zero, [0.009, 0.345, 0.009], 0.002, 'Brass', [0, 0, i * 60])
  mesh(
    'Spring',
    balance,
    zero,
    {
      type: 'tube',
      segments: 420,
      sides: 5,
      radius: 0.002,
      points: Array.from({ length: 271 }, (_, i) => [...point(0.026 + i * 0.00047, i * 0.22), -0.012]),
    },
    'Steel',
  )
  screw('Impulse', balance, 0, 0, 0.003, 0.025, true)
  sweep.keys.Balance = Array.from({ length: 181 }, (_, i) => ({
    f: i * 2,
    r: [0, 0, 36 * Math.sin((i * Math.PI * 4) / 15)],
  }))
  function bridge(id, points, x, y) {
    mesh(
      id,
      movement,
      [0, 0, 0.047],
      { type: 'extrude', height: 0.026, points, bevel: 0.006, detail: 3 },
      'Brushed',
    )
    screw(id, movement, x, y, 0.07, 0.033)
  }
  bridge(
    'Upper_bridge',
    [
      [-0.74, 0.126],
      [-0.67, 0.29],
      [-0.5, 0.5],
      [-0.29, 0.642],
      [0.003, 0.73],
      [0.18, 0.716],
      [0.07, 0.597],
      [-0.21, 0.524],
      [-0.42, 0.353],
      [-0.61, 0.087],
    ],
    -0.468,
    0.442,
  )
  bridge(
    'Lower_bridge',
    [
      [-0.72, -0.148],
      [-0.546, -0.26],
      [-0.19, -0.542],
      [0.064, -0.613],
      [0.125, -0.717],
      [-0.167, -0.721],
      [-0.43, -0.578],
      [-0.598, -0.441],
    ],
    -0.39,
    -0.493,
  )
  for (const [i, a] of [0.18, 0.83, 1.26, 2.79, 3.52, 4.78, 5.5, 6.02].entries()) {
    const [x, y] = point(0.685, a)
    disk('Stud' + i, movement, x, y, 0, 0.035, 0.134, 'Ruthenium')
    screw('Fixing' + i, movement, x, y, 0.067, 0.029, i === 1 || i === 6)
  }
  disk('Stem_socket', movement, 0, 0, 0.071, 0.041, 0.08, 'Steel')
  s.product = {
    title: 'Meridian 36',
    motion: 'Sweep',
    profile: 'meridian',
    parts: [
      {
        id: body,
        label: 'Case',
        caption: 'The case holds the movement and anchors the strap.',
        offset: [0, 0, 0],
        anchor: [0, -0.85, 0.1],
      },
      {
        id: movement,
        label: 'Movement',
        caption: 'The gears transfer motion to the hands.',
        offset: [0, 0, 1.52],
        anchor: [-0.36, 0.23, 0],
      },
      {
        id: dial,
        label: 'Dial',
        caption: 'Each raised marker represents five minutes.',
        offset: [0, 0, 3.02],
        anchor: [-0.18, 0.58, 0.19],
      },
      {
        id: hands,
        label: 'Hands',
        caption: 'Three hands share one axis and turn at different speeds.',
        offset: [0, 0, 4.38],
        anchor: [0, 0, 0.32],
      },
      {
        id: bezel,
        label: 'Bezel & crystal',
        caption: 'The bezel holds the crystal above the hands.',
        offset: [0, 0, 5.8],
        anchor: [0.13, -0.76, 0.35],
      },
    ],
  }
  const model = build(s)
  try {
    makeAssembly(model, { name: 'Exploded view', seconds: 16 })
  } finally {
    dispose(model)
  }
  return s
}
