import { join } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { compile } from '../src/studio/plan.js'
import { midi } from '../src/studio/midi.js'
import { produce, excerpt } from '../src/studio/producer/coach.js'
import { wav, mix } from '../src/studio/audio.js'
const dir = process.argv[2] ?? 'Sound'
mkdirSync(dir, { recursive: true })
const save = (f, data) => writeFileSync(join(dir, f), data)
const doc = blank()
doc.name = 'Blue Hour'
const recipe = {
  source: 'new',
  ensemble: 'acoustic',
  form: ['intro', 'verse', 'hook', 'break', 'hook', 'outro'],
  seed: 77,
  bpm: 99,
  transpose: -3,
  rounds: 3,
  controls: { lift: 0.72, warmth: 0.28, presence: 0.24, movement: 0.49, bass: 0.12, space: 0.18 },
}
const take = produce(doc, recipe, console.log)
const { summary, before, after, a, b } = take
console.log(summary.history, summary.revised.findings)
const base = { ...doc, production: before }
doc.production = after
validate(doc)
validate(base)
save('Original.openweld.json', JSON.stringify(base))
save('Blue-Hour.openweld.json', JSON.stringify(doc))
save('Blue-Hour.wav', wav(b))
save('Original.wav', wav(a))
save('Compare.wav', wav(excerpt(take, summary.start - 0.75, 8).audio, { pcm16: true }))
save('Blue-Hour.mid', midi(compile(doc)))
save('Review.json', JSON.stringify({ recipe, summary }, null, 2))
save(
  'Credits.md',
  '# Blue Hour · Recording credits\n\nThe arrangement was made in OpenWeld. The following instruments were mixed with a modeled string and synthesized accompaniment.\n\n' +
    readFileSync('docs/Recordings.md', 'utf8')
      .split('- **Grand**')[1]
      .split('The note sequences')[0]
      .replace(/^ uses/, '- **Grand** uses')
      .replace(' See [the tenor guide](Solo.md).', ''),
)
// Fast preview data. The full quality master remains available on disk.
for (const [i, src] of [a, b].entries()) save(i ? 'B.pcm' : 'A.pcm', wav(src, { pcm16: true }).subarray(44))
const replay = mix(compile(JSON.parse(JSON.stringify(doc))))
if (!Buffer.from(replay.audio.buffer).equals(Buffer.from(b.buffer)))
  throw Error('Saved take did not reproduce the selected master')
console.log('Verified exact master replay')
