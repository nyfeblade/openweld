// Based on the original Pelagic rig. See Pelagic-LICENSE.
import * as T from 'three'
import { readFileSync } from 'node:fs'
export function shark(s) {
  const { sin, cos, PI, pow, exp, min, max, abs, sqrt } = Math,
    TAU = PI * 2
  const v = (...a) => new T.Vector3(...a),
    lerp = (a, b, u) => a + (b - a) * u
  const sat = (x) => min(1, max(0, x))
  const smooth = (x) => sat(x) ** 2 * (3 - 2 * sat(x)),
    ramp = (a, b, x) => smooth((x - a) / (b - a))
  const rnd = (x) => Math.round(x * 1e6) / 1e6,
    vec = (p) => p.toArray().map(rnd)
  let seed = 28314
  function R() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const jitter = () => R() - 0.5
  const skinMat = (id, color, roughness = 0.5, extra = {}) =>
    (s.materials[id] = { color, roughness, metalness: 0, double: true, ...extra })
  function node(id, kind, parent, p = [0, 0, 0], extra = {}) {
    const n = { id, kind, parent, p: p.map(rnd), ...extra }
    s.nodes.push(n)
    return n
  }
  const names = [],
    origins = {}
  function bone(id, parent, x, y = 0, z = 0) {
    const pos = v(x, y, z)
    origins[id] = pos
    names.push(id)
    node(id, 'bone', parent, vec(pos.clone().sub(origins[parent] || v())))
  }
  bone('Swim', null, 0)
  bone('Chest', 'Swim', -0.77)
  bone('Skull', 'Chest', -1.55, 0.011)
  bone('Jaw', 'Skull', -1.808, -0.185)
  const spine = [
    ['Skull', -1.55],
    ['Chest', -0.77],
    ['Spine_A', -0.32],
    ['Spine_B', 0.14],
    ['Spine_C', 0.56],
    ['Spine_D', 0.93],
    ['Spine_E', 1.27],
    ['Keel', 1.56],
    ['Peduncle', 1.84],
    ['Tail', 2.02],
  ]
  for (let i = 2; i < spine.length; i++) bone(spine[i][0], spine[i - 1][0], spine[i][1])
  bone('Caudal_Upper', 'Tail', 2.17, 0.31)
  bone('Caudal_Lower', 'Tail', 2.13, -0.22)
  bone('Dorsal', 'Spine_A', -0.17, 0.41)
  bone('Dorsal_Second', 'Spine_E', 1.32, 0.19)
  bone('Anal', 'Spine_E', 1.39, -0.147)
  for (let z of [-1, 1]) {
    const side = z === 1 ? 'L' : 'R'
    bone('Pectoral_' + side, 'Chest', -0.87, -0.206, z * 0.382)
    bone('Wingtip_' + side, 'Pectoral_' + side, -0.49, -0.33, z * 0.84)
    bone('Pelvic_' + side, 'Spine_C', 0.68, -0.276, z * 0.145)
    bone('Eye_' + side, 'Skull', -2.132, 0.075, z * 0.294)
    for (let i = 0; i < 5; i++) bone('Gill_' + side + i, 'Chest', -1.55 + i * 0.133, 0.072, z * 0.407)
  }
  // Smooth cubic interpolation of measured sections. Values in metres.
  const form = [
    [-2.77, 0.023, 0.001, 0.001],
    [-2.753, 0.026, 0.044, 0.088],
    [-2.68, 0.038, 0.083, 0.157],
    [-2.55, 0.052, 0.13, 0.214],
    [-2.435, 0.033, 0.173, 0.248],
    [-2.29, 0.017, 0.233, 0.282],
    [-2.095, 0.014, 0.288, 0.319],
    [-1.86, 0.021, 0.334, 0.352],
    [-1.55, 0.017, 0.388, 0.392],
    [-1.18, 0.003, 0.429, 0.423],
    [-0.82, -0.012, 0.472, 0.437],
    [-0.38, -0.02, 0.49, 0.433],
    [-0.05, -0.026, 0.486, 0.405],
    [0.37, -0.036, 0.424, 0.341],
    [0.75, -0.043, 0.346, 0.263],
    [1.07, -0.047, 0.261, 0.192],
    [1.42, -0.05, 0.177, 0.134],
    [1.7, -0.052, 0.115, 0.104],
    [1.88, -0.044, 0.095, 0.094],
    [2.04, -0.015, 0.092, 0.081],
    [2.17, 0.021, 0.111, 0.064],
    [2.24, 0.044, 0.061, 0.021],
    [2.26, 0.047, 0.003, 0.002],
  ]
  function spline(rows, x) {
    if (x <= rows[0][0]) return rows[0].slice(1)
    const i = rows.findIndex((a) => a[0] > x)
    if (i < 0) return rows.at(-1).slice(1)
    const a = rows[max(0, i - 2)],
      b = rows[i - 1],
      c = rows[i],
      d = rows[min(rows.length - 1, i + 1)],
      span = c[0] - b[0],
      u = (x - b[0]) / span
    return b.slice(1).map((y, k) => {
      const l = k + 1
      const m = ((c[l] - a[l]) / (c[0] - a[0])) * span,
        n = ((d[l] - b[l]) / (d[0] - b[0])) * span
      return y + u * (m + u * (3 * (c[l] - y) - 2 * m - n + u * (2 * (y - c[l]) + m + n)))
    })
  }
  function axisWeights(x) {
    const i = spine.findIndex((a) => a[1] >= x)
    if (i === 0) return [['Skull', 1]]
    if (i === -1) return [['Tail', 1]]
    const [a, left] = spine[i - 1],
      [b, right] = spine[i]
    const f = smooth((x - left) / (right - left))
    return [
      [a, 1 - f],
      [b, f],
    ]
  }
  const weights = (a, b, u) => [
    [a, 1 - u],
    [b, u],
  ]
  function grid(id, mat, M, N, at, bind, flip = false) {
    const vertices = [],
      indices = [],
      uv = [],
      rows = []
    for (let i = 0; i <= M; i++)
      for (let j = 0; j <= N; j++) {
        const p = at(i / M, j / N, i, j),
          k = i * (N + 1) + j
        vertices.push(...vec(p))
        uv.push(rnd(sat((p.x + 2.8) / 5.2)), rnd(sat((p.y + 0.72) / 1.52)))
        const bones = bind(p, i / M, j / N)
        rows.push(bones.filter(([, x]) => x > 0.000001).map(([id, x]) => [names.indexOf(id), rnd(x)]))
        if (i && j) {
          const a = k - N - 2,
            b = k - 1,
            c = k,
            d = k - N - 1
          if (flip) indices.push(a, c, b, a, d, c)
          else indices.push(a, b, c, a, c, d)
        }
      }
    const geo = { type: 'mesh', vertices, indices, uv }
    const n = node(id, 'mesh', null, [0, 0, 0], { geo, mat, skin: { bones: names, weights: rows } })
    return n
  }
  function sphere(id, mat, c, size, parent = 'Skull', rot = [0, 0, 0]) {
    const off = c.clone().sub(origins[parent])
    node(id, 'mesh', parent, vec(off), {
      geo: { type: 'sphere', radius: 1, segments: 28 },
      s: size.map(rnd),
      mat,
      r: rot,
    })
  }
  function pipe(id, mat, path, sizes, bind, n = 8) {
    const rings = path.map((p, i) => {
      const d = path[min(path.length - 1, i + 1)]
        .clone()
        .sub(path[max(i - 1, 0)])
        .normalize()
      const x = v()
          .crossVectors(d, abs(d.z) < 0.92 ? v(0, 0, 1) : v(0, 1, 0))
          .normalize(),
        y = v().crossVectors(d, x)
      return [p, x, y]
    })
    grid(
      id,
      mat,
      path.length - 1,
      n,
      (f, t, i) => {
        const [p, x, y] = rings[i],
          a = t * TAU
        return p
          .clone()
          .addScaledVector(x, sizes[i] * cos(a))
          .addScaledVector(y, sizes[i] * sin(a))
      },
      bind,
      true,
    )
  }
  const seq = (N, fn) => Array.from({ length: N + 1 }, (_, i) => fn(i / N, i))
  const gx = (i, y) =>
    -1.548 + i * 0.125 + (0.052 + 0.005 * i) * sin((0.19 - y) * 6.1) + y * 0.185 + 0.0025 * cos(i + 38 * y)
  const gh = (i) => [0.18 + 0.014 * sin(i * 1.11) - 0.007 * i, -0.198 + i * 0.016]
  function gillD(x, y) {
    let z = 0
    if (x < -1.62 || x > -0.79) return 0
    for (let k = 0; k < 5; k++) {
      const [a, b] = gh(k),
        u = (a - y) / (a - b)
      if (u <= 0 || u >= 1) continue
      const t = x - gx(k, y)
      z += (0.018 * exp(-((t + 0.032) ** 2) / 0.0014) - 0.021 * exp((-t * t) / 0.000115)) * sin(PI * u) ** 0.7
    }
    return z
  }
  function contour(x, y, sgn, sculpt = true) {
    const [cy, h, w] = spline(form, x)
    const z = w * sqrt(max(0.0, 1 - ((y - cy) / h) ** 2))
    const f = exp(-(((x + 2.132) / 0.067) ** 2 + ((y - 0.075) / 0.052) ** 2))
    const ridge = exp(-(((x + 2.122) / 0.125) ** 2 + ((y - 0.125) / 0.06) ** 2))
    const lateral = 0.006 * exp(-(((y - 0.069) / 0.051) ** 2)) * ramp(-1.7, -0.85, x) * ramp(2, 1.24, x)
    return v(
      x,
      y,
      sgn * (z + (sculpt ? -0.017 * f + 0.011 * ridge + gillD(x, y) + lateral : 0) * ramp(0.0, 0.12, z)),
    )
  }
  const jawX = -2.518,
    hinge = -1.82
  const mx = (u) => lerp(jawX, hinge, u * (0.05 + 0.95 * u))

  function iX(u) {
    if (u < 60 / 525) return -2.77 + ((jawX + 2.77) * u * 525) / 60
    return jawX + ((2.26 - jawX) * (u * 525 - 60)) / 465
  }
  function mouth(x) {
    const [cy, h] = spline(form, x)
    if (x <= jawX) return cy - h
    const u = sat((x - jawX) / (hinge - jawX)),
      a = spline(form, jawX)
    const m =
      lerp(a[0] - a[1], -0.212, u) - 0.004 * sin(PI * u) - 0.003 * sin(4 * PI * u) + 0.003 * sin(9 * u) * u
    return max(cy - h, m)
  }
  function gap(x) {
    const u = sat((x - jawX) / (hinge - jawX))
    return (0.023 - 0.011 * u + 0.001 * sin(2 * PI * u)) * ramp(hinge, hinge - 0.21, x)
  }
  function jawShape(pt, x, t) {
    const u = sat((x - jawX) / (hinge - jawX))
    const amount = ramp(hinge, hinge - 0.112, x)
    const atFront = exp((-u * u) / 0.11)
    pt.x += amount * (0.035 + 0.061 * (1 - cos(t * PI * 0.47))) * atFront
    pt.y -= gap(x) + (0.049 + 0.01 * atFront) * sin((t * PI) / 2) * atFront
    pt.z *= 1 + amount * (0.024 - 0.032 * atFront)
    return pt
  }
  const mouthAngle = (x) => {
    const [cy, ry] = spline(form, x)
    return lerp(Math.acos(clamp((mouth(x) - cy) / ry, -1, 1)), 1.77, ramp(-1.82, -1.6, x))
  }
  const clamp = (x, a, b) => min(b, max(a, x))
  function lip(x, sgn, lower = false) {
    const pt = contour(x, mouth(x), sgn)
    if (lower) jawShape(pt, x, 0)
    return pt
  }
  function skinWeight(p, u, t, lower = false) {
    if (lower && p.x < hinge + 0.01) return weights('Skull', 'Jaw', ramp(hinge + 0.01, hinge - 0.122, p.x))
    return axisWeights(p.x)
  }
  skinMat('Hide', '#ffffff', 0.48)
  skinMat('Mantle', '#56636b', 0.5)
  skinMat('Ivory', '#a5998b', 0.48)
  skinMat('Throat', '#171519', 0.54)
  skinMat('Mucosa', '#593e3d', 0.38)
  skinMat('Lips', '#b5ada1', 0.46)
  skinMat('Socket', '#20252b', 0.38)
  skinMat('Orbit', '#3a3b37', 0.25)
  skinMat('Cornea', '#080e10', 0.068, { clearcoat: 1, clearcoatRoughness: 0.04 })
  skinMat('Reflection', '#92b9c5', 0.17)
  skinMat('Rim', '#435459', 0.52)
  skinMat('Gill', '#1e1c23', 0.5)
  skinMat('Fold', '#89837e', 0.52)
  skinMat('Pores', '#505457', 0.65)
  skinMat('Pale', '#6e7477', 0.52)
  skinMat('Tip', '#393d42', 0.56)
  for (const sign of [1, -1]) {
    const side = sign > 0 ? 'L' : 'R'
    grid(
      'Flank_' + side,
      'Hide',
      525,
      112,
      (u, t) => {
        const x = iX(u),
          [cy, h] = spline(form, x)
        return contour(x, cy + h * cos(mouthAngle(x) * t), sign)
      },
      skinWeight,
      sign > 0,
    )
    grid(
      'Belly_' + side,
      'Hide',
      465,
      39,
      (u, t) => {
        const x = jawX + (2.26 - jawX) * u * (1 - 0.95 * Math.exp(-u * 15) * ramp(0.138, 0.064, u)),
          [cy, h] = spline(form, x),
          m = mouthAngle(x)
        const pt = contour(x, cy + h * cos(m + (PI - m) * t), sign)
        jawShape(pt, x, t)
        return pt
      },
      (p, u, t) => skinWeight(p, u, t, true),
      sign > 0,
    )
    for (let lower of [false, true]) {
      const id = (lower ? 'Lower' : 'Upper') + side
      const bind = (p, u, t) => skinWeight(p, u, t, lower)
      grid(
        'Gum_' + id,
        'Mucosa',
        85,
        8,
        (u, t) => {
          const x = mx(u)
          const pt = lip(x, sign, lower)
          pt.z *= 1 - 0.34 * t
          pt.x += 0.043 * t * (1 - u) ** 2
          pt.y += sin(t * PI) * 0.01 * (lower ? 1 : -1) * ramp(hinge, hinge - 0.128, x)
          return pt
        },
        bind,
      )
      pipe(
        'Lip_' + id,
        lower ? 'Lips' : 'Fold',
        seq(68, (u) => lip(mx(u), sign, lower)),
        seq(
          68,
          (u) =>
            0.0014 +
            (0.0068 + 0.0018 * sin(13 * u + 0.8) + 0.0009 * cos(28 * u) + 0.0011 * sin(47 * u)) *
              (1 - u) ** 0.65,
        ),
        bind,
      )
      // Space crowns by distance around each dental arch.
      const distances = [0]
      let old = lip(jawX, sign, lower)
      for (let k = 1; k <= 420; k++) {
        const pt = lip(mx(k / 420), sign, lower)
        distances.push(distances[k - 1] + pt.distanceTo(old))
        old = pt
      }
      for (let i = 0; i < 15; i++) {
        const offset = (i + (lower ? 0.63 : 0.52) + 0.1 * jitter()) / 15
        const distance = (1.21 - 0.24 * offset) * offset * distances[420] * 0.85
        const u = distances.findIndex((s) => s >= distance) / 420,
          x = mx(u),
          base = lip(x, sign, lower),
          d = lower ? 1 : -1
        const along = lip(x + 0.002, sign, lower)
          .sub(base)
          .normalize()
        const inside = v(sign * along.z, 0, -sign * along.x).normalize()
        const width = (0.021 + 0.006 * R()) * (1 - offset * 0.41) * (lower ? 0.69 : 1),
          len = (lower ? 0.03 : 0.04) * (0.76 + R() * 0.51) * (1 - 0.59 * offset)
        base.addScaledVector(inside, (lower ? 0.032 : 0.023) + 0.008 * R())
        base.y -= d * (lower ? 0.008 : 0.005)
        const local = lower ? 'Jaw' : 'Skull'
        const rake = 0.004 + 0.011 * offset + 0.008 * jitter()
        const verts = [],
          indices = [],
          N = 10
        for (let j = 0; j <= 7; j++) {
          const t = j / 7
          const center = base
            .clone()
            .addScaledVector(along, rake * t * t)
            .addScaledVector(inside, 0.009 * t * t)
          center.y += d * len * t
          for (let k = 0; k < N; k++) {
            const a = (TAU * k) / N
            const pt = center
              .clone()
              .addScaledVector(along, cos(a) * width * (1 - 0.987 * t) ** 0.91)
              .addScaledVector(inside, sin(a) * 0.0061 * (1 - 0.92 * t))
            verts.push(...vec(pt.sub(origins[local])))
            if (j) {
              const b = j * N + k,
                c = j * N + ((k + 1) % N)
              indices.push(b - N, b, c, c, c - N, b - N)
            }
          }
        }
        node('Tooth_' + id + i, 'mesh', local, [0, 0, 0], {
          mat: 'Ivory',
          geo: { type: 'mesh', vertices: verts, indices },
        })
      }
    }
    grid(
      'Mouth_' + side,
      'Throat',
      92,
      32,
      (u, t) => {
        const x = mx(u)
        const pt = lip(x, sign).lerp(lip(x, sign, true), t)
        const recess = sin(PI * t) ** 0.68
        pt.x += 0.22 * (1 - u) ** 1.65 * recess
        pt.z *= 0.68 - 0.34 * recess
        return pt
      },
      (p, u, t) => weights('Skull', 'Jaw', t * ramp(hinge + 0.01, hinge - 0.142, p.x)),
    )
    for (const lower of [0, 1])
      grid(
        'Palate_' + side + lower,
        'Throat',
        54,
        6,
        (u, t) => {
          const pt = lip(mx(u), sign, !!lower)
          pt.z *= t * 0.87
          pt.x += 0.031 * (1 - u) ** 2
          return pt
        },
        (p, u, t) => skinWeight(p, u, t, !!lower),
      )
    // Lip folds and trailing creases at the jaw hinge.
    for (const lower of [false, true]) {
      const line = seq(58, (u) => {
        const x = lerp(jawX + 0.019, hinge - 0.002, u),
          pt = lip(x, sign, lower)
        pt.y += (lower ? -1 : 1) * 0.01 * Math.sin(PI * (0.09 + u * 0.89))
        pt.z += sign * 0.0018
        return pt
      })
      pipe(
        'Crease_' + side + lower,
        'Pale',
        line,
        seq(58, (u) => 0.00035 + 0.0041 * Math.sin(PI * u) ** 0.65),
        (p) => skinWeight(p, 0, 0, lower),
      )
    }
    const e = contour(-2.132, 0.075, sign, false)
    e.z -= 0.003 * sign
    sphere('Socket_' + side, 'Socket', e, [0.055, 0.045, 0.023], 'Skull', [1, sign * -10, 0])
    sphere(
      'Sclera_' + side,
      'Orbit',
      e.clone().add(v(-0.004, 0, sign * 0.009)),
      [0.045, 0.039, 0.026],
      'Eye_' + side,
    )
    sphere(
      'Iris_' + side,
      'Cornea',
      e.clone().add(v(-0.009, 0.002, sign * 0.018)),
      [0.035, 0.035, 0.024],
      'Eye_' + side,
    )
    sphere(
      'Glint_' + side,
      'Reflection',
      e.clone().add(v(-0.021, 0.021, sign * 0.036)),
      [0.007, 0.0028, 0.0015],
      'Eye_' + side,
    )
    const arch = seq(48, (t) => {
      const a = t * TAU,
        x = -2.132 + 0.054 * cos(a),
        y = 0.075 + 0.044 * sin(a)
      return contour(x, y, sign).add(v(0, 0, 0.006 * sign))
    })
    pipe(
      'Eyelid_' + side,
      'Rim',
      arch,
      seq(48, (u) => 0.003 + 0.004 * (0.5 + 0.5 * sin(u * TAU))),
      () => [['Skull', 1]],
    )
    const noz = contour(-2.57, -0.038, sign)
    sphere('Naris_' + side, 'Socket', noz, [0.047, 0.01, 0.009], 'Skull', [20 * sign, -sign * 18, 13])
    for (let i = 0; i < 5; i++) {
      const [a, b] = gh(i),
        row = 'Gill_' + side + i
      const line = (u, t) => {
        const y = lerp(a, b, u),
          x = gx(i, y) + t * sin(u * PI) ** 0.66
        return contour(x, y, sign, false).add(v(0, 0, sign * 0.007 * sin(PI * u)))
      }
      grid(
        'Cleft_' + side + i,
        'Gill',
        42,
        7,
        (t, u) => line(t, lerp(-0.021, 0.017, u)),
        (p, t, u) => weights('Chest', row, sin(t * PI) ** 0.7),
      )
      grid(
        'Operculum_' + side + i,
        'Hide',
        42,
        11,
        (t, u) => {
          const pt = line(t, lerp(-0.067, -0.006, u))
          pt.z += sign * sin(t * PI) ** 0.81 * (0.022 * sin(2.15 * u) + 0.001)
          return pt
        },
        (p, t, u) => weights('Chest', row, u * sin(t * PI)),
      )
    }
  }

  function foil(id, mat, sections, fn, bind, flip = false) {
    grid(
      id,
      mat,
      54,
      36,
      (u, t) => {
        const [lead, trail, y, width] = spline(sections, u)
        const a = (1 - cos(t * TAU)) / 2,
          x = lerp(lead, trail, a),
          b = width * sin(t * TAU) * (1.23 - 0.66 * a)
        return fn(x, y, b, u, a)
      },
      bind,
      flip,
    )
  }
  const vert = (x, y, b) => v(x, y, b)
  foil(
    'First_dorsal',
    'Mantle',
    [
      [0, -0.55, 0.382, 0.406, 0.083],
      [0.147, -0.43, 0.33, 0.5, 0.058],
      [0.31, -0.34, 0.196, 0.568, 0.042],
      [0.56, -0.188, 0.149, 0.72, 0.034],
      [0.82, -0.019, 0.15, 0.896, 0.022],
      [0.96, 0.103, 0.17, 0.971, 0.011],
      [1, 0.165, 0.171, 0.976, 0.001],
    ],
    vert,
    (p, u) => weights('Spine_A', 'Dorsal', ramp(0.04, 0.32, u)),
  )
  foil(
    'Second_dorsal',
    'Mantle',
    [
      [0, 1.151, 1.549, 0.116, 0.037],
      [0.38, 1.238, 1.473, 0.177, 0.024],
      [0.68, 1.322, 1.432, 0.233, 0.013],
      [1, 1.411, 1.42, 0.279, 0.001],
    ],
    vert,
    (p, u) => weights('Spine_E', 'Dorsal_Second', ramp(0, 0.42, u)),
  )
  foil(
    'Ventral',
    'Pale',
    [
      [0, 1.201, 1.58, -0.168, 0.037],
      [0.36, 1.292, 1.517, -0.231, 0.02],
      [0.66, 1.384, 1.493, -0.281, 0.011],
      [1, 1.507, 1.514, -0.341, 0.001],
    ],
    vert,
    (p, u) => weights('Spine_E', 'Anal', ramp(0, 0.46, u)),
    true,
  )
  for (const sign of [1, -1]) {
    const side = sign > 0 ? 'L' : 'R',
      pec = 'Pectoral_' + side,
      tip = 'Wingtip_' + side
    const sections = [
      [0, -1.2, -0.438, 0.18, 0.084],
      [0.17, -1.074, -0.425, 0.45, 0.074],
      [0.33, -0.956, -0.37, 0.65, 0.053],
      [0.6, -0.747, -0.245, 0.965, 0.04],
      [0.808, -0.533, -0.172, 1.218, 0.027],
      [0.941, -0.33, -0.135, 1.382, 0.015],
      [1, -0.138, -0.127, 1.453, 0.002],
    ]
    foil(
      'Pectoral_fin_' + side,
      'Mantle',
      sections,
      (x, z, b, u, a) => v(x, -0.214 - 0.422 * u ** 1.36 + 0.064 * sin(PI * u) + a * 0.055 * u + b, z * sign),
      (p, u) =>
        u < 0.29 ? weights('Chest', pec, ramp(0, 0.21, u)) : weights(pec, tip, ramp(0.39, 0.865, u)),
      sign > 0,
    )
    foil(
      'Pelvic_fin_' + side,
      'Pale',
      [
        [0, 0.445, 1.08, 0.052, 0.047],
        [0.38, 0.585, 1.02, 0.184, 0.041],
        [0.71, 0.764, 1.005, 0.31, 0.023],
        [1, 0.989, 0.997, 0.394, 0.002],
      ],
      (x, z, b, u) => v(x, -0.286 - 0.132 * u + 0.02 * sin(PI * u) + b, z * sign),
      (p, u) => weights('Spine_C', 'Pelvic_' + side, ramp(0.02, 0.41, u)),
      sign > 0,
    )
    foil(
      'Lateral_keel_' + side,
      'Hide',
      [
        [0, 1.345, 2.187, 0.042, 0.047],
        [0.48, 1.49, 2.13, 0.104, 0.033],
        [0.83, 1.679, 2.058, 0.143, 0.014],
        [1, 1.932, 1.953, 0.167, 0.001],
      ],
      (x, z, b, u) => v(x, -0.046 + b, z * sign),
      (p) => axisWeights(p.x),
      sign > 0,
    )
  }
  foil(
    'Upper_crescent',
    'Mantle',
    [
      [0, 1.89, 2.231, -0.007, 0.089],
      [0.088, 1.96, 2.305, 0.093, 0.084],
      [0.33, 2.07, 2.403, 0.317, 0.061],
      [0.61, 2.28, 2.543, 0.582, 0.038],
      [0.79, 2.429, 2.641, 0.758, 0.024],
      [0.86, 2.507, 2.646, 0.822, 0.021],
      [0.88, 2.532, 2.63, 0.843, 0.02],
      [0.902, 2.555, 2.687, 0.866, 0.016],
      [0.968, 2.648, 2.748, 0.934, 0.009],
      [1, 2.747, 2.756, 0.96, 0.001],
    ],
    vert,
    (p, u) =>
      u < 0.18
        ? weights('Peduncle', 'Tail', ramp(0, 0.12, u))
        : weights('Tail', 'Caudal_Upper', ramp(0.24, 0.77, u)),
  )
  foil(
    'Lower_crescent',
    'Mantle',
    [
      [0, 1.894, 2.245, 0.022, 0.084],
      [0.11, 1.961, 2.258, -0.111, 0.079],
      [0.3, 2.023, 2.287, -0.252, 0.058],
      [0.52, 2.115, 2.333, -0.427, 0.038],
      [0.8, 2.273, 2.422, -0.63, 0.018],
      [0.948, 2.383, 2.48, -0.719, 0.009],
      [1, 2.491, 2.503, -0.735, 0.001],
    ],
    vert,
    (p, u) =>
      u < 0.18
        ? weights('Peduncle', 'Tail', ramp(0, 0.12, u))
        : weights('Tail', 'Caudal_Lower', ramp(0.18, 0.72, u)),
    true,
  )
  // Countershading pattern stored on the actual mesh. Texture coordinates
  // are shared between the body and movable gill covers.

  s.materials.Hide.map =
    'data:image/jpeg;base64,' + readFileSync(new URL('./denticles.jpg', import.meta.url)).toString('base64')
  Object.assign(s.materials.Hide, {
    color: '#a9bdc4',
    roughness: 0.54,
    clearcoat: 0.16,
    clearcoatRoughness: 0.52,
  })
  Object.assign(s.materials.Mantle, { color: '#344e5a', roughness: 0.47 })
  Object.assign(s.materials.Reflection, { emissive: '#a2dedc', glow: 0.53 })
  Object.assign(s.materials.Gill, { color: '#271c24', roughness: 0.65 })
  const clip = s.clips[0]
  for (let i = 0; i <= clip.end; i += 2) {
    const t = i / clip.fps,
      phase = t * TAU * 0.56 + 0.35 * sin(t * 1.28) + 0.21 * sin(t * 0.51)
    const key = (id, r, p) => {
      ;(clip.keys[id] ??= []).push({ f: i, r: r.map(rnd), ...(p ? { p: p.map(rnd) } : {}) })
    }
    key(
      'Swim',
      [
        3.6 * sin(0.95 * t) + 2.4 * sin(phase - 0.88),
        2.6 * sin(phase + 0.79) + 6 * sin(t * 0.81),
        1.55 * sin(0.84 * t + 0.22),
      ],
      [0, 0.044 * sin(1.24 * t), 0.035 * sin(phase)],
    )
    key('Chest', [0, -1.43 * sin(phase + 0.55), 0])
    key('Skull', [0.3 * sin(phase), -1.27 * sin(phase + 0.46), 0.44 * sin(0.81 * t)])
    key('Jaw', [0, 0, 1.7 + 0.76 * sin(t * 3.71) + 4 * exp(-((t - 7.36) ** 2) / 0.71) + 0.28 * sin(phase)])
    for (let k = 2; k < spine.length; k++) {
      let a = [0, 0, 1.32, 2.49, 3.2, 4.24, 5.15, 6.88, 8.41, 14.7][k]
      const angle = phase - (k - 2) * 0.54
      key(spine[k][0], [0.52 * sin(angle), a * sin(angle), 0.52 * sin(phase * 0.6 - k * 0.36)])
    }
    key('Caudal_Upper', [3.4 * sin(phase - 4.17), -6 * sin(phase - 3.49), 0.84 * sin(phase)])
    key('Caudal_Lower', [-3 * sin(phase - 4.34), -6.6 * sin(phase - 3.31), -0.96 * sin(phase)])
    for (const id of ['Dorsal', 'Dorsal_Second', 'Anal'])
      key(id, [1.1 * sin(phase - 1), 0.69 * sin(phase), 0.47 * sin(phase - 1.35)])
    for (let sign of [-1, 1]) {
      const side = sign > 0 ? 'L' : 'R',
        w = sin(phase * 0.66 + sign)
      key('Pectoral_' + side, [sign * (3.2 * w + 4 * sin(0.73 * t) + 2), sign * 1.5 * w, 1.4 * sin(0.8 * t)])
      key('Wingtip_' + side, [sign * 3 * sin(phase * 0.66 + sign - 0.69), 0.33 * w, 2 * w])
      key('Pelvic_' + side, [sign * 3 * w, sign * 2 * w, 0])
      key('Eye_' + side, [0.8 * w, sign * 4 * sin(0.55 * t), 0])
      for (let k = 0; k < 5; k++) {
        const id = 'Gill_' + side + k,
          q = origins[id].clone().sub(origins.Chest),
          u = (sin(3.71 * t - k * 0.32) + 1) * 0.5
        q.z += sign * 0.012 * u
        key(id, [sign * 1.38 * u, sign * 1.4 * u, 0], vec(q))
      }
    }
  }
}
