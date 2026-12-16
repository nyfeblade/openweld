import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { inflateSync } from 'node:zlib'
import { SphereGeometry } from 'three'
import { build, dispose } from '../src/engine.js'
import { readScan, scanContainer, scanLevels, scanStream } from '../src/realism/scan.js'

function fixture() {
  const g = new SphereGeometry(1, 32, 16)
  const { position, normal, uv } = g.attributes
  const interleaved = new Float32Array(8 * position.count)
  for (let i = 0; i < position.count; i++) {
    interleaved.set(position.array.subarray(i * 3, i * 3 + 3), i * 8)
    interleaved.set(normal.array.subarray(i * 3, i * 3 + 3), i * 8 + 3)
    interleaved.set(uv.array.subarray(i * 2, i * 2 + 2), i * 8 + 6)
  }
  const bytes = Buffer.concat([Buffer.from(interleaved.buffer), Buffer.from(g.index.array.buffer)])
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bytes.length }],
    meshes: [
      { primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] },
    ],
    bufferViews: [
      { buffer: 0, byteStride: 32, byteLength: interleaved.byteLength },
      { buffer: 0, byteOffset: interleaved.byteLength, byteLength: g.index.array.byteLength },
    ],
    accessors: [
      ...['VEC3', 'VEC3', 'VEC2'].map((type, i) => ({
        type,
        componentType: 5126,
        count: position.count,
        bufferView: 0,
        byteOffset: 12 * i,
      })),
      { type: 'SCALAR', componentType: 5123, count: g.index.count, bufferView: 1 },
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.25, 0.5, 0.75, 1],
          roughnessFactor: 0.66,
          metallicFactor: 0.32,
        },
      },
    ],
  }
  return { doc, bytes }
}
function binary({ doc, bytes }) {
  const json = Buffer.from(JSON.stringify(doc))
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8)
  const len = (json.length + 3) & ~3
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + len + bytes.length, 8)
  header.writeUInt32LE(len, 12)
  header.write('JSON', 16)
  bin.writeUInt32LE(bytes.length)
  bin.write('BIN', 4)
  return Buffer.concat([header, json, Buffer.alloc(len - json.length, 32), bin, bytes])
}
test('GLB and interleaved glTF retain UVs and produce aligned independent LODs', async () => {
  const glb = binary(fixture())
  const { doc, bytes } = scanContainer(glb)
  const original = Buffer.from(bytes)
  const g = readScan(doc, bytes)
  const levels = await scanLevels(g, [1000, 350, 120], { smooth: true })
  assert.deepEqual(bytes, original)
  assert.equal(g.index.count, 960 * 3)
  assert.ok(levels[2].triangles < levels[1].triangles && levels[1].triangles < levels[0].triangles)
  const payload = inflateSync(scanStream(levels))
  const len = payload.readUInt32LE(0)
  const header = JSON.parse(payload.subarray(4, len + 4))
  assert.equal(header.schema, 'openweld-scan-1')
  for (const [i, l] of header.levels.entries()) {
    const base = payload.byteOffset + ((len + 7) & ~3)
    assert.deepEqual(
      new Float32Array(payload.buffer, base + l.uv, l.vertices * 2),
      levels[i].geometry.attributes.uv.array,
    )
    assert.deepEqual(
      new Uint16Array(payload.buffer, base + l.index, l.triangles * 3),
      levels[i].geometry.index.array,
    )
    assert.ok(levels[i].geometry.attributes.normal.array.every(Number.isFinite))
  }
})
test('rejects truncation, invalid topology and malformed budgets before reducing', async () => {
  const { doc, bytes } = fixture()
  const g = readScan(doc, bytes)
  await assert.rejects(scanLevels(g, [32, 64]), /descending/)
  assert.throws(() => scanContainer(binary(fixture()).subarray(0, 60)), /glTF/)
  assert.throws(() => readScan(doc, bytes.subarray(0, 120)), /bounds/)
  bytes.writeUInt16LE(65535, doc.bufferViews[1].byteOffset)
  assert.throws(() => readScan(doc, bytes), /invalid indices/)
  bytes.writeFloatLE(NaN, 0)
  assert.throws(() => readScan(doc, bytes), /Non-finite/)
})
test('scan CLI emits a usable editable project and preserves the base material', () => {
  const dir = mkdtempSync(join(tmpdir(), 'openweld-scan-'))
  try {
    const source = join(dir, 'test.glb'),
      out = join(dir, 'scan.json')
    writeFileSync(source, binary(fixture()))
    execFileSync(process.execPath, ['scripts/prepare-scan.mjs', source, out, '600,110', 'scene'])
    const project = JSON.parse(readFileSync(out))
    const m = build(project)
    try {
      assert.equal(m.objects.Scan_LOD0.visible, true)
      assert.equal(m.objects.Scan_LOD1.visible, false)
      assert.equal(m.objects.Scan_LOD0.material.roughness, 0.66)
      assert.ok(m.objects.Scan_LOD1.geometry.index.count < m.objects.Scan_LOD0.geometry.index.count)
      assert.ok(m.objects.Scan_LOD0.geometry.attributes.uv.count > 10)
    } finally {
      dispose(m)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('orthographic impostors keep coverage, directional normals and a stable framing box', async () => {
  const { impostor } = await import('../src/realism/impostor.js')
  const { doc, bytes } = fixture()
  const g = readScan(doc, bytes)
  const map = {
    width: 2,
    height: 2,
    data: Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]),
  }
  const atlas = impostor([{ geometry: g, map }], { size: 48, views: 4, elevations: [0, 60], samples: 3 })
  assert.deepEqual(atlas.layout.extent, [2, 2, 2])
  assert.equal(atlas.layout.width, 192)
  assert.equal(atlas.layout.height, 96)
  const mid = 4 * (24 * 192 + 24)
  assert.equal(atlas.rgba[mid + 3], 255)
  assert.ok(atlas.detail[mid + 2] > 249 && atlas.detail[mid + 3] > 180)
  assert.ok(atlas.rgba.some((v, i) => i % 4 === 3 && v > 0 && v < 255))
  const cutout = impostor([{ geometry: g, map: { ...map, data: new Uint8Array(16) } }], {
    size: 32,
    views: 2,
    elevations: [0],
  })
  assert.equal(
    cutout.rgba.some((v) => v),
    false,
  )
  assert.throws(() => impostor([{ geometry: g }], { size: 2048, views: 16 }), /budget/)
  assert.throws(() => impostor([{ geometry: g }], { views: 0 }), /layout/)
  assert.throws(() => impostor([{ geometry: g, map: { ...map, data: new Uint8Array(12) } }]), /RGBA/)
})

test('hydraulic and thermal terrain transport conserves solid volume, produces drainage and leaves input intact', async () => {
  const { decodeTerrain, erode } = await import('../src/lab/erosion.js')
  const pixels = Uint8Array.from({ length: 9 * 3 }, (_, i) => [128, 2, 64][i % 3])
  assert.ok(decodeTerrain(pixels, 3, 3).every((v) => v === 2.25))
  assert.throws(() => decodeTerrain(pixels.subarray(0, 20), 3, 3), /RGB8/)
  const n = 41
  const h = Float32Array.from({ length: n * n }, (_, j) => {
    const x = (j % n) - n * 0.5,
      z = Math.floor(j / n) - n * 0.5
    return 14 - 0.46 * z + 0.03 * x * x + Math.sin(x * 0.6) * 0.25
  })
  const orig = h.slice()
  const opts = { iterations: 18, dx: 0.75, dz: 1.2, rain: 0.045, creep: 0.1, talus: 0.65 }
  const { elevation, runoff, rgba } = erode(h, n, n, opts)
  const total = (a) => a.reduce((n, x) => n + x, 0)
  assert.ok(Math.abs(total(h) - total(elevation)) < 0.002)
  assert.deepEqual(h, orig)
  assert.notDeepEqual(h, elevation)
  assert.ok(runoff.some((r) => r > 2))
  assert.equal(rgba.length, n * n * 4)
  assert.ok(rgba.some((v, i) => i % 4 === 2 && v > 32))
  assert.deepEqual(erode(h, n, n, opts).rgba, rgba)
  assert.deepEqual(erode(h, n, n, { iterations: 0 }).elevation, h)
  assert.throws(() => erode(h, n, n, { iterations: 1e8 }), /budget/)
  assert.throws(() => erode(h, n, n, { dx: 0 }), /parameters/)
})
test('an imported elevation grid feeds regular OpenWeld terrain, erosion, normals and lighting', async () => {
  const { geometry } = await import('../src/engine.js')
  const n = 16
  const elevation = Array.from(
    { length: (n + 1) ** 2 },
    (_, i) => 0.25 * Math.sin(i * 0.68) + (i % 7) * 0.015,
  )
  const def = { type: 'terrain', size: [10, 7], segments: n, elevation }
  const source = geometry(def)
  assert.ok(Math.abs(source.attributes.position.getY(15) - elevation[15]) < 0.00001)
  const baked = geometry({ ...def, erosion: { iterations: 9 }, lighting: { bounces: 1 } })
  assert.notDeepEqual(source.attributes.position.array, baked.attributes.position.array)
  for (const key of ['normal', 'color', 'position'])
    assert.ok(baked.attributes[key].array.every(Number.isFinite))
  assert.throws(() => geometry({ ...def, elevation: [1, 2, 3] }))
})
