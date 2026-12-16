// node scripts/listening-room.mjs dry.wav master.wav listen.html "Title"
// Embed both renders locally so the page is portable without a web server.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
const [a, b, out, title = 'Listening room'] = process.argv.slice(2)
if (!out) throw Error('Choose two aligned WAVs, an output HTML file and an optional title')
function ff(path, flags) {
  const p = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, ...flags], {
    maxBuffer: 32 * 1024 * 1024,
  })
  if (p.error) throw p.error
  if (p.status !== 0) throw Error(p.stderr.toString().slice(-500))
  return p
}
function loudness(path) {
  const text = ff(path, ['-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr.toString()
  const value = Number(text.match(/Integrated loudness:\s*I:\s*(-?[\d.]+) LUFS/)?.[1])
  if (!Number.isFinite(value)) throw Error('Mix needs audible content')
  return value
}
const levels = [a, b].map(loudness)
const target = Math.min(...levels)
const takes = [a, b].map((path, i) =>
  ff(path, [
    '-af',
    'volume=' + (target - levels[i]) + 'dB',
    '-map_metadata',
    '-1',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '320k',
    '-f',
    'mp3',
    'pipe:1',
  ]).stdout.toString('base64'),
)
const page = readFileSync(new URL('./listening-room.html', import.meta.url), 'utf8')
const encode = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
writeFileSync(
  out,
  page
    .replaceAll('@@TITLE@@', () => encode(title))
    .replace('@@TARGET@@', () => target.toFixed(1))
    .replace('@@TAKES@@', () => JSON.stringify(takes)),
)
console.log('Source levels', levels, 'target', target)
