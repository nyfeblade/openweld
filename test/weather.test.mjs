import test from 'node:test'
import assert from 'node:assert/strict'
import { cloudCells } from '../src/lab/cloudCells.js'
import { elevation, oceanTile, waveTrain } from '../src/lab/ocean.js'
test('Runtime textures are reproducible and bounded', () => {
  for (const gen of [cloudCells, oceanTile]) {
    const cfg = { size: 16, frames: 12, seed: 73 },
      tile = gen(cfg)
    assert.deepEqual(tile.rgba, gen(cfg).rgba)
    assert.notDeepEqual(tile.rgba, gen({ ...cfg, seed: 74 }).rgba)
    assert.equal(tile.rgba.length, 16 * 16 * (tile.frames ?? 16) * 4)
    assert.throws(() => gen({ size: 4096 }))
  }
})
test('water surface and contacts use the same moving swell', () => {
  assert.equal(waveTrain.length, 8)
  const sample = elevation(45, 90, 2)
  assert.notEqual(sample, elevation(45, 90, 2.4))
  assert.equal(sample * 0.75, elevation(45, 90, 2, 0.75))
  assert.ok(Number.isFinite(sample))
})

import { checkAtlas } from '../src/realism/atlas.js'
import { bakedMaps } from '../src/realism/weather.js'
import { measureAtlas } from '../src/realism/atlas.js'
import { blank, build, dispose } from '../src/engine.js'
const prints = [
  {
    plane: 'xz',
    box: [-1, -1, 1, 1],
    resolution: 256,
    marks: [
      ['groove', -0.88, 0.32, 0.88, 0.32, 0.075, 0.95],
      ['paint', -0.48, -0.32, 0.48, -0.32, 0.13, 0.96],
      ['stain', 0.62, -0.85, 0.62, 0.82, 0.1, 0.83, 0.04],
      ['alloy', -0.62, -0.72, -0.62, 0.68, 0.14, 0.9],
    ],
  },
]
test('Printed finishes validate stroke and projection bounds', () => {
  const check = (p) => checkAtlas({ weather: { prints: p } })
  check(prints)
  assert.throws(() => check([{ ...prints[0], side: 2 }]), /side/)
  assert.throws(() => check([{ ...prints[0], box: [1, 0, 1, 1] }]), /side/)
  assert.throws(() => check([{ ...prints[0], resolution: 8192 }]), /resolution/)
  assert.throws(() => check([{ ...prints[0], marks: [['paint', 1, 1, 2, 2, 0.1, NaN]] }]), /marks/)
})
test('Object-space printing survives flex subdivision, changes all three PBR textures and preserves chart orientation', () => {
  const project = blank()
  project.materials.pressed = { color: '#cccccc', surface: { style: 'Alloy', size: 128 } }
  const weather = { samples: 0 }
  project.nodes = [
    {
      id: 'Sheet',
      kind: 'mesh',
      geo: { type: 'box', size: [2, 0.1, 2], atlas: { weather } },
      mat: 'pressed',
      flex: { axis: 'x', bend: 'y', root: 0.15, tip: 1, segments: 7 },
    },
  ]
  const raw = build(project)
  weather.prints = prints
  const model = build(project)
  try {
    const a = raw.objects.Sheet.geometry,
      b = model.objects.Sheet.geometry
    assert.equal(b.morphAttributes.position.length, 2)
    assert.ok(b.attributes.position.count > 24)
    assert.equal(measureAtlas(b.attributes.uv, b.index.array).folds, 0)
    assert.deepEqual(a.attributes.uv.array, b.attributes.uv.array)
    for (const key of ['base', 'orm', 'normal']) {
      const dry = bakedMaps(a)[key],
        ink = bakedMaps(b)[key]
      assert.ok(
        ink.some((v, i) => Math.abs(v - dry[i]) > 10),
        key,
      )
    }
    assert.equal(bakedMaps(b).report.marks, 4)
  } finally {
    dispose(model)
    dispose(raw)
  }
})
