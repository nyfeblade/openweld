// A pair of low passes beside a rain-swept shoreline. Read only the
// embedded excerpts. The resulting project is self-contained.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile } from '../src/studio/plan.js'
import { mix, wav, audioReport } from '../src/studio/audio.js'
const dest = process.argv[2] ?? 'Sound'
mkdirSync(dest, { recursive: true })
const tracks = JSON.parse(
  readFileSync(new URL('../examples/Riftcoast.openweld.json', import.meta.url), 'utf8'),
).production.tracks
const texture = (id) => tracks.find((t) => t.id === id).cues[0].texture
const doc = blank()
doc.name = 'Breakers'
const stage = {
  listener: [
    [0, 0, 1.6, 0, 0],
    [3, 0, 1.6, 0, -20],
    [7, 0, 1.6, 0, 6],
    [11, 0, 1.6, 0, 28],
    [13, 0, 1.6, 0, 24],
    [15, 0, 1.6, 0, -15],
    [19, 0, 1.6, 0, 0],
  ],
  boxes: [
    { min: [-300, -3, -300], max: [300, 0, -2], material: 'water' },
    { min: [-300, -4, -2], max: [300, 0, 90], material: 'concrete' },
    { min: [-35, 0, 6], max: [8, 9, 12], material: 'metal' },
  ],
}
const effects = [
  {
    id: 'spray',
    name: 'Salt spray',
    foley: 'surf',
    time: 0,
    duration: 19.7,
    gain: -3,
    space: 'dry',
    texture: texture('surf'),
    width: 0.91,
    attack: 0.4,
    fade: 2.5,
    activity: [0.84, 0.92, 0.88, 0.55, 0.61, 0.87, 0.77, 0.59, 0.61, 0.89, 0.83, 0.73, 0.4],
  },
  {
    id: 'glass',
    name: 'Lookout · rain',
    foley: 'rain',
    material: 'glass',
    time: 0,
    duration: 18.2,
    gain: -7,
    space: 'dry',
    texture: texture('rain'),
    width: 0.97,
    attack: 0.7,
    fade: 1.5,
    activity: [0.44, 0.81, 0.94, 0.6, 0.4, 0.55, 0.75, 0.4, 0.2],
  },
  {
    id: 'draft',
    name: 'Breakwater · crosswind',
    foley: 'wind',
    time: 0,
    duration: 19.65,
    space: 'dry',
    gain: -10,
    width: 0.96,
    roughness: 0.91,
    attack: 1.2,
    fade: 2.59,
    activity: [0.1, 0.51, 0.37, 0.31, 0.37, 0.83, 0.38, 0.17, 0.51, 0.59, 0.3, 0.46, 0],
  },
]
function pass(id, time, duration, path, shift, gain) {
  const air = {
    time,
    duration,
    path,
    space: 'yard',
    attack: 0.85,
    fade: 1.24,
    pitch: shift,
    reflections: 0.64,
    activity: [0.63, 0.84, 0.95, 0.99, 0.87, 0.63],
  }
  effects.push(
    { ...air, id: id + 'a', name: id + ' · intake', foley: 'impeller', gain: gain - 1, directivity: 0.8 },
    {
      ...air,
      id: id + 'b',
      name: id + ' · turbine',
      foley: 'turbine',
      gain,
      texture: texture('idle'),
      directivity: 0.37,
    },
    {
      ...air,
      id: id + 'c',
      name: id + ' · exhaust',
      foley: 'exhaust',
      gain: gain + 2,
      texture: texture('roar'),
      directivity: -0.68,
      time: time + 0.063,
    },
    {
      ...air,
      id: id + 'd',
      name: id + ' · trailing wash',
      foley: 'wind',
      gain: gain - 6,
      roughness: 0.98,
      width: 0,
      directivity: -0.85,
      time: time + 0.51,
      pitch: shift - 4,
    },
  )
}
pass(
  'West',
  1.1,
  9.75,
  [
    [309, 39, -61],
    [147, 24, -37],
    [-5, 12, -21],
    [-164, 21, -19],
    [-338, 40, -48],
  ],
  -2,
  14,
)
pass(
  'East',
  9.8,
  7.34,
  [
    [-329, 27, -25],
    [-167, 14, -17],
    [7, 8, -10],
    [171, 14, -19],
    [346, 57, -36],
  ],
  1,
  12,
)
doc.production = arrange(doc, {
  action: 'design',
  seed: 771811,
  seconds: 20.4,
  soundstage: stage,
  effects,
  master: 3,
  glue: 0.33,
  ceiling: -1.8,
})
validate(doc)
const p = compile(doc),
  result = mix(p),
  report = audioReport(p, result)
writeFileSync(join(dest, 'Breakers.openweld.json'), JSON.stringify(doc))
writeFileSync(join(dest, 'Breakers.wav'), wav(result.audio))
writeFileSync(join(dest, 'Breakers-report.json'), JSON.stringify(report, null, 2))
console.log(report)
