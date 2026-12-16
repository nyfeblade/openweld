import { DxfWriter, Units, point3d } from '@tarikjabiri/dxf'
import { profile, limits, edges } from './profile.js'
export function dxf(raw, dimensions = true) {
  const p = profile(raw),
    d = new DxfWriter()
  d.setUnits(Units.Millimeters)
  d.addLayer('PROFILE', 7)
  d.addLayer('DRILL', 3)
  d.addLayer('DIMENSIONS', 4)
  const [x, y, u, v] = limits(p),
    space = Math.max(6, Math.max(u - x, v - y) * 0.12)
  const outline = { layerName: 'PROFILE' },
    dim = { layerName: 'DIMENSIONS' }
  const pt = (x, y) => point3d(x, y, 0)
  const line = (a, b) => d.addLine(pt(...a), pt(...b), outline)
  if (p.shape === 'circle') d.addCircle(pt(0, 0), p.diameter / 2, outline)
  else if (p.shape === 'polygon') for (const [a, b] of edges(p.points)) line(a, b)
  else {
    const r = p.radius
    for (const j of [x, u]) line([j, y + r], [j, v - r])
    for (const j of [y, v]) line([x + r, j], [u - r, j])
    if (r)
      for (const [a, b, c] of [
        [u - r, v - r, 0],
        [x + r, v - r, 90],
        [x + r, y + r, 180],
        [u - r, y + r, 270],
      ])
        d.addArc(pt(a, b), r, c, c + 90, outline)
  }
  for (const [a, b, diam] of p.holes) d.addCircle(pt(a, b), diam / 2, { layerName: 'DRILL' })
  if (dimensions) {
    if (p.shape === 'circle') d.addDiameterDim(pt(x, 0), pt(u, 0), dim)
    else {
      d.addAlignedDim(pt(x, y), pt(u, y), { ...dim, offset: -space })
      d.addAlignedDim(pt(u, y), pt(u, v), { ...dim, offset: -space })
    }
    for (const [a, b, diam] of p.holes) d.addDiameterDim(pt(a - diam / 2, b), pt(a + diam / 2, b), dim)
    const step = Math.max(3.4, space * 0.46)
    const notes = [
      'mm   THK ' + p.depth + (p.radius ? '   R' + p.radius : ''),
      ...p.holes.map(([a, b, c], i) => i + 1 + '   X ' + a + '   Y ' + b + '   DIA ' + c),
    ]
    for (const [i, text] of notes.entries())
      d.addText(pt(x, v + step * (notes.length - i)), step * 0.54, text, dim)
  }
  return new TextEncoder().encode(d.stringify())
}
