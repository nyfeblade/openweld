// Publish only the application. The signing key and local scenes stay outside.
import fs from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { sign } from 'node:crypto'
import { zipSync } from 'fflate'
import { runtimeFiles, digest, manifest, newer } from '../src/updates.js'
import { VERSION } from '../dist/runtime.mjs'
const read = (p) => fs.readFileSync(p)
const publisher = read('scripts/release-public.pem')
if (JSON.parse(read('package.json')).version !== VERSION) throw Error('Build the matching version first')
const extras = [
  'agent.mjs',
  'Start here.md',
  'mcp.example.json',
  'Launch OpenWeld.command',
  'Examples/Orbit-patch.json',
  'Examples/Sound-patch.json',
  'Examples/foley.json',
  'Examples/Inspection.json',
  'Examples/vesper.json',
  ...['Riftcoast', 'Threshold', 'Breakwater', 'Afterimage', 'Last-Booth', 'Night-Ferry', 'Undertow'].map(
    (name) => 'Examples/' + name + '.openweld.json',
  ),
  ...['Recordings', 'Solo', 'Kit', 'LiveRoom', 'Bass'].map((name) => 'Recording/' + name + '.md'),
  'Examples/midnight.json',
]
const assets = new Map()
for (const f of [...runtimeFiles, ...extras]) {
  const raw = read('dist/' + f)
  if (raw.includes('PRIVATE KEY-----') || raw.includes('/Users/'))
    throw Error('Check ' + f + ' for local data')
  assets.set(f, raw)
}
const config = (folder) => join(homedir(), '.config', folder, 'release-signing.pem')
const key = read(
  process.env.OPENWELD_SIGNING_KEY ||
    process.env.VOIDWELD_SIGNING_KEY ||
    (fs.existsSync(config('openweld')) ? config('openweld') : config('voidweld')),
)
// Older launchers have immutable 32 MiB download / 24 MiB entry limits.
// Keep both old feeds at their last compatible release.
const directory = 'releases/desktop'
function pack() {
  const root = 'OpenWeld-App'
  const envelope = directory + '/openweld.json'
  const files = {},
    contents = {}
  for (const [name, raw] of assets) {
    const f = name
    if (runtimeFiles.includes(name)) files[f] = digest(raw)
    contents[root + '/' + f] = [
      raw,
      {
        mtime: new Date('2026-01-01T00:00:00'),
        os: 3,
        attrs: (f.endsWith('.command') ? 0o100755 : 0o100644) << 16,
      },
    ]
  }
  const zip = zipSync(contents, { level: 9 })
  const payload = JSON.stringify({
    format: 1,
    version: VERSION,
    bytes: zip.length,
    sha256: digest(zip),
    files,
  })
  const signature = sign(null, Buffer.from(payload), key).toString('base64')
  const result = JSON.stringify({ payload, signature }, null, 2) + '\n'
  const verify = (raw) => manifest(raw, publisher)
  const current = verify(result)
  if (fs.existsSync(envelope)) {
    const old = verify(read(envelope))
    if (old.sha256 !== current.sha256 && !newer(VERSION, old.version))
      throw Error('Increment the version before publishing a changed release')
  }
  return { envelope, zip, result, root }
}
const { root, envelope, zip, result } = pack()
fs.mkdirSync(directory, { recursive: true })
fs.writeFileSync(directory + '/' + root + '.zip', zip)
fs.writeFileSync(envelope, result)
console.log('Verified release', root, VERSION, digest(zip))
