import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { demo, profile } from '../src/cad/profile.js'
import { part, exportCAD, importCAD } from '../src/cad/kernel.js'
import { dxf } from '../src/cad/dxf.js'
import { compile, production } from '../src/studio/plan.js'
import { mix, audioFile } from '../src/studio/audio.js'
import { resample } from '../src/studio/resample/index.js'
import { phones } from '../src/studio/resample/voice.js'
import { fromPCM } from '../src/studio/pcm.js'
import { mp3 } from '../src/studio/mp3.js'

test('dimensioned stock stays editable, STEP placements and millimetres survive reopening', async () => {
  const a = await part(blank(), { profile: demo, name: 'Mount', position: [10, -2, 4] })
  validate(a)
  const n = a.nodes[0]
  assert.deepEqual(n.p, [10, 4, 2])
  const area = 96 * 56 - (4 - Math.PI) * 36 - Math.PI * (36 + 144)
  assert.ok(Math.abs(n.cad.volume - area * 6) < 1e-5)
  const b = await part(a, { profile: { ...demo, depth: 5 }, id: n.id })
  assert.equal(b.nodes.length, 1)
  assert.equal(b.nodes[0].mat, n.mat)
  assert.equal(n.cad.profile.depth, 6)
  assert.ok(Math.abs(b.nodes[0].cad.volume - area * 5) < 1e-5)
  const c = await part(b, {
    profile: {
      shape: 'polygon',
      depth: 8,
      points: [
        [-20, -10],
        [10, 0],
        [0, 20],
      ],
    },
    position: [123, 0, 0],
  })
  const saved = JSON.parse(JSON.stringify(c))
  await assert.rejects(exportCAD(saved, 'dxf'), /one part/)
  const file = await exportCAD(saved, 'stp')
  assert.match(new TextDecoder().decode(file), /CYLINDRICAL_SURFACE/)
  const opened = await importCAD(blank(), 'test.step', file)
  validate(opened)
  const bodies = opened.nodes.filter((n) => n.kind === 'mesh')
  assert.equal(bodies.length, 2)
  const vertices = bodies.flatMap((n) => n.geo.vertices)
  assert.equal(Math.max(...vertices.map((v) => v[0])), 133)
  assert.equal(Math.max(...vertices.map((v) => v[1])), 9)
  assert.deepEqual(await exportCAD(JSON.parse(JSON.stringify(opened)), 'step'), file)
  for (const b of bodies) b.p = [15, 0, 0]
  const moved = await importCAD(blank(), 'moved.step', await exportCAD(opened, 'step'))
  assert.equal(Math.max(...moved.nodes.flatMap((n) => n.geo?.vertices.map((v) => v[0]) ?? [])), 148)
  bodies[0].geo.vertices[0][2] += 2
  await assert.rejects(exportCAD(opened, 'step'), /unchanged/)
  saved.nodes[0].s = [1, 2, 1]
  await assert.rejects(exportCAD(saved, 'step'), /non-uniform/)
  saved.nodes[0].geo.vertices[0][0]++
  await assert.rejects(exportCAD(saved, 'step'), /Mesh changed/)
})

test('IGES reader keeps an original file and checks geometry before returning it', async () => {
  const bytes = new Uint8Array(
    readFileSync(
      new URL('../node_modules/occt-import-js/test/testfiles/cube-10x10mm/Cube 10x10.igs', import.meta.url),
    ),
  )
  const d = await importCAD(blank(), 'cube.igs', bytes)
  validate(d)
  assert.ok(d.nodes.some((n) => n.kind === 'mesh'))
  assert.deepEqual(await exportCAD(d, 'iges'), bytes)
  d.nodes.pop()
  await assert.rejects(exportCAD(d, 'igs'), /unchanged/)
})

test('sketch errors are caught before extrusion and DXF uses arc and diameter entities', () => {
  assert.throws(() => profile({ ...demo, holes: [[47, 0, 4]] }), /edge/)
  assert.throws(
    () =>
      profile({
        ...demo,
        holes: [
          [0, 0, 4],
          [3, 0, 4],
        ],
      }),
    /separate/,
  )
  assert.throws(
    () =>
      profile({
        shape: 'polygon',
        depth: 2,
        points: [
          [0, 0],
          [5, 5],
          [5, 0],
          [0, 5],
        ],
      }),
    /intersect/,
  )
  const count = (type, dimensions = true) =>
    new TextDecoder()
      .decode(dxf(demo, dimensions))
      .split('\n')
      .filter((e) => e === type).length
  assert.equal(count('DIMENSION'), 7)
  assert.equal(count('CIRCLE'), 5)
  assert.equal(count('ARC'), 4)
  assert.equal(count('DIMENSION', false), 0)
})

test('offline speech prints a playable, deterministic take that survives a save', () => {
  const d = blank()
  d.production = production(d, { tracks: [], seconds: 2 })
  const recipe = { kind: 'vox', text: 'Cut the power', wet: 0.55 }
  assert.ok(phones(recipe.text).includes('K'))
  const p = resample(d, recipe)
  assert.equal(p.tracks[0].zones[0].pcm, resample(d, recipe).tracks[0].zones[0].pcm)
  assert.equal(d.production.tracks.length, 0)
  d.production = p
  const plan = compile(JSON.parse(JSON.stringify(d)))
  const result = mix(plan)
  assert.ok(result.audio.some((x) => Math.abs(x) > 0.05))
  const bytes = audioFile(plan, 'mp3', { bitrate: 192 })
  assert.equal(bytes[0], 255)
  assert.equal(bytes[1] & 0xfe, 0xfa)
  assert.ok(bytes.length > 47000 && bytes.length < 50000)
  assert.throws(() => mp3(result.audio, 100), /kbps/)
  assert.throws(() => resample(d, { kind: 'power' }), /replace/)
  assert.throws(() => resample(d, { kind: 'vox', speed: 0 }), /speed/)
})

test('a stem can be sliced, reversed and rearranged independently of its source', () => {
  const d = blank()
  d.production = resample(d, { kind: 'kick' })
  const p = resample(d, { kind: 'break', source: 'kick1', order: [0, 0, -1, 0], drive: 0, start: 1 })
  const t = p.tracks[1]
  assert.equal(t.zones.length, 2)
  assert.deepEqual(t.cues[0].notes, [36, 36, 37, 36])
  const f = fromPCM(t.zones[0].pcm),
    r = fromPCM(t.zones[1].pcm)
  assert.equal(f[600], r[r.length - 601])
  p.tracks.shift()
  d.production = p
  assert.ok(mix(compile(d)).audio.some((x) => Math.abs(x) > 0.01))
  assert.throws(() => resample(d, { kind: 'break', source: 'not-found' }), /source track/)
})
