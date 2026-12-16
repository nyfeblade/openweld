// Run after npm run build. The shipped runtime handles the complete render.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import {
  blank,
  validate,
  buildPart,
  exportCAD,
  importCAD,
  resample,
  mix,
  compile,
  wav,
  mp3,
} from '../dist/runtime.mjs'

const root = process.argv[2] || 'dist/Examples'
const editor = readFileSync(new URL('../dist/OpenWeld.html', import.meta.url), 'utf8')
function project(base, doc, sound = false) {
  validate(doc)
  const json = JSON.stringify(doc)
  writeFileSync(base + '.openweld.json', json)
  const data = gzipSync(json).toString('base64')
  const embed = `<script type="application/octet-stream" id="bundledScene"${sound ? ' data-sound="1"' : ''}>${data}</script>`
  writeFileSync(
    base + '.html',
    editor.replace('</head>', () => embed + '</head>'),
  )
  return JSON.parse(json)
}
const cad = join(root, 'CAD')
mkdirSync(cad, { recursive: true })
let mount = blank()
mount.name = 'Guide mount'
mount.studio = { theme: 'Daylight', grid: false }
for (const a of [
  {
    name: 'Plate',
    color: '#397689',
    profile: {
      shape: 'rectangle',
      depth: 6,
      width: 96,
      height: 56,
      radius: 6,
      holes: [
        [-36, -17, 6],
        [36, -17, 6],
        [36, 17, 6],
        [-36, 17, 6],
        [0, 0, 24],
      ],
    },
  },
  {
    name: 'Collar',
    color: '#344251',
    position: [0, 0, 6],
    profile: { shape: 'circle', diameter: 40, depth: 10, holes: [[0, 0, 24]] },
  },
  {
    name: 'Bushing',
    color: '#d89c4f',
    position: [0, 0, 0],
    profile: { shape: 'circle', diameter: 24, depth: 18, holes: [[0, 0, 16]] },
  },
])
  mount = await buildPart(mount, a)
mount = project(join(cad, 'Mount'), mount)
const step = await exportCAD(mount, 'step')
const reopened = await importCAD(blank(), 'Mount.step', step)
validate(reopened)
if (reopened.nodes.filter((n) => n.kind === 'mesh').length !== 3) throw Error('Expected three bodies')
writeFileSync(join(cad, 'Mount.step'), step)
for (const { id } of mount.nodes)
  writeFileSync(join(cad, id + '.dxf'), await exportCAD(mount, 'dxf', { part: id }))
console.log('Verified STEP assembly and wrote profiles')
const base = join(root, 'Sound', 'Cut-the-Power-Native')
mkdirSync(base, { recursive: true })
const title = join(base, 'Cut-the-Power')
const song = blank()
song.name = 'Cut the Power'
song.production = resample(song, { kind: 'power' })
const session = project(title, song, true)
console.log('Synthesized', session.production.tracks.length, 'tracks')
const { audio, report } = mix(compile(session))
console.log({ peak: report.peakDB, rms: report.rmsDB, clipped: report.clipped, seconds: report.seconds })
writeFileSync(title + '.wav', wav(audio))
writeFileSync(title + '.mp3', mp3(audio))
console.log('Wrote stereo WAV and MP3')
