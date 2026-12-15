import { stage, random, series, sin, cos, tau } from './stage.js'
import { expedition } from '../lab/game.js'
import { score } from './signal.js'
export function echoes() {
  const { doc, p, group, mesh, mat, ink, key, copies, shot } = stage('Echoes', 180, 80)
  const rand = random(511),
    origin = [0, 0, 0],
    one = [1, 1, 1]
  p.grade = {
    zenith: '#08758b',
    horizon: '#023044',
    nadir: '#010715',
    ambient: 0.29,
    key: 0.62,
    edge: 1.7,
    mist: '#053249',
    density: 0.048,
    bloom: 5.2,
    shafts: 1.1,
    caustics: 0.69,
    drift: 0.35,
    shadows: false,
  }
  const metal = mat('Bronze', '#c66121', 0.75, 0.29, { clearcoat: 0.9 })
  const yellow = mat('Saffron', '#fa9c24', 0.27, 0.28, { clearcoat: 0.72, finish: 'Scuffed', amount: 0.17 })
  const shell = mat('Pearl', '#f2dbad', 0.48, 0.3)
  const rubber = mat('Rubber', '#101726', 0.32, 0.48)
  const trim = mat('Titanium', '#91adba', 0.84, 0.16)
  const glass = mat('Optic', '#082337', 0.64, 0.087, { clearcoat: 1, iridescence: 0.62 })
  const blue = ink('Beacon', '#44eaff', 3.6),
    lit = ink('Signal', '#ffab48', 4.2),
    pink = ink('Polyp', '#ff496e', 1.8)
  const haze = ink('Halo', '#37dbff', 1.15, { opacity: 0.13, additive: true })
  const stone = mat('Basalt', '#193449', 0.34, 0.64, { finish: 'Stone', amount: 0.49 }),
    jade = mat('Verdigris', '#286064', 0.46, 0.38)
  const rock = mat('Reef', '#202838', 0.12, 0.79)
  const ribs = mat('AncientGold', '#b68b56', 0.72, 0.38, { finish: 'Brushed', amount: 0.45 })
  const orb = (radius, segments = 28) => ({ type: 'sphere', radius, segments })
  const hoop = (radius, tube, segments = 64) => ({ type: 'torus', radius, tube, sides: 9, segments })
  const drum = (radius, height, segments = 36) => ({ type: 'cylinder', radius, height, segments })
  const block = (...size) => ({ type: 'box', size })
  const ray = (id, m, a, b, r, parent) =>
    mesh(id, m, { type: 'tube', points: [a, b], radius: r, sides: 7, segments: 4 }, origin, parent)
  const polar = (n, r, z = 0) =>
    series(n, (_, u, a) => ({ p: [r * cos(a), r * sin(a), z], r: [0, 0, u * 360] }))
  const lamp = (id, parent, pos, color, power) =>
    doc.nodes.push({ id, parent, p: pos, kind: 'light', light: 'point', power, color })
  const root = group('Diver', [0, 10, 24])
  // A gimballed optical module in a pressure vessel, with two manipulator booms.
  mesh('Hull', yellow, orb(0.59, 48), origin, root, null, [1, 1, 0.96])
  mesh('Equator', metal, hoop(0.584, 0.036), origin, root)
  mesh('Insulation', rubber, hoop(0.536, 0.05), [0, 0, -0.187], root)
  copies('Rivets', trim, orb(0.022, 8), polar(38, 0.613), origin, root)
  for (const side of [-1, 1]) {
    const sideID = side === 1 ? 'Starboard' : 'Port'
    const hinge = group(sideID, [side * 0.57, -0.04, 0], root)
    mesh(sideID + 'Mount', rubber, orb(0.145), origin, hinge)
    mesh(sideID + 'Joint', shell, drum(0.119, 0.18), [side * 0.115, 0, 0], hinge, [0, 0, 90])
    mesh(sideID + 'Screw', metal, drum(0.074, 0.03), [side * 0.21, 0, 0], hinge, [0, 0, 90])
    mesh(sideID + 'Rod', trim, drum(0.037, 0.4), [side * 0.13, -0.215, 0], hinge)
    mesh(sideID + 'Ram', yellow, drum(0.07, 0.21), [side * 0.13, -0.2, 0], hinge)
    const claw = group(sideID + 'Hand', [side * 0.13, -0.439, 0], hinge)
    mesh(sideID + 'Pivot', metal, orb(0.095), origin, claw)
    for (const i of [-1, 1])
      mesh(
        sideID + 'Grip' + i,
        trim,
        {
          type: 'tube',
          points: [
            [0, 0, 0],
            [0, -0.142, 0.097 * i],
            [0, -0.22, 0.048 * i],
          ],
          radius: 0.024,
          segments: 14,
        },
        origin,
        claw,
      )
    const tank = group(sideID + 'Pump', [side * 0.41, -0.27, -0.41], root, [90, 0, 0])
    mesh(sideID + 'Jet', shell, drum(0.13, 0.56), origin, tank)
    mesh(sideID + 'Duct', rubber, drum(0.11, 0.59), origin, tank)
    mesh(sideID + 'Thruster', blue, hoop(0.093, 0.015), [0, -0.3, 0], tank, [90, 0, 0])
    for (let i = 0; i <= 72; i++) {
      key(hinge, i * 2.5, {
        r: [
          -32 + 24 * cos(i * 0.66 + side) + (i === 45 || i === 46 ? -48 : 0),
          0,
          side * (16 + 15 * sin(i * 0.69)),
        ],
      })
      key(claw, i * 2.5, { r: [-21 + 31 * cos(i + side), 0, 0] })
    }
  }
  const eye = group('Scanner', [0, 0, 0.317], root)
  mesh('Hatch', rubber, drum(0.501, 0.25, 64), origin, eye, [90, 0, 0])
  for (const [i, m, r, t, z] of [
    [0, metal, 0.489, 0.056, 0.11],
    [1, shell, 0.426, 0.024, 0.15],
    [2, trim, 0.365, 0.035, 0.156],
    [3, blue, 0.325, 0.011, 0.17],
  ]) {
    mesh('Porthole' + i, m, hoop(r, t), [0, 0, z], eye)
  }
  copies(
    'Bolts',
    rubber,
    drum(0.024, 0.041, 6),
    polar(16, 0.486, 0.164).map((c) => ({ ...c, r: [90, 0, c.r[2]] })),
    origin,
    eye,
  )
  mesh('Dome', glass, orb(0.326, 52), [0, 0, 0.139], eye, null, [1, 1, 0.6])
  const iris = group('Iris', [0, 0, 0.145], eye)
  mesh('EyeRing', blue, hoop(0.144, 0.017), [0, 0, 0.179], iris)
  mesh('EyeGlass', rubber, orb(0.139), [0, 0, 0.156], iris, null, [1, 1, 0.44])
  mesh('Reflex', blue, orb(0.046), [-0.063, 0.047, 0.216], iris)
  mesh('Catchlight', shell, orb(0.017), [0.042, -0.062, 0.217], iris)
  copies('Meter', lit, block(0.046, 0.012, 0.016), polar(14, 0.24, 0.15).slice(0, 6), origin, eye)
  for (let i = 0; i <= 90; i++)
    key(iris, 2 * i, {
      r: [14 * cos(i * 2.6), 20 * sin(i * 2.97), 7 * sin(i)],
      s: [1, 1, 0.99 + 0.02 * sin(i)],
    })
  const mast = group('Antenna', [-0.16, 0.52, 0], root, [0, 0, 16])
  ray('Stem', trim, origin, [0, 0.42, 0], 0.019, mast)
  mesh('Tip', lit, orb(0.068), [0, 0.43, 0], mast)
  mesh(
    'TipGlow',
    ink('AntennaGlow', '#ffa626', 0.86, { opacity: 0.19, additive: true }),
    orb(0.114),
    [0, 0.43, 0],
    mast,
  )
  mesh('RotorCase', rubber, drum(0.334, 0.23), [0, 0, -0.51], root, [90, 0, 0])
  mesh('RotorRing', blue, hoop(0.291, 0.019), [0, 0, -0.635], root)
  mesh('Axle', metal, orb(0.086), [0, 0, -0.666], root)
  copies('Rotor', trim, block(0.207, 0.055, 0.031), polar(5, 0.156), [0, 0, -0.65], root)
  key('Rotor', 0, { r: origin })
  key('Rotor', 180, { r: [0, 0, 180 * 285] })
  lamp('BlueLight', root, [0, 0.14, 0.84], '#5ffbff', 0.56)
  lamp('Lamp', root, [-0.68, 0.89, 0.52], '#ffaf58', 1.98)
  const path = [
    [0, [0, 14, 27], -30],
    [9, [0.3, 11, 25], -15],
    [16, [1, 7, 24], 24],
    [22, [2, 3, 23], -42],
    [29, [-1, 1.5, 22], -130],
    [38, [-3, 2, 17], -198],
    [46, [-1, 2.5, 12], -166],
    [53, [1, 2.75, 8], -112],
    [61, [1, 2.5, 6], -197],
    [69, [0, 3, 3], -242],
    [78, [-2.1, 2.4, 0], -158],
    [85, [0, 1.1, -3], -108],
    [92, [2, 2, -5], -191],
    [102, [0.7, 3.8, -9], -211],
    [111, [0, 4, -11.6], -178],
    [116, [0.07, 4.1, -11.9], -182],
    [120, [0, 4, -10], -150],
    [132, [1.8, 5, -6], -198],
    [143, [-2, 7, -6], -235],
    [150, [-1, 6, -10], -140],
    [157, [0.5, 4.2, -15], -190],
    [164, [-1, 4, -22], -242],
    [173, [1, 5.75, -29.7], -158],
    [180, [0, 18, -35], -172],
  ]
  const route = (t) => {
    const j = path.findIndex((x) => x[0] >= t),
      b = path[j],
      a = path[j - 1] || b,
      u = (t - a[0]) / (b[0] - a[0] || 1)
    const mix = (x, y) => x + (y - x) * u
    return {
      p: b[1].map((v, i) => mix(a[1][i], v) + (i === 1 ? 0.135 * sin(t * 1.7) : 0)),
      r: [6 * sin(t * 1.05), mix(a[2], b[2]), 8 * sin(t * 0.83)],
    }
  }
  for (let t = 0; t <= 180; t++) key(root, t, route(t))
  mesh(
    'Shelf',
    rock,
    { type: 'terrain', size: [105, 105], segments: 192, span: 6, relief: 1.8, ridge: 12 },
    [0, -2.1, 0],
  )
  // Coliseum, aqueduct and terraces.
  for (const s of [-1, 1]) {
    const posts = [],
      caps = [],
      lamps = []
    for (let i = 0; i < 26; i++) {
      const x = s * (6 + rand() * 2),
        h = 4 + rand() * 8,
        z = 27 - i * 2.3
      posts.push({ p: [x, -2 + h * 0.5, z], s: [0.8, h, 0.8], r: [0, 0, s * (rand() - 0.5) * 7] })
      caps.push({ p: [x, h - 2, z], s: [1.19, 0.26, 1.19] })
      lamps.push({ p: [x, h - 1.8, z] })
    }
    copies('Pillars' + s, stone, block(1, 1, 1), posts)
    copies('Lintel' + s, ribs, block(1, 1, 1), caps)
    copies('Candles' + s, lit, orb(0.118, 8), lamps)
  }
  const towers = {
    type: 'scatter',
    pattern: 'street',
    count: 512,
    region: [49, 12, 48],
    seed: 86,
    min: 0.6,
    max: 2.4,
    gap: 9,
    source: block(1, 1, 1),
  }
  mesh('Skyline', stone, towers, [0, -3, -9])
  mesh(
    'Windows',
    ink('Embers', '#ff9459', 1.65),
    { ...towers, source: block(0.13, 0.77, 1.012) },
    [0, -3, -9],
  )
  for (let i = 0; i < 5; i++) {
    const arch = group('Arch' + i, [0, 0.1, 16 - 3 * i], null, [0, 0, i === 2 ? 13 : 0])
    copies(
      'ArchStone' + i,
      jade,
      block(0.92, 0.65, 1.32),
      polar(46, 5.1).slice(0, i === 2 ? 17 : 24),
      origin,
      arch,
    )
    mesh('ArchRibbon' + i, ribs, { ...hoop(4.62, 0.09), arc: i === 2 ? 120 : 180 }, origin, arch)
    if (i % 2 === 0)
      copies(
        'Glyph' + i,
        blue,
        block(0.33, 0.032, 0.03),
        polar(46, 5.1, 0.67).slice(0, i === 2 ? 17 : 24),
        origin,
        arch,
      )
  }
  const fern = mat('Gorgonian', '#aa424c', 0.04, 0.72, { emissive: '#961530', glow: 0.38, double: true })
  for (let i = 0; i < 6; i++) {
    const places = series(17, () => ({
      p: [(i % 2 ? 1 : -1) * (4.6 + rand() * 3.8), -2.6, 24 - rand() * 53],
      s: one.map(() => 0.47 + rand() * 0.81),
      r: [0, rand() * 65, 0],
    }))
    copies(
      'Coral' + i,
      i % 3 ? fern : jade,
      { type: 'arbor', seed: 142 + i, levels: 7, height: 3.8, radius: 0.2, fan: 0.3, spread: 0.86 },
      places,
    )
    copies(
      'SeaStars' + i,
      i % 2 ? pink : blue,
      { type: 'scatter', count: 28, region: [1.7, 1.17, 1.9], source: orb(0.031, 5), seed: i },
      places,
      [0, 1.48, 0],
    )
  }
  mesh(
    'Debris',
    stone,
    {
      type: 'scatter',
      count: 1800,
      region: [27, 1.43, 62],
      source: { type: 'ico', detail: 0, radius: 0.37 },
      min: 0.1,
      max: 1.35,
    },
    [0, -3, 1],
  )
  const plankton = ink('Dust', '#8cffff', 1.38, { additive: true, opacity: 0.56 })
  for (let i = 0; i < 3; i++) {
    const id = mesh(
      'Snow' + i,
      plankton,
      {
        type: 'scatter',
        count: 2180,
        seed: 86 + i,
        region: [23, 22, 67],
        min: 0.21,
        max: 2.3,
        source: { type: 'ico', detail: 0, radius: 0.009 },
      },
      [0, -4, 0],
    )
    for (let t = 0; t <= 180; t += 6)
      key(id, t, { p: [sin(i + t * 0.16), -4 + 2 * sin(t * 0.09 + i), 2 * cos(t * 0.19 + i)] })
  }
  const fish = mat('Silverside', '#6aa5c4', 0.6, 0.33, { emissive: '#119ca6', glow: 0.34 })
  const minnow = {
    type: 'loft',
    rings: [
      [0, 0.012, 0.02],
      [0.1, 0.064, 0.09],
      [0.34, 0.03, 0.042],
      [0.41, 0.01, 0.013],
      [0.5, 0.014, 0.072],
    ],
    segments: 10,
  }
  for (let i = 0; i < 8; i++) {
    const id = mesh(
      'School' + i,
      i % 2 ? fish : jade,
      {
        type: 'scatter',
        pattern: 'shoal',
        seed: 125 + i,
        count: 91,
        region: [11, 1.5, 3.3],
        source: { type: 'array', source: minnow, copies: [{ r: [90, i % 2 ? 0 : 180, 90] }] },
      },
      origin,
    )
    const start = [0, 14, 37, 51, 73, 96, 129, 154][i]
    for (let j = 0; j < 7; j++)
      key(id, Math.max(0, start - 2) + j * 3, {
        p: [(j - 3) * 6 * (i % 2 ? 1 : -1), [10, 3, 6, 8, 3, 6, 6, 8][i] + 0.92 * sin(j), 24 - i * 7],
        r: [0, 8 * cos(j), 11 * cos(j * 2)],
      })
  }

  const gate = group('Orrery', [0, 4, -14])
  const sigil = ink('GoldLight', '#ff9b3a', 3.15)
  for (let i = 0; i < 5; i++) {
    const frame = group('Halo' + i, [0, 0, -0.52 * i], gate)
    const r = 6.9 - i * 0.87
    copies('Ring' + i, i % 2 ? ribs : jade, block(0.69, r * 0.127, 0.81), polar(46, r), origin, frame)
    mesh('Fillet' + i, metal, hoop(r - 0.35, 0.063, 112), [0, 0, 0.41], frame)
    copies('Runes' + i, i % 2 ? sigil : blue, block(0.34, 0.061, 0.067), polar(46, r, 0.415), origin, frame)
    for (const t of [0, 112, 116, 132, 153, 180])
      key(frame, t, {
        r: [t <= 116 ? 0 : 19 * sin(i * 2), 0, (i % 2 ? -1 : 1) * (0.41 * t + Math.max(0, t - 115) * 6)],
      })
  }
  const lock = group('Lock', [0, 0, 1], gate)
  mesh('Disc', stone, drum(3.46, 0.38, 96), origin, lock, [90, 0, 0])
  for (let j = 0; j < 3; j++) {
    mesh('Dial' + j, ribs, hoop(2.83 - j * 0.76, 0.11), [0, 0, 0.18], lock)
    copies('Etch' + j, trim, block(0.25, 0.032, 0.08), polar(64, 2.52 - j * 0.76, 0.208), origin, lock)
  }
  mesh('Heart', lit, orb(0.45), [0, 0, 0.26], lock)
  mesh('Wave', haze, orb(0.59), [0, 0, 0.26], lock)
  for (const [t, s] of [
    [0, 1],
    [111, 1],
    [114, 1.73],
    [116, 0.95],
    [121, 17],
    [127, 0.03],
  ])
    key('Wave', t, { s: [s, s, s] })
  for (const [t, s] of [
    [0, 1],
    [116, 1],
    [124, 0.69],
    [132, 0.001],
  ])
    key(lock, t, { s: [s, s, s], r: [0, 0, Math.max(0, t - 116) * 22] })
  lamp('Sun', gate, [0, 0, 2], '#ffc86e', 11)
  for (let i = 0; i < 4; i++) {
    const a = group('Veil' + i, [0, 4, -21 - i * 2.4])
    mesh('Portal' + i, i % 2 ? sigil : blue, hoop(4.3, 0.074), origin, a)
    copies('Spines' + i, metal, block(1.75, 0.12, 0.32), polar(42, 5.38), origin, a)
    key(a, 0, { r: origin })
    key(a, 180, { r: [0, 0, (i % 2 ? 1 : -1) * 640] })
  }
  // Each row defines a start and end lens. Hero-relative cameras track the pressure vessel.
  const sequence = [
    ['Descent', 0, 10.2, -14, -18, 4, 4.9, 8, -2],
    ['First signal', 9, 2.5, -18, -8, -3, 1.96, 14, 3],
    ['Shoal', 16, 4.8, 51, -7, -7, 4.5, 86, 6],
    ['The trench', 23, 5.6, -20, 18, 4, 3.8, 32, 5],
    ['A light below', 30, 3.2, 105, 10, -5, 2.4, 163, 4],
    ['The aqueduct', 38, 6.7, 169, 4, 3, 5.2, 179, -2],
    ['Crossing', 46, 2.6, -106, 5, -8, 3.3, -95, 3],
    ['City of glass', 53, 8.1, -177, 4, -4, 12, -186, 12],
    ['From the ridge', 61, 8.7, 178, 2, 0, 6.4, 197, 8],
    ['School', 69, 4.6, 112, 8, 4, 3.1, 78, 4],
    ['Reef', 78, 2.8, 185, -8, 2, 3.5, 139, -8],
    ['Echo', 85, 3.6, -90, 6, 0, 2, -58, -2],
    ['The eye', 92, 11, 5, 4, 0, 8, -8, -3, [0, 4, -14]],
    ['Approach', 101, 3.2, 115, -7, 6, 2.5, 102, -5],
    ['Contact', 109, 2.5, 80, 4, -6, 1.63, 64, 2, [0, 4, -12.1]],
    ['Ignition', 115, 4.6, 29, -6, 2, 9, 5, 3, [0, 4, -14]],
    ['Unfold', 122, 14, -11, 17, 0, 10, 13, 16, [0, 4, -14]],
    ['The mechanism', 132, 6.3, 39, 10, -8, 8.7, 6, 18],
    ['Answer', 142, 2.65, 163, -6, 0, 2.12, 202, 4],
    ['Through', 150, 6.8, 8, 7, 7, 3, 0, 0],
    ['Beyond', 158, 3.9, 183, 0, -3, 6, 167, 4],
    ['Surface', 168, 8, 157, -16, 0, 15, 133, -22],
  ]
  sequence.forEach(([name, t, field, yaw, tilt, roll, end, yaw2, tilt2, aim], i) => {
    const next = (sequence[i + 1]?.[1] ?? 180) - 0.042
    const props = { follow: aim ? undefined : root, fov: 48, blur: 0.014, ease: 'linear', name: name.trim() }
    shot(t, aim || origin, field, yaw, tilt, roll, { ...props, cut: true, exposure: i === 0 ? 0.18 : 1.08 })
    shot(next, aim || origin, end, yaw2, tilt2, -roll * 0.4, { ...props, exposure: i === 21 ? 0.075 : 1.08 })
  })
  p.graphics = [
    {
      id: 'title',
      kind: 'title',
      text: 'E C H O E S',
      x: 0.5,
      y: 0.76,
      time: 1.8,
      duration: 5.2,
      size: 74,
      color: '#f7ebcc',
    },
    {
      id: 'credit',
      kind: 'label',
      text: 'M A D E    W I T H    O P E N W E L D',
      x: 0.5,
      y: 0.8,
      time: 174,
      duration: 5.6,
      size: 24,
      color: '#b1ebec',
    },
  ]
  doc.game = expedition()
  score(p)
  return doc
}
