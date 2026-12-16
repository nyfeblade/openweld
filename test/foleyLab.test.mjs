import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { foley } from '../site/foley.js'
import { reelProject } from '../site/soundtracks.js'
import { hits, session, check, pack, render } from '../src/studio/foleyLab/engine.js'
import { scene } from '../src/studio/foleyLab/scenes.js'
import { place } from '../src/studio/foleyLab/track.js'
import { analyze } from '../src/studio/foleyLab/motion.js'
import { compile } from '../src/studio/plan.js'

test('locked layers survive variations and the printed cue round trips with its recipe', () => {
  const s = scene(),
    original = render(s),
    p = session(s).production
  p.seconds = 4
  p.tracks = []
  const slot = place(p, s, original.audio, 1)
  const loaded = JSON.parse(JSON.stringify(p))
  const track = loaded.tracks[0],
    saved = track.cues[0]
  assert.deepEqual(saved.foleyLab, s)
  assert.notEqual(saved.pcm, saved.pcmRight)
  assert.deepEqual(render(saved.foleyLab).audio, original.audio)
  track.gain = -10
  track.pan = 0.23
  s.seed++
  const varied = render(s)
  assert.notDeepEqual(varied.audio, original.audio)
  for (const [i, l] of s.layers.entries()) if (l.lock) assert.deepEqual(hits(l, s.seed), hits(l, s.seed - 1))
  place(loaded, s, varied.audio, 0.5, slot)
  assert.equal(loaded.tracks.length, 1)
  assert.equal(track.cues.length, 1)
  assert.equal(track.cues[0].time, 0.5)
  assert.notEqual(track.cues[0].pcm, saved.pcm)
  assert.equal(track.pan, 0.23)
  assert.equal(track.gain, -10)
  assert.throws(() => place(loaded, s, varied.audio, 2.1, slot), /start/)
  assert.throws(() => place(loaded, s, new Float32Array(10), 0, slot), /render/)
  assert.throws(() => check({ ...s, layers: [] }), /layers/)
})

test('a portable design exports each layer once', () => {
  const s = scene(7),
    files = unzipSync(pack(s))
  assert.deepEqual(JSON.parse(new TextDecoder().decode(files['Project.foley.json'])), s)
  assert.equal(Object.keys(files).filter((f) => f.startsWith('Stems/')).length, s.layers.length)
  assert.equal(Buffer.from(files['Mix.wav']).toString('ascii', 0, 4), 'RIFF')
})

test('spots stay aligned to the picture across takes and frame rates', () => {
  const at = (d, name) => {
    const l = d.layers.find((l) => l.label === name)
    const frames = (k) => hits(l, k).map((h) => Math.round(h.time * d.fps))
    assert.deepEqual(frames(3), frames(4))
    return frames(4)
  }
  const r = foley.reel()
  assert.equal(r.fps, 30)
  assert.equal(session(r).clips[0].end, 744)
  assert.deepEqual(compile(session(r)).issues, [])
  assert.deepEqual(at(r, 'Leaf shutter'), [443])
  assert.deepEqual(at(r, 'OpenWeld'), [660])
  assert.deepEqual(at(foley.vanta(), 'Leaf shutter'), [266])
  assert.deepEqual(at(foley.stillwater(), 'Blade entry'), [56, 118, 177, 241, 299, 362])
  assert.deepEqual(at(foley.stillwater(), 'Blade lift'), [24, 87, 147, 208, 270, 329])
})

test('contact finder ignores exposure shifts and detects local motion', () => {
  const frames = Array.from({ length: 12 }, (_, i) => new Uint8Array(64).fill(i < 3 ? 10 : 65))
  const detect = () => analyze(frames, [0, 0, 2, 2], 8, 8)
  assert.throws(detect, /motion/)
  for (const a of frames.slice(7)) a[0] = 200
  assert.deepEqual(detect().times, [{ u: 7 / 12, v: 1 }])
})

test('the reel contains an editable effects print alongside the intact score', () => {
  const doc = reelProject()
  assert.deepEqual(compile(doc).issues, [])
  const [score, fx] = doc.production.tracks
  assert.equal(score.cues[0].duration, 24.8)
  assert.equal(fx.role, 'effects')
  const [print] = fx.cues
  assert.deepEqual(print.foleyLab, foley.reel())
  assert.equal(Buffer.from(print.pcmRight, 'base64').length, 24.8 * 48000 * 2)
})
