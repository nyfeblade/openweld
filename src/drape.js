import * as T from 'three'
import { Fabric } from './fabric.js'
import { bakeMotion } from './cache.js'
const lerp = (a, b, t) => a + (b - a) * t
export function windAt(keys, frame) {
  if (!keys?.length) return [0, 0, 0]
  let i = 1
  while (i < keys.length && frame > keys[i][0]) i++
  if (i === keys.length || frame <= keys[0][0]) return keys[i === keys.length ? i - 1 : 0].slice(1)
  const a = keys[i - 1],
    b = keys[i],
    u = (frame - a[0]) / (b[0] - a[0]),
    q = u * u * (3 - 2 * u)
  return [1, 2, 3].map((j) => lerp(a[j], b[j], q))
}
// Bind a rectangular UV lattice to an animated surface. A loose fabric uses
// its object's matrix. A sleeve uses the inverse of the blended skin matrix
// at each guiding vertex to carry world-space corrections back to rest space.
export function drape({ doc, objects }, clip, recipe, poseAt) {
  let {
    id,
    cols,
    rows,
    wrap = false,
    pins = [],
    wind,
    substeps = 6,
    iterations = 7,
    colliders = [],
    preRoll = 15,
    noise = 0,
    self = false,
    stiffness = {},
    material = {},
    limits,
    gridIndices,
  } = recipe
  if (
    ![material.drag ?? 2.4, material.air ?? 3.2, material.skin ?? 0.003, noise].every(
      (x) => Number.isFinite(x) && x >= 0,
    )
  )
    throw Error('Use nonnegative solver parameters')
  if (
    wind &&
    (!Array.isArray(wind) ||
      !wind.every((v, i) => v.length === 4 && v.every(Number.isFinite) && (!i || v[0] > wind[i - 1][0])))
  )
    throw Error('Wind keys must be ordered frame, X, Y, Z rows')
  const node = doc.nodes.find((o) => o.id === id),
    mesh = objects[id],
    count = cols * rows
  if (!node || !mesh.isMesh || !node.geo.uv || !node.geo.vertices)
    throw Error('Drape needs a triangle mesh with UVs')
  if (
    ![cols, rows, iterations, substeps, preRoll].every(Number.isInteger) ||
    cols < 2 ||
    rows < 2 ||
    count > 16000 ||
    iterations < 1 ||
    iterations > 40 ||
    substeps < 1 ||
    substeps > 48 ||
    preRoll < 0 ||
    preRoll > 240
  )
    throw Error('Invalid solver budget')
  if (!gridIndices) {
    // Select grid samples by nearest UV, once at bind time.
    const best = new Float64Array(count).fill(Infinity)
    gridIndices = new Array(count).fill(-1)
    for (let i = 0; i < node.geo.uv.length; i++) {
      const [u, v] = node.geo.uv[i],
        x = u * (wrap ? cols : cols - 1),
        y = (1 - v) * (rows - 1),
        a = Math.round(x),
        b = Math.round(y),
        p = b * cols + (wrap ? a % cols : a)
      if (a < 0 || a >= (wrap ? cols + 1 : cols) || b < 0 || b >= rows) continue
      const d = (x - a) ** 2 + (y - b) ** 2
      if (d < best[p]) {
        best[p] = d
        gridIndices[p] = i
      }
    }
  }
  if (gridIndices.length !== count || !gridIndices.every((i) => Number.isInteger(i) && node.geo.vertices[i]))
    throw Error('No valid vertex for a grid cell. Supply a denser UV grid or gridIndices.')
  const rest = new Float64Array(count * 3),
    indices = gridIndices
  indices.forEach((i, k) => rest.set(node.geo.vertices[i], k * 3))
  const constraints = new Float64Array(rest)
  if (recipe.flat) {
    const [width, length] = recipe.flat
    for (let i = 0; i < count; i++) {
      const v = Math.floor(i / cols) / (rows - 1),
        u = (i % cols) / (cols - 1)
      const widthAt = recipe.gather ? width - (width - recipe.gather) * Math.exp(-v * 10) : width
      constraints.set([(u - 0.5) * widthAt, v * length, 0], i * 3)
    }
  }
  const sim = new Fabric(constraints, material).grid(cols, rows, { ...stiffness, wrap })
  for (let p of pins) sim.pin(p)
  if (limits) {
    if (limits.length !== count || !limits.every((x) => x >= 0 && Number.isFinite(x)))
      throw Error('One nonnegative limit per point')
    sim.tethers.set(limits)
  }
  const point = new T.Vector3(),
    matrix = new T.Matrix4(),
    tmp = new T.Matrix4()
  const matrices = Array.from({ length: count }, () => new T.Matrix4())
  const pos = new Float64Array(count * 3),
    prev = pos.slice(),
    targets = pos.slice()
  const parts = colliders.map(([from, to, r]) => {
    if (!objects[from] || !objects[to] || !(r > 0)) throw Error('Invalid collision capsule')
    return [objects[from], objects[to], r]
  })
  const snapshots = [],
    dt = 1 / (substeps * clip.fps)
  let prevBodies,
    peak = 0,
    avg = 0
  for (let f = -preRoll; f <= clip.end; f++) {
    prev.set(pos)
    if (f === -preRoll || f > 0) poseAt(Math.max(f, 0))
    const bodies = parts.map(([a, b, r]) => [
      a.getWorldPosition(point).toArray(),
      b.getWorldPosition(point).toArray(),
      r,
    ])
    for (let i = 0; i < count; i++) {
      const vertex = indices[i],
        m = matrices[i]
      m.copy(mesh.matrixWorld)
      if (mesh.isSkinnedMesh) {
        matrix.elements.fill(0)
        for (const [j, w] of node.skin.weights[vertex]) {
          tmp.multiplyMatrices(mesh.skeleton.bones[j].matrixWorld, mesh.skeleton.boneInverses[j])
          for (let k = 0; k < 16; k++) matrix.elements[k] += tmp.elements[k] * w
        }
        m.multiply(mesh.bindMatrixInverse).multiply(matrix).multiply(mesh.bindMatrix)
      }
      point
        .fromArray(rest, 3 * i)
        .applyMatrix4(m)
        .toArray(pos, i * 3)
      m.invert()
    }
    if (f === -preRoll) {
      sim.x.set(pos)
      prev.set(pos)
      prevBodies = bodies
    }
    for (let sub = 1; sub <= substeps; sub++) {
      const u = sub / substeps,
        t = f - 1 + u
      for (let i = 0; i < pos.length; i++) targets[i] = lerp(prev[i], pos[i], u)
      const capsules = bodies.map(([a, b, r], j) => [
        a.map((v, k) => lerp(prevBodies[j][0][k], v, u)),
        b.map((v, k) => lerp(prevBodies[j][1][k], v, u)),
        r,
      ])
      sim.step(dt, {
        targets,
        capsules,
        iterations,
        wind: windAt(wind, t),
        self: self && sub % 2 === 0,
        noise,
        time: t / clip.fps,
      })
    }
    prevBodies = bodies
    if (f < 0) continue
    const frame = new Float32Array(pos.length)
    for (let k = 0; k < count; k++) {
      point.fromArray(sim.x, 3 * k).applyMatrix4(matrices[k])
      for (let j = 0; j < 3; j++) frame[3 * k + j] = point.getComponent(j) - rest[3 * k + j]
    }
    snapshots.push(frame)
    const stats = sim.strain()
    peak = Math.max(peak, stats.max)
    avg += stats.mean
  }
  bakeMotion(node, clip, snapshots, { cols, rows, wrap })
  node.simulation.recipe = recipe
  return {
    id,
    particles: count,
    links: sim.edges.length,
    steps: (clip.end + 1 + preRoll) * substeps,
    contactProjections: sim.contactCount,
    peakStrain: peak,
    meanStrain: avg / snapshots.length,
  }
}
// A rectangular cut pattern hanging from its top edge. The grid and
// constraint graph use shared, deterministic row-major indices.
export function fabricPanel({
  id,
  mat,
  parent,
  p = [0, 1, 0],
  r = [0, 0, 0],
  width = 0.6,
  length = 0.42,
  cols = 17,
  rows = 13,
}) {
  if (
    ![width, length].every((q) => Number.isFinite(q) && q > 0) ||
    ![cols, rows].every((q) => Number.isInteger(q) && q >= 2) ||
    rows * cols > 16000
  )
    throw Error('Invalid cloth dimensions')
  const vertices = [],
    indices = [],
    uv = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i,
        u = i / (cols - 1),
        v = j / (rows - 1)
      vertices.push([width * (u - 0.5), -v * length, 0])
      uv.push([u, 1 - v])
      if (i && j) indices.push(k - cols - 1, k - 1, k - cols, k - cols, k - 1, k)
    }
  return { id, kind: 'mesh', mat, parent, p, r, geo: { type: 'mesh', vertices, uv, indices } }
}
