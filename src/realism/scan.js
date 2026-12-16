// Texture-aware simplification of static glTF scans for offline game use.
// Preserve UV boundaries and authored normals. Work entirely on source copies.
import { BufferAttribute, BufferGeometry } from 'three'
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js'
import { zlibSync } from 'fflate'
const formats = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
function validate(ok, msg) {
  if (!ok) throw Error(msg)
}
// Parse an uncompressed GLB without loading external dependencies. The
// geometry reader below accepts the same (doc, bytes) pair for .gltf files.
export function scanContainer(src) {
  validate(src instanceof Uint8Array && src.byteLength >= 20, 'Expected binary glTF 2.0')
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength)
  const word = (off) => view.getUint32(off, true)
  validate(word(0) === 0x46546c67 && word(4) === 2 && word(8) === src.byteLength, 'Expected binary glTF 2.0')
  let doc, bytes
  for (let cursor = 12; cursor < src.byteLength;) {
    validate(cursor + 8 <= src.byteLength, 'Truncated GLB chunk')
    const size = word(cursor),
      kind = word(cursor + 4)
    cursor += 8
    validate(size % 4 === 0 && cursor + size <= src.byteLength, 'Invalid GLB chunk length')
    const chunk = src.subarray(cursor, cursor + size)
    if (kind === 0x4e4f534a && !doc) doc = JSON.parse(new TextDecoder().decode(chunk))
    if (kind === 0x004e4942 && !bytes) bytes = chunk
    cursor += size
  }
  validate(
    doc?.buffers?.length === 1 &&
      bytes &&
      !doc.buffers[0].uri &&
      doc.buffers[0].byteLength <= bytes.byteLength,
    'Expected a single embedded glTF buffer',
  )
  return { doc, bytes }
}
function readAccessor(doc, bytes, i, channels, index = false) {
  const a = doc.accessors?.[i],
    v = doc.bufferViews?.[a?.bufferView],
    ArrayType = formats[a?.componentType]
  validate(
    a &&
      v &&
      v.buffer === 0 &&
      !v.extensions?.EXT_meshopt_compression &&
      !a.sparse &&
      !a.normalized &&
      ArrayType &&
      (index ? a.componentType !== 5126 : a.componentType === 5126) &&
      a.type === (index ? 'SCALAR' : 'VEC' + channels),
    'Expected dense float attributes and integer indices',
  )
  const len = ArrayType.BYTES_PER_ELEMENT,
    width = channels * len
  const base = v.byteOffset ?? 0,
    offset = a.byteOffset ?? 0,
    stride = v.byteStride ?? width
  validate(
    [base, offset, stride, v.byteLength, a.count].every((x) => Number.isSafeInteger(x) && x >= 0) &&
      stride >= width &&
      stride % len === 0 &&
      offset % len === 0 &&
      a.count > 0 &&
      a.count <= (index ? 12000000 : 4000000) &&
      base + v.byteLength <= bytes.byteLength &&
      offset + stride * (a.count - 1) + width <= v.byteLength,
    'Out of bounds scan accessor',
  )
  const start = bytes.byteOffset + base + offset
  validate(start % len === 0, 'Unaligned scan data')
  const src = new ArrayType(bytes.buffer, start, ((a.count - 1) * stride + width) / len)
  if (stride === width) return src.slice()
  const data = new ArrayType(a.count * channels)
  for (let j = 0; j < a.count; j++) {
    const off = (j * stride) / len
    data.set(src.subarray(off, off + channels), j * channels)
  }
  return data
}
export function readScan(doc, bytes, { mesh = 0, primitive = 0 } = {}) {
  const p = doc.meshes?.[mesh]?.primitives?.[primitive]
  validate(
    doc.asset?.version === '2.0' &&
      p &&
      (p.mode ?? 4) === 4 &&
      p.indices != null &&
      !p.targets &&
      p.attributes &&
      !Object.hasOwn(p.attributes ?? {}, 'JOINTS_0') &&
      !p.extensions?.KHR_draco_mesh_compression,
    'Choose an uncompressed static indexed glTF triangle mesh',
  )
  const result = new BufferGeometry()
  for (const [field, name, size] of [
    ['POSITION', 'position', 3],
    ['NORMAL', 'normal', 3],
    ['TEXCOORD_0', 'uv', 2],
  ]) {
    const array = readAccessor(doc, bytes, p.attributes[field], size)
    validate(array.every(Number.isFinite), 'Non-finite scan attribute')
    result.setAttribute(name, new BufferAttribute(array, size))
  }
  const index = readAccessor(doc, bytes, p.indices, 1, true)
  const { position, normal, uv } = result.attributes
  validate(
    normal.count === position.count &&
      uv.count === position.count &&
      index.length % 3 === 0 &&
      index.every((i) => i < position.count),
    'Scan has mismatched attributes or invalid indices',
  )
  result.setIndex(new BufferAttribute(index, 1))
  result.computeBoundingBox()
  return result
}
// Scans from some DCCs have separate normals at every corner. Smooth those
// only when requested. Keep position/UV discontinuities at chart boundaries.
function joinNormals(g) {
  const { position: p, uv: t } = g.attributes,
    unique = new Map(),
    remap = new Uint32Array(p.count),
    positions = [],
    coords = []
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)],
      u = [t.getX(i), t.getY(i)]
    const key = v.join() + ',' + u.join()
    if (!unique.has(key)) {
      unique.set(key, unique.size)
      positions.push(...v)
      coords.push(...u)
    }
    remap[i] = unique.get(key)
  }
  const result = new BufferGeometry()
  result.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3))
  result.setAttribute('uv', new BufferAttribute(Float32Array.from(coords), 2))
  result.setIndex(
    new BufferAttribute(
      Uint32Array.from(g.index.array, (i) => remap[i]),
      1,
    ),
  )
  result.computeVertexNormals()
  return result
}
export async function scanLevels(g, budgets, { smooth = false } = {}) {
  validate(
    Array.isArray(budgets) &&
      budgets.length > 0 &&
      budgets.length <= 6 &&
      budgets.every((v, i) => Number.isInteger(v) && v >= 32 && v <= 4000000 && (!i || v < budgets[i - 1])),
    'Supply 1–6 descending scan budgets from 32 to 4,000,000 triangles',
  )
  await MeshoptSimplifier.ready
  if (smooth) g = joinNormals(g)
  const { position, uv, normal } = g.attributes
  const indices = Uint32Array.from(g.index.array)
  const features = new Float32Array(position.count * 5)
  for (let i = 0; i < position.count; i++) {
    features.set(uv.array.subarray(2 * i, 2 * i + 2), 5 * i)
    features.set(normal.array.subarray(3 * i, 3 * i + 3), 5 * i + 2)
  }
  return budgets.map((budget) => {
    const [kept, error] =
      budget * 3 >= indices.length
        ? [indices.slice(), 0]
        : MeshoptSimplifier.simplifyWithAttributes(
            indices,
            position.array,
            3,
            features,
            5,
            [0.04, 0.04, 0.01, 0.01, 0.01],
            null,
            3 * budget,
            0.22,
            [],
          )
    validate(kept.length, 'Mesh simplification collapsed the scan')
    const [remap, count] = MeshoptSimplifier.compactMesh(kept)
    const result = new BufferGeometry()
    for (const [key, attribute] of Object.entries(g.attributes)) {
      const width = attribute.itemSize,
        data = new Float32Array(count * width)
      for (let i = 0; i < remap.length; i++)
        if (remap[i] < count) data.set(attribute.array.subarray(i * width, (i + 1) * width), width * remap[i])
      result.setAttribute(key, new BufferAttribute(data, width))
    }
    result.setIndex(new BufferAttribute(count < 65536 ? Uint16Array.from(kept) : kept, 1))
    result.computeBoundingBox()
    return { geometry: result, budget, error, triangles: kept.length / 3, vertices: count }
  })
}
// An aligned binary envelope keeps typed array access zero-copy after inflation.
// It is an optional stream format. Editable scenes always use standard arrays.
export function scanStream(levels) {
  const parts = [],
    header = { schema: 'openweld-scan-1', levels: [] }
  let bytes = 0
  function append(a) {
    const offset = bytes
    bytes += a.byteLength
    parts.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))
    return offset
  }
  for (const { geometry: g, vertices, triangles, budget, error } of levels) {
    const { position, normal, uv } = g.attributes
    const index = g.index.array
    header.levels.push({
      budget,
      error,
      triangles,
      vertices,
      position: append(position.array),
      normal: append(normal.array),
      uv: append(uv.array),
      index: append(index),
      bits: index.BYTES_PER_ELEMENT * 8,
    })
    if (bytes % 4) append(new Uint8Array(4 - (bytes % 4)))
  }
  const text = new TextEncoder().encode(JSON.stringify(header))
  const start = (text.length + 7) & ~3
  const payload = new Uint8Array(start + bytes)
  new DataView(payload.buffer).setUint32(0, text.length, true)
  payload.set(text, 4)
  let cursor = start
  for (const part of parts) {
    payload.set(part, cursor)
    cursor += part.length
  }
  return zlibSync(payload, { level: 6 })
}
