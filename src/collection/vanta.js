import { brass } from './music.js'
import { stage, series, sin, cos, pi } from './stage.js'

// Only rigid subassemblies separate in the interactive cutaway. In both films
// the grip, distance scale, diaphragm and coatings remain on the optical axis.
export const vantaSections = {
  Prime: 0.52,
  Focus_ring: 0.34,
  Aperture_ring: 0.73,
  Optical_cell: 1.13,
  Filter_mount: 1.57,
}
export const vantaGrade = {
  zenith: '#211d1b',
  horizon: '#514e48',
  nadir: '#16171a',
  cinema: true,
  tabletop: true,
  ambient: 0.78,
  key: 1.64,
  edge: 1.28,
  keyTint: '#fff0dd',
  rimTint: '#cfe3ff',
  azimuth: -36,
  bloom: 0.28,
  grain: 0.019,
  contact: 1.28,
  vignette: 0.62,
  contrast: 1.04,
  saturation: 0.96,
}
const Z = [90, 0, 0],
  up = [0, 0, 0],
  top = [-90, 0, 0],
  deg = pi / 180
export function vanta() {
  const { doc, p, mat, mesh, group, key, copies, shot } = stage('Vanta 35', 12, 120)
  p.grade = { ...vantaGrade }
  const silver = mat('Satin_chrome', '#bebbb1', 0.83, 0.34, {
      finish: 'Brushed',
      amount: 0.13,
      normalGain: 0.32,
      repeat: [1.15, 2.9],
    }),
    nickel = mat('Nickel', '#c4c2bc', 0.96, 0.21),
    edge = mat('Burnished', '#d2cfc4', 0.96, 0.13),
    pewter = mat('Steel', '#6b6c69', 0.92, 0.3),
    black = mat('Hard_anodized', '#252526', 0.71, 0.34, {
      finish: 'Brushed',
      amount: 0.11,
      normalGain: 0.16,
      repeat: [5, 2],
    }),
    lacquer = mat('Black_enamel', '#181819', 0.44, 0.27, { clearcoat: 0.37, clearcoatRoughness: 0.21 }),
    rim = mat('Gunmetal', '#424241', 0.91, 0.23),
    rubber = mat('Rubber', '#151418', 0.03, 0.67),
    seam = mat('Flock', '#060509', 0.03, 0.93, { specularIntensity: 0.13 }),
    hide = mat('Vulcanite', '#282727', 0.02, 0.59, {
      finish: 'Pebble grain',
      amount: 0.46,
      normalGain: 1.16,
      repeat: [0.96, 0.96],
    }),
    white = mat('Paint', '#f3e9d5', 0.04, 0.49),
    ink = mat('Ink', '#151414', 0.1, 0.6),
    brassInlay = mat('Champagne', '#c79f60', 0.91, 0.25),
    amber = mat('Ochre', '#e1a647', 0.06, 0.53),
    red = mat('Vermilion', '#be2717', 0.12, 0.32, { clearcoat: 0.36 }),
    prism = mat('Prism', '#202734', 0.66, 0.13, { clearcoat: 0.8, iridescence: 0.58 }),
    iris = mat('Diaphragm', '#403f42', 0.59, 0.39),
    blue = mat('MgF2', '#363954', 0.57, 0.06, { opacity: 0.132, iridescence: 0.85, clearcoat: 0.66 }),
    green = mat('Crown', '#144b3e', 0.64, 0.075, { opacity: 0.147, iridescence: 0.57 }),
    violet = mat('Flint', '#491c37', 0.55, 0.08, { opacity: 0.15, iridescence: 0.72 })
  const root = group('Rangefinder')
  function box(id, m, pos, size, r = 0.009, parent = root, rotation) {
    return mesh(id, m, { type: 'round', size, radius: r, detail: 3 }, pos, parent, rotation)
  }
  const disk = (id, m, pos, r, h, parent = root, rot = Z) =>
    mesh(id, m, { type: 'cylinder', radius: r, height: h, segments: r > 0.4 ? 128 : 56 }, pos, parent, rot)
  const text = (id, m, pos, t, h, parent = root, rot) =>
    mesh(id, m, { type: 'text', text: t, fontSize: h, depth: 0.0018, curves: 4 }, pos, parent, rot)
  const bead = (id, m, pos, r, t, parent = root, rot) =>
    mesh(
      id,
      m,
      { type: 'torus', radius: r, tube: t, sides: 8, segments: r > 0.4 ? 160 : 64 },
      pos,
      parent,
      rot,
    )
  function mill(id, m, parent, pos, points, height, bevel = 0.005, rot = top) {
    mesh(id, m, { type: 'extrude', points, height, bevel, detail: 4 }, pos, parent, rot)
  }
  function screw(id, x, y, z, r, angle, parent = root, rot = up) {
    const seat = group(id, [x, y, z], parent, rot)
    disk(id + 'Seat', seam, [0, 0, 0], r, 0.003, seat)
    disk(id + 'Cap', nickel, [0, 0, 0.0018], r * 0.88, 0.003, seat)
    box(id + 'Slot', ink, [0, 0, 0.0037], [1.55 * r, 0.23 * r, 0.002], 0.0007, seat, [0, 0, angle])
  }
  // Plan view of the pressed shell. A rounded shoulder at each end carries
  // through the leatherette, raised trim, base plate and the top cover.
  function shell(id, m, y, h, w, d, r, b) {
    // Continuous tangent normals over the shoulders, but a short machining
    // radius at the horizontal edges. U is the actual distance around the case.
    const stations = [],
      vertices = [],
      normals = [],
      uv = [],
      indices = []
    for (let q = 0; q < 4; q++)
      for (let k = 0; k <= 32; k++) {
        const a = ((q + k / 32) * pi) / 2
        stations.push([
          (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r),
          (q < 2 ? 1 : -1) * (d / 2 - r),
          cos(a),
          sin(a),
        ])
      }
    stations.push(stations[0])
    const side = stations.length
    const profile = []
    for (const sign of [-1, 1])
      for (let k = 0; k <= 4; k++) {
        const a = ((sign < 0 ? k - 4 : k) * pi) / 8
        profile.push([(sign * h) / 2 + b * sin(a), cos(a), sin(a)])
      }
    for (const [j, [v, n, nY]] of profile.entries()) {
      let u = 0
      for (const [k, [x, z, dx, dz]] of stations.entries()) {
        const R = r + b * n,
          i = vertices.length
        const point = [x + dx * R, v, z + dz * R]
        if (k) u += Math.hypot(point[0] - vertices[i - 1][0], point[2] - vertices[i - 1][2])
        vertices.push(point)
        normals.push([dx * n, nY, dz * n])
        uv.push([u, v])
        if (j && k) indices.push(i - side - 1, i - 1, i, i - side - 1, i, i - side)
      }
    }
    for (const end of [0, 1]) {
      const start = end * (profile.length - 1) * side
      for (let i = start; i < start + side; i++) uv[i] = [vertices[i][0], vertices[i][2]]
      for (let i = start + 2; i < start + side - 1; i++)
        indices.push(start, ...(end ? [i, i - 1] : [i - 1, i]))
    }
    mesh(id, m, { type: 'mesh', vertices, normals, uv, indices }, [0, y, 0], root)
  }
  shell('Chassis', black, -0.04, 2.27, 4.39, 1.126, 0.474, 0.014)
  shell('Wrap', hide, -0.226, 1.664, 4.448, 1.18, 0.491, 0.012)
  shell('Lower_seal', seam, -1.073, 0.046, 4.46, 1.179, 0.49, 0.004)
  shell('Base_plate', silver, -1.16, 0.154, 4.44, 1.175, 0.48, 0.019)
  shell('Lower_chamfer', edge, -1.234, 0.014, 4.455, 1.188, 0.484, 0.006)
  shell('Top_seal', seam, 0.621, 0.034, 4.46, 1.189, 0.49, 0.004)
  shell('Rangefinder_deck', silver, 0.942, 0.596, 4.438, 1.171, 0.476, 0.024)
  shell('Deck_lip', nickel, 0.635, 0.028, 4.48, 1.208, 0.494, 0.005)
  shell('Top_chamfer', edge, 1.24, 0.012, 4.474, 1.206, 0.493, 0.003)
  for (const s of [-1, 1]) {
    const tag = s < 0 ? 'West' : 'East'
    const lug = group(tag + '_lug', [s * 2.227, 0.326, -0.012], root, [0, 90 * s, 0])
    disk(tag + 'Socket', black, [0, 0, 0], 0.116, 0.086, lug)
    disk(tag + 'Post', nickel, [0, 0, 0.072], 0.069, 0.124, lug)
    disk(tag + 'Cap', edge, [0, 0, 0.141], 0.096, 0.05, lug)
    bead(tag + 'SplitRing', nickel, [0, -0.103, 0.077], 0.168, 0.022, lug, [0, 90, 0])
    bead(tag + 'Return', pewter, [0.027, -0.103, 0.077], 0.165, 0.017, lug, [0, 90, 0])
  }
  for (const [i, x, w, h] of [
    [0, 1.415, 0.652, 0.405],
    [1, 0.832, 0.371, 0.38],
    [2, -0.552, 0.278, 0.264],
  ]) {
    const win = group('Finder' + i, [x, 0.977, 0.609], root)
    box('Frame' + i, pewter, [0, 0, 0.005], [w + 0.05, h + 0.05, 0.025], 0.012, win)
    box('Gasket' + i, ink, [0, 0, 0.021], [w + 0.025, h + 0.025, 0.022], 0.009, win)
    box('Liner' + i, edge, [0, 0, 0.033], [w, h, 0.011], 0.005, win)
    box('Mask' + i, seam, [0, 0, 0.041], [w - 0.02, h - 0.02, 0.019], 0.007, win)
    box('Optic' + i, i === 1 ? nickel : prism, [0, 0, 0.052], [w - 0.078, h - 0.074, 0.018], 0.008, win)
    if (i === 1)
      copies(
        'Diffuser',
        white,
        { type: 'box', size: [0.006, 0.296, 0.009] },
        series(26, (j) => ({ p: [(j - 12.5) * 0.011, 0, 0.064] })),
        [0, 0, 0],
        win,
      )
    else {
      disk('Pupil' + i, seam, [0.012, 0, 0.062], h * 0.314, 0.004, win)
      bead('Prism_rim' + i, rim, [0.012, 0, 0.065], h * 0.326, 0.005, win)
      box('Reflection' + i, blue, [0, 0, 0.067], [w - 0.086, h - 0.083, 0.01], 0.004, win, [-1, 0, 0])
    }
  }
  text('Maker', ink, [-1.325, 0.989, 0.611], 'V A N T A', 0.124)
  text('Nameplate', ink, [-1.325, 0.805, 0.611], 'P R E C I S I O N   /   3 5', 0.034)
  for (const [i, x] of [
    [0, -1.735],
    [1, 1.731],
  ])
    screw('Deck_screw' + i, x, 0.708, 0.61, 0.03, 24 + 61 * i)
  disk('Cloisonne', edge, [0.373, 1.047, 0.62], 0.122, 0.022)
  disk('Enamel', red, [0.373, 1.047, 0.635], 0.111, 0.014)
  text('Monogram', white, [0.373, 1.047, 0.643], 'V', 0.094)

  // Each dial has its own job. Scales, edges and screw slots rotate as a unit.
  function flutes(id, m, parent, r, h, y, count, wide = 0.012) {
    copies(
      id,
      m,
      { type: 'box', size: [wide, h, 0.012] },
      series(count, (_, v, a) => ({ p: [r * sin(a), y, r * cos(a)], r: [0, v * 360, 0] })),
      [0, 0, 0],
      parent,
    )
  }
  const axis = (id, m, par, y, r, h) => disk(id, m, [0, y, 0], r, h, par, up)
  const wind = group('Film_advance', [-1.756, 1.264, -0.062], root, [0, -115, 0])
  axis('Clutch', rim, wind, 0.038, 0.32, 0.084)
  mill(
    'Lever',
    nickel,
    wind,
    [0, 0.105, 0],
    [
      [0.08, 0.19],
      [0.018, 0.304],
      [-0.65, 0.34],
      [-0.77, 0.203],
      [-0.24, 0.105],
    ],
    0.063,
    0.013,
  )
  mill(
    'Thumb_pad',
    lacquer,
    wind,
    [0, 0.103, 0],
    [
      [-0.57, 0.35],
      [-0.89, 0.396],
      [-0.93, 0.263],
      [-0.64, 0.198],
    ],
    0.088,
    0.021,
  )
  axis('Counter', nickel, wind, 0.165, 0.296, 0.104)
  flutes('Counter_grip', pewter, wind, 0.296, 0.081, 0.164, 76)
  axis('Counter_face', ink, wind, 0.221, 0.257, 0.013)
  bead('Counter_lip', edge, [0, 0.227, 0], 0.269, 0.011, wind, top)
  for (let j = 0; j < 10; j++) {
    const a = j * 36
    text(
      'Count' + j,
      j === 9 ? red : white,
      [0.196 * sin(a * deg), 0.229, 0.196 * cos(a * deg)],
      String(j * 4),
      0.042,
      wind,
      [-90, 0, a],
    )
  }
  screw('Axle', 0, 0.23, 0, 0.095, 18, wind, top)
  const speed = group('Dial1', [-0.834, 1.266, -0.151], root)
  axis('Speed_base', black, speed, 0.034, 0.341, 0.079)
  axis('Speed_sleeve', pewter, speed, 0.132, 0.327, 0.161)
  flutes('Speed_milling', nickel, speed, 0.33, 0.14, 0.133, 100)
  axis('Speed_edge', edge, speed, 0.216, 0.335, 0.017)
  axis('Speed_face', lacquer, speed, 0.226, 0.309, 0.011)
  axis('Speed_axle', nickel, speed, 0.234, 0.11, 0.015)
  screw('Speed_screw', 0, 0.244, 0, 0.065, 38, speed, top)
  for (const [j, t] of ['B', '1', '2', '4', '8', '15', '30', '60', '125', '250', '500', '1000'].entries()) {
    const a = (j * pi) / 6
    text(
      'Speed' + j,
      j === 7 ? amber : white,
      [0.232 * sin(a), 0.233, 0.232 * cos(a)],
      t,
      t.length === 4 ? 0.031 : 0.038,
      speed,
      [-90, 0, 30 * j],
    )
    box(
      'Speed_tick' + j,
      white,
      [0.291 * sin(a), 0.233, 0.291 * cos(a)],
      [0.006, 0.002, 0.021],
      0.0007,
      speed,
      [0, j * 30, 0],
    )
  }
  box('Speed_mark', red, [-0.834, 1.267, 0.238], [0.021, 0.007, 0.082], 0.002)
  const spindle = group('Rewind', [1.704, 1.265, -0.008], root)
  axis('Rewind_seal', rim, spindle, 0.019, 0.369, 0.046)
  axis('Rewind_core', silver, spindle, 0.123, 0.355, 0.172)
  flutes('Rewind_grip', pewter, spindle, 0.355, 0.132, 0.12, 96)
  bead('Rewind_lip', edge, [0, 0.21, 0], 0.339, 0.012, spindle, top)
  axis('Rewind_face', nickel, spindle, 0.211, 0.311, 0.019)
  box('Fold', ink, [0, 0.222, 0], [0.584, 0.006, 0.166], 0.002, spindle)
  box('Crank', silver, [-0.017, 0.239, 0], [0.521, 0.038, 0.143], 0.012, spindle)
  disk('Crank_knob', black, [0.208, 0.272, 0], 0.069, 0.055, spindle, up)
  disk('Crank_top', nickel, [0.208, 0.301, 0], 0.045, 0.006, spindle, up)
  text('Rewind_label', ink, [0, 0.222, 0.193], 'R E W', 0.045, spindle, top)
  screw('Crank_pin', -0.197, 0.258, 0, 0.034, -9, spindle, top)
  for (const s of [-1, 1]) {
    const tag = s < 0 ? 'Left' : 'Right'
    box(tag + 'Rail', pewter, [s * 0.282, 1.306, -0.186], [0.099, 0.086, 0.624])
    box(tag + 'Lip', edge, [s * 0.241, 1.366, -0.186], [0.176, 0.042, 0.628])
    screw(tag + 'Rail_bolt', s * 0.278, 1.388, -0.391, 0.031, 14 * s, root, top)
  }
  box('Flash_bed', lacquer, [0, 1.28, -0.186], [0.473, 0.037, 0.626])
  disk('Contact', brassInlay, [0, 1.303, -0.161], 0.076, 0.016, root, up)
  for (let j = -1; j <= 1; j++)
    disk('Sync' + (j + 1), brassInlay, [j * 0.093, 1.303, 0.017], 0.026, 0.013, root, up)
  text('Number', ink, [0.874, 1.265, -0.258], 'N  352814', 0.055, root, top)
  const collar = group('Shutter_collar', [-1.307, 1.264, 0.281], root)
  axis('TriggerMount', lacquer, collar, 0.037, 0.165, 0.079)
  axis('TriggerTrim', edge, collar, 0.076, 0.153, 0.013)
  const trigger = group('Trigger', [0, 0.13, 0], collar)
  axis('Release_button', nickel, trigger, 0, 0.119, 0.132)
  axis('Concave', pewter, trigger, 0.064, 0.095, 0.006)
  bead('Button_rim', edge, [0, 0.067, 0], 0.106, 0.009, trigger, top)
  axis('Cable_socket', seam, trigger, 0.067, 0.032, 0.004)
  bead('Thread', nickel, [0, 0.069, 0], 0.035, 0.004, trigger, top)

  // The back of the film door, eyepiece, hinge and ISO reminder.
  box('Back_gasket', seam, [0, -0.223, -0.61], [3.608, 1.626, 0.041], 0.02)
  // The door has unit-square UVs, unlike the distance-mapped body shell.
  const wrap = doc.materials[hide]
  const backing = mat('Door_grain', wrap.color, wrap.metalness, wrap.roughness, {
    ...wrap,
    repeat: [3.56 * wrap.repeat[0], 1.575 * wrap.repeat[1]],
  })
  box('Film_door', backing, [0, -0.223, -0.638], [3.56, 1.575, 0.05], 0.024)
  for (let i = 0; i < 5; i++)
    disk('Hinge' + i, black, [-1.785, -0.819 + i * 0.295, -0.624], 0.043, 0.289, root, up)
  box('Eyecup_base', black, [1.425, 0.934, -0.655], [0.721, 0.49, 0.159], 0.078)
  box('Eyecup', rubber, [1.425, 0.934, -0.748], [0.661, 0.431, 0.078], 0.038)
  box('Ocular', prism, [1.425, 0.934, -0.789], [0.522, 0.294, 0.019], 0.009)
  text('Origin', ink, [-0.041, 0.92, -0.611], 'V A N T A    /    3 5    m m', 0.053, root, [0, 180, 0])
  const memo = group('Film_speed', [0, -0.212, -0.657], root, [0, 180, 0])
  disk('Memo_back', black, [0, 0, 0.025], 0.481, 0.072, memo)
  bead('Memo_trim', nickel, [0, 0, 0.065], 0.458, 0.008, memo)
  // The axes of the scale are local X and Y. Only the constant Z
  // clearance above the 0.061 face should change with machining depth.
  for (let j = 0; j < 9; j++) {
    const a = ((j - 4) * pi) / 5
    const angle = -a / deg
    const polar = (radius, height) => [radius * sin(a), radius * cos(a), height]
    box('Stop_mark' + j, j === 4 ? red : white, polar(0.307, 0.062), [0.007, 0.029, 0.002], 0.0007, memo, [
      0,
      0,
      angle,
    ])
    text(
      'ISO' + j,
      j === 4 ? red : white,
      polar(0.377, 0.0625),
      String([25, 50, 100, 200, 400, 800, 1600, 3200, 6400][j]),
      0.041,
      memo,
      [0, 0, angle + (cos(a) < 0 ? 180 : 0)],
    )
  }
  disk('Reminder', rim, [0, 0, 0.071], 0.281, 0.03, memo)
  bead('Indicator_lip', pewter, [0, 0, 0.086], 0.271, 0.005, memo)
  copies(
    'Grip_flutes',
    rim,
    { type: 'box', size: [0.009, 0.012, 0.026] },
    series(88, (i, u, a) => ({ p: [0.481 * sin(a), 0.481 * cos(a), 0.038], r: [0, 0, -360 * u] })),
    [0, 0, 0],
    memo,
  )
  text('ISO', white, [0, 0, 0.087], 'ISO', 0.074, memo)
  box('Index', red, [0, 0.221, 0.088], [0.017, 0.079, 0.003], 0.001, memo)
  disk('Tripod_seat', pewter, [0.175, -1.253, 0], 0.162, 0.029, root, up)
  disk('Tripod_hole', seam, [0.175, -1.27, 0], 0.088, 0.009, root, up)
  disk('Latch', nickel, [-1.741, -1.257, 0], 0.297, 0.036, root, up)
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      disk('Pad' + (s + 1) + (t + 1), rubber, [s * 1.76, -1.263, t * 0.384], 0.09, 0.05, root, up)
  box('Latch_slot', rim, [-1.741, -1.279, 0], [0.436, 0.019, 0.058], 0.008)
  disk('ReleaseSeat', black, [-0.993, -0.44, 0.626], 0.141, 0.081)
  disk('Unlock', edge, [-0.993, -0.44, 0.703], 0.109, 0.092)
  disk('Thumb', silver, [-0.993, -0.44, 0.751], 0.089, 0.011)
  const lever = group('Timer', [-1.47, 0.168, 0.624], root, [0, 0, -28])
  disk('Spring', pewter, [0, 0, 0.034], 0.131, 0.106, lever)
  mill(
    'Timer_arm',
    nickel,
    lever,
    [0, 0, 0.101],
    [
      [-0.09, 0],
      [-0.051, -0.454],
      [0.051, -0.454],
      [0.09, 0],
      [0.062, 0.072],
      [-0.062, 0.072],
    ],
    0.055,
    0.012,
    up,
  )
  screw('Timer_screw', 0, 0, 0.144, 0.065, 32, lever)
  disk('Timer_end', silver, [0, -0.439, 0.125], 0.08, 0.074, lever)
  disk('Timer_dot', red, [0, -0.439, 0.165], 0.045, 0.006, lever)

  // Turned parts use a closed radial section. Their hollow bore leaves
  // room for the iris and air-spaced elements behind the front retaining ring.
  const lens = group('Prime', [0.175, -0.094, 0.602], root)
  const focus = group('Focus_ring', [0, 0, 0], lens),
    stops = group('Aperture_ring', [0, 0, 0], lens)
  const cell = group('Optical_cell', [0, 0, 0], lens),
    hood = group('Filter_mount', [0, 0, 0], lens)
  function turn(id, m, par, inside, outside, start, end, b = 0.005) {
    const i = inside,
      r = outside,
      a = start,
      z = end
    const points = [
      [r - b, a],
      [r, a + b],
      [r, z - b],
      [r - b, z],
      [i + b, z],
      [i, z - b],
      [i, a + b],
      [i + b, a],
      [r - b, a],
    ]
    mesh(id, m, { type: 'lathe', points, segments: 160 }, [0, 0, 0], par, Z)
  }
  function grip(id, m, par, r, a, z, n, w) {
    copies(
      id,
      m,
      { type: 'box', size: [w, 0.016, z - a] },
      series(n, (_, v, t) => ({ p: [r * sin(t), r * cos(t), (a + z) / 2], r: [0, 0, -360 * v] })),
      [0, 0, 0],
      par,
    )
  }
  function marking(id, par, label, angle, r, z, h, m = white) {
    const pivot = group(id + '_index', [0, 0, 0], par, [0, 0, -angle])
    text(id, m, [0, r, z], label, h, pivot, top)
  }
  disk('Throat', seam, [0.175, -0.094, 0.608], 0.954, 0.016)
  const mount = group('Bayonet', [0.175, -0.094, 0], root)
  turn('Flange', nickel, mount, 0.717, 0.991, 0.605, 0.674, 0.014)
  turn('Gasket', rubber, lens, 0.693, 0.94, 0.071, 0.097)
  turn('Socket', edge, lens, 0.678, 0.936, 0.096, 0.126)
  turn('Scales', black, lens, 0.653, 0.9, 0.126, 0.279)
  turn('Neck', rim, lens, 0.613, 0.81, 0.274, 0.318)
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.3) * pi) / 3
    screw('Flange_bolt' + i, 0.175 + 0.965 * sin(a), -0.094 + 0.965 * cos(a), 0.674, 0.017, i * 47, root)
  }
  disk('Mount_index', red, [-0.607, 0.532, 0.085], 0.043, 0.032, lens)
  for (let k = -4; k <= 4; k++) {
    const a = 4 * k,
      rad = a * deg
    box(
      'Zone' + (k + 4),
      k ? white : red,
      [0.901 * sin(rad), 0.901 * cos(rad), 0.244],
      [k ? 0.008 : 0.017, 0.004, k ? 0.05 : 0.066],
      0.001,
      lens,
      [0, 0, -a],
    )
    if (k)
      marking('Zone_scale' + (k + 4), lens, String([0, 4, 8, 11, 16][Math.abs(k)]), a, 0.902, 0.183, 0.033)
  }
  turn('Distance_band', black, focus, 0.603, 0.903, 0.286, 0.502, 0.008)
  turn('Crown', edge, focus, 0.74, 0.909, 0.5, 0.523)
  turn('Focusing_barrel', black, focus, 0.591, 0.924, 0.522, 0.805, 0.011)
  grip('Focus_teeth', rim, focus, 0.926, 0.547, 0.782, 176, 0.017)
  turn('Front_shoulder', lacquer, focus, 0.59, 0.916, 0.805, 0.836)
  for (const [j, t] of ['0.7', '0.8', '0.9', '1', '1.2', '1.5', '2', '3', '5', '10', 'INF'].entries()) {
    const a = (j - 5) * 14
    marking('Metres' + j, focus, t, a, 0.905, 0.403, 0.052)
    marking(
      'Feet' + j,
      focus,
      ['2.3', '2.6', '3', '3.3', '4', '5', '6.5', '10', '16', '33', 'ft'][j],
      a,
      0.905,
      0.469,
      0.038,
      amber,
    )
    box(
      'Metre_tick' + j,
      white,
      [0.904 * sin(a * deg), 0.904 * cos(a * deg), 0.323],
      [0.007, 0.004, 0.047],
      0.001,
      focus,
      [0, 0, -a],
    )
  }
  turn('Separator', rim, stops, 0.564, 0.884, 0.834, 0.88)
  turn('Stop_scale', black, stops, 0.564, 0.89, 0.88, 1.033)
  turn('Stop_grip', lacquer, stops, 0.565, 0.896, 1.035, 1.162)
  grip('Stop_teeth', black, stops, 0.899, 1.048, 1.15, 150, 0.019)
  for (const [i, label] of ['1.4', '2', '2.8', '4', '5.6', '8', '11', '16', '22'].entries())
    marking('F_stop' + i, stops, label, (i - 3) * 16, 0.893, 0.956, 0.061, i === 2 ? amber : white)
  turn('Barrel_end', black, hood, 0.737, 0.872, 1.164, 1.279, 0.012)
  turn('Gold_wire', brassInlay, hood, 0.811, 0.879, 1.181, 1.194, 0.003)
  turn('Rim_lip', rim, hood, 0.804, 0.88, 1.277, 1.303, 0.006)
  turn('Name_ring', black, hood, 0.615, 0.806, 1.248, 1.276)
  for (let i = 0; i < 5; i++) bead('Filter_thread' + i, rim, [0, 0, 1.253 + i * 0.009], 0.804, 0.004, hood)
  for (const [j, str] of ['V A N T A    •    A S P H .', '1 : 1 . 4    /    5 0   m m'].entries()) {
    for (const [i, t] of [...str].entries()) {
      if (t === ' ') continue
      const a = (i - (str.length - 1) / 2) * 0.086
      text(
        'Engraving' + j + '_' + i,
        white,
        [0.706 * sin(a), (j ? -1 : 1) * 0.706 * cos(a), 1.277],
        t,
        0.069,
        hood,
        [0, 0, ((j ? 1 : -1) * a) / deg],
      )
    }
  }
  for (const s of [-1, 1]) disk('Stud' + (s + 1), brassInlay, [s * 0.71, 0, 1.277], 0.021, 0.005, hood)
  turn('Inner_baffle', seam, cell, 0.499, 0.613, 0.91, 1.245)
  for (let j = 0; j < 8; j++)
    bead('Trap' + j, black, [0, 0, 1.246 - j * 0.008], 0.608 - j * 0.014, 0.006, cell)
  turn('Element_bezel', rim, cell, 0.496, 0.508, 1.138, 1.19, 0.003)
  // Concave and convex optical surfaces, each with its own curvature.
  function element(id, m, r, z, sag) {
    mesh(
      id,
      m,
      {
        type: 'lathe',
        segments: 128,
        points: series(26, (j) => {
          const u = 1 - j / 25
          return [r * u, z + sag * (1 - u * u) * (1 - 0.13 * u * u)]
        }),
      },
      [0, 0, 0],
      cell,
      Z,
    )
  }
  element('FrontElement', blue, 0.506, 1.171, 0.096)
  element('InnerElement', green, 0.503, 1.138, -0.112)
  element('Doublet', violet, 0.446, 0.954, 0.143)
  element('Crown_lens', green, 0.372, 0.89, 0.16)
  for (const [i, r] of [0.495, 0.47, 0.45, 0.416, 0.386, 0.366].entries()) {
    turn('Light_trap' + i, i % 2 ? seam : rubber, cell, r, 0.502 - i * 0.005, 0.862, 0.985 - i * 0.025, 0.002)
    bead('Trap_edge' + i, i % 2 ? rim : black, [0, 0, 0.985 - i * 0.025], r, 0.004, cell)
  }
  turn('Iris_carrier', black, cell, 0.349, 0.558, 0.838, 0.86)
  disk('Dark_chamber', seam, [0, 0, 0.745], 0.557, 0.014, cell)
  element('RearElement', blue, 0.318, 0.756, 0.046)
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * pi) / 9
    const pivot = group('Pin' + i, [0.46 * sin(a), 0.46 * cos(a), 0.816 + i * 0.0018], cell, [0, 0, -40 * i])
    mill(
      'Leaf' + i,
      iris,
      pivot,
      [0, 0, 0],
      [
        [-0.044, 0.02],
        [-0.012, -0.196],
        [0.005, -0.355],
        [0, -0.482],
        [0.085, -0.492],
        [0.271, -0.417],
        [0.425, -0.234],
        [0.319, -0.077],
        [0.1, 0.021],
      ],
      0.001,
      0,
      up,
    )
    for (const [s, r] of [
      [0, 32],
      [3, 32],
      [3.45, 11],
      [4, 24],
      [6, 24],
      [6.25, 0],
      [6.54, 32],
      [12, 32],
    ])
      key('Leaf' + i, s, { r: [0, 0, r] })
  }
  for (const [s, r] of [
    [0, -28],
    [2, 12],
    [3, 14],
    [6, 62],
    [12, 65],
  ])
    key(focus, s, { r: [0, 0, r] })
  for (const [s, y] of [
    [0, 0.13],
    [5.94, 0.13],
    [6, 0.078],
    [6.27, 0.13],
  ])
    key(trigger, s, { p: [0, y, 0] })
  for (const [s, r] of [
    [0, 0],
    [4, 0],
    [5.4, 90],
    [12, 90],
  ])
    key(speed, s, { r: [0, r, 0] })
  shot(0, [0.19, 0.44, 1.43], 1.92, -58, 33, -17, { blur: 0.019, focus: 0.93, ease: 'linear' })
  shot(3, [0.22, 0.23, 1.57], 2.1, -20, 17, -7, { blur: 0.024, focus: 0.93 })
  shot(3.04, [-0.82, 1.39, -0.08], 1.49, 25, 64, 23, { cut: true, blur: 0.033, focus: 0.94 })
  shot(6.25, [-1.26, 1.34, 0.25], 1.17, -27, 37, 3, { blur: 0.031, focus: 0.947 })
  shot(6.29, [0.175, -0.094, 1.69], 1.28, 1, 0, 0, { cut: true, blur: 0.021, ease: 'linear' })
  shot(7.5, [0.175, -0.094, 1.79], 1.85, 0, 0, 0)
  shot(11.5, [-0.26, 0.012, 0.44], 4.58, -30, 13, -6, { fov: 27, blur: 0.009 })
  brass(p)
  return doc
}
