import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const dir = process.argv[2] ?? 'Sound'
const read = (f) => readFileSync(join(dir, f))
const data = {
  ...JSON.parse(read('Review.json')),
  before: JSON.parse(read('Original.openweld.json')).production,
  a: read('A.pcm').toString('base64'),
  b: read('B.pcm').toString('base64'),
}
const scene = gzipSync(read('Blue-Hour.openweld.json')).toString('base64')
const payload =
  '<script type="application/octet-stream" id="bundledScene" data-sound="1">' +
  scene +
  '</script><script type="application/json" id="producerDemo">' +
  JSON.stringify(data).replaceAll('<', '\\u003c') +
  '</script>'
writeFileSync(
  join(dir, 'Blue-Hour.html'),
  readFileSync('dist/OpenWeld.html', 'utf8').replace('</head>', () => payload + '</head>'),
)
