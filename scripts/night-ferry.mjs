import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile } from '../src/studio/plan.js'
import { mix, wav, audioReport } from '../src/studio/audio.js'
import { midi } from '../src/studio/midi.js'
const dest = process.argv[2] ?? 'Sound',
  stems = process.argv[3]
mkdirSync(dest, { recursive: true })
const save = (ext, data) => writeFileSync(join(dest, 'Night-Ferry' + ext), data)
const doc = blank()
doc.name = 'Night Ferry'
doc.production = arrange(doc, { action: 'compose', style: 'quartet', seed: 767 })
validate(doc)
save('.openweld.json', JSON.stringify(doc))
const plan = compile(doc)
console.log(
  plan.seconds,
  plan.tracks.map((t) => [t.id, t.cues.length]),
)
save('.mid', midi(plan))
const result = mix(plan, { stems: Boolean(stems) })
const report = audioReport(plan, result)
save('-report.json', JSON.stringify(report, null, 2))
console.log(report)
save('.wav', wav(result.audio))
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
// Optional reference for a level-matched listening comparison. Preserve
// timing, note choice, faders and dynamics from the mastered performance.
if (process.argv[4]) {
  const ref = structuredClone(doc)
  for (const t of ref.production.tracks) {
    t.tape = t.texture = t.mic.send = 0
  }
  ref.production.spill = 0
  for (const t of ref.production.tracks) t.resonance = 0
  delete ref.production.liveRoom
  writeFileSync(process.argv[4], wav(mix(compile(ref)).audio))
}
