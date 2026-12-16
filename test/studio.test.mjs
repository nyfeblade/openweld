import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, production } from '../src/studio/plan.js'
import { mix, audioReport } from '../src/studio/audio.js'
import { midi, readMidi } from '../src/studio/midi.js'
import { random } from '../src/studio/synth.js'
import { arrange, soundCatalog } from '../src/studio/craft.js'
import { libraryJSON, importLibrary } from '../src/studio/library.js'
import { blank, validate } from '../src/engine.js'
import { examples } from '../src/examples.js'
import { spritePlan, pixels } from '../src/sprites.js'
import { guide, compactScene, compactTools } from '../src/guide.js'
test('centered sound sources and bounded layer parameters', () => {
  const sample = random(123)
  let mean = 0
  for (let i = 0; i < 50000; i++) {
    const a = sample()
    assert(a >= -0.5 && a < 0.5)
    mean += a
  }
  assert.ok(Math.abs(mean / 50000) < 0.01)
  const doc = blank()
  const patch = (layers) => arrange(doc, { action: 'design', effects: [{ layers }] })
  assert.throws(() => patch([{ source: 'sine', hz: [120, NaN] }]), /hz/)
  assert.throws(() => patch([{ source: 'noise', count: 401 }]), /count/)
  for (const preset of Object.keys(soundCatalog().designs)) {
    const p = arrange(doc, { action: 'design', seconds: 2, effects: [{ preset, duration: 1 }] })
    const plan = compile({ ...doc, production: p }),
      result = mix(plan)
    assert.ok(result.report.peakDB > -60 && result.report.clipped === 0, preset)
  }
})
test('music expands into editable parts and is repeatable through MIDI and the audio renderer', () => {
  const doc = blank()
  for (const style of Object.keys(soundCatalog().styles)) {
    const music = arrange(doc, { action: 'compose', style })
    assert.ok(music.tracks.length >= 6)
    assert.ok(readMidi(midi(compile({ ...doc, production: music }))).tracks.length >= 5)
  }
  doc.production = arrange(doc, {
    action: 'compose',
    parts: [
      {
        instrument: 'tines',
        notes: [
          [0, 60, 1],
          [0, 67, 1],
          [1, 64, 0.5],
        ],
      },
    ],
    seconds: 2,
  })
  const plan = compile(doc)
  assert.throws(() => arrange(doc, { action: 'compose' }), /replace/)
  assert.deepEqual(mix(plan).audio, mix(plan).audio)
  assert.equal(readMidi(midi(plan)).tracks[0].cues.length, 3)
})
test('scoring a film keeps existing graphics and the source document intact', () => {
  const doc = blank()
  doc.production = production(doc, {
    tracks: [],
    graphics: [{ id: 't', text: 'Titre', kind: 'title', time: 0, duration: 2 }],
  })
  const ops = JSON.parse(readFileSync(new URL('../examples/midnight.json', import.meta.url)))
  const p = arrange(doc, ops)
  assert.deepEqual(p.graphics, doc.production.graphics)
  assert.equal(doc.production.tracks.length, 0)
  const plan = compile({ ...doc, production: p })
  assert.deepEqual(audioReport(plan, mix(plan)).issues, [])
})
test('OpenWeld library writes the new format and reads old sound libraries', () => {
  const p = production(blank())
  const library = JSON.parse(libraryJSON(p))
  assert.equal(library.format, 'OpenWeld.Library')
  const old = JSON.stringify({
    ...library,
    format: 'Voidweld.Library',
    items: [{ kind: 'track', id: 'fx', data: p.tracks[0] }],
  })
  assert.equal(importLibrary(p, old).library[0].id, 'fx')
})
test('sprite plans sample the loop once, reject oversize sheets and preserve transparency', () => {
  const clip = { name: 'Swim', end: 240, fps: 30 }
  const m = spritePlan(clip)
  assert.deepEqual(m.frames, [0, 30, 60, 90, 120, 150, 180, 210])
  assert.deepEqual(m.angles, [0, 45, 90, 135, 180, 225, 270, 315])
  assert.throws(() => spritePlan(clip, { width: 2048, count: 10 }))
  assert.throws(() => spritePlan(clip, { frames: [241] }))
  const rgba = new Uint8ClampedArray(36)
  rgba.set([56, 87, 255, 200], 16)
  const stats = pixels(rgba, { ...m, width: 3, height: 3, palette: ['#1122ff'], outline: true })
  assert.deepEqual(stats, { visible: 1, edges: 0 })
  assert.deepEqual([...rgba.slice(16, 20)], [17, 34, 255, 255])
  assert.equal(rgba[7], 255)
  assert.equal(rgba[3], 0)
})
test('compact mode advertises the right tools and reads one topic at a time', () => {
  const load = () => readFileSync(new URL('../Guide.md', import.meta.url), 'utf8')
  assert.ok(guide('quick', load).length < 1800)
  for (const topic of [
    'scene',
    'geometry',
    'realism',
    'rig',
    'textures',
    'sprites',
    'sound',
    'film',
    'cloth',
    'cli',
    'updates',
  ])
    assert.ok(guide(topic, load).startsWith('## '))
  const schema = {
    name: 'openweld_read',
    description: 'Read.',
    inputSchema: { properties: { ids: {}, offset: {}, full: {} } },
  }
  const small = compactTools([schema])
  assert.deepEqual(Object.keys(small[0].inputSchema.properties), ['ids', 'offset'])
  assert.ok(compactScene(examples.orbit()).nodes.length <= 16)
  assert.equal(validate(examples.prism()).name, 'OpenWeld · Prism')
})

test('Meridian carries the OpenWeld name on the dial, signature and case engraving', () => {
  const watch = examples.meridian()
  for (const id of ['Logo', 'Signature', 'Engraving']) {
    const node = watch.nodes.find((n) => n.id === id)
    assert.equal(node.geo.text.replaceAll(' ', ''), 'OPENWELD')
  }
})

test('Slipstream, editable groove rows, live scene ranges and channel rides', () => {
  const doc = blank()
  const song = arrange(doc, { action: 'compose', style: 'sundive' })
  assert.equal(song.tracks.length, 7)
  assert.equal(song.mixScenes.length, 5)
  assert.equal(song.seconds, 26.6667)
  assert.ok(song.tracks.every((t) => t.cues.length && song.mixScenes.every((s) => s.levels[t.id] != null)))
  const custom = {
    action: 'design',
    bpm: 120,
    beat: { bars: 1, rows: ['9..3............', ...Array(6).fill('................')], swing: 0.4 },
  }
  const drums = arrange(doc, custom).tracks.at(-1)
  assert.equal(drums.cues.length, 2)
  assert.equal(drums.cues[1].time, 0.4)
  assert.ok(drums.cues.every((q) => q.kind === 'kit'))
  assert.throws(() => arrange(doc, { ...custom, beat: { preset: 'missing' } }), /rows/)
  assert.throws(() => arrange(doc, { ...custom, glue: 1.1 }))
  assert.throws(() => arrange(doc, { ...custom, mixScenes: [{ name: 'Hot', levels: { beat1: 4 } }] }))
  assert.throws(() =>
    arrange(doc, {
      action: 'design',
      parts: [
        {
          instrument: 'prism',
          notes: [],
          ride: [
            [1, 0.2],
            [0, 1],
          ],
        },
      ],
    }),
  )
})
test('Linked master compression and live automation print synchronized stems', async () => {
  const { unzipSync } = await import('fflate')
  const { audioFile } = await import('../src/studio/audio.js')
  const doc = blank()
  const mixScenes = [{ name: 'Drop', levels: { bass: 0, lead: -60 } }]
  doc.production = arrange(doc, {
    action: 'design',
    seconds: 2,
    bpm: 120,
    glue: 0.75,
    mixScenes,
    parts: [
      {
        id: 'bass',
        instrument: 'reese',
        notes: [[0, 38, 4, 1]],
        inserts: [{ type: 'compressor' }, { type: 'transient' }],
      },
      {
        id: 'lead',
        instrument: 'prism',
        notes: [[0, 65, 4, 1]],
        inserts: [{ type: 'phaser' }, { type: 'crusher' }, { type: 'pingpong' }],
        ride: [
          [0, 1],
          [0.9, 1],
          [1, 0],
        ],
      },
      { id: 'pad', instrument: 'bloom', notes: [[0, 57, 4]] },
      {
        id: 'keys',
        instrument: 'mallet',
        notes: [
          [0, 69, 2],
          [2, 72, 1],
        ],
      },
    ],
  })
  const plan = compile(doc)
  const res = mix(plan, { stems: true })
  assert.ok(res.report.reductionDB > 0)
  assert.equal(res.report.clipped, 0)
  assert.ok(res.layers[1].audio.slice(96000).every((n) => n === 0))
  assert.ok(res.layers.every((t) => t.audio.some((n) => Math.abs(n) > 0.001)))
  let error = 0
  for (let i = 0; i < res.audio.length; i++)
    error = Math.max(error, Math.abs(res.audio[i] - res.layers.reduce((s, t) => s + t.audio[i], 0)))
  assert.ok(error < 0.000001)
  const zip = unzipSync(audioFile(plan, 'zip'))
  const live = JSON.parse(new TextDecoder().decode(zip['Live.json']))
  assert.equal(live.tracks.length, 4)
  assert.deepEqual(live.scenes, mixScenes)
  assert.ok(live.tracks.every((t) => zip[t.file].length === 44 + live.frames * 8))
})
