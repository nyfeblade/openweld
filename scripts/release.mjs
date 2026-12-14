// Publish just the standalone build, never the local project folder.
import fs from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { sign } from 'node:crypto'
import { zipSync } from 'fflate'
import { runtimeFiles, digest, manifest, newer } from '../src/updates.js'
import { VERSION } from '../dist/runtime.mjs'
const read = (p) => fs.readFileSync(p)
const publisher = read('scripts/release-public.pem')
const files = {},
  contents = {}
if (JSON.parse(read('package.json')).version !== VERSION) throw Error('Build the matching version first')
for (const f of [
  ...runtimeFiles,
  'agent.mjs',
  'Start here.md',
  'mcp.example.json',
  'Launch Voidweld.command',
  'Examples/Orbit-patch.json',
  'Examples/Sound-patch.json',
]) {
  const raw = read('dist/' + f)
  if (raw.includes('PRIVATE KEY-----') || raw.includes('/Users/')) throw Error('Check ' + f + ' for local data')
  if (runtimeFiles.includes(f)) files[f] = digest(raw)
  contents['Voidweld-App/' + f] = [
    raw,
    {
      mtime: new Date('2026-01-01T00:00:00'),
      os: 3,
      attrs: (f.endsWith('.command') ? 0o100755 : 0o100644) << 16,
    },
  ]
}
const zip = zipSync(contents, { level: 9 })
const payload = JSON.stringify({ format: 1, version: VERSION, bytes: zip.length, sha256: digest(zip), files })
const key = read(
  process.env.VOIDWELD_SIGNING_KEY || join(homedir(), '.config', 'voidweld', 'release-signing.pem'),
)
const signature = sign(null, Buffer.from(payload), key).toString('base64')
const result = JSON.stringify({ payload, signature }, null, 2) + '\n'
manifest(result, publisher)
fs.mkdirSync('releases', { recursive: true })
if (fs.existsSync('releases/stable.json')) {
  const previous = manifest(read('releases/stable.json'), publisher)
  if (previous.sha256 !== digest(zip) && !newer(VERSION, previous.version))
    throw Error('Increment the version before publishing a changed release')
}
fs.writeFileSync('releases/Voidweld-App.zip', zip)
fs.writeFileSync('releases/stable.json', result)
console.log('Verified release', VERSION, digest(zip))
