import test from 'node:test'
import assert from 'node:assert/strict'
import { lightVolume } from '../src/node.js'
test('coloured ceiling shades the air underneath while sky stays open above it', () => {
  const size = [9, 9, 9],
    n = 729,
    solid = new Uint8Array(n),
    albedo = new Uint8Array(n * 3)
  const index = (x, y, z) => x + 9 * (y + 9 * z)
  for (let x = 0; x < 9; x++)
    for (let z = 0; z < 9; z++) {
      const i = index(x, 4, z)
      solid[i] = 1
      albedo.set([255, 0, 0], i * 3)
    }
  const config = { size, solid, albedo, spacing: [3, 1, 3], sun: [0, 1, 0] }
  const a = lightVolume(config)
  const below = index(4, 3, 4) * 4,
    above = index(4, 5, 4) * 4
  assert.equal(a[below + 3], 0)
  assert.equal(a[above + 3], 255)
  assert.ok(a[below + 1] < a[above + 1])
  assert.ok(a[below] > a[below + 1])
  assert.deepEqual(a, lightVolume(config))
  for (const invalid of [
    { size: [3, 4, 0] },
    { solid: new Uint8Array(100) },
    { albedo: [] },
    { spacing: [1, 0, 1] },
    { sun: [0, 0, 0] },
    { directions: 999 },
  ]) {
    assert.throws(() => lightVolume({ ...config, ...invalid }), /Invalid light volume/)
  }
})
