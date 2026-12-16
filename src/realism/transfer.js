// Rest-pose, diffuse-independent normal and occlusion transfer. A ray starts
// outside each low-resolution texel and travels back along its shading normal.
import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { zlibSync } from 'fflate'
const table = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0)
  return v
})
function chunk(type, body) {
  const bytes = new Uint8Array(12 + body.length),
    view = new DataView(bytes.buffer)
  view.setUint32(0, body.length)
  bytes.set(new TextEncoder().encode(type), 4)
  bytes.set(body, 8)
  let crc = 0xffffffff
  for (let i = 4; i < bytes.length - 4; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255]
  view.setUint32(bytes.length - 4, ~crc)
  return bytes
}
// UV-up RGBA to a top-down, unassociated PNG. Works in stdio without a canvas.
export function pngURI(data, n, flip = true) {
  const header = new Uint8Array(13),
    view = new DataView(header.buffer)
  view.setUint32(0, n)
  view.setUint32(4, n)
  header.set([8, 6], 8)
  const pixels = new Uint8Array(n * (4 * n + 1))
  for (let y = 0; y < n; y++) {
    const row = flip ? n - y - 1 : y
    pixels.set(data.subarray(4 * n * row, 4 * n * (row + 1)), y * (4 * n + 1) + 1)
  }
  let raw = ''
  for (const bytes of [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(pixels, { level: 3 })),
    chunk('IEND', new Uint8Array()),
  ])
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return 'data:image/png;base64,' + btoa(raw)
}
const vec = () => new T.Vector3()
function read(attr, i) {
  return vec().fromBufferAttribute(attr, i)
}
export function pad(images, mask, n, iterations) {
  // Expand all shells at the same speed to avoid black seams in mipmaps.
  for (let it = 1; it <= iterations; it++) {
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] !== it) continue
      for (const j of [i - 1, i + 1, i - n, i + n]) {
        if (mask[j] !== 0 || Math.abs((i % n) - (j % n)) > 1) continue
        mask[j] = it + 1
        for (const image of images) image.set(image.subarray(4 * i, 4 * i + 4), 4 * j)
      }
    }
  }
}
export function transfer(
  low,
  high,
  { size: n = 256, cage = 0.1, samples = 4, reach = cage * 2, padding = 4 } = {},
) {
  if (
    ![64, 128, 256, 512, 1024].includes(n) ||
    !Number.isInteger(samples) ||
    samples < 0 ||
    samples > 32 ||
    n * n * samples > 4194304 ||
    !Number.isInteger(padding) ||
    padding < 0 ||
    padding > 16 ||
    ![cage, reach].every((v) => Number.isFinite(v) && v > 0)
  )
    throw Error('Check bake size, positive cage and reach, padding 0–16 and AO ray budget')
  const g = low.clone()
  const { position, uv, normal } = g.attributes
  if (!uv || !normal || !uv.array.every((v) => v >= -1e-6 && v <= 1.000001))
    throw Error('Target needs an unwrapped, single-tile UV set')
  if (!g.index) g.setIndex(Array.from({ length: position.count }, (_, i) => i))
  g.computeTangents()
  const tangent = g.attributes.tangent
  const tree = new MeshBVH(high, { indirect: true }),
    ray = new T.Ray()
  const normals = new Uint8ClampedArray(4 * n * n),
    ao = new Uint8ClampedArray(4 * n * n).fill(255),
    mask = new Uint8Array(n * n)
  for (let i = 0; i < n * n; i++) normals.set([128, 128, 255, 255], i * 4)
  let hits = 0,
    covered = 0,
    overlaps = 0,
    empty = 0,
    work = 0
  const p = vec(),
    N = vec(),
    U = vec(),
    V = vec(),
    H = vec(),
    xAxis = vec(),
    yAxis = vec()
  for (let f = 0; f < g.index.count; f += 3) {
    const ids = [0, 1, 2].map((i) => g.index.getX(f + i))
    const [a, b, c] = ids.map((j) => new T.Vector2().fromBufferAttribute(uv, j).multiplyScalar(n))
    const det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    if (Math.abs(det) < 1e-9) {
      empty++
      continue
    }
    const l = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
      r = Math.min(n, Math.ceil(Math.max(a.x, b.x, c.x)))
    const bottom = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
      top = Math.min(n, Math.ceil(Math.max(a.y, b.y, c.y)))
    work += (r - l) * (top - bottom)
    if (work > 64 * n * n + 1e6) throw Error('Excessive UV overdraw. Unwrap the target first.')
    const points = ids.map((i) => read(position, i)),
      ns = ids.map((i) => read(normal, i)),
      ts = ids.map((i) => read(tangent, i))
    const sign = tangent.getW(ids[0])
    for (let y = bottom; y < top; y++)
      for (let x = l; x < r; x++) {
        const dx = x + 0.5 - a.x,
          dy = y + 0.5 - a.y
        const v = (dx * (c.y - a.y) - dy * (c.x - a.x)) / det,
          w = ((b.x - a.x) * dy - (b.y - a.y) * dx) / det,
          u = 1 - v - w
        if (Math.min(u, v, w) < -1e-7) continue
        const i = y * n + x,
          k = i * 4
        if (mask[i]) {
          if (Math.min(u, v, w) > 1e-7) overlaps++
          continue
        }
        covered++
        mask[i] = 254
        const interp = (out, arr) =>
          out.copy(arr[0]).multiplyScalar(u).addScaledVector(arr[1], v).addScaledVector(arr[2], w)
        interp(p, points)
        interp(N, ns).normalize()
        interp(U, ts)
        U.addScaledVector(N, -U.dot(N)).normalize()
        V.crossVectors(N, U).multiplyScalar(sign)
        ray.origin.copy(p).addScaledVector(N, cage)
        ray.direction.copy(N).negate()
        const hit = tree.raycastFirst(ray, T.DoubleSide, 0, cage * 2)
        if (!hit) continue
        mask[i] = 1
        hits++
        H.copy(hit.normal || hit.face.normal).normalize()
        if (H.dot(N) < 0) H.negate()
        normals[k] = 127.5 * (1 + H.dot(U))
        normals[k + 1] = 127.5 * (1 + H.dot(V))
        normals[k + 2] = 127.5 * (1 + H.dot(N))
        if (!samples) continue
        xAxis
          .set(Math.abs(H.y) > 0.9 ? 1 : 0, Math.abs(H.y) > 0.9 ? 0 : 1, 0)
          .cross(H)
          .normalize()
        yAxis.crossVectors(H, xAxis)
        ray.origin.copy(hit.point).addScaledVector(H, Math.max(1e-7, cage * 0.0005))
        let occlusion = 0
        for (let j = 0; j < samples; j++) {
          const t = (j + 0.5) / samples,
            a = 2.399963 * (j + i * 13)
          ray.direction
            .copy(H)
            .multiplyScalar(Math.sqrt(1 - t))
            .addScaledVector(xAxis, Math.cos(a) * Math.sqrt(t))
            .addScaledVector(yAxis, Math.sin(a) * Math.sqrt(t))
          const cover = tree.raycastFirst(ray, T.DoubleSide, 0, reach)
          if (cover) occlusion += 1 - cover.distance / reach
        }
        ao[k] = ao[k + 1] = ao[k + 2] = 255 * (1 - occlusion / samples)
      }
  }
  if (!hits) throw Error('No detail hits. Check alignment or increase cage distance.')
  if (overlaps > 0) throw Error('Overlapping target UVs. Unwrap before baking.')
  for (let i = 0; i < mask.length; i++) if (mask[i] === 254) mask[i] = 0
  pad([normals, ao], mask, n, padding)
  return {
    normals,
    ao,
    report: { size: n, samples, hits, misses: covered - hits, covered, degenerateUV: empty },
  }
}
export function bakeDetail(doc, scene, a) {
  const source = scene.objects[a.source],
    target = scene.objects[a.id],
    node = doc.nodes.find((n) => n.id === a.id)
  if (!source?.isMesh || !target?.isMesh || source === target || source.isSkinnedMesh || target.isSkinnedMesh)
    throw Error('Choose two different static meshes')
  const mat = doc.materials[node.mat]
  if (mat.repeat?.some((v) => v !== 1) || mat.offset?.some(Boolean) || mat.rotation || mat.flipY === false)
    throw Error('Bake to an untransformed UV set')
  if (!a.overwrite && (mat.normalMap || mat.aoMap))
    throw Error('Existing normal or AO map. Set overwrite to replace.')
  const name = a.to || node.id + '_Baked'
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(name) || name in doc.materials)
    throw Error('Choose an unused material name')
  const high = source.geometry.clone()
  if (a.space !== 'local') high.applyMatrix4(target.matrixWorld.clone().invert().multiply(source.matrixWorld))
  const { normals, ao, report } = transfer(target.geometry, high, a)
  doc.materials[name] = {
    ...mat,
    normalMap: pngURI(normals, report.size),
    ...(report.samples ? { aoMap: pngURI(ao, report.size) } : {}),
    detailBake: { source: a.source, ...report },
  }
  node.mat = name
}
