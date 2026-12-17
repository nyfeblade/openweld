// Build from the same signed package visitors download. No server code is served.
import { statSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, rmSync } from 'node:fs'
import { join, basename, dirname, sep } from 'node:path'
import { build } from 'esbuild'
import { unzipSync, gzipSync, strToU8 } from 'fflate'
import { echoes } from '../src/collection/echoes.js'
import { gameFile } from '../src/lab/game.js'
import { cameraFilm as vanta } from './vanta.js'
import { changelog } from './changelog/render.js'
import { releaseHistory } from './changelog/releases.js'
import { rescore, reelProject, carbonProject } from './soundtracks.js'
import { stillwater } from './films/stillwater.js'
import { aurelia } from './films/aurelia.js'
import { meridian } from './films/meridian.js'
import { pelagic } from './films/pelagic.js'
import { resonance } from './resonance.js'
import { validate } from '../src/engine.js'
import { writeAsset } from '../src/node.js'
import { stages, batches } from './flight/sequence.js'
import { arrange } from '../src/studio/craft.js'
import * as icons from 'lucide'
import { digest, manifest } from '../src/updates.js'

const out = 'dist/pages'
const publisher = readFileSync('scripts/release-public.pem')
const meta = manifest(readFileSync('releases/desktop/openweld.json'), publisher)
const expectedVersion = JSON.parse(readFileSync('package.json', 'utf8')).version
if (meta.version !== expectedVersion)
  throw Error('Website needs a signed OpenWeld ' + expectedVersion + ' package. Found ' + meta.version)
const zip = readFileSync('releases/desktop/OpenWeld-App.zip')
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

// All project pages reuse the same signed editor and sample bank. Cache the
// large programs by content hash. The downloadable editor stays self-contained.
const standalone = readFileSync(join(out, 'studio/index.html'), 'utf8')
function asset(name, source) {
  const file = name + '-' + digest(source).slice(0, 16) + '.js'
  writeFileSync(join(out, 'studio', file), source)
  return '<script src="__STUDIO__/' + file + '"></script>'
}
function extract(page, tag, render) {
  const start = page.indexOf(tag)
  const end = page.indexOf('</script>', start + tag.length)
  if (start < 0 || end < 0) throw Error('Missing editor script ' + tag)
  return page.slice(0, start) + render(page.slice(start + tag.length, end)) + page.slice(end + 9)
}
let head = standalone
// Workers still use textContent when constructing their local Blob URLs.
for (const id of ['ow-audio', 'ow-cad']) {
  const tag = '<script type="application/octet-stream" id="' + id + '">'
  head = extract(
    head,
    tag,
    (source) =>
      tag +
      '</script>' +
      asset(id, 'document.getElementById("' + id + '").textContent=' + JSON.stringify(source) + ';'),
  )
}
head = extract(
  head,
  '<script id="openweld-recordings">',
  (source) =>
    '<script type="application/octet-stream" id="openweld-recordings"></script>' +
    asset(
      'recordings',
      source +
        '\ndocument.getElementById("openweld-recordings").textContent="globalThis.OpenWeldRecordings="+JSON.stringify(globalThis.OpenWeldRecordings)+";";',
    ),
)
// Insert the scene before the editor program, outside its game exporter template.
const editor = extract(head, '<script>', (source) => '<!--SCENE-->' + asset('editor', source))
function studioPage(slug, tag = '') {
  const prefix = slug === 'studio' ? '.' : '../'.repeat(slug.split('/').length) + 'studio'
  return editor.replaceAll('__STUDIO__', prefix).replace('<!--SCENE-->', () => tag)
}
writeFileSync(join(out, 'studio/index.html'), studioPage('studio'))
function embed(slug, scene, filename, studio = false, movie = '') {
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
  const picture = movie
    ? `<script type="application/octet-stream" id="bundledPicture" data-project="${escapeText(scene.name)}" data-movie="${movie}"></script>`
    : ''
  const startLab = slug === 'carbon/edit' ? '<script defer src="../open-lab.js"></script>' : ''
  const page = studioPage(slug, tag + picture + startLab)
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
  // gameFile embeds only the instruments used by this expedition.
  plugins: [
    {
      name: 'expedition-samples',
      setup(ctx) {
        ctx.onLoad({ filter: /[\\/]band[\\/]library\.js$/ }, () => ({
          contents: 'export const library=globalThis.OpenWeldRecordings.library',
        }))
      },
    },
  ],
  bundle: true,
  minify: true,
  write: false,
  loader: { '.woff2': 'dataurl' },
})
mkdirSync(join(out, 'expedition'))
writeFileSync(
  join(out, 'expedition', 'index.html'),
  gameFile(adventure, player.outputFiles[0].text).replace(
    '<title>',
    '<link rel="icon" href="../media/favicon.svg"><title>',
  ),
)
for (const [slug, make] of Object.entries({ stillwater, vanta, aurelia, meridian, pelagic })) {
  embed(slug, rescore(slug, make()), slug, true)
}
embed('reel', reelProject(), 'reel', true, '../media/reel.mp4')
const carbonDir = join(out, 'carbon')
mkdirSync(carbonDir)
embed('carbon/edit', carbonProject(), 'carbon', true, '../../media/carbon.mp4')
copyFileSync('site/carbon/open-lab.js', join(carbonDir, 'open-lab.js'))
let carbon = readFileSync('site/carbon/index.html', 'utf8')
for (let i = 0; i < 5; i++) {
  if (!statSync('site/media/carbon/' + i + '.flac').size) throw Error('Missing Carbon stem ' + i)
}
copyFileSync('site/films/Pelagic-LICENSE', join(out, 'pelagic/LICENSE.txt'))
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
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('{', '&#123;')
    .replaceAll('"', '&quot;')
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

let history = readFileSync('site/changelog/index.html', 'utf8')
  .replaceAll('{{version}}', meta.version)
  .replace('{{entries}}', () => changelog(meta.version, escapeText, releaseHistory(meta.version, publisher)))
  .replace(/\{\{icon:(\w+)\}\}/g, icon)
let demo = readFileSync('site/flight/index.html', 'utf8').replace(/\{\{icon:(\w+)\}\}/g, icon)
let html = readFileSync('site/index.html', 'utf8')
  .replaceAll('{{version}}', meta.version)
  .replace('{{playlist}}', playlist)
  .replace('{{musicLength}}', songs.length + ' tracks &nbsp; ' + length)
  .replace(/\{\{icon:(\w+)\}\}/g, icon)
const bundle = await build({
  entryPoints: [
    'site/main.js',
    'site/carbon/carbon.css',
    'site/carbon/carbon.js',
    'site/style.css',
    'site/flight/flight.js',
    'site/flight/flight.css',
    'site/changelog/changelog.css',
    'site/changelog/changelog.js',
  ],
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
  // All stylesheets are published at the site root, including the flight demo's.
  if (file.endsWith('.css')) {
    const css = readFileSync(file, 'utf8')
    for (const [, url] of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      if (url.startsWith('data:')) continue
      const asset = join(dirname(file), url)
      if (!asset.startsWith(join(out) + sep) || !statSync(asset).isFile())
        throw Error('Invalid stylesheet asset ' + url + ' in ' + file)
    }
  }
  if (info.entryPoint?.startsWith('site/carbon/'))
    carbon = carbon.replace('./' + basename(info.entryPoint), '../' + basename(file))
  else if (info.entryPoint?.startsWith('site/flight/'))
    demo = demo.replace('./' + basename(info.entryPoint), '../' + basename(file))
  else if (info.entryPoint?.startsWith('site/changelog/'))
    history = history.replace('./' + basename(info.entryPoint), '../' + basename(file))
  else if (info.entryPoint) html = html.replace('./' + basename(info.entryPoint), './' + basename(file))
}
const logDir = join(out, 'changelog')
mkdirSync(logDir)
writeFileSync(join(logDir, 'index.html'), history)
writeFileSync(join(out, 'index.html'), html)
writeFileSync(join(flight, 'index.html'), demo)
writeFileSync(join(carbonDir, 'index.html'), carbon)
// Check nested Pages links, including links between release notes and homepage sections.
const pages = new Map([
  [out, html],
  [flight, demo],
  [carbonDir, carbon],
  [logDir, history],
])
for (const [dir, page] of pages) {
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
  if (new Set(ids).size !== ids.length) throw Error('Duplicate element ID in ' + dir)
  if (page.includes('{{')) throw Error('Unresolved website placeholder in ' + dir)
  for (const [, url] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (url.startsWith('https://')) continue
    const [address, anchor] = url.split('#')
    const resource = address.split('?')[0]
    if (resource && !/^\.\.?\//.test(resource)) throw Error('Expected a relative path for ' + url)
    const target = join(dir, resource).replace(/[\\/]$/, '')
    const file = !resource || resource.endsWith('/') ? join(target, 'index.html') : target
    if (!file.startsWith(out + sep) || !statSync(file).isFile() || !statSync(file).size)
      throw Error('Invalid website asset ' + file)
    if (anchor && !pages.get(target)?.includes(`id="${anchor}"`))
      throw Error('Missing section ' + url + ' in ' + dir)
  }
}
console.log('Prepared OpenWeld ' + meta.version + ' in ' + out)
