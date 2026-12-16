import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile } from '../src/studio/plan.js'
import { mix, wav, audioReport } from '../src/studio/audio.js'
import { midi } from '../src/studio/midi.js'
const dest = process.argv[2] || 'Sound',
  stems = process.argv[3]
mkdirSync(dest, { recursive: true })
const doc = blank()
doc.name = 'Afterimage'
doc.production = arrange(doc, { action: 'compose', style: 'breakcore', seed: 767 })
validate(doc)
const plan = compile(doc)
const save = (ext, data) => writeFileSync(join(dest, 'Afterimage' + ext), data)
save('.openweld.json', JSON.stringify(doc))
save('.mid', midi(plan))
const result = mix(plan, { stems: Boolean(stems) })
console.log(result.report)
console.table(result.tracks.map(({ id, peakDB, rmsDB }) => ({ id, peakDB, rmsDB })))
save('.wav', wav(result.audio))
save('-report.json', JSON.stringify(audioReport(plan, result), null, 2))
if (stems) {
  mkdirSync(stems, { recursive: true })
  const sum = new Float32Array(result.audio.length)
  for (const [i, t] of result.layers.entries()) {
    writeFileSync(
      join(stems, String(i + 1).padStart(2, '0') + '-' + t.id + '.wav'),
      wav(t.audio, { float: true }),
    )
    for (let j = 0; j < sum.length; j++) sum[j] += t.audio[j]
  }
  let error = 0
  for (let j = 0; j < sum.length; j++) error = Math.max(error, Math.abs(sum[j] - result.audio[j]))
  if (!(error < 2e-6)) throw new Error('Stems did not null')
  console.log('Peak reconstruction error', error)
}
