// Receiver travelling out of a workshop, with an opening on the right.
// The machinery stays powered while the listener steps past the wall.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { blank, validate } from '../src/engine.js'
import { compile } from '../src/studio/plan.js'
import { arrange } from '../src/studio/craft.js'
import { mix, audioReport, wav } from '../src/studio/audio.js'
const dir = process.argv[2] ?? 'Soundstage'
mkdirSync(dir, { recursive: true })
const doc = blank()
doc.name = 'Threshold'
const soundstage = {
  listener: [
    [0, -7, 1.5, 0, 0],
    [2, -7, 1.5, 0, 0],
    [7.4, 0.7, 1.62, 0, 0],
    [9.4, 3.3, 1.6, -1.7, 24],
    [11, 3.4, 1.6, -3, 43],
    [14, 3.4, 1.6, -3, 7],
    [16, 3.4, 1.6, -3, -38],
    [19, 4, 1.6, -3, -50],
    [21, 4, 1.6, -3, -20],
  ],
  boxes: [
    { min: [-68, -1, -66], max: [68, 0, 60], material: 'concrete' },
    { min: [-16, 0, -2.1], max: [0.6, 5, -1.75], material: 'metal' },
    { min: [-16, 0, 3.3], max: [12, 4, 3.7], material: 'wood' },
    { min: [-16, 4, -2.2], max: [11, 4.45, 3.8], material: 'metal' },
    { min: [-16, 0, -2], max: [-15.6, 4, 3.3], material: 'metal' },
    { min: [6.3, 0, -4.5], max: [9, 2, 0], material: 'glass' },
  ],
}
const effects = []
const add = (id, name, foley, time, duration, gain, settings) =>
  effects.push({ id, name, foley, time, duration, gain, ...settings })
add('compressor', 'Generator · far side', 'impeller', 0, 19.9, -0.4, {
  activity: [0.68, 0.7, 0.8, 0.81, 0.8, 0.77, 0.75, 0.69, 0.65],
  space: 'yard',
  sizeFactor: 1.55,
  path: [[-0.35, 1.16, -6]],
  attack: 0.4,
  fade: 2.7,
})
add('fan', 'Generator · enclosure', 'exhaust', 0, 19.9, 1, {
  activity: [0.71, 0.75, 0.79, 0.81, 0.8, 0.81, 0.79, 0.61, 0.55],
  space: 'yard',
  sizeFactor: 0.72,
  path: [[-0.52, 1.1, -6]],
  attack: 0.45,
  fade: 2,
})
add('drip', 'Rain on the roof', 'rain', 0, 19.3, -9, {
  density: 0.72,
  roughness: 0.79,
  loss: 0.69,
  activity: [0.82, 0.74, 0.66, 0.58, 0.72, 0.58, 0.64, 0.52],
  space: 'studio',
  material: 'steel',
  path: [[-5, 3.98, 0]],
  attack: 0.37,
  fade: 2,
})
add('belt', 'Workshop blower', 'vent', 0, 15.1, -6, {
  space: 'studio',
  path: [[-8.8, 2, 1]],
  attack: 0.18,
  fade: 1.4,
})
add('tap', 'Cabinet door', 'strike', 0.75, 1.17, -6, {
  space: 'hall',
  sizeFactor: 2,
  loss: 0.76,
  material: 'wood',
  path: [[-7.8, 1, -0.7]],
})
add('key', 'Sliding bolt', 'actuator', 1.05, 0.73, -3, {
  material: 'steel',
  sizeFactor: 1.31,
  loss: 0.85,
  space: 'studio',
  path: [[-7.7, 1.15, -0.6]],
})
add('coat', 'Canvas coat', 'rustle', 1.62, 2.7, -2, {
  space: 'studio',
  activity: [0.14, 1, 0.11, 0.4, 0.6, 0.21, 0.57, 0],
  pan: 0.33,
})
add('feet', 'Walk to the apron', 'walk', 2, 8.89, 0, {
  material: 'stone',
  space: 'studio',
  density: 0.54,
  roughness: 0.64,
  loss: 0.72,
  hardness: 0.71,
  sizeFactor: 1.26,
  path: [
    [-7, 0.08, -0.13],
    [-3.88, 0.08, -0.12],
    [-0.6, 0.08, -0.11],
    [2.4, 0.08, -0.83],
    [3.4, 0.08, -3.26],
  ],
})
add('water', 'Puddle', 'splash', 9.37, 1.02, -5, {
  sizeFactor: 0.58,
  density: 0.32,
  path: [[3.47, 0.07, -1.68]],
})
add('coast', 'Ocean swell', 'surf', 5, 15.2, -3, {
  space: 'yard',
  path: [[5.8, 0.12, -8.5]],
  activity: [0.3, 0.65, 0.58, 0.66, 0.86, 0.54, 0.61, 0.74, 0.63],
  attack: 1.3,
  fade: 2.3,
})
add('cross', 'Overhead pass', 'turbine', 10.55, 8.8, 9, {
  path: [
    [-178, 14, -23],
    [-76, 9, -13],
    [16, 6, -7],
    [137, 8, -16],
    [260, 19, -33],
  ],
  space: 'yard',
  activity: [0.51, 0.91, 0.98, 0.97, 0.8],
  attack: 0.71,
  fade: 1.19,
})
add('plume', 'Exhaust wake', 'exhaust', 10.65, 8.8, 8, {
  path: [
    [-178, 14, -23],
    [-76, 9, -13],
    [16, 6, -7],
    [137, 8, -16],
    [260, 19, -33],
  ],
  space: 'yard',
  activity: [0.5, 0.64, 0.91, 1, 0.72],
  roughness: 0.97,
  attack: 0.8,
  fade: 0.98,
})
add('wind', 'Wind at the opening', 'wind', 6.6, 13.5, -7, {
  space: 'yard',
  width: 0.92,
  activity: [0, 0.49, 0.87, 0.51, 0.33, 0.59, 0.74, 0.68, 0],
  attack: 1.3,
  fade: 1.37,
})
doc.production = arrange(doc, {
  action: 'design',
  seconds: 22,
  soundstage,
  seed: 55732,
  glue: 0.25,
  master: 3,
  ceiling: -1.6,
  effects,
})
validate(doc)
const p = compile(doc),
  result = mix(p)
const report = audioReport(p, result)
writeFileSync(join(dir, 'Threshold.openweld.json'), JSON.stringify(doc, null, 2))
writeFileSync(join(dir, 'Threshold.wav'), wav(result.audio))
writeFileSync(join(dir, 'Threshold-report.json'), JSON.stringify(report, null, 2))
console.log(report)
