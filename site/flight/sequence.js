// Each list is a batch accepted by both openweld_apply and the CLI.
import { orbit } from '../../src/examples.js'
import { applyOps } from '../../src/engine.js'

const paint = [
  { op: 'material', id: 'Tangerine', props: { color: '#ff5514', metalness: 0.24, roughness: 0.26 } },
  { op: 'material', id: 'Amber', props: { color: '#ffb047', emissive: '#ff6f18', glow: 1.6 } },
]
const pack = [{ op: 'scene', name: 'Orbit-07 • Flight test' }]
function mesh(id, parent, p, geo, mat, r = [0, 0, 0]) {
  pack.push({ op: 'add', node: { id, kind: 'mesh', parent, p, r, geo, mat } })
}
const rounded = (size, radius) => ({ type: 'round', size, radius, detail: 3 })
mesh('Bridge', 'Spine', [0, 0.41, -0.52], rounded([2.94, 0.31, 0.17], 0.075), 'Graphite')
mesh('BridgeInlay', 'Bridge', [0, 0.035, -0.086], rounded([2.82, 0.032, 0.012], 0.005), 'Titanium')
const flight = [{ op: 'clip', name: 'Liftoff', props: { end: 120, fps: 24, ease: 'smooth' } }]
function track(id, channel, points) {
  flight.push({
    op: 'key',
    id,
    clip: 'Liftoff',
    keys: points.map(([f, ...value]) => ({ f, [channel]: value })),
  })
}
for (const sign of [-1, 1]) {
  const side = sign === 1 ? 'L' : 'R'
  const pod = 'Pod_' + side
  pack.push({
    op: 'add',
    node: { id: pod, kind: 'group', parent: 'Bridge', p: [sign * 1.35, 0.11, 0], r: [0, 0, sign * -8] },
  })
  const shell = (id, mat, points) =>
    mesh(id + '_' + side, pod, [0, 0, 0], { type: 'lathe', segments: 48, points }, mat)
  const band = (id, y, r, h, mat) =>
    mesh(id + '_' + side, pod, [0, y, 0], { type: 'cylinder', radius: r, height: h, segments: 48 }, mat)
  shell('Cowl', 'Ceramic', [
    [0, -0.41],
    [0.213, -0.41],
    [0.253, -0.29],
    [0.265, 0.25],
    [0.251, 0.33],
    [0.19, 0.44],
    [0.14, 0.458],
    [0.12, 0.46],
    [0.12, 0.37],
    [0, 0.37],
  ])
  shell('Intake', 'Tangerine', [
    [0.264, 0.245],
    [0.269, 0.28],
    [0.255, 0.36],
    [0.22, 0.435],
    [0.189, 0.47],
    [0.147, 0.476],
    [0.131, 0.46],
    [0.131, 0.42],
  ])
  band('Inlet', 0.453, 0.133, 0.034, 'Gasket')
  band('Fan', 0.468, 0.081, 0.017, 'Titanium')
  band('Seal', -0.276, 0.267, 0.06, 'Graphite')
  band('Mark', -0.196, 0.263, 0.057, 'Tangerine')
  band('Combustor', -0.415, 0.202, 0.162, 'Titanium')
  shell('Nozzle', 'Graphite', [
    [0.16, -0.665],
    [0.234, -0.665],
    [0.225, -0.617],
    [0.18, -0.5],
    [0.19, -0.477],
    [0, -0.477],
  ])
  band('Throat', -0.5, 0.198, 0.041, 'Ion')
  band('Outlet', -0.654, 0.177, 0.028, 'Ion')
  mesh(
    'Fin_' + side,
    pod,
    [0, 0, 0],
    {
      type: 'extrude',
      height: 0.077,
      bevel: 0.018,
      detail: 3,
      points: [
        [0.25, -0.14],
        [0.66, 0.66],
        [0.55, 0.67],
        [0.19, 0.15],
      ].map(([x, y]) => [x * sign, y]),
    },
    'Tangerine',
  )
  for (let i = 0; i < 3; i++)
    mesh(
      'Vent' + i + '_' + side,
      pod,
      [0, 0.12 - i * 0.065, 0.259],
      rounded([0.138, 0.029, 0.018], 0.009),
      'Gasket',
    )
  mesh(
    'Burn_' + side,
    pod,
    [0, -0.656, 0],
    {
      type: 'lathe',
      segments: 32,
      points: [
        [0, -0.72],
        [0.057, -0.51],
        [0.126, -0.22],
        [0.136, -0.045],
        [0.11, 0],
        [0, 0],
      ],
    },
    'Ion',
  )
  // Recess the light cones inside the outlets until ignition.
  pack.at(-1).node.s = [0.01, 0.01, 0.01]
  track('Burn_' + side, 's', [
    [0, 0.01, 0.01, 0.01],
    [14, 0.01, 0.01, 0.01],
    [19, 0.81, 0.48, 0.81],
    [25, 1, 1.16, 1],
    [32, 0.88, 0.74, 0.88],
    [40, 1, 1, 1],
    [54, 0.85, 0.69, 0.85],
    [60, 1, 1, 1],
    [74, 0.87, 0.68, 0.87],
    [82, 1, 0.92, 1],
    [92, 0.68, 0.39, 0.68],
    [100, 0.01, 0.01, 0.01],
    [120, 0.01, 0.01, 0.01],
  ])
  track(pod, 'r', [
    [0, 0, 0, -8 * sign],
    [18, 0, 0, 0],
    [32, 5, 0, -11 * sign],
    [63, -3, 0, sign * 2],
    [92, 0, 0, -4 * sign],
    [120, 0, 0, -8 * sign],
  ])
  track('Arm_' + side, 'r', [
    [0, 0, 0, 13 * sign],
    [16, 8, 0, 21 * sign],
    [33, -21, 6, 44 * sign],
    [62, 4, -3, 34 * sign],
    [90, -14, 3, 41 * sign],
    [108, 2, 0, 18 * sign],
    [120, 0, 0, 13 * sign],
  ])
  track('Elbow_' + side, 'r', [
    [0, -17, 0, 3 * sign],
    [34, -41, -6 * sign, 10 * sign],
    [65, -21, 0, 6 * sign],
    [93, -36, 0, 6 * sign],
    [120, -17, 0, 3 * sign],
  ])
  track('Thigh_' + side, 'r', [
    [0, 0, -6 * sign, 8 * sign],
    [16, -17, 0, 12 * sign],
    [37, -18 + 17 * sign, 0, 10 * sign],
    [73, -18 - 10 * sign, 0, 12 * sign],
    [100, -9, 0, 9 * sign],
    [120, 0, -6 * sign, 8 * sign],
  ])
  track('Knee_' + side, 'r', [
    [0, 8, 0, -6 * sign],
    [16, 34, 0, -6 * sign],
    [39, 44 - 15 * sign, 0, -6 * sign],
    [75, 38 + 12 * sign, 0, -6 * sign],
    [100, 21, 0, -6 * sign],
    [120, 8, 0, -6 * sign],
  ])
  track('Eye_' + side, 's', [
    [0, 1, 1, 1],
    [10, 1, 1, 1],
    [13, 1, 0.07, 1],
    [16, 1, 1, 1],
    [94, 1, 1, 1],
    [97, 1, 0.08, 1],
    [100, 1, 1, 1],
    [120, 1, 1, 1],
  ])
}
track('Orbit', 'p', [
  [0, 0, 0, 0],
  [15, 0, -0.06, 0],
  [35, -0.04, 0.72, 0],
  [52, 0, 0.55, 0],
  [70, 0.04, 0.69, 0.03],
  [83, 0, 0.55, 0],
  [101, 0, -0.026, 0],
  [110, 0, 0.02, 0],
  [120, 0, 0, 0],
])
track('Spine', 'r', [
  [0, 0, 0, 0],
  [14, 10, 0, 0],
  [32, -3, -6, 6],
  [64, 3, 12, -6],
  [90, -2, 0, 3],
  [104, 6, 0, 0],
  [120, 0, 0, 0],
])
track('Head', 'r', [
  [0, 0, 0, 0],
  [11, 8, -7, 3],
  [25, -13, 18, -8],
  [48, -5, 27, -10],
  [75, 3, -19, 9],
  [91, 10, -6, -3],
  [110, -4, 11, 5],
  [120, 0, 0, 0],
])

export const batches = [[], paint, pack, flight]
export function stages() {
  const list = [orbit()]
  for (const ops of batches.slice(1)) list.push(applyOps(list.at(-1), ops))
  // Make the new clip the default for the studio and generic GLB viewers.
  const final = list.at(-1)
  final.clips.unshift(final.clips.pop())
  return list
}
