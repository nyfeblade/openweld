import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
const v = (...a) => new Vector3(...a),
  tau = 2 * Math.PI
const xyz = (p, d, s, u, a, h, b) => p.clone().addScaledVector(d, s).addScaledVector(u, a).addScaledVector(h, b)
const axis = (d) =>
  v()
    .crossVectors(d, Math.abs(d.y) < 0.86 ? v(0, 1, 0) : v(1, 0, 0))
    .normalize()
const parts = {
  Scape: '#62803b',
  Striae: '#99a854',
  Fuzz: '#d8d5b8',
  Receptacle: '#b19159',
  Bracts: '#53632c',
  Membrane: '#95753c',
  Achenes: '#6d4221',
  Ribs: '#bb873b',
  Beaks: '#cfb583',
  Collars: '#987a45',
  Silk: '#f5f2e9',
  Down: '#e4dfcf',
  Floss: '#fffaf2',
}
export function dandelion({ seed = 3472, count = 198, hairs = 93 } = {}) {
  const nodes = [{ id: 'Taraxacum', kind: 'group' }],
    materials = {}
  for (const id of ['Stalk', 'Involucre', 'Fruit', 'Pappus'])
    nodes.push({ id, kind: 'group', parent: 'Taraxacum' })
  for (const [i, [id, color]] of Object.entries(parts).entries()) {
    const mat = id + '_finish'
    materials[mat] = {
      color,
      roughness: i >= 10 ? 0.94 : 0.72,
      metalness: 0,
      double: true,
      sheen: i >= 10 ? 0.28 : 0.06,
    }
    nodes.push({
      id,
      kind: 'mesh',
      parent: i < 3 ? 'Stalk' : i < 6 ? 'Involucre' : i < 10 ? 'Fruit' : 'Pappus',
      mat,
      geo: { type: 'dandelion', part: id, count, hairs, seed },
    })
  }
  return {
    name: 'Dandelion at dusk',
    version: 1,
    materials,
    nodes,
    clips: [{ name: 'Still', end: 288, fps: 24, keys: {} }],
    units: 'Head radius is one scene unit. Physical dimensions are estimated.',
  }
}
let cached
export function dandelionGeometry({ part, count = 198, hairs = 93, seed = 3472 }) {
  if (
    !Object.hasOwn(parts, part) ||
    !Number.isInteger(count) ||
    count < 32 ||
    count > 310 ||
    !Number.isInteger(hairs) ||
    hairs < 12 ||
    hairs > 140 ||
    !Number.isInteger(seed)
  )
    throw Error('Check dandelion part and density')
  const key = [seed, count, hairs].join('/')
  if (cached?.key !== key) cached = { key, groups: grow(seed, count, hairs) }
  const { p, f, n } = cached.groups[part]
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new Float32BufferAttribute(n, 3))
  g.setIndex(f)
  return g
}
function grow(seed, count, hairs) {
  let r = seed
  const rand = () => {
      r = (Math.imul(r, 1664525) + 1013904223) >>> 0
      return r / 4294967296
    },
    j = () => rand() - 0.5
  const groups = Object.fromEntries(Object.keys(parts).map((k) => [k, { p: [], n: [], f: [] }]))
  // Sweep a tapered and optionally fluted cross-section with a transported local frame.
  function tube(id, path, radii, sides = 5, flat = 1, flute = 0, normal = null) {
    const { p, n, f } = groups[id],
      start = p.length / 3
    let a = normal
    for (let i = 0; i < path.length; i++) {
      const c = path[i],
        d = path[Math.min(i + 1, path.length - 1)]
          .clone()
          .sub(path[Math.max(0, i - 1)])
          .normalize()
      if (!a) a = axis(d)
      const b = v().crossVectors(d, a).normalize()
      a = v().crossVectors(b, d).normalize()
      for (let k = 0; k < sides; k++) {
        const ang = (k * tau) / sides,
          ca = Math.cos(ang),
          sa = Math.sin(ang)
        const rad = radii[i] * (1 + flute * Math.cos(ang * (id === 'Scape' ? 17 : 5) + 0.14 * i))
        const w = xyz(c, a, ca * rad, b, sa * rad * flat, d, 0)
        p.push(w.x, w.y, w.z)
        const norm = a
          .clone()
          .multiplyScalar(ca)
          .addScaledVector(b, sa / flat)
          .normalize()
        n.push(norm.x, norm.y, norm.z)
        if (i) {
          const first = start + (i - 1) * sides,
            x = first + k,
            y = first + ((k + 1) % sides)
          f.push(x, y, y + sides, x, y + sides, x + sides)
        }
      }
    }
    const end = start + (path.length - 1) * sides
    for (let k = 1; k < sides - 1; k++) f.push(start, start + k + 1, start + k, end, end + k, end + k + 1)
  }
  const stem = (t) => v(-0.78 * t ** 1.37 - 0.046 * t, -2.48 * t, -0.06 * Math.sin(t * 3))
  const seq = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n, i))
  tube(
    'Scape',
    seq(69, (t) => stem(1 - t)),
    seq(69, (t) => 0.066 + 0.013 * t + 0.027 * t ** 15),
    72,
    1,
    0.027,
  )
  for (let k = 0; k < 28; k++) {
    const ang = (k * tau) / 28
    tube(
      'Striae',
      seq(27, (t) => {
        const a = ang + 0.096 * Math.sin(4 * t),
          rad = 0.066 + 0.013 * t + 0.027 * t ** 15
        return stem(1 - t).add(v(rad * Math.cos(a), -0.29 * rad * Math.cos(a), rad * Math.sin(a)))
      }),
      seq(27, () => 0.0009 + 0.001 * rand()),
      4,
    )
  }
  for (let k = 0; k < 490; k++) {
    const a = rand() * tau,
      t = rand() ** 2 * 0.99,
      c = stem(t),
      dir = v(Math.cos(a), -0.24 * Math.cos(a), Math.sin(a)),
      b = 0.074 + 0.012 * (1 - t) ** 15
    const r = c.addScaledVector(dir, b - 0.009),
      len = 0.008 + 0.043 * rand() ** 2
    tube(
      'Fuzz',
      [
        r,
        r.clone().addScaledVector(dir, len * 0.39),
        r
          .clone()
          .addScaledVector(dir, len)
          .add(v(j() * 0.03, len * j() * 4, j() * 0.03)),
      ],
      [0.00059, 0.00043, 0.00013],
      3,
    )
  }
  tube(
    'Receptacle',
    seq(26, (t) => v(0, (t - 0.5) * 0.386, 0)),
    seq(26, (t) => 0.201 * Math.sqrt(Math.max(0.0001, 1 - (2 * t - 1) ** 2))),
    48,
    1,
    0.025,
  )
  for (let i = 0; i < 23; i++) {
    const a = i * 2.39996,
      dir = v(Math.sin(a), 0, Math.cos(a)),
      h = axis(dir),
      long = i < 13
    const len = long ? 0.46 + 0.18 * rand() : 0.25 + 0.19 * rand(),
      curl = j() * 0.2
    const strip = seq(22, (t) =>
      v(0, -0.126 - len * t, 0)
        .addScaledVector(dir, 0.119 + (0.064 + 0.11 * t) * Math.sin(t * 3.33) + t * curl)
        .addScaledVector(h, 0.03 * Math.sin(t * 7 + a)),
    )
    const radii = seq(22, (t) => 0.042 * (1 - t) ** 0.61 + 0.00063)
    tube(long ? 'Bracts' : 'Membrane', strip, radii, 10, 0.2, 0.12, h)
    tube(
      'Membrane',
      strip.map((v, k) => v.clone().addScaledVector(dir, radii[k] * 0.15)),
      radii.map((x) => x * 0.078),
      4,
    )
  }
  for (let i = 0; i < count; i++) {
    // A golden-angle lattice leaves the stem's attachment free.
    const y = 0.999 - ((i + 0.45) / count) * 1.926,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996323 + j() * 0.127
    const d = v(Math.cos(a) * r + j() * 0.058, y + j() * 0.052, Math.sin(a) * r + j() * 0.058).normalize()
    const u = axis(d),
      h = v().crossVectors(d, u),
      p = d.clone().multiplyScalar(0.164)
    const len = 0.137 + 0.061 * rand(),
      width = 0.012 + rand() * 0.007,
      lean = j() * 0.032
    const core = (t) => xyz(p, d, t * len, u, lean * t * t, h, lean * t * 0.51)
    const profile = [0.44, 0.88, 1, 0.91, 0.81, 0.56, 0.45, 0.31, 0.2]
    tube(
      'Achenes',
      seq(8, core),
      profile.map((x) => x * width),
      15,
      0.77,
      0.143,
      u,
    )
    for (let k = 0; k < 5; k++) {
      const th = (k * tau) / 5,
        dir = u
          .clone()
          .multiplyScalar(Math.cos(th))
          .addScaledVector(h, 0.76 * Math.sin(th))
      tube(
        'Ribs',
        seq(8, (t, b) => core(t).addScaledVector(dir, profile[b] * width * 1.086)),
        profile.map((x) => 0.00142 * x),
        3,
      )
      for (let z = 0; z < 3; z++) {
        const t = 0.39 + 0.114 * z
        const c = core(t).addScaledVector(dir, width * (0.9 - 0.1 * z))
        tube('Ribs', [c, c.clone().addScaledVector(dir, 0.006).addScaledVector(d, 0.01)], [0.0016, 0.00023], 3)
      }
    }
    const L = 0.763 + 0.166 * j(),
      b = xyz(d.clone().multiplyScalar(L), u, 0.119 * j(), h, 0.121 * j(), d, 0)
    b.y *= 0.883
    b.x *= 1.019
    const arc = 0.085 * j(),
      start = core(1)
    tube(
      'Beaks',
      seq(8, (t) =>
        start
          .clone()
          .lerp(b, t)
          .addScaledVector(h, Math.sin(t * Math.PI) * arc),
      ),
      seq(8, (t) => 0.0019 - 0.00135 * t + 0.0019 * t ** 10),
      5,
    )
    tube(
      'Collars',
      [-0.015, -0.005, 0, 0.004, 0.007].map((x) => b.clone().addScaledVector(d, x)),
      [0.002, 0.006, 0.011, 0.009, 0.001],
      8,
    )
    const tilt = rand() * 0.75,
      tilt2 = j() * 0.55
    const density = Math.round(hairs * (0.83 + 0.32 * rand()))
    for (let k = 0; k < density; k++) {
      const th = ((k + rand() * 0.77) * tau) / density,
        ca = Math.cos(th),
        sa = Math.sin(th)
      const rad = u.clone().multiplyScalar(ca).addScaledVector(h, sa)
      const tangent = u.clone().multiplyScalar(-sa).addScaledVector(h, ca)
      const span = 0.14 + 0.175 * rand(),
        rise = 0.039 + 0.157 * rand() + tilt2 * ca * 0.16 + tilt * sa * 0.062
      const size = 0.00022 + 0.00029 * rand(),
        curl = 0.092 * j(),
        bow = 0.065 * j()
      const path = seq(5, (t) => {
        const v = xyz(
          b,
          d,
          t * rise + Math.sin(t * 3.14) * bow,
          rad,
          t * span * (1.15 - 0.15 * t),
          tangent,
          curl * t * t + j() * 0.005 * t,
        )
        v.y -= t * t * 0.019
        return v
      })
      tube(
        ['Silk', 'Silk', 'Down', 'Floss'][Math.floor(rand() * 4)],
        path,
        [1.29, 1.08, 0.96, 0.84, 0.59, 0.18].map((x) => x * size),
        3,
      )
      if (rand() < 0.12) {
        const tip = path[3].clone().addScaledVector(tangent, j() * 0.016)
        tube(
          'Floss',
          [
            tip,
            path[4].clone().addScaledVector(tangent, 0.006),
            path[5].clone().addScaledVector(tangent, j() * 0.037),
          ],
          [0.00024, 0.00018, 0.000058],
          3,
        )
      }
    }
  }
  return groups
}
