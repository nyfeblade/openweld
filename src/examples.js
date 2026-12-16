import trio from '../examples/Last-Booth.openweld.json' with {type:'json'}
import afterimage from '../examples/Afterimage.openweld.json' with { type:'json' }
import undertow from '../examples/Undertow.openweld.json' with { type:'json' }
import breakwater from '../examples/Breakwater.openweld.json' with { type: 'json' }
import vesper from '../examples/vesper.json' with { type:'json' }
import { echoes } from './collection/echoes.js'
import { stillwater } from './collection/stillwater.js'
import { aurelia } from './collection/aurelia.js'
import { vanta } from './collection/vanta.js'
import { runQuality } from './realism/quality.js'
import { production, track } from './studio/plan.js'
import { dandelion } from './dandelion.js'
import { dressWatch } from './meridian.js'
import { blank, key } from './engine.js'
function kit(name) {
  let s = blank()
  s.name = name
  const mat = (id, color, roughness = 0.35, metalness = 0.1, extra = {}) =>
    (s.materials[id] = { color, roughness, metalness, ...extra })
  const node = (id, parent, p, kind = 'bone', r = [0, 0, 0], props = {}) => {
    s.nodes.push({ id, kind, parent, p, r, ...props })
    return id
  }
  const mesh = (id, parent, p, geo, mat, r = [0, 0, 0], s = [1, 1, 1]) =>
    node(id, parent, p, 'mesh', r, { geo, mat, s })
  const box = (id, b, p, size, radius, m, r) =>
    mesh(id, b, p, { type: 'round', size, radius, detail: 3 }, m, r)
  const ball = (id, b, p, s, m, r) => mesh(id, b, p, { type: 'sphere', radius: 1 }, m, r, s)
  const rod = (id, b, p, radius, height, m, r, top = radius, segments = 40) =>
    mesh(id, b, p, { type: 'cylinder', height, radius, top, segments }, m, r)
  const line = (id, b, points, radius, m) =>
    mesh(id, b, [0, 0, 0], { type: 'tube', points, radius, segments: 24 }, m)
  const ring = (id, b, p, radius, tube, m, r) =>
    mesh(id, b, p, { type: 'torus', radius, tube, segments: 48 }, m, r)
  const shell = (id, b, p, rings, power, m, r) =>
    mesh(id, b, p, { type: 'loft', segments: 72, rings, power }, m, r)
  const clip = (name, end = 96, fps = 24) => {
    let c = { name, fps, end, ease: 'smooth', keys: {} }
    s.clips.push(c)
    return (id, frames, k = 'r') => {
      for (let [f, t] of frames) key(c, id, { f, [k]: t })
    }
  }
  s.clips = []
  return { s, mat, node, mesh, box, ball, rod, line, ring, shell, clip }
}
export function orbit() {
  const { s, mat, node, mesh, box, ball, rod, line, ring, shell, clip } = kit('Orbit-07')
  const white = 'Ceramic',
    enamel = 'Tangerine',
    rub = 'Graphite',
    black = 'Gasket',
    metal = 'Titanium',
    glass = 'Obsidian',
    led = 'Ion'
  mat(white, '#dcdcd7', 0.29, 0.12, { clearcoat: 0.22 })
  mat(enamel, '#436bbf', 0.29, 0.22, { clearcoat: 0.48 })
  mat(rub, '#30343c', 0.38, 0.52)
  mat(black, '#13161d', 0.5, 0.13)
  mat(metal, '#84939f', 0.24, 0.85)
  mat(glass, '#0c1b2b', 0.235, 0.42, { clearcoat: 0.25, clearcoatRoughness: 0.17 })
  mat(led, '#70fbff', 0.2, 0.1, { emissive: '#2cfcff', glow: 1.85 })
  mat('Amber', '#8cd0ff', 0.25, 0.1, { emissive: '#3875ea', glow: 1.3 })
  mat('Ink', '#29303c', 0.55, 0)
  delete s.materials.Porcelain
  const root = node('Orbit', null, [0, 0, 0], 'group', undefined, { label: 'Orbit-07' })
  const pelvis = node('Hips', root, [0, 0.98, 0]),
    chest = node('Spine', pelvis, [0, 0.13, 0]),
    head = node('Head', chest, [0, 0.77, 0])
  box('HipCasing', pelvis, [0, 0.025, 0], [0.85, 0.36, 0.58], 0.16, rub)
  box('Belt', pelvis, [0, 0.025, 0.04], [0.92, 0.205, 0.6], 0.1, white)
  box('Buckle', pelvis, [0, 0.04, 0.342], [0.23, 0.128, 0.05], 0.025, black)
  box('BuckleBar', pelvis, [0, 0.04, 0.373], [0.122, 0.04, 0.02], 0.01, enamel)
  rod('Waist', chest, [0, 0.025, 0], 0.336, 0.2, black)
  ring('Trim', chest, [0, 0.04, 0], 0.333, 0.03, metal, [90, 0, 0])
  shell(
    'Chest',
    chest,
    [0, 0, 0],
    [
      [0.055, 0.305, 0.23],
      [0.066, 0.37, 0.26],
      [0.115, 0.412, 0.31],
      [0.23, 0.452, 0.365],
      [0.46, 0.537, 0.387],
      [0.536, 0.54, 0.383],
      [0.59, 0.512, 0.35],
      [0.647, 0.423, 0.293],
      [0.67, 0.314, 0.252],
    ],
    3,
    white,
  )
  rod('Neck', chest, [0, 0.716, 0], 0.252, 0.25, rub)
  for (let i = 0; i < 3; i++)
    ring('Collar' + i, chest, [0, 0.68 + i * 0.038, 0], 0.267, 0.018, i === 1 ? enamel : black, [90, 0, 0])
  box('ChestSeal', chest, [0, 0.355, 0.347], [0.616, 0.391, 0.107], 0.053, black, [-5, 0, 0])
  box('ChestPlate', chest, [0, 0.358, 0.379], [0.574, 0.35, 0.095], 0.047, enamel, [-5, 0, 0])
  for (let i = 0; i < 3; i++)
    box(
      'Vane' + i,
      chest,
      [-0.171 + i * 0.078, 0.365, 0.431],
      [0.043, 0.157, 0.018],
      0.008,
      white,
      [-5, 0, -22],
    )
  box('StatusFrame', chest, [0.141, 0.363, 0.427], [0.159, 0.09, 0.018], 0.009, rub, [-5, 0, 0])
  for (let i = 0; i < 3; i++)
    box(
      'Charge' + i,
      chest,
      [0.098 + i * 0.043, 0.363, 0.439],
      [0.021, 0.045, 0.009],
      0.004,
      i === 2 ? metal : led,
      [-5, 0, 0],
    )
  box('PackSeal', chest, [0, 0.36, -0.353], [0.889, 0.752, 0.371], 0.119, rub)
  box('PackShell', chest, [0, 0.364, -0.491], [0.83, 0.69, 0.281], 0.113, enamel)
  for (let i = 0; i < 5; i++)
    box('PackVent' + i, chest, [0, 0.236 + i * 0.063, -0.63], [0.466, 0.03, 0.016], 0.007, black)
  const dome = node('Helmet', head, [0, 0.526, 0], 'group')
  box('Crown', dome, [0, 0.02, -0.069], [1.684, 1.225, 1.351], 0.467, white)
  box('DorsalPanel', dome, [0, 0.065, -0.225], [1.573, 1.102, 1.088], 0.393, enamel)
  box('Hood', dome, [0, 0.04, -0.269], [1.59, 1.105, 1.043], 0.385, white)
  // A sequence of superelliptical sections gives the visor a curved, continuous highlight.
  const visor = (id, m, width, height, z, depth, power) =>
    shell(
      id,
      dome,
      [0, 0, z],
      [
        [0, 0.8, 0.78],
        [0.018, 0.92, 0.9],
        [0.06, 0.98, 0.98],
        [0.112, 1, 1],
        [0.158, 0.99, 0.989],
        [0.215, 0.95, 0.937],
        [0.276, 0.85, 0.82],
        [0.316, 0.72, 0.67],
        [0.346, 0.53, 0.492],
        [0.367, 0.29, 0.27],
        [0.375, 0.06, 0.06],
      ].map(([f, w, h]) => [f * depth, w * width, h * height]),
      power,
      m,
      [90, 0, 0],
    )
  visor('Gasket', black, 0.843, 0.55, 0.133, 1.295, 3.25)
  visor('Bezel', white, 0.819, 0.529, 0.223, 1.3, 3.2)
  visor('FaceRim', rub, 0.771, 0.489, 0.291, 1.23, 3.18)
  visor('Visor', glass, 0.728, 0.451, 0.34, 1.22, 3.15)
  for (let side of [-1, 1]) {
    const k = side === 1 ? 'L' : 'R',
      x = side
    const ear = (id, dx, ra, len, m) => rod(id + k, dome, [dx * x, 0.027, -0.048], ra, len, m, [0, 0, 90])
    ear('Cup', 0.817, 0.38, 0.167, black)
    ear('Cuff', 0.867, 0.358, 0.145, metal)
    ear('Audio', 0.907, 0.336, 0.167, enamel)
    ear('Inset', 0.994, 0.24, 0.012, rub)
    ear('Cap', 1.004, 0.217, 0.028, enamel)
    ear('Hub', 1.021, 0.106, 0.017, black)
    ear('Signal', 1.031, 0.066, 0.017, led)
    for (let j = 0; j < 4; j++) {
      let a = j * 1.571 + 0.785
      rod(
        'Bolt' + j + k,
        dome,
        [0.997 * x, 0.027 + 0.279 * Math.sin(a), -0.048 + 0.279 * Math.cos(a)],
        0.019,
        0.019,
        metal,
        [0, 0, 90],
        0.019,
        8,
      )
    }
    const eye = node('Eye_' + k, dome, [x * 0.287, 0.005, 0.786], 'group', [0, x * 8, 0])
    ball('EyeSocket' + k, eye, [0, 0, 0], [0.098, 0.191, 0.026], rub)
    mesh(
      'Optic' + k,
      eye,
      [0, 0, 0.012],
      { type: 'capsule', radius: 0.068, height: 0.168 },
      led,
      [0, 0, 0],
      [1, 1, 0.51],
    )
    for (let i = 0; i < 3; i++)
      box(
        'Cheek' + i + k,
        dome,
        [x * (0.44 + 0.044 * i), -0.168, 0.754 - i * 0.011],
        [0.019, 0.043, 0.014],
        0.006,
        enamel,
        [0, x * 16, -x * 18],
      )
    for (let j = 0; j < 3; j++)
      box(
        'Intake' + j + k,
        dome,
        [x * 0.842, 0.025 + (j - 1) * 0.061, -0.445],
        [0.009, 0.024, 0.083],
        0.004,
        black,
      )
    const limb = node('Arm_' + k, chest, [x * 0.56, 0.466, 0], 'bone', [0, 0, x * 13])
    ball('Shoulder' + k, limb, [0, 0, 0], [0.163, 0.164, 0.181], rub)
    rod('Joint' + k, limb, [x * 0.147, 0, 0], 0.156, 0.18, black, [0, 0, 90])
    rod('Disk' + k, limb, [x * 0.164, 0, 0], 0.108, 0.068, metal, [0, 0, 90])
    box('Pauldron' + k, limb, [x * 0.061, -0.039, 0], [0.423, 0.446, 0.491], 0.169, enamel)
    box('Strip' + k, limb, [x * 0.272, -0.072, 0], [0.018, 0.054, 0.21], 0.009, black)
    box('Indicator' + k, limb, [x * 0.283, -0.072, 0.042], [0.01, 0.021, 0.074], 0.004, led)
    rod('Sleeve' + k, limb, [0, -0.305, 0], 0.147, 0.26, metal)
    for (let i = 0; i < 3; i++) rod('Bellows' + k + i, limb, [0, -0.286 - i * 0.048, 0], 0.161, 0.031, rub)
    const fore = node('Elbow_' + k, limb, [0, -0.439, 0], 'bone', [-17, 0, x * 3])
    ball('ElbowCap' + k, fore, [0, 0, 0], [0.178, 0.178, 0.178], black)
    rod('ElbowPin' + k, fore, [x * 0.142, 0, 0], 0.095, 0.076, metal, [0, 0, 90])
    shell(
      'Glove' + k,
      fore,
      [0, 0, 0],
      [
        [-0.386, 0.14],
        [-0.377, 0.17],
        [-0.34, 0.188],
        [-0.206, 0.215],
        [-0.125, 0.208],
        [-0.081, 0.184],
        [-0.076, 0.15],
      ],
      2.67,
      white,
    )
    rod('CuffBand' + k, fore, [0, -0.358, 0], 0.193, 0.052, enamel)
    rod('Wrist' + k, fore, [0, -0.419, 0], 0.14, 0.087, rub)
    const hand = node('Hand_' + k, fore, [0, -0.423, 0], 'bone')
    box('Palm' + k, hand, [0, -0.093, 0], [0.285, 0.23, 0.304], 0.082, rub)
    box('Gauntlet' + k, hand, [x * 0.105, -0.096, 0], [0.12, 0.174, 0.273], 0.058, white)
    for (let j = 0; j < 3; j++) {
      const finger = node('Finger' + j + k, hand, [0, -0.178, (j - 1) * 0.103])
      box('Digit' + j + k, finger, [0, -0.071, 0], [0.133, 0.156, 0.092], 0.04, black)
      box('Tip' + j + k, finger, [-x * 0.049, -0.144, 0], [0.124, 0.079, 0.085], 0.036, rub, [0, 0, -x * 36])
    }
    box('Thumb' + k, hand, [-x * 0.097, -0.101, 0.154], [0.109, 0.207, 0.131], 0.05, black, [12, 0, -x * 22])
    const hip = node('Thigh_' + k, pelvis, [x * 0.262, -0.046, 0], 'bone', [0, -x * 6, x * 8])
    rod('Actuator' + k, hip, [0, -0.135, 0], 0.147, 0.273, black)
    rod('UpperLeg' + k, hip, [0, -0.167, 0], 0.196, 0.19, white, undefined, 0.216)
    rod('LegBand' + k, hip, [0, -0.235, 0], 0.202, 0.036, enamel)
    const knee = node('Knee_' + k, hip, [0, -0.347, 0], 'bone', [8, 0, -x * 6])
    ball('Hinge' + k, knee, [0, 0, 0], [0.203, 0.185, 0.192], black)
    rod('KneePin' + k, knee, [x * 0.168, 0, 0], 0.12, 0.082, metal, [0, 0, 90])
    box('KneeShell' + k, knee, [0, -0.065, 0.106], [0.349, 0.24, 0.234], 0.091, enamel)
    rod('Shin' + k, knee, [0, -0.204, 0], 0.17, 0.239, rub)
    const foot = node('Foot_' + k, knee, [0, -0.313, 0], 'bone', [-8, x * 10, -x * 2])
    box('Sole' + k, foot, [0, -0.192, 0.087], [0.531, 0.153, 0.778], 0.074, black)
    box('Tread' + k, foot, [0, -0.105, 0.087], [0.528, 0.096, 0.773], 0.047, enamel)
    box('Boot' + k, foot, [0, -0.004, 0.07], [0.519, 0.312, 0.723], 0.14, white)
    box('Toe' + k, foot, [0, -0.016, 0.25], [0.486, 0.238, 0.442], 0.113, white)
    box('Lace' + k, foot, [0, 0.113, 0.145], [0.343, 0.049, 0.11], 0.023, rub, [8, 0, 0])
    box('Latch' + k, foot, [0, 0.14, 0.145], [0.144, 0.034, 0.079], 0.015, metal, [8, 0, 0])
  }
  rod('Socket', dome, [0.485, 0.588, -0.134], 0.103, 0.116, rub)
  rod('Antenna', dome, [0.526, 0.804, -0.134], 0.029, 0.393, metal, [0, 0, -12])
  rod('Base', dome, [0.499, 0.679, -0.134], 0.049, 0.115, black, [0, 0, -12])
  ball('Beacon', dome, [0.566, 1.003, -0.134], [0.091, 0.091, 0.091], enamel)
  ring('BeaconRing', dome, [0.566, 1.003, -0.134], 0.087, 0.008, 'Amber', [90, 0, -12])
  for (let i = 0; i < 3; i++)
    box(
      'CrownMark' + i,
      dome,
      [-0.09 + i * 0.09, 0.632, 0.089],
      [0.052, 0.004, 0.179],
      0.001,
      enamel,
      [0, -18, 0],
    )
  function blink(a, t) {
    for (let k of ['L', 'R'])
      a(
        'Eye_' + k,
        [
          [0, [1, 1, 1]],
          [t - 2, [1, 1, 1]],
          [t, [1, 0.06, 1]],
          [t + 2, [1, 1, 1]],
        ],
        's',
      )
  }
  const idle = clip('Idle')
  const cyc = (fn) => [0, 24, 48, 72, 96].map((f, i) => [f, fn([0, 1, 0, -1, 0][i])])
  idle(
    'Spine',
    cyc((v) => [0, 0.13 + 0.023 * v, 0]),
    'p',
  )
  idle('Head', [
    [0, [1, 5, -4]],
    [24, [-4, -6, 1]],
    [48, [0, -9, 3]],
    [72, [3, 8, -1]],
    [96, [1, 5, -4]],
  ])
  for (let x of [1, -1])
    idle(
      'Arm_' + (x > 0 ? 'L' : 'R'),
      cyc((v) => [x * (v * 5 + 3), 0, x * (15 + 2 * v)]),
    )
  blink(idle, 41)
  const wave = clip('Wave', 72)
  wave('Arm_L', [
    [0, [0, 0, 13]],
    [15, [-8, 0, 90]],
    [54, [-8, 0, 90]],
    [72, [0, 0, 13]],
  ])
  wave('Elbow_L', [
    [0, [-17, 0, 3]],
    [15, [0, -30, 66]],
    [24, [0, -30, 103]],
    [34, [0, -30, 55]],
    [44, [0, -30, 103]],
    [54, [0, -30, 60]],
    [72, [-17, 0, 3]],
  ])
  wave('Head', [
    [0, [0, 0, 0]],
    [16, [0, 12, -12]],
    [50, [0, 17, -7]],
    [72, [0, 0, 0]],
  ])
  blink(wave, 33)
  const walk = clip('Walk', 24)
  for (let x of [1, -1]) {
    let k = x > 0 ? 'L' : 'R',
      swing = (a, b) => [0, 6, 12, 18, 24].map((f, i) => [f, [a * x * [1, 0, -1, 0, 1][i], 0, x * b]])
    walk('Thigh_' + k, swing(26, 7))
    walk('Arm_' + k, swing(-29, 16))
    walk(
      'Knee_' + k,
      [0, 6, 12, 18, 24].map((f, i) => [f, [i === (x === 1 ? 1 : 3) ? 46 : 8, 0, -x * 6]]),
    )
  }
  walk(
    'Hips',
    [0, 6, 12, 18, 24].map((f, i) => [f, [0, i % 2 ? 0.969 : 0.923, 0]]),
    'p',
  )
  const spin = clip('Turntable', 120, 30)
  spin('Orbit', [
    [0, [0, 0, 0]],
    [120, [0, 360, 0]],
  ])
  s.clips.at(-1).ease = 'linear'
  return s
}
export function kelp() {
  const { s, mat, node, mesh, ball, shell, clip } = kit('Ribbon bloom')
  mat('Jade', '#1cb5a5', 0.28, 0.32, { clearcoat: 0.38 })
  mat('Brass', '#eba15b', 0.25, 0.8)
  mat('Petal', '#fc7762', 0.32, 0.08, { sheen: 0.6 })
  mat('Pollen', '#ffd279', 0.33, 0.25)
  node('Bloom', null, [0, 0, 0], 'group')
  shell(
    'Vessel',
    'Bloom',
    [0, 0, 0],
    [
      [0, 0.42],
      [0.05, 0.5],
      [0.25, 0.58],
      [0.49, 0.56],
      [0.58, 0.48],
      [0.56, 0.41],
    ],
    2.5,
    'Brass',
  )
  ball('Soil', 'Bloom', [0, 0.53, 0], [0.47, 0.09, 0.47], 'Jade')
  const bones = []
  for (let i = 0; i < 7; i++)
    bones.push(node('Stem' + i, i ? 'Stem' + (i - 1) : 'Bloom', [0, i ? 0.31 : 0.54, 0]))
  shell(
    'LivingStem',
    'Bloom',
    [0, 0.54, 0],
    Array.from({ length: 57 }, (_, i) => [(1.86 * i) / 56, 0.092 - 0.00095 * i]),
    2,
    'Jade',
  )
  s.nodes.at(-1).skin = { bones, falloff: 1.25 }
  for (let i = 0; i < 8; i++) {
    let b = node('Petal' + i, 'Stem6', [0, 0, 0], 'bone', [0, i * 45, 0])
    ball('Blade' + i, b, [0, 0.105, 0.354], [0.198, 0.093, 0.408], 'Petal', [-18, 0, 0])
  }
  ball('Center', 'Stem6', [0, 0.151, 0], [0.29, 0.201, 0.29], 'Pollen')
  for (let i = 1; i < 5; i++)
    ball('Leaf' + i, 'Stem' + i, [(i % 2 ? 1 : -1) * 0.32, 0.142, 0], [0.438, 0.076, 0.169], 'Jade', [
      0,
      i * 2,
      (i % 2 ? 1 : -1) * 25,
    ])
  const sway = clip('Sway', 96)
  for (let i = 0; i < 7; i++)
    sway(
      'Stem' + i,
      [0, 24, 48, 72, 96].map((f) => [
        f,
        [Math.cos((f * Math.PI) / 48 + i * 0.4) * 3, 0, Math.sin((f * Math.PI) / 48 + i * 0.53) * 9],
      ]),
    )
  for (let i = 0; i < 8; i++)
    sway('Petal' + i, [
      [0, [-4, i * 45, 0]],
      [48, [-47, i * 45, 0]],
      [96, [-4, i * 45, 0]],
    ])
  return s
}
export function vessel() {
  const { s, mat, node, shell, clip, ring } = kit('Helix')
  mat('Lagoon', '#12616b', 0.21, 0.34, { clearcoat: 0.65 })
  mat('Gold', '#edb85e', 0.18, 0.91)
  node('Object', null, [0, 0, 0], 'group')
  const p = [
    [0, 0.006],
    [0, 0.62],
    [0.072, 0.73],
    [0.2, 0.804],
    [0.36, 0.84],
    [0.57, 0.865],
    [0.83, 0.8],
    [1.08, 0.7],
    [1.4, 0.496],
    [1.7, 0.32],
    [1.88, 0.268],
    [2.04, 0.274],
    [2.2, 0.31],
    [2.34, 0.4],
    [2.34, 0.344],
    [2.2, 0.26],
    [2.04, 0.224],
    [1.88, 0.218],
    [1.7, 0.27],
    [1.4, 0.446],
    [1.08, 0.65],
    [0.83, 0.75],
    [0.57, 0.815],
    [0.36, 0.79],
    [0.2, 0.754],
    [0.08, 0.59],
    [0.08, 0.006],
  ]
  shell('Vase', 'Object', [0, 0, 0], p, 3.7, 'Lagoon')
  Object.assign(s.nodes.at(-1).geo, { twist: 129, subdivide: 2 })
  for (let j = 0; j < 2; j++) {
    let q = shell(
      'Band' + j,
      'Object',
      [0, 0, 0],
      j
        ? [
            [2.29, 0.383],
            [2.35, 0.411],
            [2.35, 0.34],
            [2.29, 0.312],
          ]
        : [
            [0, 0.681],
            [0.076, 0.744],
            [0.087, 0.735],
            [0, 0.67],
          ],
      3.7,
      'Gold',
      [0, j ? 63 : -62, 0],
    )
    s.nodes.at(-1).geo.twist = j ? 3.3 : 4.8
  }
  let spin = clip('Showcase', 144)
  spin('Object', [
    [0, [0, 0, 0]],
    [144, [0, 360, 0]],
  ])
  s.clips[0].ease = 'linear'
  return s
}
export function session() {
  const s = blank()
  s.name = 'New session'
  s.production = production(s, { tracks: [track('track1', 'Track 1')] })
  return s
}
export const examples = {
  vesper: () => structuredClone(vesper),
  trio:()=>structuredClone(trio),
  afterimage: () => structuredClone(afterimage),
  undertow: () => structuredClone(undertow),
  breakwater: () => structuredClone(breakwater),
  vanta,
  echoes,
  aurelia,
  stillwater,
  orbit,
  kelp,
  vessel,
  blank,
  session,
  dandelion: () => dandelion(),
}
// A product model built entirely with the same document primitives available to agents.
export function meridian() {
  const { s, mat, node, mesh, box, rod, ring, clip, shell } = kit('Meridian 36')
  delete s.materials.Porcelain
  mat('Steel', '#d3d6d8', 0.22, 0.985)
  mat('Brushed', '#aebcc9', 0.32, 0.94, { finish: 'Brushed', amount: 0.26 })
  mat('Ceramic', '#141e21', 0.23, 0.4)
  mat('Dial', '#236758', 0.41, 0.51, { finish: 'Sunburst', amount: 0.81 })
  mat('Champagne', '#f8cc88', 0.24, 0.91)
  mat('Enamel', '#fff1d1', 0.39, 0.19, { emissive: '#fff3d8', glow: 0.17 })
  mat('Signal', '#ff4f18', 0.29, 0.28)
  mat('Leather', '#7e432b', 0.57, 0.06, { sheen: 0.22, finish: 'Leather', repeat: [2, 1] })
  mat('Thread', '#d2ad85', 0.76, 0.03)
  const root = node('Meridian', null, [0, 0, 0], 'group', [0, 0, -14])
  const body = node('Case', root, [0, 0, 0], 'group')
  const z = [90, 0, 0]
  rod('Caseback', body, [0, 0, -0.17], 0.96, 0.19, 'Steel', z, 0.9, 128)
  rod('Housing', body, [0, 0, -0.02], 1.015, 0.24, 'Brushed', z, 1.021, 128)
  rod('Lip', body, [0, 0, 0.113], 1.029, 0.066, 'Steel', z, 0.988, 128)
  rod('Bezel', body, [0, 0, 0.151], 0.985, 0.068, 'Ceramic', z, 0.959, 128)
  ring('Polish', body, [0, 0, 0.09], 1.016, 0.016, 'Steel')
  ring('Chamfer', body, [0, 0, 0.182], 0.954, 0.009, 'Steel')
  ring('Gilt', body, [0, 0, 0.187], 0.821, 0.008, 'Champagne')
  rod('Face', body, [0, 0, 0.175], 0.81, 0.025, 'Dial', z, 0.81, 128)
  const face = node('Chapter', root, [0, 0, 0.191], 'group')
  const print = (name, parent, text, x, y, z, size, m = 'Enamel', r = 0) =>
    mesh(name, parent, [x, y, z], { type: 'text', text, fontSize: size, depth: 0.003, curves: 4 }, m, [
      0,
      0,
      r,
    ])
  function radial(name, parent, k, radius, w, length, z, h, m) {
    let a = (k * Math.PI) / 30
    return mesh(
      name,
      parent,
      [Math.sin(a) * radius, Math.cos(a) * radius, z],
      { type: 'box', size: [w, length, h] },
      m,
      [0, 0, -k * 6],
    )
  }
  for (let j = 0; j < 60; j++) {
    if (j % 5 !== 0) radial('Minute' + j, face, j, 0.765, 0.008, 0.037, 0.002, 0.003, 'Enamel')
    else {
      if (j !== 15) {
        radial('Index' + j, face, j, 0.68, j ? 0.055 : 0.095, 0.177, 0.014, 0.024, 'Champagne')
        radial('Lume' + j, face, j, 0.68, j ? 0.037 : 0.072, 0.147, 0.029, 0.008, 'Enamel')
      }
      print(
        'Num' + j,
        face,
        j === 0 ? '60' : String(j).padStart(2, '0'),
        Math.sin((j * Math.PI) / 30) * 0.89,
        Math.cos((j * Math.PI) / 30) * 0.89,
        0,
        0.048,
        'Enamel',
        -j * 6,
      )
    }
    if (j % 5 !== 0) radial('Tick' + j, face, j, 0.889, 0.009, 0.035, 0.002, 0.004, 'Steel')
    radial('Flute' + j, body, j, 0.994, 0.029, 0.026, 0.142, 0.05, 'Brushed')
  }
  ring('FineLine', face, [0, 0, 0.003], 0.555, 0.0025, 'Champagne')
  print('Logo', face, 'O P E N W E L D', 0, 0.33, 0.011, 0.062, 'Champagne')
  print('Wordmark', face, 'M E R I D I A N', 0, 0.235, 0.012, 0.031)
  print('Depth', face, '100 M', 0, -0.371, 0.011, 0.031, 'Signal')
  print('Movement', face, 'AUTOMATIC', 0, -0.299, 0.011, 0.035)
  box('Calendar', face, [0.66, 0, 0.016], [0.176, 0.137, 0.02], 0.009, 'Champagne')
  box('Paper', face, [0.66, 0, 0.029], [0.154, 0.117, 0.009], 0.004, 'Enamel')
  print('Day', face, '14', 0.661, 0, 0.036, 0.073, 'Ceramic')
  for (let i of [-1, 1])
    for (let j of [-1, 1]) {
      box(
        'Lug' + (i + 1) + (j + 1),
        body,
        [i * 0.542, j * 0.895, -0.04],
        [0.165, 0.535, 0.244],
        0.052,
        'Brushed',
        [0, 0, i * j * 11],
      )
      box(
        'PolishedLug' + (i + 1) + (j + 1),
        body,
        [i * 0.536, j * 0.904, 0.062],
        [0.148, 0.484, 0.058],
        0.028,
        'Steel',
        [0, 0, i * j * 11],
      )
    }
  for (let j of [-1, 1]) {
    let k = j === 1 ? 'Top' : 'Base',
      band = node('Band' + k, root, [0, 0, 0], 'group', [0, 0, j > 0 ? 0 : 180])
    // Rounded rectangular strap bends behind the lugs.
    let rings = []
    for (let i = 0; i <= 30; i++) {
      let t = i / 30
      rings.push([
        1.022 + 0.98 * Math.sin(t * 1.56),
        0.44 - 0.05 * t,
        0.084,
        0,
        -0.09 - 0.91 * (1 - Math.cos(t * 1.56)),
      ])
    }
    shell('Strap' + k, band, [0, 0, 0], rings, 6, 'Leather')
    box('Return' + k, band, [0, 1.36, -1.014], [0.77, 1.37, 0.152], 0.073, 'Leather', [9, 0, 0])
    box('BandLink' + k, band, [0, 0.432, -1.172], [0.741, 0.634, 0.145], 0.063, 'Leather', [8, 0, 0])
    box('End' + k, band, [0, 0.114, -1.204], [0.818, 0.139, 0.21], 0.031, 'Steel')
    rod('Bar' + k, band, [0, 1.077, -0.058], 0.054, 1.214, 'Steel', [0, 0, 90])
    for (let i = 0; i < 16; i++)
      for (let x of [-1, 1]) {
        const t = (i + 0.7) / 16,
          a = t * 1.56
        mesh(
          'Stitch' + k + i + '_' + (x + 1),
          band,
          [x * (0.368 - 0.05 * t), 1.022 + 0.98 * Math.sin(a), -0.008 - 0.91 * (1 - Math.cos(a))],
          { type: 'capsule', radius: 0.008, height: 0.053, segments: 8 },
          'Thread',
          [(-a * 180) / Math.PI, 0, 0],
        )
      }
  }
  rod('Stem', body, [1.028, 0, 0], 0.098, 0.17, 'Champagne', [0, 0, 90])
  rod('Crown', body, [1.139, 0, 0], 0.157, 0.145, 'Steel', [0, 0, 90])
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12
    mesh(
      'Knurl' + k,
      body,
      [1.139, Math.cos(a) * 0.16, Math.sin(a) * 0.16],
      { type: 'cylinder', radius: 0.017, height: 0.122, segments: 12 },
      'Brushed',
      [0, 0, 90],
    )
  }
  box('Clasp', body, [0, 0, -1.235], [0.832, 0.382, 0.175], 0.048, 'Brushed')
  print('Signature', body, 'O P E N W E L D', 0, 0, -1.327, 0.072, 'Champagne')
  s.nodes.at(-1).r = [0, 180, 0]
  const hand = (id, angle, len, width, h) => {
    const p = node(id, root, [0, 0, h], 'bone', [0, 0, angle])
    mesh(
      id + 'Needle',
      p,
      [0, 0, 0],
      {
        type: 'extrude',
        points: [
          [-width * 0.42, -0.096],
          [width * 0.42, -0.096],
          [width * 0.53, len * 0.79],
          [0, len],
          [-width * 0.53, len * 0.79],
        ],
        height: 0.014,
        bevel: 0.004,
      },
      'Champagne',
    )
    box(id + 'Insert', p, [0, len * 0.492, 0.014], [width * 0.61, len * 0.618, 0.006], 0.002, 'Enamel')
  }
  hand('Hour', 55, 0.478, 0.084, 0.244)
  hand('Minute', -59, 0.712, 0.053, 0.279)
  const second = node('Seconds', root, [0, 0, 0.307], 'bone', [0, 0, 145])
  box('Pointer', second, [0, 0.26, 0], [0.012, 0.998, 0.012], 0.004, 'Signal')
  ring('Balancer', second, [0, -0.201, 0], 0.04, 0.012, 'Signal')
  rod('Pivot', root, [0, 0, 0.317], 0.06, 0.041, 'Champagne', z)
  rod('Pin', root, [0, 0, 0.342], 0.024, 0.018, 'Ceramic', z)
  const a = clip('Sweep', 360, 30)
  s.clips[0].ease = 'linear'
  a('Seconds', [
    [0, [0, 0, 145]],
    [360, [0, 0, 73]],
  ])
  a('Minute', [
    [0, [0, 0, -59]],
    [360, [0, 0, -60.2]],
  ])
  a('Hour', [
    [0, [0, 0, 55]],
    [360, [0, 0, 54.9]],
  ])
  const spin = clip('Reveal', 144)
  spin('Meridian', [
    [0, [0, -55, -17]],
    [74, [0, 5, -14]],
    [144, [0, 45, -7]],
  ])
  return dressWatch({ s, node, mesh, box, rod, mat, ring })
}
examples.meridian = meridian

examples.anglerfish = () => runQuality(blank(), { subject: 'An anglerfish', action: 'build' }).doc
import { emblem } from './emblem.js'
examples.prism = emblem
