// Photo-derived colour corrections for an existing UV-mapped, diffuse mesh.
// Fit log illumination in a first-order normal basis before blending pigments.
import * as T from 'three'
import { matchedCamera } from './portrait.js'

const clip = (v, a, b) => Math.max(a, Math.min(b, v))
const dot = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0)
const luma = (c) => dot(c, [0.26, 0.64, 0.1])
export function illumination(samples) {
  let beta = [0, 0, 0, 0]
  for (let pass = 0; pass < 5; pass++) {
    const A = Array.from({ length: 4 }, (_, i) => Array.from({ length: 5 }, (_, j) => (i === j ? 1 : 0)))
    for (const { axis, ratio, weight } of samples) {
      const w = weight / Math.max(1, Math.abs(ratio - dot(axis, beta)) / 0.19)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 5; j++) A[i][j] += w * axis[i] * (j === 4 ? ratio : axis[j])
    }
    for (let i = 0; i < 4; i++) {
      const h = A[i][i]
      for (let j = 0; j < 5; j++) A[i][j] /= h
      for (let k = 0; k < 4; k++)
        if (k !== i) {
          const s = A[k][i]
          for (let j = 0; j < 5; j++) A[k][j] -= s * A[i][j]
        }
    }
    beta = A.map((r) => r[4])
  }
  const dir = new T.Vector3(...beta.slice(1))
  return {
    beta,
    direction: dir.clone().normalize().toArray(),
    contrast: Math.min(1, dir.length()),
    gain: Math.exp(beta[0]),
  }
}
async function pixels(src) {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw Error('Use an embedded reference')
  const img = new Image()
  img.src = src
  await img.decode()
  const c = document.createElement('canvas'),
    ctx = c.getContext('2d')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  ctx.drawImage(img, 0, 0)
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data
  return (u, v) => {
    const i =
      (clip(Math.floor(u * c.width), 0, c.width - 1) +
        clip(Math.floor(v * c.height), 0, c.height - 1) * c.width) *
      4
    return [rgba[i], rgba[i + 1], rgba[i + 2]]
  }
}
export function depthBuffer(points, idx, width, height) {
  const depth = new Float32Array(width * height).fill(Infinity)
  for (let k = 0; k < idx.length; k += 3) {
    const [a, b, c] = [points[idx[k]], points[idx[k + 1]], points[idx[k + 2]]]
    const u = b.x - a.x,
      v = b.y - a.y,
      r = c.x - a.x,
      s = c.y - a.y,
      D = u * s - v * r
    if (Math.abs(D) < 1e-7 || Math.min(a.z, b.z, c.z) <= 0) continue
    const x1 = clip(Math.ceil(Math.max(a.x, b.x, c.x)), 0, width - 1),
      y1 = clip(Math.ceil(Math.max(a.y, b.y, c.y)), 0, height - 1)
    for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= y1; y++) {
      for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= x1; x++) {
        const m = ((x - a.x) * s - (y - a.y) * r) / D,
          n = (u * (y - a.y) - v * (x - a.x)) / D
        if (m >= 0 && n >= 0 && m + n <= 1) {
          const i = x + width * y
          depth[i] = Math.min(depth[i], 1 / ((1 - m - n) / a.z + m / b.z + n / c.z))
        }
      }
    }
  }
  return depth
}
export async function captureCoat(model, spec, result, id, strength = 0.55) {
  const mesh = model.objects[id]
  if (!mesh?.isMesh || mesh.isSkinnedMesh || !mesh.geometry.index || !mesh.geometry.attributes.uv)
    throw Error('Choose an indexed UV mesh')
  const src = model.doc.materials[model.doc.nodes.find((n) => n.id === id).mat]
  if (!src?.map) throw Error('Supply a base texture for colour calibration')
  const base = await pixels(src.map),
    { normal, position, uv } = mesh.geometry.attributes
  const sum = Array.from({ length: position.count }, () => [0, 0, 0, 0]),
    lights = []
  const normals = new T.Matrix3().getNormalMatrix(mesh.matrixWorld)
  for (const [j, v] of spec.views.entries()) {
    if (v.check) {
      lights.push(null)
      continue
    }
    const { width, height } = v
    if (
      width * height > 12000000 ||
      width < 1 ||
      height < 1 ||
      !Number.isInteger(width) ||
      !Number.isInteger(height)
    )
      throw Error('Use reference images up to 12 megapixels')
    const ref = await pixels(v.image),
      view = result.views[j]
    const cam = matchedCamera(spec, v, view.camera)
    const weights = { ...result.values, ...view.pose }
    const posed = sum.map((_, i) => {
      const p = new T.Vector3().fromBufferAttribute(position, i)
      for (const [name, index] of Object.entries(mesh.morphTargetDictionary || {})) {
        const w = weights[name] ?? mesh.morphTargetInfluences[index]
        if (w)
          p.addScaledVector(
            new T.Vector3().fromBufferAttribute(mesh.geometry.morphAttributes.position[index], i),
            w,
          )
      }
      return p.applyMatrix4(mesh.matrixWorld)
    })
    const pts = posed.map((p) => {
      const a = p.clone().applyMatrix4(cam.matrixWorldInverse),
        z = -a.z
      a.applyMatrix4(cam.projectionMatrix)
      return { x: ((1 + a.x) * width) / 2, y: ((1 - a.y) * height) / 2, z }
    })
    const depth = depthBuffer(pts, mesh.geometry.index.array, width, height)
    const samples = []
    for (let i = 0; i < pts.length; i++) {
      const { x, y, z } = pts[i]
      if (
        x < 3 ||
        y < 3 ||
        x >= width - 3 ||
        y >= height - 3 ||
        z <= 0 ||
        z > depth[Math.round(x) + width * Math.round(y)] + spec.unit * 0.082
      )
        continue
      const N = new T.Vector3().fromBufferAttribute(normal, i).applyMatrix3(normals).normalize()
      const facing = N.dot(cam.position.clone().sub(posed[i]).normalize())
      if (facing < 0.35) continue
      const rgb = ref(x / width, y / height),
        orig = base(uv.getX(i), src.flipY === false ? uv.getY(i) : 1 - uv.getY(i))
      if (luma(orig) < 35 || luma(rgb) < 12 || luma(rgb) > 243) continue
      const ratio = Math.log((luma(rgb) + 9) / (luma(orig) + 9))
      samples.push({ i, axis: [1, ...N.toArray()], ratio, weight: ((facing - 0.35) / 0.65) ** 2, rgb, orig })
    }
    const estimate = illumination(samples)
    lights.push({ ...estimate, samples: samples.length })
    for (const { i, axis, weight, rgb, orig } of samples) {
      const gain = clip(dot(axis, estimate.beta), -1, 0.72)
      const delta = clip(Math.log((luma(rgb) + 10) / (luma(orig) + 10)) - gain, -0.55, 0.48)
      const a = sum[i]
      for (let k = 0; k < 3; k++) {
        const chroma = Math.log((rgb[k] + 24) / (orig[k] + 24)) - gain - delta
        a[k] += weight * (delta + 0.26 * clip(chroma, -0.35, 0.35))
      }
      a[3] += weight
    }
  }
  // Smooth corrections, never the underlying hair detail. Don't propagate
  // across masked boundaries or use this to fill unobserved vertices.
  const indices = mesh.geometry.index.array
  const average = sum.map(() => new Float64Array(4))
  for (let step = 0; step < 3; step++) {
    for (const a of average) a.fill(0)
    for (let k = 0; k < indices.length; k++) {
      const a = indices[k],
        b = indices[k % 3 === 2 ? k - 2 : k + 1]
      if (sum[a][3] < 0.01 || sum[b][3] < 0.01) continue
      for (let j = 0; j < 4; j++) average[a][j] += sum[b][j]
    }
    sum.forEach((a, i) => {
      const b = average[i]
      if (b[3] > 0) for (let j = 0; j < 3; j++) a[j] = 0.4 * a[j] + (0.6 * a[3] * b[j]) / b[3]
    })
  }
  let covered = 0
  const colors = sum.map((v) => {
    if (v[3] > 0.01) covered++
    // glTF requires every COLOR_0 component in [0,1]. Preserve the
    // original highlight wherever the photos exceed its white point.
    return v.slice(0, 3).map((t) => Math.min(1, +Math.exp((2.15 * strength * t) / (v[3] + 0.17)).toFixed(4)))
  })
  if (covered < 6) throw Error('Insufficient visible surface to sample')
  return { colors, lights, covered }
}
