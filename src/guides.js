import * as T from 'three'
import { Fabric } from './fabric.js'
import { windAt } from './drape.js'
import { bakeMotion } from './cache.js'
// Multiple strands bind to one simulated guide. A pair of follicle pins
// fixes root direction. Length, bend and rest-shape memory are independent.
export function bakeGuides(node, clip, recipe, transformAt) {
  const { lines, guide, wind, steps = 6, drag = 4.3, memory = 54, thickness = 0.0012 } = recipe
  const points = lines.flat(),
    angles = [],
    rest = points.flat()
  if (!lines.length || !lines.every((g) => g.length >= 3) || guide.length !== node.geo.vertices.length)
    throw Error('Inconsistent groom')
  const sim = new Fabric(rest, { mass: 0.00001, drag, air: 0, skin: thickness })
  let base = 0
  for (const line of lines) {
    sim.pin(base)
    sim.pin(base + 1)
    for (let i = 0; i < line.length; i++) {
      angles.push(i / (line.length - 1))
      if (i > 0) sim.link(base + i, base + i - 1, 0.0001)
      if (i > 1) sim.link(base + i, base + i - 2, 0.038, 'bend')
      if (i > 3) sim.link(base + i, base + i - 4, 0.33, 'curl')
    }
    base += line.length
  }
  const world = sim.x.slice(),
    prev = world.slice(),
    goals = world.slice(),
    v = new T.Vector3(),
    frames = []
  let mat = new T.Matrix4(),
    inverse = mat.clone(),
    dt = 1 / (steps * clip.fps)
  for (let f = -15; f <= clip.end; f++) {
    mat.copy(transformAt(Math.max(0, f)))
    inverse.copy(mat).invert()
    prev.set(world)
    for (let j = 0; j < points.length; j++)
      v.fromArray(points[j])
        .applyMatrix4(mat)
        .toArray(world, j * 3)
    if (f === -15) {
      prev.set(world)
      sim.x.set(world)
    }
    const skull = [new T.Vector3(0, 0.052, 0.037), new T.Vector3(0, 0.072, -0.039)].map((p) =>
      p.applyMatrix4(mat).toArray(),
    )
    for (let sub = 1; sub <= steps; sub++) {
      const u = sub / steps,
        t = f - 1 + u,
        air = windAt(wind, t)
      for (let i = 0; i < world.length; i++) goals[i] = (1 - u) * prev[i] + u * world[i]
      for (let j = 0; j < points.length; j++) {
        let a = 3 * j,
          h = angles[j],
          k = memory * (1 + 13 * (1 - h) ** 3)
        const flutter = Math.sin(133 * world[a + 2] + 0.68 * t + 22 * world[a]) * 6.7
        for (let dim = 0; dim < 3; dim++)
          sim.v[a + dim] +=
            dt *
            (k * (goals[a + dim] - sim.x[a + dim]) + (dim === 2 ? flutter : dim === 1 ? 0.48 * flutter : 0))
      }
      sim.step(dt, {
        iterations: 6,
        targets: goals,
        wind: air.map((x) => x * 1.12),
        capsules: [[skull[0], skull[1], 0.066]],
      })
    }
    if (f < 0) continue
    const delta = new Float32Array(world.length)
    for (let j = 0; j < points.length; j++) {
      v.fromArray(sim.x, j * 3).applyMatrix4(inverse)
      for (let k = 0; k < 3; k++) delta[j * 3 + k] = v.getComponent(k) - points[j][k]
    }
    frames.push(delta)
  }
  bakeMotion(node, clip, frames, { guide })
  node.simulation.roots = lines.length
}
