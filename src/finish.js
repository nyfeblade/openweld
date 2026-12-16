// Periodic scalar fields. The canvas is baked to portable color and tangent-space normal maps.
const cache = new Map()
export const finishes = [
  'Plain',
  'Silk twill',
  'Hazel iris',
  'Leather',
  'Pebble grain',
  'Brushed',
  'Sunburst',
  'Marble',
  'Walnut',
  'Linen',
  'Stone',
  'Ripstop',
  'Webbing',
  'Softshell',
  'Skin pores',
  'Knurled',
  'Scuffed',
  'Mottled hide',
  'Fin membrane',
  'Cuticle',
  'Patina',
  'Oxidized iron',
  'Fingerprint',
  'Crackle glaze',
]
export function bake(finish, amount = 0.56) {
  if (!finish || finish === 'Plain' || !finishes.includes(finish)) return {}
  const id = finish + '-' + amount
  if (cache.has(id)) return cache.get(id)
  const textile = [
    'Pebble grain',
    'Silk twill',
    'Ripstop',
    'Webbing',
    'Softshell',
    'Skin pores',
    'Knurled',
    'Scuffed',
    'Mottled hide',
    'Fin membrane',
    'Cuticle',
    'Patina',
    'Oxidized iron',
    'Fingerprint',
    'Crackle glaze',
  ].includes(finish)
  const n = finish === 'Mottled hide' ? 1024 : 512,
    tau = Math.PI * 2,
    values = new Float32Array(n * n)
  let seed = 1729
  const rnd = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < n * n; i++) values[i] = rnd()
  const get = (x, y, d) => values[(y % d) * n + (x % d)]
  const smooth = (x) => x * x * (3 - 2 * x)
  const noise = (u, v, d) => {
    let x = Math.floor(u * d),
      y = Math.floor(v * d),
      a = smooth(u * d - x),
      b = smooth(v * d - y)
    return (
      (1 - b) * ((1 - a) * get(x, y, d) + a * get(x + 1, y, d)) +
      b * ((1 - a) * get(x, y + 1, d) + a * get(x + 1, y + 1, d))
    )
  }
  const cv = document.createElement('canvas')
  cv.width = cv.height = n
  let ctx = cv.getContext('2d'),
    color = ctx.createImageData(n, n),
    normal = ctx.createImageData(n, n),
    h = new Float32Array(n * n),
    strength = 1
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      let u = x / n,
        v = y / n,
        grain = values[i],
        a = noise(u, v, 5),
        b = noise(u, v, 16),
        c = noise(u, v, 64),
        d = noise(u, v, 190),
        f
      if (finish === 'Mottled hide' || finish === 'Cuticle' || finish === 'Fin membrane') {
        const wet = finish === 'Mottled hide',
          web = finish === 'Fin membrane'
        const ridge = web ? Math.cos(tau * (v * 37 + a * 0.42)) : Math.sin(tau * (u * 23 + a + 2 * b))
        const pore = Math.max(0, (0.42 - d) * 2) ** 1.65,
          freckle = Math.min(1, Math.max(0, (c + 0.32 * b - 0.95) * 7))
        const crease = Math.exp(-(((b + 0.24 * c - 0.6) * 25) ** 2))
        const fleck = noise(u, v, 310) - 0.5
        const pigment =
          0.38 * (a - 0.5) +
          0.42 * (b - 0.5) +
          0.29 * (c - 0.5) +
          0.25 * (d - 0.5) +
          0.23 * fleck -
          0.28 * pore +
          0.33 * freckle -
          0.11 * crease
        const value = web ? 0.75 + 0.15 * ridge + 0.26 * pigment : 0.62 + pigment
        const warm = wet ? 44 * (b - 0.5) + 23 * freckle : 0
        const shade = 255 * (1 + amount * (value - 1))
        color.data.set([shade + warm, shade, shade - warm, 255], 4 * i)
        h[i] =
          0.23 * c +
          0.34 * d +
          0.155 * grain +
          0.22 * fleck +
          0.1 * freckle -
          0.28 * pore -
          0.16 * crease +
          (web ? 0.28 : 0.031) * ridge
        strength = wet ? 1.18 : web ? 0.41 : 0.55
        continue
      }
      if (finish === 'Brushed') {
        f = 0.65 * values[y] + grain * 0.14 + d * 0.21
        strength = 0.14
      }
      if (finish === 'Sunburst') {
        let t = Math.atan2(v - 0.5, u - 0.5),
          l = Math.hypot(v - 0.5, u - 0.5)
        f = 0.38 + 0.24 * Math.cos(t * 2 + 0.7) + 0.16 * Math.sin(t * 509) * l + 0.16 * grain + 0.1 * c
        strength = 0.15
      }
      if (finish === 'Walnut') {
        f =
          0.35 +
          0.3 * a +
          0.2 * Math.sin(tau * (12 * u + 0.5 * a + 0.23 * b + 0.13 * c)) +
          0.15 * grain +
          0.13 * Math.sin(tau * (53 * u + 0.5 * a + 0.7 * b))
        strength = 0.22
      }
      if (finish === 'Linen') {
        f = 0.4 + 0.29 * Math.cos(tau * 102 * u) * Math.cos(tau * 102 * v) + 0.3 * grain
        strength = 0.64
      }
      if (finish === 'Fingerprint') {
        const mask = Math.max(0, 1 - 12 * ((u - 0.5) ** 2 + (0.76 * (v - 0.5)) ** 2))
        const radial = Math.hypot((u - 0.5) * 1.22, v - 0.5 + 0.14 * Math.sin((u - 0.5) * 6.3))
        const oil = mask * line(radial + a * 0.04, 61, 1.4) * (0.45 + 0.53 * c)
        f = 0.92 - 0.46 * oil + 0.06 * grain
        strength = 0.24
      }
      if (finish === 'Patina' || finish === 'Oxidized iron') {
        const iron = finish === 'Oxidized iron'
        const corrosion = smooth(
          Math.max(0, Math.min(1, 8 * (0.48 * a + 0.23 * b + 0.17 * c + 0.12 * d - 0.44))),
        )
        h[i] = 0.44 + 0.11 * grain + 0.13 * d + 0.22 * corrosion
        strength = 1.6
        const colorA = iron ? [128, 73, 40] : [179, 122, 51],
          colorB = iron ? [126, 42, 14] : [51, 134, 121]
        const l = 0.57 + 0.24 * c + 0.2 * grain + 0.22 * d
        color.data.set(
          [...colorA.map((x, j) => 255 * (1 - amount) + amount * l * (x + (colorB[j] - x) * corrosion)), 255],
          4 * i,
        )
        continue
      }
      if (finish === 'Crackle glaze') {
        const cracks = Math.min(
          1,
          38 * Math.abs(Math.sin(tau * (u * 4 + b * 0.25)) + Math.cos(tau * (v * 6 + c * 0.13))),
        )
        f = 0.52 + 0.31 * cracks + 0.13 * a + 0.04 * grain
        strength = 0.61
      }
      if (finish === 'Stone') {
        f = 0.32 * a + 0.17 * b + 0.16 * c + 0.2 * d + 0.15 * grain
        strength = 1.14
      }
      if (finish === 'Marble') {
        f =
          0.16 +
          0.33 * a +
          0.48 *
            Math.pow(
              Math.abs(Math.sin(tau * (u + v * 0.5 + 0.6 * a + 0.17 * b + 0.08 * c + 0.025 * d))),
              0.28,
            )
        strength = 0.11
      }
      if (finish === 'Pebble grain') {
        // A periodic, warped Voronoi field. The grooves between two cells
        // are narrow and smooth, with a separate fine grain across each crown.
        const cells = 29, px = u * cells + 0.45 * b + 0.18 * c, py = v * cells + 0.47 * a + 0.12 * d
        let first = 4, second = 4
        for (let j = Math.floor(py) - 1; j <= Math.floor(py) + 1; j++)
          for (let k = Math.floor(px) - 1; k <= Math.floor(px) + 1; k++) {
            const rx = k + 0.13 + 0.74 * get(k + cells, j + cells, cells) - px
            const ry = j + 0.13 + 0.74 * get(k + cells + 11, j + cells + 13, cells) - py
            const r = rx*rx+ry*ry
            if (r < first) {second=first; first=r}
            else if (r < second) second=r
          }
        const inset = Math.exp(-7 * (Math.sqrt(second) - Math.sqrt(first)))
        f=0.69-0.45*inset-0.34*first+0.14*d+0.085*grain
        strength=1.2
      }
      if (finish === 'Leather') {
        f =
          0.19 * a +
          0.13 * b +
          0.18 * c +
          0.26 * d +
          0.11 * grain +
          0.16 * Math.pow(Math.abs(c - 0.46) * 2, 0.45)
        strength = 1.6
      }
      const line = (s, N, w) => Math.exp(-((Math.sin(s * Math.PI * N) * w) ** 2))
      if (finish === 'Ripstop') {
        const grid = line(u, 17, 7) + line(v, 17, 7),
          weave = Math.sin(tau * 115 * u) * Math.cos(tau * 115 * v)
        f = 0.57 + 0.1 * grain + 0.14 * weave + 0.11 * c + 0.14 * b + 0.09 * d - 0.19 * grid
        strength = 0.84
      }
      if (finish === 'Webbing') {
        f =
          0.41 +
          0.11 * c +
          0.17 * grain +
          0.21 * Math.cos(tau * 132 * u + 0.5 * Math.cos(tau * 63 * v)) +
          0.12 * Math.sin(tau * v * 63) +
          0.05 * b -
          0.12 * line(u, 6, 12)
        strength = 1
      }
      if (finish === 'Softshell') {
        f = 0.38 + 0.26 * a + 0.21 * c + 0.11 * d + 0.19 * grain + 0.116 * Math.cos(tau * (121 * u + 107 * v))
        strength = 0.76
      }
      if (finish === 'Skin pores') {
        f =
          0.73 +
          0.16 * grain +
          0.14 * b -
          0.34 * (d > 0.69 ? Math.pow((d - 0.69) / 0.31, 0.7) : 0) -
          0.24 * (c < 0.14 ? 1 - c / 0.14 : 0)
        strength = 0.55
      }
      if (finish === 'Knurled') {
        f = 0.77 + 0.18 * grain - 0.27 * line(v + u, 62, 1.5) - 0.27 * line(v - u, 62, 1.5)
        strength = 1.02
      }
      if (finish === 'Scuffed') {
        f =
          0.23 +
          0.18 * b +
          0.16 * d +
          0.13 * grain +
          0.25 * a +
          0.18 * c +
          0.29 * line(v + 0.35 * u + 0.05 * b, 6, 74) * c
        strength = 0.9
      }

      if (finish === 'Silk twill') {
        const weave = Math.sin((tau * (x + y * 2)) / 5),
          warp = 0.045 * weave + 0.094 * grain + 0.054 * c - 0.09
        const border = Math.min(u, 1 - u, v * 5, (1 - v) * 5)
        const pr = (q) => Math.abs(q - Math.round(q))
        const dist = pr(u * 4) * 0.66 + pr(v * 19)
        const stripe =
          border < 0.024 || (border > 0.074 && border < 0.088) || (border > 0.109 && border < 0.119)
        const pattern = dist < 0.093 || Math.abs(dist - 0.202) < 0.014
        const rgb = stripe
          ? [231, 177, 99]
          : border < 0.052
            ? [245, 225, 182]
            : border < 0.109
              ? [14, 44, 56]
              : pattern
                ? [74, 137, 145]
                : [14, 82, 98]
        const value = 1 + warp + 0.08 * Math.sin(38 * u + tau * v * 17)
        color.data.set([...rgb.map((q) => q * value), 255], 4 * i)
        strength = 0.18
        h[i] = 0.41 + 0.22 * weave + 0.28 * grain - 0.21 * line(u, 3, 14)
        continue
      }
      if (finish === 'Hazel iris') {
        let r = Math.hypot(u - 0.5, v - 0.5) * 5.3,
          angle = Math.atan2(v - 0.5, u - 0.5)
        const w = angle + 0.048 * Math.sin(8 * r + 3 * angle) + 0.009 * b
        const rays =
          0.135 * Math.sin(123 * w + 7 * r) +
          0.165 * Math.cos(46 * angle + 10 * b) +
          0.115 * Math.sin(247 * w + 6 * c)
        const edge = (k) => Math.min(1, Math.max(0, k)),
          mix = (l, h, t) => l + (h - l) * edge(t)
        let stroma = 0.51 + rays + 0.31 * grain + 0.48 * c + 0.17 * Math.cos(26 * r + 3 * a)
        stroma *= 0.5 + 0.5 * edge((1 - r) * 10)
        const redness = edge(0.21 + 0.27 * (r - 1) + 0.09 * d)
        const sclera = [173 - 74 * redness, 164 - 84 * redness, 156 - 92 * redness]
        const col = [103 * stroma + 24 * (1 - r), 71 * stroma + 9 * r, 41 * stroma + 7 * r].map((val, j) => {
          let q = mix([8, 7, 6][j], val * 0.83, (r - 0.474) * 45)
          return mix(q, sclera[j] + (c - 0.5) * 10, (r - 0.96) * 11)
        })
        color.data.set([...col, 255], 4 * i)
        continue
      }
      h[i] = f
      let q = 255 * (1 - amount * (1 - f))
      color.data.set([q, q, q, 255], 4 * i)
    }
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const dx = strength * (h[y * n + ((x + n - 1) % n)] - h[y * n + ((x + 1) % n)]),
        dy = strength * (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]),
        k = 127 / Math.sqrt(1 + dx * dx + dy * dy)
      normal.data.set([128 + k * dx, 128 + k * dy, 128 + k, 255], 4 * i)
    }
  ctx.putImageData(color, 0, 0)
  const map = cv.toDataURL()
  ctx.putImageData(normal, 0, 0)
  const data = finish === 'Hazel iris' ? { map } : { map, normalMap: cv.toDataURL() }
  if (textile) {
    for (let i = 0; i < h.length; i++) {
      const q = 182 + 70 * h[i] + 23 * values[i]
      color.data.set([q, q, q, 255], i * 4)
    }
    ctx.putImageData(color, 0, 0)
    data.roughnessMap = cv.toDataURL()
  }
  if (cache.size > 14) cache.delete(cache.keys().next().value)
  cache.set(id, data)
  return data
}
