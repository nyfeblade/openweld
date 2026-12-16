import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, symlinkSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { examples, build, dispose, production, compile } from '../src/node.js'
import { cue, track } from '../src/studio/plan.js'
import { wav } from '../src/studio/audio.js'
import { timeline, dialogueCues, mixTimeline } from '../src/finish/timeline.js'
import { masterStereo } from '../src/finish/master.js'
import { loadEdit } from '../src/finish/job.js'
import { openEdit, packEdit } from '../src/finish/bundle.js'
import { captionFile, parseCaptions, cueAt } from '../src/finish/captions.js'
import { mux } from '../src/mp4.js'
import { readPicture, joinPictures } from '../src/finish/picture.js'
import { gameModel, inspectGameModel } from '../src/gamePack.js'
import { gameBinary } from '../src/gameMesh.js'
function doc() {
  const d = examples.orbit()
  d.production = production(d, {
    seconds: 3,
    tracks: [
      track('line', 'Lead', [cue('start', 'drip', 0.1, 0.3, { caption: 'Wait & see.' })], {
        role: 'dialogue',
      }),
    ],
  })
  return d
}
test('Captions round-trip entities, line breaks, milliseconds and WebVTT timing', () => {
  const cues = [{ start: 0, end: 1.209, text: 'A & <B>\n… on the pier.' }]
  for (const fmt of ['vtt', 'srt']) assert.deepEqual(parseCaptions(captionFile(cues, fmt)), cues)
  assert.equal(parseCaptions('WEBVTT\n\n00:02.100 --> 00:05.010 align:left\n< i >').at(0).start, 2.1)
  assert.throws(() => parseCaptions('1\n00:00:01,500 --> 00:00:01,000\nBad'))
  assert.equal(cueAt(cues, 1.209), null)
  const d = doc()
  assert.equal(dialogueCues(compile(d))[0].text, 'Wait & see.')
  d.production.tracks[0].mute = true
  assert.deepEqual(dialogueCues(compile(d)), [])
})
test('One frame clock drives trims, overlapping captions, chapters and the stereo print', () => {
  const d = doc(),
    docs = [d, d]
  const captions = (text) => [{ start: 0, end: 3, text }]
  const cut = timeline(
    {
      fps: 24,
      reels: [
        { in: 0.501, out: 2.5, title: 'Part 1', captions: captions('First') },
        { in: 0.25, out: 2.25, title: 'Part 2', dissolve: 0.5, captions: captions('Second') },
      ],
      captions: [{ start: 1.5, end: 2, text: '[Rain]' }],
    },
    docs,
  )
  assert.equal(cut.frames, 84)
  assert.equal(cut.chapters[1].time, 1.75)
  assert.match(cueAt(cut.captions, 1.749).text, /First/)
  assert.match(cueAt(cut.captions, 1.75).text, /Second/)
  assert.match(cueAt(cut.captions, 1.75).text, /Rain/)
  assert.deepEqual(
    cut.captions.map((c) => c.end),
    [1.5, 1.75, 2, 3.5],
  )
  const print = mixTimeline(cut, docs)
  assert.equal(print.audio.length, 336000)
  assert.ok(print.audio.every(Number.isFinite))
  assert.throws(() => timeline({ reels: [{}, { dissolve: 3 }] }, docs), /Dissolve/)
  assert.throws(() => timeline({ reels: [{ picture: 'p.mp4', in: 0.1 }] }, [d]), /reuse/)
  assert.throws(
    () =>
      timeline(
        { reels: Array(6).fill({}) },
        Array(6).fill({ ...d, production: { ...d.production, seconds: 180 } }),
      ),
    /15 minutes/,
  )
})
test('48 kHz mastering measures stereo sine, silence and intersample peaks and respects bypass', () => {
  const audio = Float32Array.from(
    { length: 2 * 96000 },
    (_, i) => 0.1 * Math.sin((2 * Math.PI * Math.floor(i / 2)) / 48),
  )
  const result = masterStereo(audio, { target: -16 })
  assert.ok(Math.abs(result.report.input.lufs + 20) < 0.2)
  assert.ok(Math.abs(result.report.output.lufs + 16) < 0.05)
  const hot = Float32Array.from(audio, (v, i) =>
    i > 90000 && i < 90500 ? Math.sin((Math.PI * (Math.floor(i / 2) + 0.5)) / 2) : v,
  )
  const limited = masterStereo(hot, { target: -9, ceiling: -11 })
  assert.ok(limited.report.input.truePeak > -1)
  assert.ok(limited.report.output.truePeak <= -11)
  assert.ok(limited.report.maxReductionDb > 0)
  assert.deepEqual(masterStereo(hot, { enabled: false }).audio, hot)
  const silence = masterStereo(new Float32Array(960))
  assert.equal(silence.report.output.lufs, null)
  assert.ok(silence.audio.every((v) => v === 0))
  assert.throws(() => masterStereo(new Float32Array([0, NaN])))
  const file = wav(audio, { pcm16: true })
  const header = new DataView(file.buffer, file.byteOffset)
  assert.equal(header.getUint16(34, true), 16)
  assert.equal(header.getUint32(40, true), audio.length * 2)
})
test('Edit ZIP round trip, workspace confinement and shared sources', (t) => {
  const d = doc()
  const spec = { reels: [{ scene: 'one.json', captions: 'dialogue' }, { scene: 'one.json' }] }
  const restored = openEdit(packEdit(spec, [d, d]))
  assert.equal(restored.docs[0], restored.docs[1])
  assert.equal(timeline(restored.spec, restored.docs).captions.length, 1)
  const dir = mkdtempSync(join(tmpdir(), 'ow-cut-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'one.json'), JSON.stringify(d))
  assert.equal(loadEdit(dir, spec).cut.frames, 144)
  assert.throws(() => loadEdit(dir, { reels: [{ scene: '../escape.json' }] }), /relative/)
  if (process.platform !== 'win32') {
    symlinkSync(join(process.cwd(), 'package.json'), join(dir, 'other.json'))
    assert.throws(() => loadEdit(dir, { reels: [{ scene: 'other.json' }] }), /inside/)
  }
})
test('MP4 captions, chapters and lossless picture reuse across irregular chunks', async () => {
  const opts = {
    width: 640,
    height: 360,
    frames: 29,
    fps: 24,
    chapters: [{ title: 'Port', time: 0 }],
    captionMode: 'track',
    language: 'eng',
    captions: [{ start: 0.1, end: 0.9, text: 'Hello' }],
  }
  const samples = Array.from({ length: 29 }, (_, i) => Uint8Array.of(i, 34, 36))
  const file = mux(opts, samples, [1, 25], Uint8Array.of(1, 2, 3, 4))
  const binary = Buffer.from(await file.arrayBuffer())
  assert.ok(binary.includes('tx3g') && binary.includes('chpl') && binary.includes('Hello'))
  const joined = await joinPictures(
    { ...opts, reels: [{ sourceFrames: 29 }, { sourceFrames: 29 }] },
    () => file,
  )
  assert.deepEqual(joined.keys, [1, 25, 30, 54])
  assert.equal(joined.samples.length, 58)
  assert.deepEqual(new Uint8Array(await joined.samples.at(-1).arrayBuffer()), samples.at(-1))
  await assert.rejects(readPicture(file, { ...opts, fps: 30 }, 29))
  await assert.rejects(readPicture(file.slice(0, -1), opts, 29))
})
test('Game pack rereads the actual GLB and can reduce a copy without altering the source model', async () => {
  const d = examples.orbit()
  const stage = build(d)
  try {
    const original = await gameBinary(stage, 1, false)
    const full = gameModel(original.raw)
    const report = await inspectGameModel(full, d, 1)
    assert.ok(report.triangles > 1 && report.warnings.some((s) => s.includes('budget')))
    assert.equal(full.model.cameras, undefined)
    assert.ok(!full.model.extensionsUsed?.includes('KHR_lights_punctual'))
    const small = gameModel((await gameBinary(stage, Math.ceil(report.triangles * 0.52), true)).raw)
    const light = await inspectGameModel(small, d)
    assert.ok(light.triangles < report.triangles)
    assert.equal(light.meshes, report.meshes)
    assert.deepEqual(light.clips, report.clips)
    assert.equal((await gameBinary(stage, 1, false)).total, report.triangles)
    assert.throws(() => gameModel(original.raw.slice(0, -1)), /Incomplete/)
    await assert.rejects(inspectGameModel(full, d, -1), /budget/)
  } finally {
    dispose(stage)
  }
})

test('GLB image order is reproducible despite asynchronous encoder order, without changing input', () => {
  function asset(order) {
    const views = [{ buffer: 0, byteOffset: 0, byteLength: 4 }]
    const images = []
    const bytes = [3, 2, 1, 0]
    const encoded = [
      [4, 5, 6, 7],
      [8, 9, 10, 11, 12, 0, 0, 0],
    ]
    for (const id of order) {
      images[id] = { mimeType: 'image/png', bufferView: views.length }
      views.push({ buffer: 0, byteOffset: bytes.length, byteLength: id ? 5 : 4 })
      bytes.push(...encoded[id])
    }
    const data = JSON.stringify({
      asset: { version: '2.0' },
      images,
      bufferViews: views,
      buffers: [{ byteLength: bytes.length }],
    })
    const len = 4 * Math.ceil(data.length / 4)
    const bin = Buffer.alloc(28 + len + bytes.length)
    bin.write('glTF')
    bin.writeUInt32LE(2, 4)
    bin.writeUInt32LE(bin.length, 8)
    bin.writeUInt32LE(len, 12)
    bin.write('JSON', 16)
    bin.write(data.padEnd(len, ' '), 20)
    bin.writeUInt32LE(bytes.length, 20 + len)
    bin.write('BIN', 24 + len)
    bin.set(bytes, 28 + len)
    return bin
  }
  const swapped = asset([1, 0]),
    before = Buffer.from(swapped)
  const expected = gameModel(asset([0, 1])).file
  const actual = gameModel(swapped).file
  assert.deepEqual(swapped, before)
  assert.deepEqual(actual, expected)
  assert.deepEqual(gameModel(actual).file, expected)
})
