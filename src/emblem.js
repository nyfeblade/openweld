import { blank, applyOps } from './engine.js'
import { V, patch, spline, sweep } from './realism/forms.js'

// Section rows are [distance from centre, drop from crown, depth] in design units.
// Separate ribbons preserve sharp creases while the outer rail is continuously curved.
export function emblem() {
  const s = blank()
  s.name = 'Voidweld · Prism'
  s.studio = { theme: 'Carbon', exposure: 1.15 }
  const alloy = (color, metalness, roughness, extra = {}) => ({
    color,
    metalness,
    roughness,
    double: true,
    ...extra,
  })
  s.materials = {
    Titanium: alloy('#d9e2ff', 0.94, 0.244, { finish: 'Brushed', amount: 0.14, normalGain: 0.13 }),
    Mercury: alloy('#e0edff', 0.94, 0.115),
    Obsidian: alloy('#172552', 0.86, 0.158, { clearcoat: 0.77 }),
    Cobalt: alloy('#2445bb', 0.72, 0.147, { clearcoat: 0.9, clearcoatRoughness: 0.062 }),
    Sapphire: alloy('#325dfe', 0.47, 0.1, { ior: 1.65, clearcoat: 0.84, opacity: 0.91 }),
    Sky: alloy('#779dff', 0.72, 0.156, { emissive: '#184bee', glow: 0.28, clearcoat: 0.5 }),
    Seam: alloy('#b4e0ff', 0.64, 0.112, { emissive: '#478cff', glow: 1.12 }),
  }
  const part = (id, parent, props = {}) => s.nodes.push({ id, kind: 'group', parent, ...props })
  const mesh = (id, parent, geo, mat) => s.nodes.push({ id, kind: 'mesh', parent, geo, mat })
  part('Prism', null)
  part('Heart', 'Prism')
  for (const sign of [-1, 1]) {
    const side = sign < 0 ? 'L' : 'R',
      root = 'Blade_' + side
    part(root, 'Prism')
    const p = ([x, y, z]) => V((sign * x) / 350, (323 - y) / 350, z / 350)
    const spine = [
      [377, 0, 0],
      [328, 33, 43],
      [246, 77, 75],
      [171, 156, 89],
      [104, 259, 88],
      [47, 358, 76],
      [0, 460, 41],
    ]
    const back = [
      [377, 0, -1],
      [320, 16, -22],
      [230, 37, -34],
      [168, 65, -39],
      [119, 164, -47],
      [51, 327, -35],
      [0, 436, -24],
    ]
    const outer = [
      [377, 0, 0],
      [349, 68, 24],
      [311, 164, 31],
      [255, 255, 19],
      [171, 380, 6],
      [76, 522, 0],
      [0, 645, 0],
    ]
    const turn = [
      [377, 0, 0],
      [334, 84, 51],
      [299, 163, 75],
      [221, 215, 109],
      [132, 312, 113],
      [65, 433, 94],
      [0, 645, 0],
    ]
    const crease = [
      [377, 0, 0],
      [318, 75, 47],
      [261, 154, 55],
      [194, 232, 51],
      [132, 309, 52],
      [60, 408, 48],
      [0, 500, 46],
    ]
    const sheet = (id, a, b, mat, curve = 0) => {
      const geo = patch(
        100,
        12,
        (u, v) => {
          const q = p(spline(a, u)).lerp(p(spline(b, u)), v)
          q.z += curve * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)
          return q
        },
        { wrap: false, flip: sign > 0 },
      )
      mesh(id + '_' + side, root, geo, mat)
    }
    sheet('Shoulder', back, spine, 'Titanium', 0.013)
    sheet('Bevel', spine, crease, 'Obsidian', -0.021)
    sheet('Crystal', crease, turn, 'Sapphire', 0.021)
    sheet('Edge', turn, outer, 'Mercury', 0.014)
    sheet('Backplate', outer, back, 'Cobalt', -0.034)
    const strip = (id, a, r, mat) =>
      mesh(
        id + '_' + side,
        root,
        sweep(
          a.map((q) => p(q).toArray()),
          [0.00062, r, r, r, 0.00067],
          84,
          8,
        ),
        mat,
      )
    strip('Highlight', spine, 0.003, 'Mercury')
    strip('Fillet', turn, 0.004, 'Seam')
    strip('Rim', outer, 0.0027, 'Sky')
    strip('Inlay', crease, 0.0031, 'Cobalt')
    const gem = [
      [79, 157, 22],
      [0, 224, 67],
      [0, 310, 27],
      [38, 218, 79],
      [0, 242, 96],
      [0, 244, -19],
    ]
    for (const [i, [mat, ids]] of [
      ['Cobalt', [0, 1, 3]],
      ['Sky', [1, 4, 3]],
      ['Sapphire', [3, 4, 2]],
      ['Obsidian', [0, 3, 2]],
      ['Mercury', [0, 5, 1]],
      ['Cobalt', [0, 2, 5]],
    ].entries())
      mesh(
        'Facet_' + side + i,
        'Heart',
        { type: 'mesh', vertices: ids.flatMap((j) => p(gem[j]).toArray()), indices: [0, 1, 2] },
        mat,
      )
  }
  const clip = {
    name: 'Refraction',
    fps: 30,
    end: 180,
    keys: { Prism: [], Heart: [], Blade_L: [], Blade_R: [] },
    interpolation: 'monotone',
  }
  for (let f = 0; f <= 180; f += 3) {
    const a = (f * Math.PI) / 90
    clip.keys.Prism.push({ f, r: [5 * Math.sin(2 * a), 31 * Math.sin(a), 0] })
    clip.keys.Heart.push({ f, p: [0, 0.038 * (1 - Math.cos(a)), 0], r: [0, 0, 0] })
    for (const sign of [-1, 1])
      clip.keys[sign === 1 ? 'Blade_R' : 'Blade_L'].push({ f, p: [sign * 0.045 * (1 - Math.cos(a)), 0, 0] })
  }
  s.clips = [clip]
  const tips = s.nodes.filter((n) => /^(Crystal|Edge|Bevel)_/.test(n.id))
  return applyOps(
    s,
    tips.map((n) => ({ op: 'cleanFaces', id: n.id })),
  )
}
