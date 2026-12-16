import { Euler } from 'three'
import { V, patch, spline, sweep, combine, tau, smooth } from '../../src/realism/forms.js'
import { bakeMotion } from '../../src/cache.js'

const { sin, cos, exp, sqrt } = Math
const rad = tau / 360
const bell = (x) => exp(-x * x)
const origin = [0, 0, 0]

// Cross sections run from hem to collar (height, centre, depth, half-width).
// Face and costume both face down the length of the canoe, along +X.
function loft(rings, shape = (p) => p, rows = 32, sides = 40) {
  return patch(
    rows,
    sides,
    (u, v) => {
      const [y, x, a, b] = spline(rings, u)
      const t = v * tau
      return shape(V(x + a * cos(t), y, -b * sin(t)), t, u)
    },
    { cap: true },
  )
}

function costume({ mesh, mat }, root, torso, head) {
  const coat = mat('Indigo', '#34424b', 0, 0.92, { sheen: 0.19 })
  const weave = mat('Weave', '#222c35', 0, 0.91)
  const sash = mat('Sash', '#513b32', 0, 0.77)
  const scarf = mat('Madder', '#963e22', 0, 0.95, { sheen: 0.21 })
  const skin = mat('Ochre', '#b66d4a', 0, 0.82)
  const hair = mat('Sable', '#241c1a', 0, 0.9)
  const reed = mat('Reed', '#b68748', 0, 0.86, { double: true })
  const trim = mat('Rush', '#754628', 0, 0.87)
  const legs = []
  for (const s of [-1, 1]) {
    const z = 0.061 * s
    legs.push(
      sweep(
        [
          [-0.051, 0.22, z],
          [0.076, 0.224, z],
          [0.206, 0.24, z],
          [0.248, 0.229, z],
          [0.264, 0.17, z],
          [0.302, 0.085, z],
        ],
        [0.046, 0.06, 0.047, 0.046, 0.043, 0.032],
        30,
        16,
      ),
    )
    mesh(
      'Shoe' + (s + 1),
      hair,
      sweep(
        [
          [0.3, 0.116, z],
          [0.31, 0.067, z],
          [0.39, 0.056, z],
        ],
        [0.034, 0.04, 0.022],
      ),
      origin,
      root,
    )
  }
  mesh('Trousers', weave, combine(legs), origin, root)
  mesh(
    'Jacket',
    coat,
    loft(
      [
        [-0.031, 0.008, 0.091, 0.117],
        [0.016, 0.008, 0.092, 0.116],
        [0.074, 0.004, 0.071, 0.094],
        [0.125, -0.006, 0.071, 0.095],
        [0.2, -0.004, 0.085, 0.109],
        [0.251, 0.004, 0.079, 0.116],
        [0.277, 0.009, 0.067, 0.107],
        [0.296, 0.02, 0.052, 0.076],
        [0.31, 0.03, 0.045, 0.046],
      ],
      (p, a, u) => {
        const fold =
          1 + 0.037 * sin(8 * a + 5 * u) + 0.016 * sin(17 * a - 9 * u) + 0.029 * sin(31 * u + 2 * cos(a))
        p.x *= fold
        p.z *= fold
        p.y += 0.015 * cos(a) * bell(u / 0.16)
        return p
      },
    ),
    origin,
    torso,
  )
  mesh(
    'Belt',
    sash,
    loft(
      [
        [0.057, 0.004, 0.08, 0.103],
        [0.071, 0.004, 0.077, 0.101],
        [0.092, 0, 0.077, 0.1],
      ],
      (p, a) => {
        p.y += 0.006 * sin(2 * a)
        return p
      },
      6,
    ),
    origin,
    torso,
  )
  mesh(
    'Neck',
    skin,
    sweep(
      [
        [0.026, 0.275, 0],
        [0.04, 0.329, 0],
        [0.052, 0.375, 0],
      ],
      [0.046, 0.04, 0.034],
    ),
    origin,
    torso,
  )
  mesh(
    'Wrap',
    scarf,
    loft(
      [
        [0.269, 0.037, 0.064, 0.058],
        [0.281, 0.031, 0.079, 0.076],
        [0.298, 0.03, 0.077, 0.077],
        [0.313, 0.031, 0.069, 0.067],
        [0.32, 0.03, 0.071, 0.066],
        [0.331, 0.033, 0.055, 0.054],
      ],
      (p, a, u) => {
        p.y += 0.011 * sin(a + 2 * u) - 0.013 * cos(a)
        p.x += 0.004 * sin(15 * u + 1.5 * sin(a))
        return p
      },
      22,
    ),
    origin,
    torso,
  )
  mesh(
    'ScarfEnd',
    scarf,
    sweep(
      [
        [-0.02, 0.315, 0.033],
        [-0.065, 0.281, 0.058],
        [-0.087, 0.225, 0.061],
        [-0.1, 0.177, 0.049],
      ],
      [0.016, 0.019, 0.014, 0.009],
      24,
      10,
    ),
    origin,
    torso,
  )

  // Profile carved into one surface, including the bridge, nostrils and eye sockets.
  mesh(
    'Face',
    skin,
    loft(
      [
        [-0.013, 0.031, 0.014, 0.013],
        [-0.006, 0.022, 0.031, 0.026],
        [0.007, 0.009, 0.047, 0.034],
        [0.018, 0.004, 0.052, 0.038],
        [0.036, 0, 0.056, 0.043],
        [0.048, -0.001, 0.054, 0.043],
        [0.06, 0, 0.055, 0.045],
        [0.084, -0.003, 0.054, 0.044],
        [0.102, -0.01, 0.043, 0.036],
        [0.116, -0.013, 0.019, 0.019],
      ],
      (p, a) => {
        if (cos(a) < 0) return p
        const z = Math.abs(p.z)
        p.x +=
          0.016 * bell((p.y - 0.031) / 0.008) * bell(z / 0.008) +
          0.009 * bell((p.y - 0.043) / 0.016) * bell(z / 0.005) +
          0.006 * bell((p.y - 0.029) / 0.005) * bell((z - 0.008) / 0.004) -
          0.004 * bell((p.y - 0.046) / 0.006) * bell((z - 0.019) / 0.012) +
          0.003 * bell((p.y - 0.033) / 0.009) * bell((z - 0.025) / 0.01) +
          0.003 * bell((p.y - 0.015) / 0.003) * bell(z / 0.015)
        return p
      },
      54,
      68,
    ),
    origin,
    head,
  )
  const details = []
  for (const s of [-1, 1]) {
    const line = (xyz, r) =>
      details.push(
        sweep(
          xyz.map(([x, y, z]) => [x, y, z * s]),
          r,
          10,
          7,
        ),
      )
    line(
      [
        [0.055, 0.054, 0.009],
        [0.05, 0.056, 0.021],
        [0.039, 0.053, 0.032],
      ],
      [0.0015, 0.003, 0.0005],
    )
    line(
      [
        [0.051, 0.045, 0.01],
        [0.048, 0.047, 0.019],
        [0.044, 0.046, 0.026],
      ],
      [0.0005, 0.0017, 0.0004],
    )
    line(
      [
        [0.059, 0.021, 0],
        [0.058, 0.02, 0.011],
        [0.049, 0.012, 0.022],
      ],
      [0.002, 0.004, 0.002],
    )
    line(
      [
        [-0.012, 0.061, 0.043],
        [0.002, 0.042, 0.042],
        [0.002, 0.017, 0.038],
      ],
      [0.01, 0.008, 0.003],
    )
    mesh(
      'Ear' + (s + 1),
      skin,
      sweep(
        [
          [-0.002, 0.023, 0.04 * s],
          [-0.006, 0.037, 0.045 * s],
          [-0.008, 0.05, 0.043 * s],
        ],
        [0.005, 0.009, 0.006],
        14,
        9,
      ),
      origin,
      head,
    )
  }
  mesh('Features', hair, combine(details), origin, head)
  mesh(
    'Beard',
    hair,
    loft(
      [
        [-0.029, 0.042, 0.008, 0.012],
        [-0.018, 0.033, 0.023, 0.027],
        [-0.004, 0.019, 0.04, 0.034],
        [0.008, 0.019, 0.037, 0.035],
        [0.014, 0.019, 0.032, 0.032],
      ],
      (p, a, u) => {
        p.y += 0.014 * (1 - cos(a)) * u + 0.0013 * sin(a * 13)
        return p
      },
      19,
    ),
    origin,
    head,
  )
  mesh(
    'Nape',
    hair,
    loft(
      [
        [0.001, -0.031, 0.019, 0.023],
        [0.024, -0.031, 0.029, 0.037],
        [0.064, -0.025, 0.04, 0.047],
        [0.097, -0.009, 0.06, 0.047],
        [0.115, 0, 0.034, 0.033],
      ],
      (p, a, u) => {
        p.x += 0.002 * sin(a * 17 + u * 4)
        return p
      },
    ),
    origin,
    head,
  )
  // Woven straw with a bound, gently upturned edge.
  const brim = (a) => 0.076 + 0.008 * cos(a) + 0.003 * cos(3 * a)
  mesh(
    'StrawHat',
    reed,
    patch(
      35,
      144,
      (u, v) => {
        const a = v * tau,
          r = 0.15 * (1 - u) + 0.006
        const y = brim(a) * (1 - u) + 0.155 * u - 0.008 * sin(u * Math.PI)
        return V(r * cos(a), y + 0.0012 * sin(a * 72) * (1 - u) + 0.0007 * sin(u * tau * 14), -r * sin(a))
      },
      { cap: false },
    ),
    origin,
    head,
  )
  mesh(
    'BoundEdge',
    trim,
    patch(
      96,
      8,
      (u, v) => {
        const a = u * tau,
          r = 0.156 + 0.0024 * cos(v * tau)
        return V(r * cos(a), brim(a) + 0.0024 * sin(v * tau), -r * sin(a))
      },
      { flip: true },
    ),
    origin,
    head,
  )
  mesh(
    'HatKnot',
    trim,
    loft(
      [
        [0.144, 0, 0.021, 0.021],
        [0.152, 0, 0.015, 0.015],
        [0.159, 0, 0.007, 0.007],
      ],
      undefined,
      6,
      20,
    ),
    origin,
    head,
  )
  return { coat, skin }
}

// Catch, pull, lift, feather and return. The inner hand is the paddle's pivot.
// The blade stays square until it clears the lake, then turns edge-on.
const stroke = [
  [0.229, 0.558, 0.104, 0.46, 0.45, 0, -14, 15],
  [0.246, 0.558, 0.116, 0.33, 0.409, 0, -13, 11],
  [0.241, 0.533, 0.122, 0.07, 0.382, 0, -8, 4],
  [0.23, 0.513, 0.126, -0.24, 0.414, 0, -4, -5],
  [0.219, 0.49, 0.13, -0.56, 0.51, 0, -1, -12],
  [0.197, 0.475, 0.117, -0.79, 0.718, 9, 1, -15],
  [0.178, 0.47, 0.084, -0.56, 0.95, 49, 0, -11],
  [0.176, 0.495, 0.061, -0.11, 1.06, 69, -4, -3],
  [0.192, 0.526, 0.056, 0.256, 0.955, 58, -9, 6],
  [0.212, 0.548, 0.079, 0.445, 0.673, 19, -12, 13],
]
const cycle = [stroke.at(-1), ...stroke, stroke[0], stroke[1]]

function sleeve(shoulder, wrist, side) {
  const axis = wrist.clone().sub(shoulder)
  const half = axis.length() / 2
  axis.normalize()
  const pole = V(-0.49, -1, side * 0.62)
  pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  // The elbow lies on the circle where the two arm segments meet.
  const elbow = shoulder
    .clone()
    .lerp(wrist, 0.5)
    .addScaledVector(pole, sqrt(Math.max(0.00004, 0.188 ** 2 - half ** 2)))
  const between = (a, b, t) => a.clone().lerp(b, t).toArray()
  return sweep(
    [
      between(shoulder, elbow, -0.11),
      shoulder.toArray(),
      between(shoulder, elbow, 0.4),
      between(shoulder, elbow, 0.82),
      elbow.toArray(),
      between(elbow, wrist, 0.21),
      between(elbow, wrist, 0.59),
      between(elbow, wrist, 0.82),
      between(elbow, wrist, 0.88),
      wrist.toArray(),
    ],
    [0.024, 0.047, 0.045, 0.04, 0.042, 0.041, 0.035, 0.026, 0.029, 0.018],
    32,
    14,
  )
}

// Sculpt in millimetres. The far hand cups the crossbar from above.
// The near hand wraps the shaft, with the thumb opposing the index finger.
function hands({ group, mesh }, paddle, skin, ash) {
  const grips = [
    { id: 'Hand0', pivot: [0, -0.022, 0], wrist: [-0.033, 0, -0.008] },
    { id: 'Hand1', pivot: [0, -0.252, 0], wrist: [-0.032, 0, 0.009] },
  ]
  const mm = [0.001, 0.001, 0.001]
  group('Handle', grips[0].pivot, paddle)
  mesh(
    'Grip',
    ash,
    sweep(
      [
        [0, 0, -20],
        [0, 0, -17],
        [0, 0, -11],
        [0, 0, 0],
        [0, 0, 11],
        [0, 0, 15],
        [0, 0, 17],
      ],
      [2, 9, 10, 10, 10, 9, 2],
      24,
      16,
    ),
    origin,
    'Handle',
    undefined,
    mm,
  )
  for (const { id, pivot } of grips) group(id, pivot, paddle)

  const upper = [
    // The heel crosses into the sleeve so a bent wrist never separates from the cuff.
    loft(
      [
        [-40, -3, 2, 2],
        [-35, -1, 11, 12],
        [-29, 1, 13, 16],
        [-21, 5, 14, 19],
        [-13, 11, 12, 22],
        [-4, 16, 7, 20],
        [4, 16, 4, 16],
      ],
      (p, t, u) => V(p.y, p.x, -p.z - 11 * (1 - u) ** 2),
      18,
      20,
    ),
    sweep(
      [
        [-24, 6, 0],
        [-17, 7, 11],
        [-10, 5, 18],
        [-1, 2, 20],
        [8, -2, 18],
        [11, -4, 15],
        [12, -4, 13],
      ],
      [10, 11, 10, 8.5, 7, 5, 2],
      24,
      16,
    ),
  ]
  const lower = [
    loft(
      [
        [-39, 8, 2, 2],
        [-34, 9, 12, 14],
        [-24, 9, 14, 19],
        [-14, 12, 12, 21],
        [-4, 16, 7, 20],
        [5, 16, 4, 15],
      ],
      (p) => V(p.y, p.z, p.x),
      18,
      20,
    ),
    sweep(
      [
        [-27, 8, 7],
        [-19, 15, -2],
        [-12, 18, -11],
        [1, 14, -15],
        [10, 10, -11],
        [12, 8, -8],
      ],
      [8, 9, 8, 7, 5, 1.5],
      20,
      12,
    ),
  ]
  for (let j = 0; j < 4; j++) {
    const d = (j - 1.5) * 9.8
    const length = [0.77, 0.95, 1, 0.91][j]
    const curve = [6.4, 6.1, 5.6, 5.3, 4.9, 4, 1.5].map((x) => x * (0.66 + 0.34 * length))
    const end = 18 * length
    upper.push(
      sweep(
        [
          [-9, 16, d],
          [2, 16, d],
          [12, 11, d],
          [16, 3, d],
          [14, 3 - end * 0.55, d],
          [10, 3 - end * 0.79, d * 1.09],
          [7, 3 - end * 0.9, d * 1.21],
        ],
        curve,
        20,
        10,
      ),
    )
    lower.push(
      sweep(
        [
          [-10, d, 15],
          [1, d, 16],
          [12, d, 11],
          [15, d, 2],
          [13, d, 2 - end * 0.56],
          [9, d, 2 - end * 0.82],
          [6, d, 2 - end * 0.9],
        ],
        curve,
        20,
        10,
      ),
    )
  }
  mesh('Fingers0', skin, combine(upper), origin, grips[0].id, undefined, mm)
  mesh('Fingers1', skin, combine(lower), origin, grips[1].id, undefined, mm)
  return grips
}

export function boatman({ doc, group, mesh, mat, key }, boat) {
  const root = group('Paddler', [-0.51, 0, 0], boat)
  const hips = [0, 0.212, 0]
  const torso = group('Fisher', hips, root)
  const head = group('Gaze', [0.048, 0.348, 0], torso)
  const { coat, skin } = costume({ mesh, mat }, root, torso, head)
  const paddle = group('Stroke', origin, root)
  const feather = group('Feather', origin, paddle)
  const ash = mat('Ash', '#ab6935', 0, 0.64)
  mesh(
    'Shaft',
    ash,
    sweep(
      [
        [0, -0.022, 0],
        [0, -0.29, 0],
        [0, -0.557, 0],
      ],
      [0.009, 0.01, 0.011],
      10,
    ),
    origin,
    feather,
  )
  mesh(
    'Blade',
    'Walnut',
    loft(
      [
        [-1, 0, 0.002, 0.019],
        [-0.95, 0, 0.004, 0.038],
        [-0.8, 0, 0.005, 0.05],
        [-0.25, 0, 0.006, 0.051],
        [0.45, 0, 0.007, 0.041],
        [0.84, 0, 0.009, 0.019],
        [1, 0, 0.01, 0.009],
      ],
      undefined,
      25,
      18,
    ),
    [0, -0.634, 0],
    feather,
    undefined,
    [1, 0.123, 1],
  )
  const grips = hands({ group, mesh }, paddle, skin, ash)
  const clip = doc.clips[0]
  const arms = [[], []]
  for (let f = 0; f <= clip.end; f++) {
    const t = f / clip.fps
    const phase = (t / 2.54 + 0.03 * sin(t * 1.04) + 0.036) % 1
    const [x, y, z, a, b, turn, lean, twist] = spline(cycle, (phase * stroke.length + 1) / (cycle.length - 1))
    const position = [x + 0.066, y + 0.004 * sin(2.6 * t), z]
    const roll = [1.5 + 1.8 * sin(t * 2.46), twist * 0.74, lean * 0.62 + 0.7 * sin(2.48 * t - 0.9)]
    const glance = smooth((t - 8.25) / 1.08) * smooth((13.9 - t) / 1.4)
    key(torso, t, { r: roll })
    key(head, t, {
      r: [
        -roll[0] * 0.6,
        -roll[1] * 0.81 + 14 * glance - 6,
        -roll[2] * 0.75 - 1 + 17 * glance + 1.3 * sin(2.48 * t - 0.6),
      ],
    })
    key(paddle, t, { p: position, r: [-b / rad, 0, a / rad] })
    key(feather, t, { r: [0, turn, 0] })
    // The hands can roll on their respective axes without sliding along the wood.
    // Compute the cuff from the same transform used by the animated palm.
    const angle = tau * phase
    for (const [i, grip] of grips.entries()) {
      const rotation = i
        ? [0, -0.43 + 0.13 * sin(angle), -0.17 * cos(angle + 0.34)]
        : [0, -0.74 + 0.11 * cos(angle), 0.15 - 0.25 * cos(angle + 0.91)]
      if (!i) key('Handle', t, { r: [0, rotation[1] / rad, 0] })
      key(grip.id, t, { r: rotation.map((r) => r / rad) })
      const side = i ? 1 : -1
      const shoulder = V(0.01, 0.257, 0.096 * side)
        .applyEuler(new Euler(...roll.map((r) => r * rad)))
        .add(V(...hips))
      const wrist = V(...grip.wrist)
        .applyEuler(new Euler(...rotation))
        .add(V(...grip.pivot))
        .applyEuler(new Euler(-b, 0, a))
        .add(V(...position))

      arms[i].push(sleeve(shoulder, wrist, side))
    }
  }
  for (const [i, poses] of arms.entries()) {
    const base = poses[0]
    const id = mesh('Sleeve' + i, coat, base, origin, root)
    const deltas = poses.map((g) => Float32Array.from(g.vertices, (x, k) => x - base.vertices[k]))
    bakeMotion(
      doc.nodes.find((n) => n.id === id),
      clip,
      deltas,
      {
        guide: Array.from({ length: base.vertices.length / 3 }, (_, k) => k),
      },
    )
  }
}
