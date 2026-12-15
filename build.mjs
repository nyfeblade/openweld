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
const player = await pack('src/lab/player.js')
const sound = await pack('src/studio/soundWorker.js')
const score = await pack('src/scoreWorker.js')
const drape = await pack('src/clothWorker.js')
let html = readFileSync('index.html', 'utf8')
    .replace('/*ICON*/', readFileSync('docs/brand/mark-small.svg').toString('base64'))
    .replace('<!--LOGO-->', logo.replace('<svg ', '<svg width="32" height="30" aria-hidden="true" '))
    .replace('<!--WORDMARK-->', readFileSync('docs/brand/wordmark.svg', 'utf8')),
  js = await pack('src/ui.js', {
    define: {
      __PLAYER__: JSON.stringify(player),
      __AUDIO_SOURCE__: JSON.stringify(sound),
      __DRAPE_SOURCE__: JSON.stringify(drape),
      __SCORE_SOURCE__: JSON.stringify(score),
    },
  }),
  css = await pack('src/ui.css')
writeFileSync(
  out + 'OpenWeld.html',
  html.replace('/*STYLE*/', () => css).replace('/*APP*/', () => js.replace(/<\/script/gi, '<\\/script')),
)
if (!process.argv.includes('--ui'))
  writeFileSync(
    out + 'runtime.mjs',
    await pack('src/node.js', {
      define: { __PLAYER__: JSON.stringify(player) },
      format: 'esm',
      platform: 'node',
      target: 'node20',
      legalComments: 'eof',
      banner: {
        js: "import { createRequire as __createRequire } from 'node:module';const require=__createRequire(import.meta.url);",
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
  let worker = await pack('src/worker.js')
  writeFileSync(
    out + 'renderer.html',
    '<!doctype html><meta charset="utf-8"><main style="width:560px;height:540px"></main><script>' +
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
for (const name of ['foley.json', 'midnight.json'])
  writeFileSync(out + 'Examples/' + name, readFileSync('examples/' + name))
writeFileSync(out + 'Examples/Sound-patch.json', readFileSync('Sound-patch.json'))
writeFileSync(out + 'Examples/Orbit-patch.json', readFileSync('Orbit-patch.json'))
const licenseFiles = [
  'three',
  'three-bvh-csg',
  'three-mesh-bvh',
  'three-subdivide',
  'three-gpu-pathtracer',
  'three/examples/fonts',
  'fflate',
  'xatlas-web',
  'lucide',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
]
writeFileSync(
  out + 'Third-party notices.txt',
  licenseFiles.map((x) => x + '\n\n' + readFileSync('node_modules/' + x + '/LICENSE', 'utf8')).join('\n\n'),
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
