// Optional external engine check using an installed Godot 4 and a fresh project.
// Import only known data files, never executable scripts from an archive.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
const path = process.argv[2]
if (!path) throw Error('Run npm run check:godot -- file.zip with a Game assets ZIP')
const godot = process.env.GODOT || 'godot'
const names = ['model.glb', 'manifest.json', 'mix.wav', 'sprites.png', 'sprites.json']
let bytes = 0
const files = unzipSync(readFileSync(path), {
  filter: (f) => {
    if (!names.includes(f.name)) return false
    bytes += f.originalSize
    if (bytes > 1024 ** 3) throw Error('Game check supports up to 1 GB')
    return true
  },
})
if (!files['model.glb'] || !files['manifest.json']) throw Error('Choose an OpenWeld game pack')
const root = mkdtempSync(join(tmpdir(), 'openweld-import-'))
function run(args) {
  const proc = spawnSync(godot, ['--headless', '--path', root, ...args], {
    encoding: 'utf8',
    timeout: 180000,
    maxBuffer: 8 * 1024 ** 2,
  })
  if (proc.error) throw proc.error
  if (proc.stderr) process.stderr.write(proc.stderr)
  if (proc.status !== 0 || /ERROR:/.test(proc.stderr))
    throw Error('Godot import check failed\n' + proc.stdout.slice(-600))
  return proc.stdout
}
try {
  for (const key of names) if (files[key]) writeFileSync(join(root, key), files[key])
  writeFileSync(
    join(root, 'project.godot'),
    'config_version=5\n[application]\nconfig/name="OpenWeld import check"\n',
  )
  copyFileSync(new URL('./check-game.gd', import.meta.url), join(root, 'check-game.gd'))
  run(['--editor', '--import'])
  const out = run(['--script', 'res://check-game.gd', '--quit-after', '10'])
  if (!out.includes('OpenWeld import passed')) throw Error('Godot did not finish the checks')
  console.log(out.trim())
} finally {
  rmSync(root, { recursive: true, force: true })
}
