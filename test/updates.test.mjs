import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fs from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { runtimeFiles, digest, updater, newer } from '../src/updates.js'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
function fixture(t) {
  const folder = fs.mkdtempSync(join(tmpdir(), 'installed OpenWeld '))
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const local = { VERSION: '2.0.0' }
  const payloads = {}
  let calls = 0
  function publish(version = '2.1.0', broken = false) {
    const archive = {},
      files = {}
    for (const name of runtimeFiles) {
      const contents =
        name === 'runtime.mjs'
          ? `export const VERSION='${version}', main=()=>{}, blank=()=>({}),report=()=>({meshes:${broken ? 1 : 0}})`
          : 'fixture'
      const raw = strToU8(contents)
      archive['OpenWeld-App/' + name] = raw
      files[name] = digest(raw)
    }
    const zip = zipSync(archive)
    const payload = JSON.stringify({ version, format: 1, bytes: zip.length, sha256: digest(zip), files })
    payloads['openweld.json'] = JSON.stringify({
      payload,
      signature: sign(null, Buffer.from(payload), privateKey).toString('base64'),
    })
    payloads['OpenWeld-App.zip'] = zip
  }
  publish()
  const opts = {
    folder,
    key: publicKey,
    bundled: local.VERSION,
    request: async (name) => {
      calls++
      return payloads[name]
    },
  }
  return { folder, local, instance: () => updater(opts), publish, payloads, count: () => calls }
}
test('new versions activate between sessions, preserve the workspace and roll back', async (t) => {
  const { folder, local, instance, publish, count } = fixture(t)
  const file = join(folder, 'scene.json')
  fs.writeFileSync(file, 'original')
  const first = instance()
  const state = await first.command('auto')
  assert.equal(state.running, '2.0.0')
  assert.equal(state.installed, '2.1.0')
  assert.equal(state.restart, true)
  await first.command('auto')
  assert.equal(count(), 2)
  const next = instance()
  assert.equal((await next.select(local)).VERSION, '2.1.0')
  publish('2.10.0')
  assert.equal((await next.command('check')).installed, '2.10.0')
  assert.equal((await instance().select(local)).VERSION, '2.10.0')
  const back = await next.command('rollback')
  assert.equal(back.auto, false)
  assert.equal(back.installed, '2.1.0')
  const n = count()
  await instance().command('auto')
  assert.equal(count(), n)
  assert.equal(fs.readFileSync(file, 'utf8'), 'original')
  assert.ok(newer('3.0.0', '2.10.1'))
  assert.throws(() => newer('../4.0.0', '1.0.0'))
})
test('reject invalid manifests, damaged payloads and failed self-tests without activating them', async (t) => {
  const { instance, local, publish, payloads } = fixture(t)
  const app = instance()
  payloads['openweld.json'] = payloads['openweld.json'].replace('2.1.0', '8.0.0')
  await assert.rejects(app.command('check'), /signature/)
  publish()
  payloads['OpenWeld-App.zip'][55] ^= 1
  await assert.rejects(app.command('check'), /archive/)
  publish('2.3.0', true)
  await assert.rejects(app.command('check'), /self-test/)
  assert.equal(await instance().select(local), local)
})
test('installed file corruption restores the working app, and unsigned downgrades never run', async (t) => {
  const { instance, local, publish, folder } = fixture(t)
  await instance().command('check')
  publish('1.0.0')
  assert.equal((await instance().command('check')).installed, '2.1.0')
  fs.writeFileSync(join(folder, '.openweld', '2.1.0', 'runtime.mjs'), 'broken')
  assert.equal(await instance().select(local), local)
  assert.equal((await instance().command('status')).auto, false)
})
test('a disabled updater sends no background requests and offline failure keeps the local copy', async (t) => {
  const { instance, count, local, payloads } = fixture(t)
  const app = instance()
  await app.command('off')
  await app.command('auto')
  assert.equal(count(), 0)
  await app.command('on')
  delete payloads['openweld.json']
  const state = await app.command('auto')
  assert.match(state.message, /failed/)
  assert.equal(await app.select(local), local)
})
