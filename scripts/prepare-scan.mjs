// Example usage in Guide.md, Surface modeling.
import { readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { Color } from 'three'
import { scanContainer, readScan, scanLevels, scanStream } from '../src/realism/scan.js'
const [source, output, sizes = '18000,5000,1000', format = 'stream', smooth] = process.argv.slice(2)
if (!source || !output || !['stream', 'scene'].includes(format) || (smooth && smooth !== '--smooth'))
  throw Error('prepare-scan.mjs input.gltf|input.glb output 18000,5000,1000 stream|scene [--smooth]')
const file = realpathSync(source),
  root = dirname(file)
function local(uri) {
  if (/^data:[^,]+;base64,/.test(uri)) return Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
  if (!uri || /^[a-z]+:/i.test(uri)) throw Error('Only local scan dependencies are supported')
  const name = realpathSync(join(root, decodeURIComponent(uri)))
  if (!name.startsWith(root + sep)) throw Error('Scan dependencies must be inside the glTF folder')
  return readFileSync(name)
}
function load() {
  const raw = readFileSync(file)
  if (/\.glb$/i.test(file)) return scanContainer(raw)
  const doc = JSON.parse(raw.toString('utf8'))
  if (doc.buffers?.length !== 1) throw Error('Expected a single glTF buffer')
  return { doc, bytes: local(doc.buffers[0].uri) }
}
const { doc, bytes } = load()
const scan = readScan(doc, bytes)
const lods = await scanLevels(scan, sizes.split(',').map(Number), { smooth: smooth === '--smooth' })
const report = {
  triangles: scan.index.count / 3,
  bounds: [scan.boundingBox.min.toArray(), scan.boundingBox.max.toArray()],
  levels: lods.map(({ geometry, ...stats }) => stats),
}
if (format === 'stream') writeFileSync(output, scanStream(lods))
else {
  const { blank, build, dispose } = await import('../src/engine.js')
  const project = blank()
  project.name = basename(source)
  const src = doc.materials?.[doc.meshes[0].primitives[0].material] ?? {}
  const pbr = src.pbrMetallicRoughness ?? {}
  const map = (ref) => {
    if (!ref) return
    if (ref.texCoord || ref.extensions?.KHR_texture_transform)
      throw Error('Scanned materials require untransformed TEXCOORD_0 maps')
    const image = doc.images[doc.textures[ref.index].source]
    if (image.uri?.startsWith('data:')) return image.uri
    if (image.bufferView != null) {
      const v = doc.bufferViews[image.bufferView],
        offset = v.byteOffset ?? 0
      if (
        v.buffer !== 0 ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(v.byteLength) ||
        v.byteLength <= 0 ||
        offset + v.byteLength > bytes.byteLength
      )
        throw Error('Invalid scan texture view')
      return (
        'data:' +
        image.mimeType +
        ';base64,' +
        Buffer.from(bytes.subarray(offset, offset + v.byteLength)).toString('base64')
      )
    }
    const mime =
      image.mimeType ??
      (/\.png$/i.test(image.uri) ? 'image/png' : /\.webp$/i.test(image.uri) ? 'image/webp' : 'image/jpeg')
    return 'data:' + mime + ';base64,' + local(image.uri).toString('base64')
  }
  const orm = map(pbr.metallicRoughnessTexture)
  const rgba = pbr.baseColorFactor ?? [1, 1, 1, 1]
  project.materials = {
    Scan: {
      color: '#' + new Color(...rgba.slice(0, 3)).getHexString(),
      normalGain: src.normalTexture?.scale ?? 1,
      opacity: src.alphaMode === 'BLEND' ? rgba[3] : 1,
      map: map(pbr.baseColorTexture),
      normalMap: map(src.normalTexture),
      aoMap: map(src.occlusionTexture),
      metalnessMap: orm,
      roughnessMap: orm,
      roughness: pbr.roughnessFactor ?? 1,
      metalness: pbr.metallicFactor ?? 1,
      flipY: false,
      double: !!src.doubleSided,
    },
  }
  project.nodes = lods.map(({ geometry: g }, i) => ({
    kind: 'mesh',
    id: 'Scan_LOD' + i,
    mat: 'Scan',
    visible: i === 0,
    geo: {
      type: 'mesh',
      vertices: [...g.attributes.position.array],
      normals: [...g.attributes.normal.array],
      uv: [...g.attributes.uv.array],
      indices: [...g.index.array],
    },
  }))
  const model = build(project)
  dispose(model)
  writeFileSync(output, JSON.stringify(project))
}
console.log(JSON.stringify(report, null, 2))
