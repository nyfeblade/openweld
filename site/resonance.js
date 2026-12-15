import { Vector3, Euler, Matrix4, MathUtils } from 'three'

const { sin, cos, PI } = Math
const round = (n) => +n.toFixed(6)
const xyz = (v) => v.toArray().map(round)
const root = 'Resonance'

// Follow a closed trefoil with the local Y axis of each section tangent to the path.
function path(t) {
  return new Vector3(0.72 * (sin(t) + 2 * sin(2 * t)), 0.72 * (cos(t) - 2 * cos(2 * t)), -0.83 * sin(3 * t))
}

export function resonance() {
  const count = 210
  const rings = [
    [-0.018, 0.986],
    [-0.018, 0.993],
    [-0.016, 0.998],
    [-0.012, 1],
    [0.012, 1],
    [0.016, 0.998],
    [0.018, 0.993],
    [0.018, 0.986],
  ]
  const geo = {
    type: 'loft',
    segments: 52,
    power: 5.3,
    rings: rings.map(([h, r]) => [h, round(0.66 * r), round(0.45 + (r - 1) * 0.66)]),
  }
  const group = { kind: 'group', id: root, r: [2, 4, 74] }
  const nodes = [group]
  for (let i = 0; i < count; i++) {
    const a = (2 * PI * i) / count
    const tangent = path(a + 0.0001)
      .sub(path(a - 0.0001))
      .normalize()
    const axis = tangent
      .clone()
      .cross(new Vector3(0, 0, 1))
      .normalize()
    axis.applyAxisAngle(tangent, 1.5 * a + 0.28)
    const matrix = new Matrix4().makeBasis(axis, tangent, axis.clone().cross(tangent))
    const rotation = new Euler().setFromRotationMatrix(matrix)
    const r = rotation
      .toArray()
      .slice(0, 3)
      .map((v) => round(MathUtils.radToDeg(v)))
    nodes.push({
      kind: 'mesh',
      id: 'Fin_' + String(i + 1).padStart(3, '0'),
      parent: root,
      p: xyz(path(a)),
      r,
      geo,
      mat: i % 7 === 0 ? 'Cobalt' : 'Platinum',
    })
  }
  // A seamless 20-bar cycle at 94 BPM, rounded to the nearest film frame.
  const end = 1532
  const keys = Array.from({ length: 121 }, (_, i) => {
    const t = (2 * PI * i) / 120
    return {
      f: Math.round((end * i) / 120),
      r: [2 + 12 * sin(3 * t), 4 + 17 * sin(2 * t), 74 + 13 * sin(4 * t)].map(round),
    }
  })
  return {
    version: 1,
    name: root,
    nodes,
    materials: {
      Platinum: { color: '#a4c6ff', roughness: 0.19, metalness: 0.9, clearcoat: 0.68 },
      Cobalt: { color: '#2844de', roughness: 0.21, metalness: 0.54, clearcoat: 0.8 },
    },
    clips: [{ name: 'Resonance', fps: 30, end, keys: { [root]: keys } }],
  }
}
