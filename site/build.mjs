// Build from the same signed package visitors download. No server code is served.
import { statSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, rmSync } from 'node:fs'
import { join, basename, dirname, sep } from 'node:path'
import { build } from 'esbuild'
import { unzipSync, gzipSync, strToU8 } from 'fflate'
import { echoes } from '../src/collection/echoes.js'
import { gameFile } from '../src/lab/game.js'
import { cameraFilm as vanta } from './vanta.js'
import { rescore } from './soundtracks.js'
import { stillwater } from '../src/collection/stillwater.js'
import { aurelia } from '../src/collection/aurelia.js'
import { resonance } from './resonance.js'
import { validate } from '../src/engine.js'
import { writeAsset } from '../src/node.js'
import { stages, batches } from './flight/sequence.js'
import { arrange } from '../src/studio/craft.js'
import * as icons from 'lucide'
import { digest, manifest } from '../src/updates.js'

const out = 'dist/pages'
const meta = manifest(readFileSync('releases/openweld.json'), readFileSync('scripts/release-public.pem'))
const zip = readFileSync('releases/OpenWeld-App.zip')
if (digest(zip) !== meta.sha256 || zip.length !== meta.bytes) throw Error('Release checksum mismatch')
const files = unzipSync(zip)
rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'media'), { recursive: true })
for (const [file, name] of Object.entries({
  'OpenWeld.html': 'studio',
  'Examples/Dandelion.html': 'dandelion',
  'Examples/Anglerfish.html': 'midnight',
  'Third-party notices.txt': 'notices.txt',
  LICENSE: 'license.txt',
})) {
  const data = files['OpenWeld-App/' + file]
  if (!data || digest(data) !== meta.files[file]) throw Error('Check package entry ' + file)
  const path = name.includes('.') ? name : name + '/index.html'
  mkdirSync(join(out, path, '..'), { recursive: true })
  writeFileSync(join(out, path), data)
}
// Use the editor's embedded project mode. It never overwrites a user's studio draft.
const doc = resonance()
doc.production = arrange(doc, { action: 'compose', style: 'tides' })

const editor = readFileSync(join(out, 'studio/index.html'), 'utf8')

// The game exporter contains an HTML template with its own script tag.
// Insert project data before the editor program and never inside its source.
const split = editor.indexOf('<script>')
if (split < 0) throw Error('Missing studio script')
function embed(slug, scene, filename, studio = false) {
  validate(scene)
  const json = JSON.stringify(scene)
  const packed = Buffer.from(gzipSync(strToU8(json))).toString('base64')
  const tag =
    '<script type="application/octet-stream" id="bundledScene"' +
    (studio ? ' data-sound="1"' : '') +
    '>' +
    packed +
    '</script>'
  mkdirSync(join(out, slug))
  const page = editor.slice(0, split) + tag + editor.slice(split)
  if (page.indexOf('id="bundledScene"') > page.indexOf('<script>') || !page.endsWith(editor.slice(split)))
    throw Error('Invalid editor embedding for ' + slug)
  writeFileSync(join(out, slug, 'index.html'), page)
  writeFileSync(join(out, slug, filename + '.openweld.json'), json + '\n')
}
embed('resonance', doc, 'Resonance')
const flight = join(out, 'flight')
mkdirSync(flight)
writeFileSync(join(flight, 'Orbit-flight.json'), JSON.stringify(batches.flat(), null, 2) + '\n')
for (const [step, version] of stages().entries()) {
  embed('flight/' + step, version, 'Orbit')
  const asset = await writeAsset(version, 'glb')
  writeFileSync(join(flight, String(step), 'Orbit.glb'), asset)
}
const adventure = echoes()
const player = await build({
  entryPoints: ['src/lab/player.js'],
  bundle: true,
  minify: true,
  write: false,
  loader: { '.woff2': 'dataurl' },
})
mkdirSync(join(out, 'expedition'))
writeFileSync(join(out, 'expedition', 'index.html'), gameFile(adventure, player.outputFiles[0].text))
for (const [slug, make] of Object.entries({ stillwater, vanta, aurelia })) {
  embed(slug, rescore(slug, make()), slug, true)
}
writeFileSync(join(out, 'OpenWeld-App.zip'), zip)
cpSync('site/media', join(out, 'media'), { recursive: true })
for (const [from, to] of Object.entries({
  'docs/openweld.svg': 'openweld.svg',
  'docs/brand/mark-small.svg': 'favicon.svg',
  'docs/dandelion.jpg': 'dandelion.jpg',
  'docs/anglerfish.jpg': 'midnight.jpg',
  'docs/sprites.png': 'sprites.png',
  'docs/meridian.jpg': 'meridian.jpg',
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2': 'inter.woff2',
  'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2': 'plex.woff2',
}))
  copyFileSync(from, join(out, 'media', to))

// Inline the small, fixed set of icons at build time.
function icon(_, name) {
  if (!icons[name]) throw Error('Unknown icon ' + name)
  const content = icons[name]
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([k, v]) => `${k}="${v}"`)
          .join(' ')}/>`,
    )
    .join('')
  return `<svg class="icon i-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`
}
const songs = JSON.parse(readFileSync('site/music.json', 'utf8'))
function clock(value) {
  const seconds = Math.round(value)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
function escapeText(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
const playlist = songs
  .map(({ slug, title, seconds, detail, peaks }, index) => {
    if (!/^[a-z0-9-]+$/.test(slug) || !peaks.length || !(seconds > 0))
      throw Error('Invalid music entry ' + slug)
    return `<a href="./media/music/${slug}.mp3">
    <span class="number">${String(index + 1).padStart(2, '0')}</span>
    {{icon:Play}}{{icon:Pause}}
    <strong>${escapeText(title)}</strong><span class="genre">${escapeText(detail)}</span><span>${clock(seconds)}</span>
  </a>`
  })
  .join('\n')
const length = clock(songs.reduce((total, song) => total + song.seconds, 0))

let demo = readFileSync('site/flight/index.html', 'utf8').replace(/\{\{icon:(\w+)\}\}/g, icon)
let html = readFileSync('site/index.html', 'utf8')
  .replaceAll('{{version}}', meta.version)
  .replace('{{playlist}}', playlist)
  .replace('{{musicLength}}', songs.length + ' tracks &nbsp; ' + length)
  .replace(/\{\{icon:(\w+)\}\}/g, icon)
const bundle = await build({
  entryPoints: ['site/main.js', 'site/style.css', 'site/flight/flight.js', 'site/flight/flight.css'],
  entryNames: '[name]-[hash]',
  metafile: true,
  outdir: out,
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  splitting: true,
  external: ['./media/*'],
  logLevel: 'info',
})
for (const [file, info] of Object.entries(bundle.metafile.outputs)) {
  // Both stylesheets are published at the site root, including the flight demo's.
  if (file.endsWith('.css')) {
    const css = readFileSync(file, 'utf8')
    for (const [, url] of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      if (url.startsWith('data:')) continue
      const asset = join(dirname(file), url)
      if (!asset.startsWith(join(out) + sep) || !statSync(asset).isFile())
        throw Error('Invalid stylesheet asset ' + url + ' in ' + file)
    }
  }
  if (info.entryPoint?.startsWith('site/flight/'))
    demo = demo.replace('./' + basename(info.entryPoint), '../' + basename(file))
  else if (info.entryPoint) html = html.replace('./' + basename(info.entryPoint), './' + basename(file))
}
writeFileSync(join(out, 'index.html'), html)
writeFileSync(join(flight, 'index.html'), demo)
for (const [, url] of demo.matchAll(/(?:href|src)="(\.[^"#]*)/g)) {
  const path = join(flight, url.endsWith('/') ? url + 'index.html' : url)
  if (!statSync(path).isFile() || !statSync(path).size) throw Error('Missing demo asset ' + url)
}
// Catch broken relative links, assets and section anchors before publication.
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
if (new Set(ids).size !== ids.length) throw Error('Duplicate element ID on the homepage')
if (html.includes('{{')) throw Error('Unresolved website placeholder')
for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (url.startsWith('https://')) continue
  if (url.startsWith('#')) {
    if (!html.includes(`id="${url.slice(1)}"`)) throw Error('Missing section ' + url)
    continue
  }
  if (!url.startsWith('./')) throw Error('Expected a project-relative path for ' + url)
  const path = join(out, url.endsWith('/') ? url + 'index.html' : url)
  if (!statSync(path).isFile() || !statSync(path).size) throw Error('Empty website asset ' + path)
}
console.log('Prepared OpenWeld ' + meta.version + ' in ' + out)
