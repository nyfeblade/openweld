import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { sound } from '../src/node.js'
import { arrange } from '../src/studio/craft.js'
import { compile } from '../src/studio/plan.js'
import { mix, rate, meter } from '../src/studio/audio.js'
import { midi } from '../src/studio/midi.js'
import { produce, conduct, matchGains, excerpt, learn, wishes } from '../src/studio/producer/coach.js'
import { writeEnsemble } from '../src/studio/producer/ensemble.js'
import { brief, readReply } from '../src/studio/producer/exchange.js'

function song() {
  const doc = blank()
  doc.production = arrange(doc, {
    action: 'compose',
    seconds: 3,
    bpm: 120,
    parts: [
      {
        id: 'theme',
        instrument: 'wire',
        gain: -17,
        notes: [
          [0, 64, 0.8],
          [1, 65, 0.73],
          [2, 67, 0.72],
          [3, 64, 0.76],
        ],
      },
      {
        id: 'bass',
        instrument: 'sub',
        notes: [
          [0, 40, 2],
          [2, 36, 2],
        ],
      },
    ],
  })
  return doc
}
test('The ensemble evolves an idea with reproducible notes, responses and a coda', () => {
  const d = blank()
  for (const ensemble of ['acoustic', 'cinematic', 'electronic']) {
    const settings = { ensemble, seed: 32 }
    const p = writeEnsemble(d, settings)
    assert.deepEqual(p, writeEnsemble(d, settings))
    assert.notDeepEqual(
      p.producerScore.motif,
      writeEnsemble(d, { ...settings, seed: 97939 }).producerScore.motif,
    )
    assert.ok(p.tracks.some((t) => t.id === 'reply' && t.cues.length))
    assert.ok(p.tracks.find((t) => t.id === 'theme').cues.at(-1).duration > 1)
    assert.ok(!d.production)
    validate({ ...d, production: p })
    assert.equal(String.fromCharCode(...midi(compile({ ...d, production: p })).subarray(0, 4)), 'MThd')
  }
  const custom = writeEnsemble(d, { motif: [[0, 69, 3.66]], form: ['verse'], lead: 'vocal' })
  assert.equal(custom.tracks[0].cues[0].notes[0], 69)
  assert.throws(
    () => writeEnsemble(d, { form: ['intro', 'hook', 'outro', 'outro', 'outro', 'outro'], bpm: 30 }),
    /Shorten/,
  )
})
test('Both instrument models respond to performance parameters, including JSON note tuples', () => {
  const doc = blank()
  function render(instrument, options) {
    doc.production = arrange(doc, {
      action: 'compose',
      replace: true,
      seconds: 2,
      parts: [{ instrument, notes: [[0, 59, 1, 0.8, 0, options]] }],
    })
    const { audio, report } = mix(compile(doc))
    assert.ok(report.rmsDB > -60 && !report.clipped)
    return audio
  }
  const voice = render('vocal', { syllable: 'mm', target: 'oo', vibrato: 0.8 })
  assert.notDeepEqual(voice, render('vocal', { syllable: 'ah' }))
  const wire = render('wire', { pick: 0.22, damping: 0.2 })
  assert.notDeepEqual(wire, render('wire', { pick: 0.39, damping: 0.8 }))
  assert.throws(() => render('wire', { damping: 1.2 }), /damping/)
  assert.throws(() => render('vocal', { syllable: 'invalid' }), /vowel/)
})
test('Mix feedback uses real audio, respects protected tracks and saves reproducible edits', () => {
  const d = song(),
    copy = structuredClone(d)
  const take = produce(d, { rounds: 3, locks: ['bass'], direction: 'warm, forward, varied' })
  assert.deepEqual(copy, d)
  assert.deepEqual(take.before.tracks[1], take.after.tracks[1])
  assert.deepEqual(take.b, mix(compile({ ...d, production: JSON.parse(JSON.stringify(take.after)) })).audio)
  assert.ok(take.summary.revised.presence > take.summary.original.presence)
  let loss = Infinity
  for (const step of take.summary.history) {
    if (step.accepted) {
      if (step.stage.startsWith('Pass')) assert.ok(step.loss < loss)
      loss = step.loss
    } else assert.ok(step.loss >= loss - 0.005)
  }
  const [a, b] = matchGains(take.summary)
  assert.ok(Math.abs(meter(take.a.map((v) => v * a)).rmsDB - meter(take.b.map((v) => v * b)).rmsDB) < 0.001)
  const { audio } = excerpt(take, 1, 0.5)
  assert.equal(audio.length, 2 * Math.round(rate * 1.35))
  assert.ok(audio.slice(rate, rate + rate * 0.7).every((x) => x === 0))
  assert.throws(() => excerpt(take, 0, 12), /8 seconds/)
})
test('A model can listen, rewrite beats, keep an earlier take or decline edits', async () => {
  const d = song()
  const edits = [
    {
      op: 'replace',
      track: 'theme',
      start: 1,
      end: 3,
      notes: [
        [1, 72, 0.5],
        [2, 69, 0.6],
      ],
    },
  ]
  const done = await conduct(d, { rounds: 0 }, ({ turn, summary, audio }) => {
    assert.ok(audio.some((v) => v !== 0))
    if (turn === 1) return { choice: 'A', revise: { rounds: 0, edits } }
    assert.deepEqual(summary.revised.windows[0].lead, [64, 72, 69, 64])
    return { choice: 'B' }
  })
  assert.deepEqual(
    done.production.tracks[0].cues.map((q) => q.notes[0]),
    [64, 72, 69, 64],
  )
  assert.equal(done.log.length, 2)
  assert.throws(() => produce(d, { edits, locks: ['theme'] }), /unlocked/)
  assert.throws(() => produce(d, { edits: [{ ...edits[0], notes: [[4, 60, 0.25]] }] }), /within/)
  assert.throws(() => produce(d, { controls: { foo: 1 } }), /producer controls/)
})
test('Text-only exchange exposes an editable score and accepts bounded feedback', () => {
  const pair = produce(song(), { rounds: 0 })
  assert.match(brief(pair), /tracksA/)
  assert.match(brief(), /new composition/)
  const reply = readReply('{"choice":"A","revise":{"direction":"warm"}}', pair)
  assert.equal(reply.recipe.source, 'session')
  assert.throws(() => readReply('{"choice":"B","revise":{"source":"new"}}', pair), /Unexpected/)
  assert.throws(() => readReply('{"choice":"B","commit":true}', pair), /Choose A/)
  assert.equal(readReply('{"ensemble":"acoustic","rounds":0}').recipe.source, 'new')
  const v = wishes({ direction: 'warm, forward, sparse' })
  assert.ok(v.warmth > 0 && v.movement < 0 && v.presence > 0)
  assert.ok(learn({}, v, 'B').warmth > 0 && learn({}, v, 'A').warmth < 0)
})
test('Preview identity and revision protect disk writes, including stale and replacement requests', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ow-producer-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const file = join(dir, 'song.json'),
    d = song()
  writeFileSync(file, JSON.stringify(d))
  const request = {
    action: 'produce',
    producer: { edits: [{ op: 'phrase', track: 'theme', start: 0, end: 2, transpose: 3 }], rounds: 0 },
  }
  const { revision, takeId, committed } = sound(file, request, true)
  assert.equal(committed, false)
  assert.deepEqual(JSON.parse(readFileSync(file)), d)
  const pick = { ...request, revision, takeId, choice: 'B' }
  assert.throws(() => sound(file, { ...pick, takeId: 'wrong' }, true), /preview changed/)
  assert.throws(() => sound(file, { ...pick, producer: { source: 'new' } }, true), /replace:true/)
  assert.ok(sound(file, pick, true).committed)
  assert.deepEqual(JSON.parse(readFileSync(file + '.previous')), d)
  assert.equal(JSON.parse(readFileSync(file)).production.tracks[0].cues[0].notes[0], 67)
  assert.throws(() => sound(file, pick, true), /Revision conflict/)
})
test('Melodic variation never erases the contour with consecutive unisons', () => {
  const d = song()
  const theme = d.production.tracks[0]
  // Each pair of neighbours bounds a deliberate peak or trough.
  const keys = [64, 67, 69, 67, 64, 67, 69, 67, 64, 67, 69, 67]
  theme.cues = keys.map((key, i) => ({
    ...theme.cues[0],
    id: 's' + i,
    time: i * 0.25,
    duration: 0.23,
    notes: [key],
  }))
  const pair = produce(d, { rounds: 0, controls: { movement: 1 } })
  const result = pair.after.tracks[0].cues.map((q) => q.notes[0])
  for (let i = 1; i < keys.length; i++) {
    assert.equal(Math.sign(result[i] - result[i - 1]), Math.sign(keys[i] - keys[i - 1]))
  }
})
test('Previewing an empty session creates a complete new track without editing the input', () => {
  const doc = blank()
  const a = produce(doc, {
    source: 'new',
    ensemble: 'electronic',
    lead: 'vocal',
    form: ['verse', 'hook'],
    bpm: 195,
    seed: 77,
    rounds: 1,
  })
  assert.ok(!doc.production)
  assert.ok(Number.isFinite(a.summary.original.lift))
  assert.ok(a.summary.history.length > 1)
  assert.equal(a.summary.revised.clipped, 0)
  assert.ok(a.summary.revised.tracks.find((t) => t.role === 'lead').onsets > 0)
  assert.equal(a.summary.start, a.summary.original.windows[1].start)
  validate({ ...doc, production: a.after })
})
