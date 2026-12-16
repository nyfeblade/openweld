import fs from 'node:fs'
import path from 'node:path'
import { createHash, verify, randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'

const origin = 'https://raw.githubusercontent.com/nyfeblade/openweld/main/releases/desktop/'
const versionPattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
export function newer(candidate, base) {
  if (![candidate, base].every((x) => typeof x === 'string' && versionPattern.test(x)))
    throw Error('Invalid stable version')
  const b = base.split('.').map(Number)
  const values = candidate.split('.').map(Number)
  const k = values.findIndex((x, i) => x !== b[i])
  return k !== -1 && values[k] > b[k]
}
export const runtimeFiles = [
  'runtime.mjs',
  'renderer.html',
  'OpenWeld.html',
  'Guide.md',
  'Examples/Anglerfish.html',
  'Examples/Dandelion.html',
  'Third-party notices.txt',
  'LICENSE',
]
export const digest = (b) => createHash('sha256').update(b).digest('hex')
export function manifest(envelope, key, required = runtimeFiles) {
  const { payload, signature } = JSON.parse(envelope)
  if (
    typeof payload !== 'string' ||
    typeof signature !== 'string' ||
    !verify(null, Buffer.from(payload), key, Buffer.from(signature, 'base64'))
  )
    throw Error('Invalid OpenWeld release signature')
  const data = JSON.parse(payload)
  if (
    data.format !== 1 ||
    !versionPattern.test(data.version) ||
    !Number.isSafeInteger(data.bytes) ||
    data.bytes < 1 ||
    data.bytes > 96 * 1024 * 1024 ||
    !required.every((k) => /^[0-9a-f]{64}$/.test(data.files?.[k]))
  )
    throw Error('Unsupported release manifest')
  return data
}
async function download(name, maxBytes) {
  const res = await fetch(origin + name, {
    signal: AbortSignal.timeout(name.endsWith('.zip') ? 120000 : 4500),
    redirect: 'error',
    cache: 'no-store',
  })
  if (!res.ok) throw Error('Update service returned HTTP ' + res.status)
  let length = 0
  const buffers = []
  for await (const part of res.body) {
    length += part.length
    if (length > maxBytes) throw Error('Release download exceeds size limit')
    buffers.push(part)
  }
  return Buffer.concat(buffers)
}
function atomic(file, value) {
  const temp = file + '.' + randomBytes(8).toString('hex')
  try {
    fs.writeFileSync(temp, JSON.stringify(value), { flag: 'wx' })
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
export function updater({
  folder,
  key,
  bundled,
  request = download,
  disabled = false,
  now = () => Date.now(),
}) {
  const root = path.join(folder, '.openweld'),
    settings = path.join(root, 'updates.json')
  const read = () => {
    try {
      if (!fs.existsSync(settings)) {
        const old = path.join(folder, '.voidweld', 'updates.json')
        if (fs.existsSync(old)) return { auto: JSON.parse(fs.readFileSync(old, 'utf8')).auto !== false }
      }
      return JSON.parse(fs.readFileSync(settings, 'utf8')) || {}
    } catch (e) {
      if (e.code === 'ENOENT') return {}
      return { auto: false, message: 'Cannot read update settings' }
    }
  }
  const save = (changes) => {
    fs.mkdirSync(root, { recursive: true })
    const next = { ...read(), ...changes }
    atomic(settings, next)
  }
  const current = () => {
    const value = read().active
    return typeof value === 'string' && versionPattern.test(value) && newer(value, bundled) ? value : bundled
  }
  let running = bundled
  const status = () => {
    const s = read()
    return {
      running,
      bundled,
      installed: current(),
      auto: !disabled && s.auto !== false,
      disabled,
      checked: s.checked || null,
      message: s.message || '',
      restart: running !== current(),
      canRollback: current() !== bundled,
    }
  }
  const checkFiles = (dir, version) => {
    const data = manifest(fs.readFileSync(path.join(dir, 'stable.json'), 'utf8'), key)
    if (data.version !== version) throw Error('Unexpected version')
    for (const name of runtimeFiles) {
      const file = path.join(dir, name)
      if (!fs.lstatSync(file).isFile() || digest(fs.readFileSync(file)) !== data.files[name])
        throw Error('Damaged release file ' + name)
    }
  }
  const load = async (dir, version) => {
    checkFiles(dir, version)
    const api = await import(pathToFileURL(path.join(dir, 'runtime.mjs')).href)
    if (typeof api.main !== 'function' || api.VERSION !== version || api.report(api.blank()).meshes !== 0)
      throw Error('Runtime self-test failed')
    return api
  }
  const install = async () => {
    const envelope = await request('openweld.json', 16384)
    const data = manifest(envelope, key)
    const previous = current()
    if (!newer(data.version, previous)) {
      save({ message: 'Current release installed', checked: now() })
      return
    }
    const file = await request('OpenWeld-App.zip', data.bytes)
    if (file.length !== data.bytes || digest(file) !== data.sha256)
      throw Error('Incomplete or mismatched archive')
    const files = unzipSync(file, {
      filter: (f) =>
        runtimeFiles.some((name) => 'OpenWeld-App/' + name === f.name) &&
        f.originalSize <= (f.name === 'OpenWeld-App/OpenWeld.html' ? 96 : 24) * 1024 * 1024,
    })
    const dest = path.join(root, data.version),
      tmp = fs.mkdtempSync(path.join(root, 'pending-'))
    try {
      for (const name of runtimeFiles) {
        const raw = files['OpenWeld-App/' + name]
        if (!raw || digest(raw) !== data.files[name]) throw Error('Invalid release file ' + name)
        const p = path.join(tmp, name)
        fs.mkdirSync(path.dirname(p), { recursive: true })
        fs.writeFileSync(p, raw, { flag: 'wx' })
      }
      fs.writeFileSync(path.join(tmp, 'stable.json'), envelope)
      checkFiles(tmp, data.version)
      if (!fs.existsSync(dest)) fs.renameSync(tmp, dest)
      await load(dest, data.version)
      if (current() !== previous) throw Error('Release changed during update')
      save({ active: data.version, previous, message: 'Installed ' + data.version, checked: now() })
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }
  async function command(action = 'status') {
    if (action === 'status') return status()
    if (action === 'on' || action === 'off') {
      save({ auto: action === 'on' })
      return status()
    }
    if (action === 'auto' && (!status().auto || now() - (read().checked || 0) < 12 * 3600000)) return status()
    if (!['check', 'auto', 'rollback'].includes(action)) throw Error('Use status, on, off, check or rollback')
    fs.mkdirSync(root, { recursive: true })
    const lock = path.join(root, 'updating.lock')
    if (fs.existsSync(lock) && now() - fs.statSync(lock).mtimeMs > 300000) fs.rmSync(lock, { force: true })
    const fd = fs.openSync(lock, 'wx')
    try {
      if (action === 'rollback') {
        if (current() === bundled) throw Error('Already using the bundled version')
        const previous = read().previous
        let active = bundled
        if (
          typeof previous === 'string' &&
          versionPattern.test(previous) &&
          newer(previous, bundled) &&
          newer(current(), previous)
        ) {
          await load(path.join(root, previous), previous)
          active = previous
        }
        save({
          active,
          previous: bundled,
          auto: false,
          message: 'Restored ' + active + '. Automatic updates paused.',
        })
      } else {
        try {
          await install()
        } catch (e) {
          save({ message: 'Update failed. Kept ' + current() + '. ' + e.message, checked: now() })
          if (action === 'check') throw e
        }
      }
      return status()
    } finally {
      fs.closeSync(fd)
      fs.rmSync(lock, { force: true })
    }
  }
  async function select(local) {
    const active = current()
    if (active === bundled) return local
    try {
      const api = await load(path.join(root, active), active)
      running = active
      return api
    } catch {
      try {
        await command('rollback')
      } catch {
        return local
      }
      return current() === bundled ? local : select(local)
    }
  }
  return { command, select }
}
