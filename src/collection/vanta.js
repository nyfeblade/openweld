import { brass } from './music.js'
import { stage, series, sin, cos, pi } from './stage.js'
export function vanta() {
  const { doc, p, mat, mesh, group, key, copies, shot } = stage('Vanta 35', 12, 120)
  p.grade = {
    zenith: '#291511',
    horizon: '#743323',
    nadir: '#170d0c',
    key: 2.1,
    edge: 1.8,
    ambient: 0.72,
    bloom: 1.35,
  }
  const silver = mat('Aluminium', '#d4cec4', 0.91, 0.29, {
      finish: 'Brushed',
      amount: 0.14,
      normalGain: 0.13,
    }),
    metal = mat('Chrome', '#d0d5dd', 0.97, 0.14),
    dark = mat('Anodized', '#29292d', 0.82, 0.3),
    black = mat('Graphite', '#101015', 0.54, 0.38),
    seam = mat('Seam', '#050407', 0.1, 0.57),
    body = mat('Leather', '#1a191c', 0.02, 0.62, {
      finish: 'Leather',
      amount: 0.94,
      repeat: [4, 2],
      normalGain: 0.95,
    }),
    ivory = mat('Ivory', '#fff4d9', 0.2, 0.34),
    gold = mat('Brass', '#d4a776', 0.87, 0.3),
    red = mat('Carmine', '#e93816', 0.13, 0.3, { clearcoat: 0.66 }),
    glass = mat('Optical', '#0b1324', 0.84, 0.069, {
      iridescence: 0.83,
      clearcoat: 0.56,
      clearcoatRoughness: 0.04,
    }),
    tint = mat('Coating', '#231347', 0.56, 0.09, { opacity: 0.275, clearcoat: 0.22, iridescence: 1 }),
    blade = mat('Aperture', '#222029', 0.47, 0.29)
  const root = group('Rangefinder')
  const z = [90, 0, 0]
  const box = (id, m, p, size, r = 0.016, parent = root, rot) =>
    mesh(id, m, { type: 'round', size, radius: r, detail: 3 }, p, parent, rot)
  const cyl = (id, m, p, radius, height, parent = root, rot = z) =>
    mesh(id, m, { type: 'cylinder', radius, height, segments: 128 }, p, parent, rot)
  const text = (id, m, p, t, h, parent = root, r) =>
    mesh(id, m, { type: 'text', text: t, fontSize: h, depth: 0.003, curves: 3 }, p, parent, r)
  const ring = (id, m, p, radius, tube, parent = root) =>
    mesh(id, m, { type: 'torus', radius, tube, sides: 10, segments: 144 }, p, parent)
  function grip(id, m, r, base, w, h, d, n, parent, vertical = false) {
    const list = series(n, (i, v, a) =>
      vertical
        ? { p: [r * sin(a), base, r * cos(a)], r: [0, v * 360, 0] }
        : { p: [r * sin(a), r * cos(a), base], r: [0, 0, -360 * v] },
    )
    copies(id, m, { type: 'box', size: [w, vertical ? h : d, vertical ? d : h] }, list, [0, 0, 0], parent)
  }
  box('Chassis', dark, [0, 0, 0], [4.46, 2.47, 1.18], 0.225)
  box('Wrap', body, [0, -0.16, 0.002], [4.49, 1.9, 1.195], 0.19)
  for (const [i, y, h] of [
    [0, -1.16, 0.213],
    [1, 0.919, 0.714],
  ]) {
    box('Plate' + i, silver, [0, y, 0], [4.493, h, 1.196], 0.076)
    box('Joint' + i, seam, [0, i ? 0.571 : -1.049, 0], [4.468, 0.05, 1.183], 0.023)
    box('Milling' + i, metal, [0, i ? 1.24 : -1.244, 0], [4.428, 0.023, 1.16], 0.01)
  }
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'Left' : 'Right'
    cyl('Lug' + label, metal, [side * 2.241, 0.379, 0], 0.126, 0.16, root, [0, 0, 90])
    ring('Eyelet' + label, metal, [side * 2.373, 0.264, 0], 0.14, 0.032)
    cyl('LugEnd' + label, dark, [side * 2.323, 0.38, 0], 0.066, 0.013, root, [0, 0, 90])
  }
  for (const [i, x, w] of [
    [0, 1.707, 0.665],
    [1, 1.012, 0.404],
    [2, -0.42, 0.355],
  ]) {
    box('Frame' + i, metal, [x, 0.93, 0.606], [w + 0.04, 0.47, 0.065], 0.04)
    box('Mask' + i, black, [x, 0.93, 0.63], [w, 0.43, 0.066], 0.039)
    box('View' + i, i === 1 ? silver : glass, [x, 0.93, 0.662], [w - 0.105, 0.323, 0.026], 0.012)
    if (i === 1)
      copies(
        'Diffuser',
        ivory,
        { type: 'box', size: [0.008, 0.292, 0.008] },
        series(14, (j) => ({ p: [x - 0.123 + j * 0.019, 0.93, 0.676] })),
        [0, 0, 0],
        root,
      )
    else box('Tint' + i, tint, [x, 0.935, 0.677], [w - 0.162, 0.25, 0.018], 0.008)
  }
  text('Maker', dark, [-1.568, 0.969, 0.6], 'VANTA', 0.172)
  text('Nameplate', dark, [-1.586, 0.748, 0.6], 'R A N G E F I N D E R', 0.042)
  text('Model', dark, [-0.918, 0.963, 0.6], '35', 0.103)
  cyl('Badge', metal, [0.481, 0.913, 0.605], 0.198, 0.031)
  cyl('Enamel', red, [0.481, 0.913, 0.627], 0.181, 0.021)
  text('Monogram', ivory, [0.481, 0.897, 0.64], 'W', 0.125)
  for (const [i, x] of [
    [0, -1.994],
    [1, 2.071],
    [2, -0.817],
  ]) {
    cyl('Screw' + i, dark, [x, 0.672, 0.599], 0.034, 0.006)
    box('Slot' + i, silver, [x, 0.672, 0.605], [0.043, 0.008, 0.004], 0.001, root, [0, 0, 13 + i * 51])
  }
  for (const [i, x, r] of [
    [0, -1.755, 0.363],
    [1, -0.684, 0.329],
    [2, 1.715, 0.409],
  ]) {
    const knob = group('Dial' + i, [x, 1.273, 0], root)
    cyl('Shim' + i, black, [0, 0.04, 0], r + 0.012, 0.08, knob, [0, 0, 0])
    cyl('Turn' + i, silver, [0, 0.144, 0], r, 0.172, knob, [0, 0, 0])
    grip('Knurl' + i, metal, r, 0.141, 0.016, 0.14, 0.019, 90, knob, true)
    cyl('DialLip' + i, metal, [0, 0.223, 0], r - 0.006, 0.019, knob, [0, 0, 0])
    cyl('DialFace' + i, i === 1 ? dark : silver, [0, 0.235, 0], r - 0.035, 0.019, knob, [0, 0, 0])
    for (const [j, t] of ['1', '2', '4', '8', '15', '30', '60', '125', '250', '500', 'B', 'A'].entries()) {
      const a = (j * pi) / 6
      text(
        'Speed' + i + '_' + j,
        j === 11 ? red : i === 1 ? ivory : dark,
        [(r - 0.1) * sin(a), 0.246, (r - 0.1) * cos(a)],
        t,
        0.04,
        knob,
        [-90, 0, j * 30],
      )
    }
    cyl('DialAxle' + i, dark, [0, 0.245, 0], 0.106, 0.015, knob, [0, 0, 0])
    cyl('DialCap' + i, metal, [0, 0.254, 0], 0.075, 0.015, knob, [0, 0, 0])
  }
  for (const x of [-0.29, 0.29])
    box('Shoe' + (x < 0 ? 'L' : 'R'), metal, [x, 1.32, -0.165], [0.13, 0.09, 0.59])
  box('Contacts', dark, [0, 1.287, -0.163], [0.46, 0.034, 0.577])
  cyl('HotShoe', gold, [0, 1.308, -0.192], 0.079, 0.021, root, [0, 0, 0])
  cyl('TriggerMount', dark, [-1.164, 1.301, 0.287], 0.171, 0.082, root, [0, 0, 0])
  cyl('Trigger', metal, [-1.164, 1.384, 0.287], 0.126, 0.12, root, [0, 0, 0])
  cyl('Release', metal, [-0.909, -0.475, 0.635], 0.123, 0.124)
  cyl('Index', red, [-0.645, 0.463, 0.646], 0.067, 0.075)
  box('Door', dark, [0, -0.121, -0.602], [4.023, 1.63, 0.065], 0.03)
  box('Display', glass, [0.365, -0.12, -0.646], [2.75, 1.44, 0.036])
  box('Eyepiece', black, [1.673, 0.93, -0.656], [0.822, 0.554, 0.218], 0.051)
  box('Optic', glass, [1.673, 0.93, -0.77], [0.683, 0.4, 0.028])
  for (let i = 0; i < 5; i++) cyl('RearKey' + i, black, [-1.56, 0.455 - 0.28 * i, -0.654], 0.099, 0.05)
  const lens = group('Prime', [0.175, -0.092, 0.594], root)
  for (const [i, [r, a, b, m]] of [
    [1.072, 0, 0.12, metal],
    [1.018, 0.12, 0.175, black],
    [1.029, 0.175, 0.205, metal],
    [0.983, 0.205, 0.361, dark],
    [0.998, 0.361, 0.402, metal],
    [0.981, 0.402, 0.665, black],
    [0.989, 0.665, 0.696, dark],
    [0.962, 0.696, 0.75, gold],
    [0.968, 0.746, 0.919, dark],
    [0.975, 0.919, 0.947, black],
    [0.958, 0.947, 1.01, dark],
    [0.953, 1.01, 1.048, black],
    [0.884, 1.048, 1.054, black],
    [0.684, 1.054, 1.06, seam],
  ].entries())
    cyl('Barrel' + i, m, [0, 0, (a + b) / 2], r, b - a, lens)
  const focus = group('Focus_ring', [0, 0, 0], lens)
  grip('Fluting', dark, 0.986, 0.532, 0.022, 0.236, 0.032, 162, focus)
  grip('Aperture_teeth', black, 0.972, 0.836, 0.016, 0.131, 0.022, 174, lens)
  grip('Distance_ticks', ivory, 0.985, 0.222, 0.011, 0.042, 0.006, 84, lens)
  for (const [i, t] of [
    '1.4',
    '2',
    '2.8',
    '4',
    '5.6',
    '8',
    '11',
    '16',
    '22',
    '32',
    'A',
    'M',
    '1.2',
    '1.5',
    '2',
    '3',
    '5',
    '10',
    '20',
    '30',
  ].entries()) {
    const a = ((i - 6) * pi) / 10
    text('Stop' + i, i === 4 ? red : ivory, [0.985 * sin(a), 0.985 * cos(a), 0.302], t, 0.059, lens, [
      -90,
      (i - 6) * 18,
      0,
    ])
  }
  for (const [i, r] of [0.951, 0.924, 0.884, 0.68, 0.656, 0.618, 0.584, 0.55].entries())
    ring(
      'Thread' + i,
      i === 0 ? metal : i === 3 ? gold : dark,
      [0, 0, i < 3 ? 1.046 : 1.062],
      r,
      i === 0 ? 0.009 : 0.012,
      lens,
    )
  for (const [j, str] of ['O P E N W E L D    /    V A N T A', '1 : 1 . 4    /    5 0 m m'].entries()) {
    const step = j ? 0.066 : 0.065
    for (const [i, t] of [...str].entries()) {
      if (t === ' ') continue
      const a = (i - (str.length - 1) / 2) * step * 1
      text(
        'Letter' + j + '_' + i,
        ivory,
        [0.784 * sin(a), (j ? -1 : 1) * 0.784 * cos(a), 1.061],
        t,
        0.064,
        lens,
        [0, 0, ((-a * 180) / pi) * (j ? -1 : 1)],
      )
    }
  }
  for (const side of [-1, 1]) cyl('Dot' + (side + 1), gold, [side * 0.789, 0, 1.057], 0.023, 0.007, lens)
  cyl('DeepGlass', seam, [0, 0, 1.068], 0.546, 0.009, lens)
  for (let i = 0; i < 9; i++) {
    const a = (i * pi * 2) / 9
    const pin = group('Pin' + i, [0.49 * sin(a), 0.49 * cos(a), 1.074 + 0.0006 * i], lens, [0, 0, -40 * i])
    mesh(
      'Leaf' + i,
      blade,
      {
        type: 'extrude',
        height: 0.0005,
        points: [
          [-0.04, 0.018],
          [0.079, 0.02],
          [0.29, -0.1],
          [0.38, -0.287],
          [0.29, -0.37],
          [0.142, -0.245],
          [-0.026, -0.131],
        ],
      },
      [0, 0, 0],
      pin,
    )
    for (const [t, r] of [
      [0, 9],
      [3, 9],
      [3.45, -27],
      [4, -9],
      [6, -9],
      [6.25, -30],
      [6.54, 10],
      [12, 10],
    ])
      key('Leaf' + i, t, { r: [0, 0, r] })
  }
  mesh(
    'InnerElement',
    mat('Fluorite', '#235c62', 0.88, 0.091, { iridescence: 0.95, opacity: 0.26 }),
    { type: 'sphere', radius: 1, segments: 64 },
    [0, 0, 1.076],
    lens,
    undefined,
    [0.328, 0.328, 0.175],
  )
  mesh(
    'FrontElement',
    tint,
    { type: 'sphere', radius: 1, segments: 96 },
    [0, 0, 1.085],
    lens,
    undefined,
    [0.544, 0.544, 0.127],
  )
  for (const [t, a] of [
    [0, -28],
    [2, 12],
    [3, 14],
    [6, 87],
    [12, 90],
  ])
    key(focus, t, { r: [0, 0, a] })
  for (const [t, y] of [
    [0, 1.384],
    [5.94, 1.384],
    [6, 1.322],
    [6.27, 1.384],
  ])
    key('Trigger', t, { p: [-1.164, y, 0.287] })
  for (const [t, a] of [
    [0, 0],
    [4, 0],
    [5.4, 90],
    [12, 90],
  ])
    key('Dial1', t, { r: [0, a, 0] })
  shot(0, [0.19, 0.44, 1.3], 1.72, -58, 33, -17, { blur: 0.046, focus: 0.93, ease: 'linear' })
  shot(3, [0.22, 0.23, 1.44], 2.1, -20, 17, -7, { blur: 0.039, focus: 0.93 })
  shot(3.04, [-0.82, 1.34, 0.08], 1.49, 25, 64, 23, { cut: true, blur: 0.058, focus: 0.94 })
  shot(6.25, [-1, 1.32, 0.23], 1.17, -27, 37, 3, { blur: 0.061, focus: 0.947 })
  shot(6.29, [0.175, -0.092, 1.69], 1.28, 1, 0, 0, { cut: true, blur: 0.04, ease: 'linear' })
  shot(7.5, [0.175, -0.092, 1.67], 1.85, 0, 0, 0)
  shot(11.5, [-0.26, 0.012, 0.44], 4.58, -30, 13, -6, { fov: 27, blur: 0.009 })
  brass(p)
  return doc
}
