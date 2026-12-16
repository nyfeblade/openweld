// Standalone high-to-low example. Produce a reusable normal / AO material
// and a scene with the donor on the left and the four-vertex result on the right.
import { writeFileSync } from 'node:fs'
import { applyOps, blank } from '../src/engine.js'
const dense = [],
  faces = [],
  n = 144
for (let y = 0; y <= n; y++)
  for (let x = 0; x <= n; x++) {
    const u = x / n - 0.5,
      v = y / n - 0.5,
      i = y * (n + 1) + x
    const ring = (r, w) => Math.exp(-((Math.hypot(u, v) - r) ** 2) / w ** 2)
    const bump = Math.hypot(Math.abs(u) - 0.405, Math.abs(v) - 0.405)
    let z = 0.015 * ring(0.358, 0.017) - 0.012 * ring(0.318, 0.012) + 0.019 * Math.exp(-((bump / 0.041) ** 4))
    if (Math.abs(u) < 0.238 && Math.abs(v) < 0.178)
      z +=
        0.023 *
        (0.5 + 0.5 * Math.cos(34 * Math.PI * v)) ** 2 *
        Math.min(1, (0.238 - Math.abs(u)) * 50, (0.178 - Math.abs(v)) * 56)
    dense.push(+u.toFixed(6), +v.toFixed(6), +z.toFixed(6))
    if (x && y) faces.push(i - n - 2, i - n - 1, i, i, i - 1, i - n - 2)
  }
const low = {
  type: 'mesh',
  vertices: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
  indices: [0, 1, 2, 2, 3, 0],
  uv: [0, 0, 1, 0, 1, 1, 0, 1],
}
const doc = blank()
doc.name = 'Inspection cover'
doc.materials.Alloy = { color: '#678190', metalness: 0.62, roughness: 0.31, clearcoat: 0.2 }
doc.nodes = [
  { id: 'Sculpt', kind: 'mesh', mat: 'Alloy', geo: { type: 'mesh', vertices: dense, indices: faces } },
  { id: 'Cover', kind: 'mesh', mat: 'Alloy', geo: low },
]
const out = applyOps(doc, [
  { op: 'bakeDetail', source: 'Sculpt', id: 'Cover', size: 256, cage: 0.056, samples: 12 },
])
out.nodes[0].p = [-0.55, 0, 0]
out.nodes[1].p = [0.55, 0, 0]
writeFileSync('Inspection.json', JSON.stringify(out))
const material = out.materials.Cover_Baked
writeFileSync('Cover.json', JSON.stringify({ material, geo: low }))
console.log(material.detailBake)
