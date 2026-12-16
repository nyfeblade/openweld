import * as T from 'three'
import { cameraFrame } from './portrait.js'
import { depthBuffer } from './capture.js'
import { vec, clamp, fade, mix, bell } from './cranium.js'

export const linear = (rgb) => rgb.map((c) => Math.pow(clamp(c / 255), 2.2))
const gray = (rgb) => 0.27 * rgb[0] + 0.63 * rgb[1] + 0.1 * rgb[2]
const median = (values) => values.sort((a, b) => a - b)[values.length >> 1]
export function samples(im, u, v) {
  const { width: w, data } = im
  const x = Math.floor(u),
    y = Math.floor(v),
    i = (y * w + x) * 4
  return [0, 1, 2].map((k) => {
    const j = i + k
    const a = data[j] + (u - x) * (data[j + 4] - data[j])
    const b = data[j + 4 * w] + (u - x) * (data[j + 4 * w + 4] - data[j + 4 * w])
    return a + (v - y) * (b - a)
  })
}
function painted(p) {
  const [x, y, z] = p,
    a = Math.abs(x)
  const bib = fade(-1.95, -4.3, y) * fade(-1, 4, z)
  const stripes = bell(Math.sin(2.8 * x + 0.6 * Math.sin(2 * y) + 0.21 * z) / 0.46) * fade(0.4, 3, y)
  return mix(mix([118, 87, 68], [56, 39, 33], stripes), [193, 163, 135], bib)
}
function inMask(v, x, y) {
  for (const [u, t, dx, dy] of v.edges || []) {
    if ((x - u) * dx + (y - t) * dy >= -1) return false
  }
  for (const [u, t, r] of v.exclude || []) if ((x - u) ** 2 + (y - t) ** 2 < r * r) return false
  return true
}
// Separate the low-frequency exposure of each camera from the common
// pigmentation. Only the surface colours are saved. No view-aligned planes.
export function coatCapture(geometry, views, fit, rasters) {
  const { vertices, indices } = geometry
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices.flat(), 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const normals = vertices.map((_, i) => new T.Vector3().fromBufferAttribute(g.attributes.normal, i))
  g.dispose()
  const passes = []
  for (const [i, v] of views.entries()) {
    if (v.check) continue
    const { width, height } = v,
      im = rasters[i]
    if (!im || width !== im.width || height !== im.height || width * height > 12e6)
      throw Error('Invalid source resolution')
    const c = fit.views[i].camera,
      f = cameraFrame(v, c)
    const back = vec([0, 0, 1]).applyQuaternion(f.q)
    const pts = vertices.map((p) => {
      const P = vec(p),
        [x, y] = f.pixel(P)
      return { x, y, z: c[6] - P.dot(back) }
    })
    const depth = depthBuffer(pts, indices, width, height)
    const readings = [],
      tones = []
    for (const [j, { x, y, z }] of pts.entries()) {
      if (x < 4 || y < 4 || x >= width - 5 || y >= height - 5 || !inMask(v, x, y)) continue
      const d = depth[Math.round(x) + width * Math.round(y)]
      if (!isFinite(d) || z > d + 0.1) continue
      const N = normals[j],
        dot = N.dot(f.origin.clone().sub(vec(vertices[j])).normalize())
      if (dot < 0.15) continue
      const rgb = samples(im, x, y)
      if (gray(rgb) > 231 || rgb[1] > rgb[0] * 1.14 + 12) continue
      const [a, b, h] = vertices[j]
      // The left and right cheeks usually have very different coverage.
      // Prefer a single high incidence observation at the scale of a stripe.
      const weight = dot ** 2.45 * Math.exp(clamp(a / 1.6, -1, 1) * Math.sin((c[0] * Math.PI) / 180) * 4.1)
      const dx = gray(samples(im, x + 2, y)) - gray(samples(im, x - 2, y))
      const dy = gray(samples(im, x, y + 2)) - gray(samples(im, x, y - 2))
      const tangent = vec([-dy, -dx, 0]).applyQuaternion(f.q).projectOnPlane(N).normalize()
      readings[j] = { rgb, weight, tangent, gradient: Math.hypot(dx, dy) }
      if (dot > 0.62 && Math.abs(a) < 4.2 && b > -0.94 && b < 3.21 && h > 1) tones.push(gray(rgb))
    }
    if (!tones.length) throw Error('Insufficient visible fur in ' + v.name)
    const level = median(tones)
    passes.push({ readings, level })
  }
  const reference = clamp(passes.reduce((s, p) => s + p.level, 0) / passes.length, 89, 130)
  const colours = [],
    comb = []
  let covered = 0
  vertices.forEach((p, i) => {
    const [x, y, z] = p,
      a = Math.abs(x),
      n = normals[i]
    const front = fade(0, 3, z),
      pad = bell((y + 3.04) / 1.07) * front * bell(a / 2.71)
    const eye = bell((a - 2.2) / 1.28) * bell(y / 0.94) * front
    const flow = vec([Math.tanh(x * 0.86) * 0.93, Math.tanh((y + 0.43) * 0.92) - 0.24, -0.62])
      .projectOnPlane(n)
      .normalize()
    const rgb = [0, 0, 0]
    let sum = 0
    for (const pass of passes) {
      const h = pass.readings[i]
      if (!h) continue
      const gain = clamp(reference / Math.max(1, pass.level), 0.72, 1.42)
      const w = h.weight
      sum += w
      for (let k = 0; k < 3; k++) rgb[k] += w * h.rgb[k] * gain
    }
    if (sum > 0.02) covered++
    for (const pass of passes) {
      const h = pass.readings[i]
      if (!h) continue
      const dot = flow.dot(h.tangent)
      flow.addScaledVector(h.tangent, (dot * 0.58 * fade(10, 37, h.gradient) * h.weight) / sum)
    }
    const length = clamp(
      0.88 +
        0.15 * fade(0.6, 4, a) -
        0.68 * eye -
        0.59 * pad -
        0.58 * bell(x / 1.1) * front * bell((y + 0.94) / 2.04),
      0.04,
      1.1,
    )
    comb.push(flow.normalize().multiplyScalar(length).toArray())
    const colour = mix(
      painted(p),
      rgb.map((c) => c / (sum || 1)),
      fade(0.001, 0.115, sum),
    )
    const socket = Math.hypot((a - 2.11) / 1.12, (y - 0.36 * (a - 2.11)) / 0.79)
    // Exclude iris, sclera and catch lights from the skin pigmentation.
    const core = fade(1.18, 0.78, socket) * front
    const fur = mix(colour, [64, 44, 36], core * 0.85)
    const cream = front * bell((a - 1.49) / 1.84) * fade(-2.63, -3.68, y)
    const cheek = fade(1.7, 3.7, a) * bell((y + 1.25) / 1.79) * front
    const warmth = fade(-0.2, -1.4, -x)
    const tint = fur.map((c, k) => c * [0.972, 1.015, 1.056][k] * (0.956 + 0.115 * warmth + 0.15 * cheek))
    const dots = Math.max(
      ...[0, 1, 2].map(
        (j) =>
          bell((y + 2.97 + j * 0.26 - 0.13 * (a - 1.4)) / 0.091) *
          bell((a - 1.65) / 0.72) *
          (0.74 + 0.26 * Math.sin(19 * a + 3 * j)),
      ),
    )
    const coat = mix(tint, [199, 169, 147], 0.38 * cream)
    colours.push(linear(mix(coat, [69, 47, 34], dots * 0.67 * front)))
  })
  geometry.comb = comb
  geometry.colors = colours
  return { covered, total: vertices.length, levels: passes.map((p) => p.level) }
}

// One bounded colour update shared by all views. Use the residual of
// rendered fur (including shadows and the fibre layer), not raw albedo.
// Trial renders are scored by the caller, which can roll back the step.
export function adjustPigment(doc, photos, renders) {
  const { vertices, indices, colors } = doc.nodes.find((n) => n.id === 'Head').geo
  const points = vertices.map((p) => vec(p).multiplyScalar(100))
  const change = points.map(() => [0, 0, 0, 0])
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices.flat(), 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  for (const [i, v] of doc.portrait.views.entries()) {
    if (v.check) continue
    const f = cameraFrame(v, v.seed),
      axis = vec([0, 0, 1]).applyQuaternion(f.q)
    const pp = points.map((p) => {
      const [x, y] = f.pixel(p)
      return { x, y, z: v.seed[6] - axis.dot(p) }
    })
    const depth = depthBuffer(pp, indices, v.width, v.height)
    const ren = renders[i]
    for (let j = 0; j < pp.length; j++) {
      const { x, y, z } = pp[j]
      const p = points[j]
      if (x <= 4 || x >= v.width - 5 || y <= 4 || y >= v.height - 5 || p.z < 1.35 || !inMask(v, x, y))
        continue
      const d = depth[Math.round(x) + v.width * Math.round(y)]
      if (!isFinite(d) || z > d + 0.074 || ren.data[4 * (Math.floor(y) * v.width + Math.floor(x)) + 3] < 254)
        continue
      if (Math.hypot((Math.abs(p.x) - 2.15) / 1.13, (p.y - 0.34 * (Math.abs(p.x) - 2.15)) / 0.83) < 1.04)
        continue
      const angle = new T.Vector3()
        .fromBufferAttribute(g.attributes.normal, j)
        .dot(f.origin.clone().sub(p).normalize())
      const weight = fade(0.22, 0.87, angle) ** 2
      if (!weight) continue
      for (const [dx, dy] of [
        [0, 0],
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ]) {
        const rgb = samples(photos[i], x + dx, y + dy),
          pred = samples(ren, x + dx, y + dy)
        if (rgb[1] > rgb[0] + 8 || gray(rgb) > 232) continue
        for (let k = 0; k < 3; k++)
          change[j][k] += weight * clamp((rgb[k] - pred[k]) / (pred[k] + 28), -0.355, 0.355)
        change[j][3] += weight
      }
    }
  }
  g.dispose()
  return colors.map((rgb, i) =>
    rgb.map((a, k) => clamp(a * Math.exp((1.52 * change[i][k]) / (change[i][3] + 0.7)))),
  )
}
