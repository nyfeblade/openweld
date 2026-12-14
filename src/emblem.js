import { blank, validate } from './engine.js'
import { sweep } from './realism/forms.js'

// The two halves share the 128-unit layout of docs/openweld.svg. Raised
// ridges break up the specular reflection when the emblem turns.
export function emblem() {
  const s = blank()
  s.name = 'OpenWeld · Prism'
  s.studio = { theme: 'Carbon', exposure: 1.12 }
  const alloy = (color, metalness, roughness, extra = {}) => ({
    color,
    metalness,
    roughness,
    double: true,
    ...extra,
  })
  s.materials = {
    Titanium: alloy('#cedbff', 0.77, 0.29, { finish: 'Brushed', amount: 0.13, normalGain: 0.08 }),
    Mercury: alloy('#f1f8ff', 0.81, 0.14),
    Obsidian: alloy('#0e2048', 0.61, 0.17, { clearcoat: 0.7 }),
    Cobalt: alloy('#173abb', 0.64, 0.196, { clearcoat: 0.8, emissive: '#0d2091', glow: 0.36 }),
    Sapphire: alloy('#214ff8', 0.46, 0.12, { clearcoat: 0.94, emissive: '#182dcd', glow: 0.46 }),
    Sky: alloy('#6db5ff', 0.61, 0.17, { emissive: '#1b6dfd', glow: 0.33, clearcoat: 0.67 }),
    Seam: alloy('#d0f6ff', 0.57, 0.12, { emissive: '#529fff', glow: 1.12 }),
  }
  const part = (id, parent = null) => s.nodes.push({ id, kind: 'group', parent })
  const mesh = (id, parent, geo, mat) => s.nodes.push({ id, parent, kind: 'mesh', geo, mat })
  part('Prism')
  for (const child of ['Crown', 'Weld', 'Heart', 'Blade_L', 'Blade_R']) part(child, 'Prism')
  for (const sign of [-1, 1]) {
    const tag = sign === 1 ? '_R' : '_L'
    const pos = ([x, y, z]) => [((x - 64) * sign) / 55, (64 - y) / 55, z / 55]
    const face = (id, parent, mat, points) => {
      const indices = []
      for (let k = 2; k < points.length; k++) indices.push(0, k - 1, k)
      mesh(
        id + tag,
        parent,
        {
          type: 'mesh',
          vertices: points.map(pos),
          uv: points.map(([x, y]) => [x / 128, 1 - y / 128]),
          indices,
        },
        mat,
      )
    }
    function edges(id, parent, points, mat, radius) {
      for (let k = 1; k < points.length; k++) {
        mesh(id + k + tag, parent, sweep(points.slice(k - 1, k + 1).map(pos), [radius, radius], 3, 8), mat)
      }
    }
    function back(id, parent, points) {
      const base = points.map(([x, y]) => [x, y, -6])
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length
        if (points[i][0] !== 64 || points[j][0] !== 64)
          face(id + 'Wall' + i, parent, i % 2 ? 'Cobalt' : 'Obsidian', [points[i], points[j], base[j], base[i]])
      }
      face(id + 'Reverse', parent, 'Titanium', base.reverse())
    }
    const tip = [122, 33, 0],
      top = [64, 1, 2],
      peak = [64, 15, 12],
      throat = [64, 24, 3],
      inside = [102, 44, 2]
    face('Roof', 'Crown', 'Mercury', [top, tip, peak])
    face('Lip', 'Crown', 'Titanium', [peak, tip, inside])
    face('Undercut', 'Crown', 'Cobalt', [peak, inside, throat])
    back('Cap', 'Crown', [top, tip, inside, throat])
    edges('Horizon', 'Crown', [top, tip, peak], 'Mercury', 0.0039)
    edges('CapLine', 'Crown', [throat, inside, tip], 'Sky', 0.0035)
    const a = [122, 43, 0],
      b = [102, 54, 3],
      c = [86, 92, 2],
      d = [94, 104, 12],
      e = [106, 103, 4],
      f = [82, 117, 2],
      g = [108, 63, 11],
      blade = 'Blade' + tag
    face('Flare', blade, 'Sky', [a, b, g])
    face('Outer', blade, 'Cobalt', [a, g, e])
    face('Gem', blade, 'Sapphire', [g, b, c])
    face('Ridge', blade, 'Sky', [c, d, g])
    face('BladeFace', blade, 'Sapphire', [d, e, g])
    face('Foot', blade, 'Cobalt', [d, e, f])
    back('Blade', blade, [a, e, f, d, c, b])
    edges('Glint', blade, [c, b, a, e, f], 'Sky', 0.004)
    edges('Glaze', blade, [a, g, d], 'Seam', 0.0027)
    const crest = [64, 50, 0],
      ridge = [64, 68, 15],
      notch = [64, 84, 1]
    face('Fold', 'Weld', 'Titanium', [crest, c, d, ridge])
    face('FoldTip', 'Weld', 'Mercury', [ridge, d, f])
    face('Valley', 'Weld', 'Sapphire', [notch, ridge, f])
    back('Bridge', 'Weld', [crest, c, d, f, notch])
    edges('Seam', 'Weld', [crest, c, d, f], 'Mercury', 0.004)
    edges('Core', 'Weld', [notch, f, ridge], 'Sky', 0.0036)
    const jewel = [64, 105, 1],
      point = [76, 120, 1],
      base = [64, 127, 1],
      front = [64, 119, 12]
    face('GemHigh', 'Heart', sign < 0 ? 'Sky' : 'Cobalt', [jewel, point, front])
    face('GemLow', 'Heart', sign < 0 ? 'Cobalt' : 'Sapphire', [base, point, front])
    back('Heart', 'Heart', [jewel, point, base])
    edges('HeartLine', 'Heart', [jewel, point, base], 'Sky', 0.0037)
  }
  const clip = {
    name: 'Refraction',
    fps: 30,
    end: 180,
    keys: { Prism: [], Crown: [], Heart: [], Blade_L: [], Blade_R: [] },
    interpolation: 'monotone',
  }
  for (let f = 0; f <= 180; f += 3) {
    const a = (f * Math.PI) / 90,
      lift = (1 - Math.cos(a)) / 2
    clip.keys.Prism.push({ f, r: [6 * Math.sin(2 * a), 32 * Math.sin(a), 0] })
    clip.keys.Heart.push({ f, p: [0, -0.15 * lift, 0] })
    clip.keys.Crown.push({ f, p: [0, 0.12 * lift, 0] })
    for (const sign of [-1, 1])
      clip.keys[sign === 1 ? 'Blade_R' : 'Blade_L'].push({ f, p: [sign * 0.1 * lift, 0, 0] })
  }
  s.clips = [clip]
  return validate(s)
}
