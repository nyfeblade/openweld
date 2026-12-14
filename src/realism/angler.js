import { V, tau, clamp, smooth, sweep, spline, patch, combine } from './forms.js'
import { blank } from '../engine.js'
const { sin, cos, PI, abs, exp, min, max } = Math
const mix = (a, b, t) => a + (b - a) * t
const bump = (x, w) => exp(-((x / w) ** 2))
const smoothRange = (a, b, x) => smooth((x - a) / (b - a))
const p3 = (p) => p.toArray().map((n) => Math.round(n * 1e6) / 1e6)
// A fictional deep-sea specimen. Stations run from a non-planar lip to the tail.
// The throat and skin share the same rim and the same jaw falloff.
export function anglerfish({ seed = 327, level = 2, gape = 1, lure = 1 } = {}, diagnostic) {
  if (
    !Number.isInteger(seed) ||
    ![0, 1, 2].includes(level) ||
    ![gape, lure].every((x) => Number.isFinite(x) && x >= 0.75 && x <= 1.25)
  )
    throw Error('Use an integer seed, level 0–2 and gape/lure scale 0.75–1.25')
  const s = blank()
  s.name = 'Midnight · Anglerfish'
  s.studio = { theme: 'Arctic', exposure: 0.92 }
  s.materials = {}
  const material = (id, color, roughness, finish, props = {}) =>
    (s.materials[id] = {
      color,
      roughness,
      metalness: 0,
      double: true,
      ...(finish && level > 0 ? { finish } : {}),
      ...props,
    })
  material('Integument', '#635057', 0.52, 'Mottled hide', {
    clearcoat: 0.17,
    clearcoatRoughness: 0.31,
    amount: 0.93,
    normalGain: 0.85,
    repeat: [2, 1.3],
  })
  material('Labial', '#765451', 0.43, 'Mottled hide', {
    clearcoat: 0.21,
    clearcoatRoughness: 0.29,
    normalGain: 0.58,
    amount: 0.72,
    repeat: [0.54, 4],
  })
  material('Throat', '#210d13', 0.79, 'Mottled hide', { clearcoat: 0.0, clearcoatRoughness: 0.38 })
  material('Gingiva', '#512832', 0.56, 'Cuticle', { clearcoat: 0.09 })
  material('Enamel', '#cfbea1', 0.29, 'Cuticle', { amount: 0.36, normalGain: 0.34, clearcoat: 0.28 })
  material('Cartilage', '#604947', 0.51, 'Cuticle')
  material('Web', '#776258', 0.55, 'Fin membrane', { amount: 0.89, opacity: 0.84, normalGain: 0.4 })
  material('Pore', '#21151a', 0.59)
  material('Orbit', '#36252b', 0.51, 'Cuticle')
  material('Iris', '#9b8451', 0.25, 'Cuticle', { metalness: 0.34, clearcoat: 0.28 })
  material('Cornea', '#070a11', 0.085, null, { clearcoat: 1, clearcoatRoughness: 0.07, metalness: 0.34 })
  material('Bulb', '#dcfff8', 0.17, null, { emissive: '#7cffe9', glow: 3.6 })
  material('Filament', '#6adcca', 0.32, null, { emissive: '#3ebcb9', glow: 1.08 })
  const node = (id, kind, parent, p, props = {}) => {
    s.nodes.push({ id, kind, parent, p, ...props })
    return id
  }
  const joints = {},
    bones = []
  const bone = (id, parent, point) => {
    joints[id] = point
    bones.push(id)
    return node(id, 'bone', parent, p3(point.clone().sub(joints[parent] || V())))
  }
  bone('Float', null, V())
  bone('Skull', 'Float', V(-0.16, 0.01, 0))
  bone('Jaw', 'Skull', V(-0.18, -0.056, 0))
  bone('GillPump', 'Skull', V(0.075, -0.18, 0))
  bone('Back', 'Float', V(0.18, 0, 0))
  bone('Keel', 'Back', V(0.58, 0.035, 0))
  bone('Tail', 'Keel', V(0.96, 0.075, 0))
  bone('Rod', 'Skull', V(-0.29, 0.538, 0))
  bone('Arch', 'Rod', V(-0.53, 1.055, 0))
  const light = V(-1.075 * lure, 0.662, 0)
  bone('Lure', 'Arch', light)
  for (const [side, sig] of [
    ['L', 1],
    ['R', -1],
  ]) {
    bone('Fin_' + side, 'Float', V(0.059, -0.075, 0.467 * sig))
    bone('Eye_' + side, 'Skull', V(-0.39, 0.37, 0.32 * sig))
  }
  const mesh = (id, mat, parent, geo, props = {}) => {
    const off = parent ? p3(joints[parent].clone().negate()) : [0, 0, 0]
    return node(id, 'mesh', parent, off, { mat, geo, ...props })
  }
  const ball = (id, mat, parent, point, r, radians = [0, 0, 0]) =>
    node(id, 'mesh', parent, p3(point.clone().sub(joints[parent])), {
      geo: { type: 'sphere', segments: [12, 24, 42][level], radius: 1 },
      s: r,
      mat,
      r: radians,
    })
  const weighted = (id, mat, geo, weight) => {
    const weights = []
    for (let i = 0; i < geo.vertices.length; i += 3) {
      const [a, b, t] = weight(V().fromArray(geo.vertices, i), geo.uv[(i / 3) * 2 + 1], geo.uv[(i / 3) * 2])
      const k = Math.round(t * 1e5) / 1e5
      weights.push(
        k <= 0
          ? [[bones.indexOf(a), 1]]
          : k >= 1
            ? [[bones.indexOf(b), 1]]
            : [
                [bones.indexOf(a), 1 - k],
                [bones.indexOf(b), k],
              ],
      )
    }
    return mesh(id, mat, null, geo, { skin: { bones, weights } })
  }
  let rng = seed
  const random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0
    return rng / 4294967296
  }
  const polyline = (f, n = 20) => Array.from({ length: n + 1 }, (_, i) => p3(f(i / n)))
  const tube = (fn, r, n = 32, sides = 9) => sweep(polyline(fn, Math.min(n, 24)), r, n, sides)
  const dental = (p) => ['Skull', 'Jaw', smoothRange(0.047, -0.123, p.y)]
  const seam = (t) => Math.sin(t)
  function rim(t) {
    const a = seam(t),
      b = cos(t)
    return V(
      -0.779 + 0.491 * abs(a) ** 1.84 + 0.089 * b,
      0.015 + 0.432 * b * gape - 0.087 * a * a,
      0.413 * a * (1 - 0.17 * b),
    )
  }
  function skin(u, t) {
    const a = sin(t),
      b = cos(t),
      p = rim(t)
    const ring = spline(
      [
        [p.x, p.y, p.z],
        [p.x + 0.028, p.y + 0.047 * b, p.z + 0.052 * a],
        [p.x + 0.11, p.y + 0.101 * b, p.z + 0.098 * a],
        [-0.225 + 0.17 * a * a + 0.049 * b, 0.008 + 0.641 * b - 0.04 * a * a, 0.541 * a],
        [0.082 + 0.11 * a * a, 0.019 + 0.589 * b - 0.023 * a * a, 0.533 * a],
        [0.358 + 0.048 * a * a, 0.031 + 0.463 * b, 0.402 * a],
        [0.565, 0.038 + 0.328 * b, 0.268 * a],
        [0.72, 0.048 + 0.199 * b, 0.153 * a],
        [0.881, 0.06 + 0.104 * b, 0.087 * a],
        [0.998, 0.075 + 0.069 * b, 0.049 * a],
      ],
      u,
    )
    const q = V(...ring),
      x = q.x,
      y = q.y,
      z = q.z
    // Frontal ridge, hollow surrounding the eye, folded branchial cover, lateral sensory line.
    const orbit = Math.hypot((x + 0.375) / 0.157, (y - 0.355) / 0.126)
    const cheek = 0.039 * bump(x + 0.08, 0.21) * bump(y - 0.008, 0.18)
    const g = x - 0.09 - 0.095 * cos(y * 6)
    const fold = (0.038 * bump(g + 0.033, 0.035) - 0.025 * bump(g, 0.014)) * bump(y - 0.05, 0.219)
    const relief =
      (0.056 * bump(orbit - 1, 0.4) - 0.021 * bump(orbit, 0.61)) * smoothRange(0.15, 0.28, abs(z)) +
      cheek +
      fold +
      0.074 * bump(x + 0.27, 0.2) * bump(y - 0.555, 0.135) * bump(abs(z) - 0.232, 0.145) +
      0.014 * bump(y - 0.095, 0.055) * smoothRange(0.1, 0.28, x)
    const undulation =
      0.007 * sin(17 * x + 7 * y) * sin(21 * y - 8 * z) * cos(15 * z + 8 * x) +
      0.004 * cos(43 * x - 17 * y) * sin(32 * z + 29 * y) +
      0.0025 * cos(81 * z + 57 * x + 40 * y)
    const k = (relief + undulation) * smoothRange(0, 0.11, u) * smoothRange(1, 0.69, u)
    q.z += a * k
    q.y += b * k
    return q
  }
  const skinning = (p, u, v) => {
    if (u < 0.37) return ['Skull', 'Jaw', smoothRange(0.038, -0.16, p.y) * smoothRange(0.352, 0.108, u)]
    if (p.x < 0.27) return ['Skull', 'Back', smoothRange(0.18, 0.27, p.x)]
    if (p.x < 0.66) return ['Back', 'Keel', smoothRange(0.27, 0.66, p.x)]
    return ['Keel', 'Tail', smoothRange(0.66, 0.994, p.x)]
  }
  const n = [28, 72, 158][level],
    sides = [36, 92, 186][level]
  // Compare predicted screen-space chord error with the analytic surface,
  // independently of the number of triangles contributed by the teeth and fins.
  if (diagnostic) {
    const errors = []
    for (let i = 0; i < n; i += 2)
      for (let j = 0; j < sides; j += 2) {
        const a = skin(i / n, (j * tau) / sides),
          b = skin((i + 1) / n, ((j + 1) * tau) / sides)
        const mid = skin((i + 0.5) / n, ((j + 0.5) * tau) / sides)
        errors.push(a.lerp(b, 0.5).distanceTo(mid))
      }
    errors.sort((a, b) => a - b)
    diagnostic.deviation = errors[Math.floor(errors.length * 0.975)]
  }
  weighted(
    'Body',
    'Integument',
    patch(n, sides, (u, v) => skin(u, v * tau)),
    skinning,
  )
  // Raised wet vermilion and a separate darker root line.
  for (let [id, mat, offset, radius] of [
    ['Lip', 'Labial', 0, 0.034],
    ['Gum', 'Gingiva', 0.047, 0.024],
  ]) {
    const ring = patch(sides, level ? 18 : 8, (u, v) => {
      const t = u * tau,
        pt = rim(t),
        a = v * tau
      const tangent = rim(t + 0.001)
        .sub(rim(t - 0.001))
        .normalize()
      const inward = V(0.87, -0.38 * cos(t), -0.42 * sin(t))
      inward.addScaledVector(tangent, -tangent.dot(inward)).normalize()
      const up = V().crossVectors(inward, tangent).normalize()
      const rad = radius * (1 + 0.22 * cos(2 * t) - 0.17 * cos(t) + 0.105 * sin(17 * t) + 0.036 * cos(71 * t))
      return pt
        .addScaledVector(inward, offset + rad * cos(a))
        .addScaledVector(up, rad * sin(a) * 1.19 + offset * 0.46)
    })
    weighted(id, mat, ring, dental)
  }
  weighted(
    'OralCavity',
    'Throat',
    patch(
      Math.ceil(n * 0.44),
      sides,
      (u, v) => {
        const t = v * tau,
          p = rim(t),
          f = 1 - u * 0.985
        const x = mix(p.x, 0.096, smooth(u)) + 0.103 * sin(u * PI)
        const ridges = (0.011 * sin(25 * t + sin(u * 7)) + 0.009 * sin(46 * u + 3 * t)) * sin(u * PI)
        return V(x, p.y * f - 0.028 * u + ridges * cos(t), p.z * f + ridges * sin(t))
      },
      { flip: true },
    ),
    dental,
  )
  ball('Pharynx', 'Pore', 'Skull', V(0.117, -0.034, 0), [0.021, 0.098, 0.111])
  ball('Tongue', 'Gingiva', 'Jaw', V(-0.389, -0.298, 0), [0.296, 0.085, 0.195], [0, 0, 9])
  // Two staggered rows with separate crown angles, base diameters and inward hooks.
  for (const lower of [false, true]) {
    const sign = lower ? 1 : -1,
      arc = lower ? PI : 0,
      teeth = [],
      roots = []
    for (let row = 0; row < (level === 2 ? 2 : 1); row++) {
      const count = (lower ? 29 : 31) - row * 9
      for (let j = 0; j < count; j++) {
        const f = ((j + 0.22 * random()) / (count - 1) - 0.5) * 2,
          t = arc + f * (lower ? 1.39 : 1.424)
        const base = rim(t).add(V(0.015 + 0.047 * row, 0.007 * sign, -0.014 * sin(t)))
        const len =
          (0.165 + 0.203 * random() ** 1.44 + 0.036 * cos(j * 2.14)) *
          (1 - 0.72 * abs(f) ** 1.63) *
          (lower ? 1.12 : 1) *
          (row ? 0.7 : 1)
        const size = (0.01 + 0.014 * random()) * (1 - 0.22 * abs(f)) * (row ? 0.6 : 1)
        const drift = random() * 0.051 - 0.025
        const point = (k) =>
          base
            .clone()
            .add(
              V(
                len * k * (-0.018 + 0.363 * k * k),
                len * sign * k * (1 - 0.26 * abs(f)),
                k * (drift - sin(t) * len * (0.46 + 0.175 * k)),
              ),
            )
        teeth.push(
          tube(point, [size, size * 0.86, size * 0.59, size * 0.285, 0.00058], level ? 12 : 5, level ? 9 : 5),
        )
        if (!row) roots.push(tube((u) => point(u * 0.105), [size * 1.62, size * 1.35, size * 0.82], 4, 7))
      }
    }
    mesh(lower ? 'MandibularTeeth' : 'MaxillaryTeeth', 'Enamel', lower ? 'Jaw' : 'Skull', combine(teeth))
    mesh(lower ? 'LowerRoots' : 'UpperRoots', 'Gingiva', lower ? 'Jaw' : 'Skull', combine(roots))
  }

  // Sculpted orbital folds, iris ring and a glossy lens. Eye placement follows the cheek.
  for (const [side, sig] of [
    ['L', 1],
    ['R', -1],
  ]) {
    const eye = skin(0.282, sig * 0.686),
      axis = V(-0.51, 0.36, 0.79 * sig).normalize()
    const horizontal = V()
        .crossVectors(V(0, 1, 0), axis)
        .normalize(),
      vertical = V().crossVectors(axis, horizontal)
    const center = eye.clone().addScaledVector(axis, 0.016),
      eyeBone = 'Eye_' + side
    const ring = (pos, r, thick, eyelid = false) =>
      patch(level ? 72 : 24, level ? 12 : 7, (u, v) => {
        const t = u * tau,
          a = v * tau,
          k = eyelid ? 1 + 0.051 * sin(5 * t) + 0.04 * cos(13 * t) : 1
        const incline = eyelid ? 0.78 : 1
        return pos
          .clone()
          .addScaledVector(horizontal, cos(t) * (r * k + thick * cos(a)))
          .addScaledVector(vertical, sin(t) * (r * k + thick * cos(a)) * incline)
          .addScaledVector(axis, thick * sin(a))
      })
    mesh('Socket_' + side, 'Integument', 'Skull', ring(eye, 0.106, 0.038, true))
    mesh('Lid_' + side, 'Orbit', 'Skull', ring(center, 0.081, 0.015, true))
    ball('EyeGlass_' + side, 'Cornea', eyeBone, center, [0.075, 0.075, 0.075])
    mesh('Iris_' + side, 'Iris', eyeBone, ring(center.clone().addScaledVector(axis, 0.058), 0.046, 0.0043))
    const slit = (u) => skin(0.407 + 0.025 * sin(u * PI), sig * (1.17 + u * 0.754)).add(V(0, 0, sig * 0.009))
    mesh('Gill_' + side, 'Pore', 'Skull', tube(slit, [0.001, 0.011, 0.022, 0.018, 0.001]))
    mesh(
      'GillCover_' + side,
      'Integument',
      'GillPump',
      tube((u) => slit(u).add(V(-0.019, 0, 0.011 * sig)), [0.003, 0.02, 0.029, 0.018, 0.001]),
    )
    if (level) {
      const sense = [],
        lateral = []
      for (let j = 0; j < 22; j++) {
        const pt = skin(0.092 + 0.141 * random(), sig * (0.65 + 1.58 * random()))
        const k = 0.002 + 0.004 * random()
        sense.push(
          tube((u) => pt.clone().add(V(-k * u, 0.001 * u, sig * k * u)), [k * 1.31, k, k * 0.48], 3, 7),
        )
      }
      for (let j = 0; j < 19; j++) {
        const pt = skin(0.46 + 0.014 * j, sig * (1.435 + 0.023 * sin(j * 0.8)))
        lateral.push(tube((u) => pt.clone().add(V(0.004 * u, 0, 0.009 * sig * u)), [0.009, 0.006, 0.002], 3, 7))
      }
      mesh('Canals_' + side, 'Pore', 'Skull', combine(sense))
      weighted('SensoryLine_' + side, 'Cartilage', combine(lateral), (p) => skinning(p, 0.6, 0))
    }
  }
  function fan(id, parent, count, point) {
    const shell = patch(
      level ? 31 : 10,
      count * (level ? 12 : 3),
      (u, v) => {
        const k = u * (1 - 0.11 * (0.5 - 0.5 * cos(tau * v * count)) * u ** 2)
        return point(k, v, 0.006 * sin(v * tau * count) * u)
      },
      { wrap: false },
    )
    mesh(id + 'Web', 'Web', parent, shell)
    const rays = []
    for (let i = 0; i <= count; i++) {
      const length = 0.98 + 0.047 * random(),
        radius = (i === 0 ? 0.015 : 0.01) * (0.8 + 0.36 * random())
      rays.push(
        tube(
          (u) => point(u * length, i / count, 0),
          [radius * 1.2, radius, 0.007, 0.003, 0.0008],
          level ? 18 : 6,
          7,
        ),
      )
      if (level === 2 && i < count)
        rays.push(
          tube((u) => point(0.59 + 0.38 * u, (i + u * 0.51) / count, 0.004), [0.004, 0.003, 0.001], 8, 5),
        )
    }
    mesh(id + 'Rays', 'Cartilage', parent, combine(rays))
  }
  fan('Caudal', 'Tail', 12, (u, v, d) =>
    V(
      0.912 + u * (0.559 - 0.183 * (2 * v - 1) ** 2 + 0.028 * sin(20 * v)),
      0.073 + (0.061 + 0.299 * u) * (2 * v - 1) + 0.034 * sin(u * PI),
      0.075 * sin(3 * u) + d,
    ),
  )
  fan('Dorsal', 'Keel', 9, (u, v, d) =>
    V(
      0.444 + 0.36 * v + u * (0.185 + 0.093 * v),
      0.392 - 0.309 * v + u * (0.246 - 0.157 * v + 0.043 * sin(v * PI)),
      0.038 * sin(u * PI) + d,
    ),
  )
  fan('Anal', 'Keel', 7, (u, v, d) =>
    V(0.54 + 0.304 * v + u * (0.164 + 0.103 * v), -0.209 + 0.199 * v - u * (0.142 + 0.039 * sin(v * PI)), d),
  )
  for (const [side, sig] of [
    ['L', 1],
    ['R', -1],
  ]) {
    fan('Pectoral_' + side, 'Fin_' + side, 10, (u, v, d) =>
      V(
        0.045 + 0.081 * v + (0.53 - 0.36 * v + 0.076 * sin(v * PI)) * u,
        -0.058 - 0.085 * v + (0.064 - 0.399 * v - 0.015 * sin(5 * v)) * u,
        sig * (0.433 + 0.172 * sin(u * 2.43) + 0.068 * u * v + d),
      ),
    )
    ball(
      'FinBase_' + side,
      'Integument',
      'Fin_' + side,
      V(0.096, -0.117, sig * 0.462),
      [0.168, 0.089, 0.082],
      [0, 0, -23],
    )
  }
  // The stalk has spatially blended attachment at both ends. Child geometry and light follow the esca.
  const stalk = sweep(
    [
      [-0.254, 0.516, 0],
      [-0.318, 0.826, 0.013],
      [-0.51, 1.079, 0.028],
      [-0.788 * lure, 1.146, -0.013],
      [-1.018 * lure, 1.001, 0],
      p3(light),
    ],
    [0.054, 0.023, 0.013, 0.012, 0.012, 0.031],
    level ? 92 : 24,
    level ? 18 : 8,
  )
  weighted('Illicium', 'Integument', stalk, (p, u) =>
    u < 0.3
      ? ['Skull', 'Rod', smoothRange(0.015, 0.151, u)]
      : u < 0.71
        ? ['Rod', 'Arch', smoothRange(0.316, 0.536, u)]
        : ['Arch', 'Lure', smoothRange(0.72, 0.94, u)],
  )
  ball('Esca', 'Bulb', 'Lure', light, [0.061, 0.087, 0.061])
  ball('Collar', 'Filament', 'Lure', light.clone().add(V(0.007, 0.067, 0)), [0.042, 0.067, 0.042])
  const threads = []
  for (let i = 0; i < 13; i++) {
    const a = (tau * i) / 13,
      l = 0.045 + 0.068 * random()
    threads.push(
      tube(
        (u) =>
          light
            .clone()
            .add(
              V(
                (0.036 + 0.023 * sin(u * 4)) * cos(a) + 0.026 * u * u,
                -0.026 - u * l,
                (0.036 + 0.023 * sin(u * 4)) * sin(a),
              ),
            ),
        [0.006, 0.003, 0.0006],
        10,
        6,
      ),
    )
  }
  mesh('Tendrils', 'Filament', 'Lure', combine(threads))
  node('Beacon', 'light', 'Lure', [-0.015, -0.041, 0.003], { color: '#68ffef', power: 0.158, light: 'point' })
  const clip = { name: 'Drift', fps: 30, end: 240, keys: {}, interpolation: 'monotone' }
  for (let i = 0; i <= clip.end; i += 4) {
    const t = (i / clip.end) * tau,
      breathe = sin(3 * t),
      beat = sin(5 * t + 0.2 * sin(t))
    const key = (id, r, p) => {
      ;(clip.keys[id] ??= []).push({ f: i, r, ...(p ? { p } : {}) })
    }
    key('Float', [2 * sin(t), 5 * sin(t), 2 * cos(t)], [0.02 * sin(t), 0.038 * sin(2 * t), 0.027 * cos(t)])
    key('Skull', [0, -1.48 * beat, 0.55 * breathe])
    key('Jaw', [0, 0, 0.8 + 3.3 * breathe + 6.5 * Math.max(0, sin(t)) ** 6])
    key('Back', [0, 4.2 * beat, 0])
    key('Keel', [0, 9 * sin(5 * t - 0.77), 2 * cos(2 * t)])
    key('Tail', [0, 17 * sin(5 * t - 1.79), 2 * sin(3 * t)])
    key('GillPump', [0, 0, 0], [0.235, -0.19 + 0.021 * breathe, 0])
    key('Rod', [3 * cos(2 * t), 0, 3 * sin(t * 2)])
    key('Arch', [2 * sin(t * 2), 2 * breathe, 4.5 * sin(2 * t - 0.97)])
    key('Lure', [5 * sin(t * 2 - 1.1), 4 * cos(t), 7 * cos(3 * t)])
    for (const [side, sig] of [
      ['L', 1],
      ['R', -1],
    ]) {
      key('Fin_' + side, [sig * 6 * cos(4 * t), sig * 11 * sin(4 * t + sig * 0.42), 5 * sin(4 * t - 1)])
      key('Eye_' + side, [2 * breathe, sig * 3.2 * sin(2 * t), 0])
    }
  }
  s.clips = [clip]
  return s
}
