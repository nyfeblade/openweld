import { Euler, Object3D, Vector3 } from 'three'
import { sample, transform } from '../../src/engine.js'
import { stage, series, random, pi, tau, sin, cos } from '../../src/collection/stage.js'
import { dusk } from '../../src/collection/music.js'
import { pngURI } from '../../src/realism/transfer.js'
import { noise, sequence, fabric } from './takes.js'

const clamp = (x) => Math.max(0, Math.min(1, x))
const bell = (x) => Math.exp(-x * x)
const fractal = (x, y) =>
  noise(x, y) +
  0.48 * noise(2 * x, 2 * y) +
  0.23 * noise(4 * x, 4 * y) +
  0.127 * noise(8 * x, 8 * y) +
  0.068 * noise(x * 16, y * 16)

// Stretched octaves form high cirrus above the valley. Bake to an emission
// texture once so the lake and the camera see the same cloud field.
function afterglow() {
  const n = 1024,
    data = new Uint8ClampedArray(4 * n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / n - 0.5) * 88,
        y = (j / n) * 25 - 1
      const heat = bell((y - 3.1) / 6.3),
        fall = clamp(y / 16)
      const halo = bell((x - 3.6) / 9) * bell((y - 4.7) / 5)
      const wind = fractal(x * 0.066, 1.13 * y + 0.08 * sin(x * 0.86) + 0.56 * noise(x * 0.22, y * 0.54))
      const cover = clamp((wind - 1.06) * 2.85) * clamp((y - 2.9) / 5)
      const light = clamp((wind - 0.91) * 4) * clamp((1.1 - wind) * 9) * heat
      data.set(
        [
          84 - 42 * fall + 131 * heat + 72 * halo - 76 * cover + 30 * light,
          75 + 41 * heat + 61 * halo - 43 * cover + 26 * light,
          114 - 42 * heat + 20 * halo - 19 * cover + 9 * light,
          255,
        ],
        4 * (j * n + i),
      )
    }
  return pngURI(data, n)
}

// Give each ridge a summit and a receding watershed. The close shot looks
// between the slopes, so sample more densely in the pass than at the margins.
function mountains({ mesh, ink }) {
  const size = 2048,
    rows = size / 4,
    pad = 6
  const pixels = new Uint8ClampedArray(size * size * 4)
  const stone = 'Alpenglow'
  const ranges = [
    // distance, span, relief, saddle, shadow, alpenglow
    [-24, 61, 6.2, 1.9, [147, 89, 91], [250, 169, 113]],
    [-16, 46, 3.82, 1.14, [94, 62, 92], [183, 110, 113]],
    [-10, 35, 2.33, 0.43, [52, 44, 72], [121, 79, 96]],
    [-7, 31, 1.36, 0.13, [31, 32, 55], [77, 56, 73]],
  ]
  for (const [layer, [z, width, high, base, dark, sun]] of ranges.entries()) {
    const xAt = (u) => {
      const s = 2 * u - 1
      return width * (0.26 * s + 0.24 * s ** 3)
    }
    const depth = high * 0.69 + 0.84
    const height = (x, v) => {
      const k = 60 * layer,
        r = (x * 47) / width
      const ridge =
        0.94 * bell((r + 8 - layer * 3.6) / 4) +
        0.84 * bell((r - 10 - layer * 1.7) / 4.7) +
        0.36 * bell((r + 17) / 6)
      const climb = clamp(Math.abs((r - 1.9) / 7))
      const runoff = (v * depth * 47) / width
      const spine = r + runoff * (0.21 * sin(1.25 * r + k) + 0.24 * (noise(1.4 * r, k + runoff) - 0.5))
      const crag = fractal(0.49 * spine, k + 11 + runoff * 0.76) - 0.91
      // Rotate successive octaves to break up parallel gullies.
      let a = 1.28 * spine + k + 0.52 * noise(r * 2, runoff * 2),
        b = 1.43 * runoff + noise(spine, k)
      let relief = 0,
        scale = 0.095
      for (let i = 0; i < 6; i++) {
        relief += scale * (0.4 - Math.abs(noise(a, b) * 2 - 1))
        const t = a * 1.67 + b * 1.25
        b = b * 1.67 - a * 1.25
        a = t
        scale *= 0.52
      }
      const summit =
        base + high * (0.39 * climb + 0.62 * ridge + (0.38 * crag + relief) * (0.51 + 0.68 * climb) + 0.018)
      return summit * (1 - v ** 1.14) - 0.24 * v
    }

    // Project the visible surface into elevation space first. Deriving the
    // normals on this grid keeps rock detail the same scale on steep slopes.
    const heights = new Float32Array(size * rows)
    const xs = Float32Array.from({ length: size }, (_, i) => xAt((i - pad) / (size - 1 - 2 * pad)))
    const dy = (base + high * 1.48 + 0.24) / (rows - 1 - 2 * pad)
    const yAt = (j) => (j - pad) * dy - 0.24
    const skyline = new Uint16Array(size)
    for (let i = 0; i < size; i++) {
      const x = xs[i]
      let j = 0
      let prev = -0.24
      // Work up from the foot of the ridge to keep the frontmost sample.
      for (let k = 0; k <= rows; k++) {
        const h = height(x, 1 - k / rows)
        while (j < rows && yAt(j) <= h) {
          const f = k ? (yAt(j) - prev) / (h - prev) : 0
          heights[j * size + i] = depth * (1 - (k - 1 + f) / rows)
          j++
        }
        prev = h
      }
      skyline[i] = j
      // Surface fractures are independent of the density of the mesh.
      for (let m = 0; m < j; m++) {
        const y = yAt(m)
        const a = ((x + 0.52 * y) * 20) / high + layer * 11
        const b = ((y - 0.35 * x) * 25) / high
        const grain = fractal(a + noise(b, a), b)
        heights[m * size + i] += 0.025 * high * (grain - 1)
      }
    }
    for (let i = 0; i < size; i++) {
      const x = xs[i],
        lightX = Math.tanh((2.6 - x) * 0.78)
      for (let j = 0; j < skyline[i]; j++) {
        const y = yAt(j)
        const slope = (d) => {
          const l = Math.max(0, i - d),
            r = Math.min(size - 1, i + d)
          const low = Math.max(0, j - d),
            upper = Math.min(rows - 1, j + d)
          const dx = (heights[j * size + l] - heights[j * size + r]) / (xs[r] - xs[l])
          const up = (heights[low * size + i] - heights[upper * size + i]) / ((upper - low) * dy)
          return (lightX * dx + 0.33 * up - 0.38) / Math.hypot(dx, up, 1)
        }
        const facing = 0.41 * slope(1) + 0.34 * slope(4) + 0.25 * slope(12)
        const light = clamp(0.15 + facing * 0.81)
        const snow = layer === 0 ? clamp((y - 5.1 + 0.6 * facing) * 1.48) * clamp(0.52 + facing) : 0
        const mist = bell(y / (0.58 + 0.106 * high)) * (1 - 0.21 * layer)
        const haze = bell((x - 2.8) / 5) * (1 - layer / 3) * (0.22 + 0.48 * mist)
        const offset = 4 * ((layer * rows + j) * size + i)
        for (let c = 0; c < 3; c++) {
          const value = dark[c] + light * (sun[c] - dark[c])
          pixels[offset + c] =
            value + snow * ([255, 211, 186][c] - value) + mist * [62, 38, 25][c] + haze * [83, 52, 24][c]
        }
        pixels[offset + 3] = 255
      }
      for (let j = skyline[i]; j < rows; j++) {
        const p = 4 * (layer * size * rows + j * size + i)
        pixels.copyWithin(p, p - size * 4, p - size * 4 + 4)
      }
    }
    const terrain = fabric(896, 26, (u, v) => {
      const x = xAt(u)
      return [x, height(x, v), z + 0.49 + depth * v]
    })
    for (let i = 0; i < terrain.uv.length / 2; i++) {
      const y = terrain.vertices[3 * i + 1]
      terrain.uv[2 * i] = +((pad + 0.5 + terrain.uv[2 * i] * (size - 1 - 2 * pad)) / size).toFixed(6)
      terrain.uv[2 * i + 1] = +((layer * rows + pad + 0.5 + (y + 0.24) / dy) / size).toFixed(6)
    }
    mesh('Range' + layer, stone, terrain)
  }
  ink(stone, '#ffffff', 1, { emissiveMap: pngURI(pixels, size), specularIntensity: 0 })
}

// A continuous halo avoids visible bands around the two light sources.
function falloff() {
  const n = 128,
    pixels = new Uint8ClampedArray(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const r = (Math.hypot((i % n) + 0.5 - n / 2, Math.floor(i / n) + 0.5 - n / 2) * 2) / n
    pixels.set([255, 255, 255, 255 * (0.7 * bell(r / 0.25) + 0.3 * bell(r / 0.52)) * clamp(4 - 4 * r)], 4 * i)
  }
  return pngURI(pixels, n)
}

function valley({ mesh, ink, mat, key, copies, group }, rand) {
  const sky = ink('Twilight', '#ffffff', 1.54, { emissiveMap: afterglow() })
  mesh('Stratus', sky, { type: 'plane', size: [88, 25], segments: 4 }, [0, 11.5, -36])
  key('Stratus', 0, { p: [-0.85, 11.5, -36] })
  key('Stratus', 16, { p: [0.85, 11.5, -36] })
  const sun = group('Sunset', [3.3, 4.86, -30])
  mesh('Sun', ink('Amber', '#ffd188', 6.4), { type: 'sphere', radius: 1.12, segments: 72 }, [0, 0, 0], sun)
  const halo = ink('Corona', '#ff993d', 0.55, { map: falloff(), additive: true, specularIntensity: 0 })
  mesh('SolarHalo', halo, { type: 'plane', size: [12, 12] }, [0, 0, 0.04], sun)
  key(sun, 0, { p: [3.3, 4.86, -30] })
  key(sun, 16, { p: [3.3, 4.27, -30] })

  mountains({ mesh, ink })
  // The trunk and 116 tapered limb sprays make one reusable fir crown.
  const vertices = [],
    indices = []
  function tip(...points) {
    const j = vertices.length / 3
    vertices.push(...points)
    indices.push(j, j + 1, j + 2)
  }
  tip(-0.016, -0.08, 0, 0.016, -0.08, 0, 0, 1.02, 0)
  tip(0, -0.08, -0.016, 0, -0.08, 0.016, 0, 1.02, 0)
  for (let j = 0; j < 116; j++) {
    const y = 0.09 + (0.91 * j) / 116,
      r = (0.032 + 0.14 * (1 - y)) * (0.44 + 0.66 * rand()),
      a = j * 2.39996
    tip(0, y - 0.07, 0, r * cos(a), y - r * rand(), r * sin(a), 0, y + 0.14 * (1 - y) + 0.021, 0)
  }
  const fir = { type: 'mesh', vertices, indices }
  for (const [i, sign, x, z, w, h, color] of [
    [0, -1, 1, -6.5, 14, 0.57, '#26223a'],
    [1, 1, 1.22, -5, 13, 0.76, '#1d1b30'],
    [2, -1, -1.93, -2.5, 11, 1.34, '#131729'],
    [3, 1, 4.27, -1.38, 10, 1.49, '#101426'],
  ]) {
    const pigment = ink('Woodland' + i, color, 0.63)
    const rise = (u) => 0.035 + (0.14 + 0.14 * noise(u * 12, i)) * Math.sqrt(u) * h
    mesh(
      'Shore' + i,
      pigment,
      fabric(110, 6, (u, v) => [
        x + sign * w * u,
        rise(u) * sin(v * pi) - 0.017,
        z + 1.87 * (v - 0.5) * Math.sqrt(u),
      ]),
    )
    const stand = series(425, () => {
      const u = rand(),
        s = (0.135 + 0.95 * rand() ** 2) * h * clamp(0.27 + u * 3.1)
      return {
        p: [x + sign * w * u, rise(u) * 0.49, z + 1.27 * (rand() - 0.5) * Math.sqrt(u)],
        s: [s, s, s],
        r: [0, rand() * 360, rand() * 9 - 4.5],
      }
    })
    copies('Spruce' + i, pigment, fir, stand)
  }
  mesh(
    'Lake',
    mat('Ripple', '#433a52', 0, 0.15, { water: true, ripple: 0.86, emissive: '#453449', glow: 0.54 }),
    { type: 'plane', segments: 4, size: [120, 138] },
    [0, 0, 0],
    null,
    [-90, 0, 0],
  )
}

// The paddler and the lamp have independent pivots on the rolling hull.
function crossing({ doc, mesh, mat, ink, group, key }) {
  const boat = group('Canoe', [-1.46, 0.015, 1])
  const wood = mat('Walnut', '#51281a', 0.06, 0.63, { double: true })
  const tar = mat('Pitch', '#1d1416', 0, 0.6, { double: true })
  const cane = mat('Cane', '#af7137', 0.04, 0.61, { double: true })
  const coat = mat('Canvas', '#32313f', 0, 0.87, { sheen: 0.43 })
  const skin = mat('Skin', '#864632', 0, 0.8)
  const bronze = mat('Bronze', '#a96b34', 0.64, 0.27)
  const oval = (id, m, parent, pos, size, r) =>
    mesh(id, m, { type: 'sphere', segments: 24, radius: 1 }, pos, parent, r, size)
  const tube = (id, m, parent, radius, ...points) =>
    mesh(id, m, { type: 'tube', radius, points, sides: 9, segments: 20 }, [0, 0, 0], parent)
  const hull = (u, v, side) => {
    const a = 2 * u - 1
    return [
      a * (1.12 + 0.104 * v),
      -0.128 + 0.296 * v + (0.093 + 0.087 * v) * a ** 6,
      side * 0.217 * (1 - a * a) * Math.sqrt(v),
    ]
  }
  for (let k = 0; k < 2; k++) {
    const side = k * 2 - 1
    for (let i = 0; i < 7; i++) {
      mesh(
        'Strake' + k + '_' + i,
        i === 6 ? tar : wood,
        fabric(58, 3, (u, v) => hull(u, (i + v) / 7, side)),
        [0, 0, 0],
        boat,
      )
      tube(
        'Seam' + k + '_' + i,
        i === 6 ? cane : tar,
        boat,
        i === 6 ? 0.012 : 0.0026,
        ...series(22, (j) => hull(j / 21, (i + 1) / 7, side)),
      )
    }
  }
  for (let i = 0; i < 9; i++) {
    const u = (i + 1) / 10
    tube(
      'Rib' + i,
      wood,
      boat,
      0.014,
      hull(u, 1, -1),
      hull(u, 0.45, -1),
      hull(u, 0, 1),
      hull(u, 0.45, 1),
      hull(u, 1, 1),
    )
  }
  for (const x of [-0.54, 0.34])
    mesh(x < 0 ? 'Seat' : 'Thwart', wood, { type: 'box', size: [0.147, 0.026, 0.333] }, [x, 0.157, 0], boat)
  const person = group('Fisher', [-0.51, 0.174, 0], boat)
  for (let i = 0; i < 2; i++) {
    const z = i ? 0.065 : -0.065
    oval('Thigh' + i, coat, boat, [-0.366, 0.21, z], [0.19, 0.061, 0.061], [0, 0, 4])
    oval('Trouser' + i, coat, boat, [-0.18, 0.128, z], [0.049, 0.139, 0.047], [0, 0, 15])
    oval('Boot' + i, tar, boat, [-0.125, 0.032, z], [0.083, 0.048, 0.048])
  }
  oval('Jacket', coat, person, [0.019, 0.168, 0], [0.116, 0.208, 0.113], [0, 0, -8])
  oval('Collar', tar, person, [0.068, 0.318, 0], [0.095, 0.049, 0.094])
  oval('Head', skin, person, [0.092, 0.406, 0], [0.073, 0.098, 0.071], [0, 0, -8])
  oval('Nose', skin, person, [0.158, 0.39, 0], [0.016, 0.021, 0.014])
  oval('Hair', tar, person, [0.065, 0.414, 0], [0.069, 0.085, 0.072])
  mesh(
    'Hat',
    cane,
    {
      type: 'loft',
      rings: [
        [0, 0.174, 0.174],
        [0.014, 0.174, 0.174],
        [0.079, 0.055, 0.055],
        [0.092, 0.016, 0.016],
      ],
      segments: 70,
    },
    [0.095, 0.446, 0],
    person,
    [0, 0, -9],
  )
  tube(
    'Brim',
    wood,
    person,
    0.004,
    ...series(43, (i) => {
      const a = (tau * i) / 42
      return [0.095 + 0.174 * cos(a), 0.45 - 0.027 * cos(a), 0.174 * sin(a)]
    }),
  )
  oval('Ear', skin, person, [0.091, 0.402, 0.071], [0.013, 0.024, 0.008])
  oval('Brow', tar, person, [0.139, 0.417, 0.048], [0.022, 0.006, 0.009], [0, 0, -14])
  oval('Eye', tar, person, [0.144, 0.406, 0.045], [0.008, 0.004, 0.007])
  oval('Beard', tar, person, [0.123, 0.351, 0], [0.05, 0.053, 0.058], [0, 0, -18])
  tube(
    'Hatcord',
    wood,
    person,
    0.003,
    [0.133, 0.427, 0.095],
    [0.136, 0.346, 0.055],
    [0.133, 0.329, 0],
    [0.13, 0.342, -0.063],
    [0.133, 0.427, -0.095],
  )
  for (let j = 0; j < 38; j++) {
    const a = (tau * j) / 38
    tube(
      'Straw' + j,
      wood,
      person,
      0.0014,
      [0.108, 0.53, 0],
      [0.096 + 0.174 * cos(a), 0.457 - 0.027 * cos(a), 0.174 * sin(a)],
    )
  }
  const stroke = group('Stroke', [0.248, 0.217, 0.256], person)
  tube('Shaft', cane, stroke, 0.013, [0.01, 0.16, -0.092], [0, 0, 0], [-0.024, -0.55, 0.29])
  oval('Blade', wood, stroke, [-0.023, -0.508, 0.27], [0.054, 0.154, 0.012], [-28, 0, 0])
  const hands = [
    [0.01, 0.148, -0.082],
    [0, -0.028, 0.012],
  ]
  hands.forEach(([x, y, z], i) => {
    oval('Hand' + i, skin, stroke, [x, y, z], [0.026, 0.03, 0.021])
    for (let j = 0; j < 4; j++)
      oval(
        'Grip' + i + '_' + j,
        skin,
        stroke,
        [x + 0.012, y + 0.012 * j - 0.018, z + 0.004],
        [0.019, 0.0068, 0.018],
        [0, 0, -12],
      )
    oval('Thumb' + i, skin, stroke, [x + 0.013, y + 0.017, z + 0.012], [0.02, 0.009, 0.01], [0, 0, -28])
  })
  // Solve each sleeve from shoulder to grip as the paddle swings.
  const sleeves = hands.map((b, i) => {
    const a = [0.034, 0.261, i ? 0.068 : -0.064]
    const sleeve = fabric(23, 18, (u, v) => {
      const r = 0.041 + 0.021 * sin(pi * v) - 0.015 * v + 0.003 * cos(42 * v)
      return [
        a[0] * (1 - v) + (b[0] + 0.248) * v,
        a[1] * (1 - v) + (b[1] + 0.217) * v - 0.078 * sin(v * pi) - r * sin(tau * u),
        a[2] * (1 - v) + (b[2] + 0.256) * v + r * cos(tau * u),
      ]
    })
    const arm = mesh('Sleeve' + i, coat, sleeve, [0, 0, 0], person)
    // Three translation weights reproduce the full rotating grip, including
    // the sideways movement as the blade lifts out of the water.
    sleeve.shapes = ['Reach', 'Lift', 'Pull'].map((name, axis) => ({
      name,
      delta: sleeve.vertices.map((_, k) => (k % 3 === axis ? sleeve.uv[2 * Math.floor(k / 3) + 1] : 0)),
    }))
    return arm
  })
  const lamp = group('Bowsprit', [0.793, 0.172, 0], boat)
  tube(
    'Crook',
    tar,
    lamp,
    0.014,
    [0, -0.106, 0],
    [0, 0.241, 0],
    [0.016, 0.352, 0],
    [0.109, 0.377, 0],
    [0.155, 0.344, 0],
    [0.135, 0.322, 0],
  )
  const light = group('Lantern', [0.135, 0.325, 0], lamp)
  tube(
    'Wire',
    bronze,
    light,
    0.004,
    [-0.052, -0.105, 0],
    [-0.042, -0.027, 0],
    [0, 0, 0],
    [0.042, -0.027, 0],
    [0.052, -0.105, 0],
  )
  const flame = ink('Paper', '#ffae49', 4.45)
  oval('Lamp', flame, light, [0, -0.149, 0], [0.069, 0.092, 0.069])
  for (let i = 0; i <= 12; i++) {
    const y = i / 12 - 0.5
    mesh(
      'Band' + i,
      i === 0 || i === 12 ? tar : bronze,
      {
        type: 'cylinder',
        height: i % 12 === 0 ? 0.019 : 0.003,
        radius: 0.002 + 0.069 * Math.sqrt(1 - 2.7 * y * y),
        segments: 32,
      },
      [0, -0.149 + 0.151 * y, 0],
      light,
    )
  }
  const glow = ink('Fire', '#ff9029', 0.64, { map: falloff(), additive: true, specularIntensity: 0 })
  mesh('FlameHalo', glow, { type: 'plane', size: [0.9, 0.98] }, [0, -0.149, 0.072], light)
  // Warm paper light travels with the pendulum. A broader pool of indirect
  // light from the timber reaches the paddler under the brim.
  doc.nodes.push(
    {
      id: 'Wick',
      kind: 'light',
      light: 'point',
      parent: light,
      p: [0, -0.149, 0],
      color: '#ffac52',
      power: 0.29,
    },
    {
      id: 'HullBounce',
      kind: 'light',
      light: 'point',
      parent: boat,
      p: [0.39, 0.49, 0.385],
      color: '#ff9d50',
      power: 2.72,
    },
  )
  function lift(t) {
    return Math.max(0, sin((tau * (t - 1.16)) / 2.54))
  }
  function motion(t) {
    return -0.91 * cos((tau * (t - 1.16)) / 2.54)
  }
  series(161, (i) => {
    const t = i / 10,
      a = motion(t)
    key(boat, t, {
      p: [-1.46 + 0.177 * t + 0.014 * sin(2.47 * t), 0.018 + 0.009 * sin(t * 3.44), 1 - 0.032 * t],
      r: [1.89 * sin(2.47 * t), 7 + 1.76 * sin(0.64 * t), 0.68 * sin(t * 2.44)],
    })
    key(person, t, { r: [1, 0, -5 - 7 * a] })
    const pitch = -29 * lift(t),
      rise = 0.192 * lift(t)
    key(stroke, t, { p: [0.248, 0.217 + rise, 0.256], r: [pitch, 0, (a * 180) / pi] })
    const rotation = new Euler((pitch * pi) / 180, 0, a)
    for (const [j, arm] of sleeves.entries()) {
      const grip = new Vector3(...hands[j])
      const delta = grip.clone().applyEuler(rotation).sub(grip)
      delta.y += rise
      key(arm, t, { w: delta.toArray() })
    }
    key(light, t, { r: [2 * sin(t * 3.65), 0, 5 * sin(3.4 * t) + 1.2 * sin(6 * t)] })
  })
}

// Intersect the animated blade with the lake on the film's frame grid.
// Each contact leaves a wave packet in world space after the boat moves on.
function paddleWake({ doc, mesh, mat, key }) {
  const clip = doc.clips[0]
  const chain = []
  for (let id = 'Blade'; id;) {
    const part = doc.nodes.find((n) => n.id === id)
    chain.push(part)
    id = part.parent
  }
  const obj = new Object3D()
  const bladeAt = (f) => {
    const grip = new Vector3()
    const tip = new Vector3(0, -1, 0)
    for (const node of chain) {
      transform(obj, sample(node, clip, f))
      obj.updateMatrix()
      tip.applyMatrix4(obj.matrix)
      if (node.id !== 'Blade') grip.applyMatrix4(obj.matrix)
    }
    return { tip, grip }
  }
  // Shallow, broken crests with translucent flanks. Only the parts of a
  // wave that clear the reflective plane can catch light.
  const water = mat('Wavelets', '#ffffff', 0, 0.18, {
    transmission: 0.96,
    ior: 1.335,
    thickness: 0.042,
    transparent: true,
    opacity: 0.39,
    specularIntensity: 0.09,
  })
  let hit = 0
  let last = bladeAt(0).tip
  let since = 0
  for (let f = 1; f <= clip.end; f++) {
    const { tip: now, grip } = bladeAt(f)
    const submerged = now.y < 0
    const crossing = (last.y < 0) !== submerged
    // Along the submerged pull, leave smaller eddies where the shaft cuts the surface.
    if (crossing || (submerged && since >= 7)) {
      const contact = crossing
        ? last.clone().lerp(now, last.y / (last.y - now.y))
        : now.clone().lerp(grip, -now.y / (grip.y - now.y))
      since = 0
      const duration = crossing ? 36 : 17
      const strength = crossing ? (submerged ? 1 : 0.68) : 0.58
      const wave = fabric(crossing ? 96 : 48, crossing ? 18 : 12, (u, v) => {
        const angle = u * tau,
          a = cos(angle),
          b = sin(angle)
        const offsets = noise(a * 3 + hit, b * 3 + v)
        const r = 0.32 + 0.68 * v + 0.068 * (offsets - 0.5) + 0.03 * sin(5 * angle + hit)
        const phase = (crossing ? 2.55 : 1.59) * tau * v + 2.68 * offsets
        const swell = sin(pi * v) ** 1.3
        const peaks = clamp(0.08 + (noise(6 * a + v, 6 * b + hit) - 0.1) * 1.37)
        const height = swell * (0.46 + 0.54 * sin(phase)) * peaks
        const light = clamp(0.64 * cos(phase) + 0.38) ** 3 * peaks
        return [
          a * r,
          height * 0.009,
          b * r,
          [0.56 + light * 0.44, 0.6 + light * 0.37, 0.8 + light * 0.15, clamp(2 * swell * peaks)],
        ]
      })
      const id = mesh('PaddleWake' + hit, water, wave, [contact.x, -0.01, contact.z])
      for (let j = -1; j <= duration && f + j <= clip.end; j++) {
        const t = Math.max(0, j / duration)
        const radius = 0.041 + (crossing ? 0.57 : 0.29) * t ** 0.8
        const height = 0.93 * strength * (1 - t) ** 1.7
        key(id, (f + j) / 24, {
          s: [radius, 0.00001 + height, radius * (crossing ? 0.94 : 0.77)],
          p: [contact.x - 0.055 * t, j < 0 ? -0.012 : -0.00042, contact.z + 0.019 * t],
        })
      }
      hit++
    }
    since++
    last = now
  }
}

export function stillwater() {
  const film = stage('Stillwater', 16, 75),
    { doc, p, key, group, mesh, ink } = film
  const rand = random(34271)
  p.grade = {
    cinema: true,
    zenith: '#403d68',
    horizon: '#ff9457',
    nadir: '#413b55',
    keyTint: '#ffcc8a',
    rimTint: '#ff9c54',
    azimuth: 64,
    ambient: 0.37,
    key: 1.34,
    edge: 1.94,
    bloom: 0.49,
    grain: 0.016,
    vignette: 0.55,
    contrast: 1.045,
    saturation: 0.87,
    contact: 0.43,
    shadows: false,
    drift: 0.056,
  }
  valley(film, rand)
  crossing(film)
  paddleWake(film)
  const flock = group('Passage', [-9, 3, -12])
  const feather = ink('Herons', '#291f30', 0.72)
  for (let j = 0; j < 8; j++) {
    const bird = group(
      'Flight' + j,
      [-j * 0.42, 0.3 * sin(j * 4) + 0.2 * rand(), 0.61 * j],
      flock,
      [rand() * 14 - 7, -27 + rand() * 15, rand() * 9 - 4],
      [0.81, 0.81, 0.81],
    )
    mesh(
      'Breast' + j,
      feather,
      { type: 'sphere', radius: 1, segments: 12 },
      [0, 0, 0],
      bird,
      undefined,
      [0.102, 0.028, 0.032],
    )
    mesh(
      'Neck' + j,
      feather,
      {
        type: 'tube',
        points: [
          [0.05, 0, 0],
          [0.094, 0.007, 0],
          [0.12, 0.029, 0],
          [0.149, 0.03, 0],
        ],
        radius: 0.012,
        segments: 9,
        sides: 6,
      },
      [0, 0, 0],
      bird,
    )
    mesh(
      'Crown' + j,
      feather,
      { type: 'sphere', radius: 1, segments: 12 },
      [0.147, 0.032, 0],
      bird,
      undefined,
      [0.028, 0.019, 0.017],
    )
    mesh(
      'Bill' + j,
      feather,
      {
        type: 'mesh',
        vertices: [
          0.154, 0.04, 0, 0.237, 0.015, 0, 0.154, 0.019, 0, -0.057, 0.02, 0, -0.206, -0.015, 0, -0.058,
          -0.013, 0,
        ],
        indices: [0, 1, 2, 3, 4, 5],
      },
      [0, 0, 0],
      bird,
    )
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1
      const geo = fabric(7, 36, (u, v) => {
        const breadth = 0.135 * (1 - v ** 4)
        const tip = 0.026 * Math.max(0, -cos(42 * pi * v)) * u ** 3 * v
        return [(0.53 - u) * breadth - 0.11 * v ** 3 + tip, 0.044 * sin(v * pi) - 0.014 * u, s * v * 0.307]
      })
      const delta = []
      for (let n = 0; n < geo.vertices.length; n += 3) {
        const d = Math.abs(geo.vertices[n + 2]) / 0.307
        delta.push(0, -0.116 * d ** 2, 0)
      }
      geo.shapes = [{ name: 'Fold', delta }]
      const wing = mesh('Wing' + j + '_' + i, feather, geo, [0, 0, 0], bird)
      series(161, (k) => {
        const phase = k * 0.819 + j * 2
        key(wing, k / 10, { r: [s * (-4 + 42 * sin(phase)), 0, 0], w: [cos(phase)] })
      })
    }
  }
  key(flock, 0, { p: [-8, 3.34, -12] })
  key(flock, 16, { p: [7.4, 2.27, -8] })
  sequence(p, [
    [0, [[0, 1.04, 1], 4.61, -3, 2, 0, 0.002, 1, 29], [[0.06, 0.89, 0.9], 3.96, 1, 1, 0, 0.002, 1, 30]],
    [
      3.2,
      [[-0.82, 0.36, 1], 1.46, -10, 4, 0, 0.013, 0.95, 32],
      [[0.213, 0.39, 0.8], 1.32, -3, 2, 0, 0.01, 1, 30],
    ],
    [
      6.4,
      [[-0.82, 0.31, 0.75], 1.39, 6, -3, 0, 0.006, 1, 38],
      [[0.32, 0.35, 0.71], 1.52, 11, 0, 0, 0.007, 1, 37],
    ],
    [9.6, [[0.28, 2.56, -9], 3.55, -2, 4, 0, 0.002, 1, 23], [[2.6, 2.26, -9], 3.43, 1, 3, 0, 0.003, 1, 24]],
    [
      12.8,
      [[0.3, 0.68, 0.56], 2.94, -4, 3, 0, 0.004, 1, 31],
      [[0.32, 0.93, 0.5], 5.19, 1, 5, 0, 0.001, 1, 30],
    ],
  ])
  dusk(p)
  return doc
}
