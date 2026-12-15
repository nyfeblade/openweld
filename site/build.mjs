// Build from the same signed package visitors download. No server code is served.
import { statSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { unzipSync } from 'fflate'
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
writeFileSync(join(out, 'OpenWeld-App.zip'), zip)
cpSync('site/media', join(out, 'media'), { recursive: true })
for (const [from, to] of Object.entries({
  'docs/openweld.svg': 'openweld.svg',
  'docs/brand/mark-small.svg': 'favicon.svg',
  'docs/banner.png': 'banner.png',
  'docs/dandelion.jpg': 'dandelion.jpg',
  'docs/anglerfish.jpg': 'midnight.jpg',
  'docs/studio.jpg': 'studio.jpg',
  'docs/sound.jpg': 'sound.jpg',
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
const html = readFileSync('site/index.html', 'utf8')
  .replaceAll('{{version}}', meta.version)
  .replace(/\{\{icon:(\w+)\}\}/g, icon)
writeFileSync(join(out, 'index.html'), html)
await build({
  entryPoints: ['site/main.js', 'site/orbit.js', 'site/style.css'],
  outdir: out,
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  external: ['./media/*', './orbit.js'],
  logLevel: 'info',
})
// Catch broken relative links, assets and section anchors before publication.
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
