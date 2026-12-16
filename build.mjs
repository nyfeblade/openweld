import { gzipSync } from 'node:zlib'
import { library } from './src/studio/band/library.js'
import { dictionary } from 'cmu-pronouncing-dictionary'
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const out = (process.env.OPENWELD_DIST || process.env.VOIDWELD_DIST || process.env.ASTRA_DIST || 'dist') + '/'
mkdirSync(out, { recursive: true })
const pack = async (entry, options = {}) =>
  (
    await build({
      entryPoints: [entry],
      bundle: true,
      minify: true,
      write: false,
      loader: { '.woff2': 'dataurl', '.md': 'text' },
      ...options,
    })
  ).outputFiles[0].text
const logo = readFileSync('docs/openweld.svg', 'utf8')
// Embed the recorded library just once. The application can pass that same
// script to its audio, film and mastering workers even when opened via file://.
const recordingCredits = readFileSync('docs/Recordings.md', 'utf8')
mkdirSync(out + 'Recording', { recursive: true })
for (const name of ['Recordings', 'Bass', 'Kit', 'LiveRoom', 'Solo'])
  writeFileSync(out + 'Recording/' + name + '.md', readFileSync('docs/' + name + '.md'))
const bank =
  '/*\n' +
  recordingCredits.replaceAll('*/', '* /') +
  '\n*/\n' +
  'globalThis.OpenWeldRecordings=' +
  JSON.stringify({ library }).replaceAll('<', '\\u003c') +
  ';'
// The desktop runtime reads data from the adjacent, signed standalone editor.
// Share the same samples in the render worker without evaluating code from HTML.
const desktopSamples = {
  name: 'desktop-recordings',
  setup(ctx) {
    ctx.onLoad({ filter: /[\\/]band[\\/]library\.js$/ }, () => ({
      contents: `
        import { readFileSync } from 'node:fs'
        const editor = readFileSync(new URL('./OpenWeld.html',import.meta.url),'utf8')
        const marker = 'globalThis.OpenWeldRecordings='
        const start = editor.indexOf(marker,editor.indexOf('<script id="openweld-recordings">'))
        if (start < 0) throw Error('Incomplete OpenWeld recording bank')
        export const library = JSON.parse(editor.slice(start+marker.length,editor.indexOf(';</script>',start))).library
      `,
      loader: 'js',
    }))
  },
}
const shared = {
  name: 'shared-recordings',
  setup(ctx) {
    ctx.onLoad({ filter: /[\\/]band[\\/]library\.js$/ }, () => ({
      contents: 'export const library=globalThis.OpenWeldRecordings.library',
      loader: 'js',
    }))
  },
}
// Keep both kernels offline. Decode only the one needed for the current operation.
const wasm = ['replicad-opencascadejs/dist/replicad_single', 'occt-import-js/dist/occt-import-js'].map(
  (name) => gzipSync(readFileSync('node_modules/' + name + '.wasm'), { level: 5 }).toString('base64'),
)
const kernels = {
  name: 'offline-cad',
  setup(ctx) {
    ctx.onLoad({ filter: /[\\/]cad[\\/]binary\.js$/ }, () => ({
      contents:
        "import {gunzipSync} from 'fflate';const bins=" +
        JSON.stringify(wasm) +
        ';export const binary=reader=>gunzipSync(Uint8Array.from(atob(bins[+reader]),c=>c.charCodeAt(0)))',
      loader: 'js',
      resolveDir: process.cwd(),
    }))
  },
}
const phonemes = gzipSync(JSON.stringify(dictionary), { level: 7 }).toString('base64')
const speech = {
  name: 'offline-pronunciations',
  setup(ctx) {
    ctx.onLoad({ filter: /[\\/]resample[\\/]pronunciations\.js$/ }, () => ({
      contents:
        "import {gunzipSync,strFromU8} from 'fflate';let table;export const pronunciations=()=>table??=JSON.parse(strFromU8(gunzipSync(Uint8Array.from(atob('" +
        phonemes +
        "'),c=>c.charCodeAt(0)))))",
      loader: 'js',
      resolveDir: process.cwd(),
    }))
  },
}
const cadWorker = await pack('src/cad/worker.js', {
  plugins: [kernels],
  format: 'iife',
  define: { 'import.meta.url': 'self.location.href' },
  external: ['node:*', 'fs', 'path', 'crypto'],
})
const player = await pack('src/lab/player.js', { plugins: [shared] })
const foleyWorker = await pack('src/studio/foleyLab/worker.js', {
  // Foley uses synthesis, contact models and user samples, never the recorded band.
  plugins: [
    {
      name: 'foley-voices',
      setup(ctx) {
        ctx.onLoad({ filter: /[\\/]band[\\/]library\.js$/ }, () => ({ contents: 'export const library={}' }))
      },
    },
  ],
})
const sound = await pack('src/studio/soundWorker.js', { plugins: [shared, speech] })
const score = await pack('src/scoreWorker.js', { plugins: [shared] })
const drape = await pack('src/clothWorker.js')
let html = readFileSync('index.html', 'utf8')
    .replace('/*ICON*/', readFileSync('docs/brand/mark-small.svg').toString('base64'))
    .replace('<!--LOGO-->', logo.replace('<svg ', '<svg width="32" height="30" aria-hidden="true" '))
    .replace('<!--WORDMARK-->', readFileSync('docs/brand/wordmark.svg', 'utf8')),
  js = await pack('src/ui.js', {
    banner: { js: "const openweldAudioSource = document.getElementById('ow-audio').textContent;" },
    plugins: [shared],
    loader: { '.woff2': 'dataurl', '.md': 'text', '.html': 'text', '.css': 'text' },
    define: {
      __PLAYER__: JSON.stringify(player),
      __FOLEY_WORKER__: JSON.stringify(foleyWorker),
      __AUDIO_SOURCE__: 'openweldAudioSource',
      __DRAPE_SOURCE__: JSON.stringify(drape),
      __SCORE_SOURCE__: JSON.stringify(score),
    },
  }),
  css = await pack('src/ui.css')
writeFileSync(
  out + 'OpenWeld.html',
  html
    .replace(
      '</head>',
      () =>
        '<script type="application/octet-stream" id="ow-audio">' +
        sound.replace(/<\/script/gi, '<\\/script') +
        '</script></head>',
    )
    .replace(
      '</head>',
      () =>
        '<script type="application/octet-stream" id="ow-cad">' +
        cadWorker.replace(/<\/script/gi, '<\\/script') +
        '</script></head>',
    )
    .replace('</head>', () => '<script id="openweld-recordings">' + bank + '</script></head>')
    .replace('/*STYLE*/', () => css)
    .replace('/*APP*/', () => js.replace(/<\/script/gi, '<\\/script')),
)
if (!process.argv.includes('--ui'))
  writeFileSync(
    out + 'runtime.mjs',
    await pack('src/node.js', {
      plugins: [kernels, speech, desktopSamples],
      define: { __PLAYER__: JSON.stringify(player) },
      format: 'esm',
      platform: 'node',
      target: 'node20',
      legalComments: 'eof',
      banner: {
        js: "import { createRequire as __createRequire } from 'node:module';const require=__createRequire(import.meta.url);const __dirname=require('node:path').dirname(require('node:url').fileURLToPath(import.meta.url));",
      },
    }),
  )
if (!process.argv.includes('--ui')) {
  writeFileSync(
    out + 'agent.mjs',
    await pack('src/launcher.js', {
      format: 'esm',
      platform: 'node',
      target: 'node22',
      external: ['./runtime.mjs'],
      define: { __PUBLISHER__: JSON.stringify(readFileSync('scripts/release-public.pem', 'utf8')) },
    }),
  )
  let worker = await pack('src/worker.js', { plugins: [shared] })
  writeFileSync(
    out + 'renderer.html',
    '<!doctype html><meta charset="utf-8"><main style="width:560px;height:540px"></main><!--ow-bank--><script>' +
      worker.replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
}

mkdirSync(out + 'Examples', { recursive: true })
const flower = await pack('examples/dandelion/view.js')
writeFileSync(
  out + 'Examples/Dandelion.html',
  readFileSync('examples/dandelion/template.html', 'utf8').replace('/*viewer*/', () =>
    flower.replace(/<\/script/gi, '<\\/script'),
  ),
)
for (const name of ['Guide.md', 'Launch OpenWeld.command', 'LICENSE'])
  writeFileSync(out + name, readFileSync(name), { mode: name.endsWith('.command') ? 0o755 : 0o644 })
for (const name of [
  'foley.json',
  'Afterimage.openweld.json',
  'Last-Booth.openweld.json',
  'Night-Ferry.openweld.json',
  'Undertow.openweld.json',
  'Breakwater.openweld.json',
  'midnight.json',
  'vesper.json',
  'Inspection.json',
  'Riftcoast.openweld.json',
  'Threshold.openweld.json',
])
  writeFileSync(out + 'Examples/' + name, readFileSync('examples/' + name))
writeFileSync(out + 'Examples/Sound-patch.json', readFileSync('Sound-patch.json'))
writeFileSync(out + 'Examples/Orbit-patch.json', readFileSync('Orbit-patch.json'))
// A portable, editable session for each track. The existing bundled scene
// path opens Sound directly and leaves the user's recent project untouched.
const desk = readFileSync(out + 'OpenWeld.html', 'utf8')
for (const title of ['Afterimage', 'Undertow', 'Last-Booth', 'Night-Ferry']) {
  const bytes = gzipSync(readFileSync('examples/' + title + '.openweld.json'), { level: 9 })
  writeFileSync(
    out + 'Examples/' + title + '.html',
    desk.replace(
      '</head>',
      () =>
        `<script type="application/octet-stream" id="bundledScene" data-sound="1">${bytes.toString('base64')}</script></head>`,
    ),
  )
}
const licenseFiles = [
  'replicad',
  'replicad-opencascadejs',
  'flatbush',
  'opentype.js',
  '@breezystack/lamejs',
  'three',
  'three-bvh-csg',
  'three-mesh-bvh',
  'three-subdivide',
  'three-gpu-pathtracer',
  'three/examples/fonts',
  'fflate',
  'meshoptimizer',
  'xatlas-web',
  'lucide',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
]
writeFileSync(
  out + 'Third-party notices.txt',
  [
    'docs/Recordings.md',
    'docs/Components.md',
    'docs/CMU.txt',
    'node_modules/cmu-pronouncing-dictionary/license',
    'node_modules/@tarikjabiri/dxf/LICENSE.md',
    'node_modules/occt-import-js/dist/license.occt-import-js.txt',
    'node_modules/occt-import-js/dist/license.occt.txt',
    'docs/LGPL-3.0.txt',
    'docs/GPL-3.0.txt',
  ]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n\n') +
    '\n\n' +
    licenseFiles
      .map(
        (x) =>
          x +
          '\n\n' +
          readFileSync('node_modules/' + x + (x === 'meshoptimizer' ? '/LICENSE.md' : '/LICENSE'), 'utf8'),
      )
      .join('\n\n'),
)

writeFileSync(out + 'Start here.md', readFileSync('docs/Start here.md'))
const config = JSON.parse(readFileSync('mcp.example.json', 'utf8'))
config.mcpServers.openweld.args[0] = 'agent.mjs'
writeFileSync(out + 'mcp.example.json', JSON.stringify(config, null, 2) + '\n')

const fishViewer = await pack('examples/anglerfish/view.js')
writeFileSync(
  out + 'Examples/Anglerfish.html',
  readFileSync('examples/anglerfish/template.html', 'utf8')
    .replace('<!--MARK-->', () => logo)
    .replace('/*viewer*/', () => fishViewer.replace(/<\/script/gi, '<\\/script')),
)
