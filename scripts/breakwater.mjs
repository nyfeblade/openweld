// Rebuild the procedural listening example and report. No sample library.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { blank, validate } from '../src/engine.js'
import { compile } from '../src/studio/plan.js'
import { arrange } from '../src/studio/craft.js'
import { mix, audioReport, wav } from '../src/studio/audio.js'
const dir = process.argv[2] ?? 'Breakwater'
mkdirSync(dir, { recursive: true })
const doc = blank()
doc.name = 'Breakwater'
const effects = []
const layer = (id, name, foley, time, duration, gain, settings = {}) =>
  effects.push({
    id,
    name,
    foley,
    time,
    duration,
    gain,
    ...settings,
  })
// A mechanic crosses the hangar. The equipment rolls away, the shutter
// opens to the gale, and a turbine crosses the bay behind it.
layer('rain', 'Rain on corrugated steel', 'rain', 0, 26.1, -8, {
  space: 'hall',
  material: 'steel',
  density: 0.66,
  hardness: 0.5,
  loss: 0.75,
  sizeFactor: 1.8,
  width: 0.87,
  activity: [0.6, 0.58, 0.62, 0.45, 0.51, 0.66, 0.63, 0.68, 0.56, 0.48, 0.44, 0.61, 0.71, 0.62, 0.41, 0.42],
  attack: 0.38,
  fade: 1.76,
  automation: [
    [0, -1],
    [7.4, -2],
    [9.4, -9],
    [20, -12],
    [22, -2],
    [26, -0.5],
  ],
})
layer('boots', 'Boots on concrete', 'walk', 0.42, 3.03, -1, {
  space: 'hall',
  material: 'stone',
  loss: 0.71,
  hardness: 0.6,
  density: 0.58,
  roughness: 0.86,
  sizeFactor: 1.15,
  path: [
    [-3.8, -1, 2],
    [-0.43, -1, 0.8],
  ],
  activity: [0.71, 0.92, 0.81, 0.96, 1, 0.83],
})
layer('sleeve', 'Jacket sleeve', 'rustle', 2.84, 1.02, 0, {
  space: 'studio',
  pan: -0.23,
  activity: [0, 0.71, 0.19, 0.23, 0.97, 0.34, 0],
  density: 0.63,
})
layer('catch', 'Brass catch', 'drop', 3.51, 1.34, -8, {
  space: 'hall',
  material: 'brass',
  sizeFactor: 0.73,
  hardness: 0.93,
  loss: 0.62,
  pan: 0.19,
})
layer('cart', 'Trolley wheels', 'scrape', 4.67, 1.68, -5, {
  space: 'hangar',
  material: 'wood',
  sizeFactor: 1.42,
  loss: 0.58,
  roughness: 0.63,
  activity: [0.02, 0.7, 0.4, 0.78, 0.28, 0.5, 0.05],
  path: [
    [-0.21, -0.5, 1],
    [2, -0.5, 1],
  ],
})
layer('lock', 'Shutter latch', 'actuator', 6.21, 1.39, -3, {
  space: 'hangar',
  material: 'steel',
  loss: 0.79,
  path: [[1, 0.4, 1.3]],
})
layer('slide', 'Rolling shutter', 'scrape', 7.4, 2.2, -6, {
  space: 'hangar',
  material: 'steel',
  sizeFactor: 2.6,
  loss: 0.91,
  roughness: 0.91,
  hardness: 0.46,
  activity: [0, 0.42, 0.62, 0.68, 0.8, 0.95, 0.72, 0.91, 0.65, 0],
  path: [
    [1, -0.9, 3],
    [0.4, 3.2, 3],
  ],
})
layer('stop', 'Upper stop', 'strike', 9.44, 1.24, -4, {
  space: 'hangar',
  sizeFactor: 2.06,
  hardness: 0.62,
  loss: 0.64,
  material: 'steel',
  path: [[0.4, 3.1, 3]],
})
layer('gust', 'Salt air', 'wind', 7.94, 14.32, -5, {
  space: 'yard',
  width: 0.93,
  roughness: 0.84,
  activity: [0, 0.42, 0.88, 0.62, 0.71, 0.54, 0.4, 0.25, 0.71, 0.37, 0.65, 0.71, 0.53, 0.72, 0],
})
layer('surf', 'Foam over shingle', 'surf', 8.54, 13.7, -7, {
  space: 'yard',
  width: 0.87,
  density: 0.78,
  roughness: 0.92,
  activity: [0, 0.36, 0.74, 0.7, 0.44, 0.29, 0.72, 0.52, 0.32, 0.92, 0.87, 0.45, 0.4, 0],
})
layer('jet', 'Vesper crossing', 'turbine', 10.06, 8.6, 10, {
  space: 'yard',
  roughness: 0.92,
  comp: 0.41,
  reflections: 0.52,
  activity: [0.4, 0.62, 0.76, 0.91, 1, 0.93, 0.95, 0.91, 0.7],
  path: [
    [-168, 8, 22],
    [-75, 7, 12],
    [-13, 3, 4],
    [53, 7, 8],
    [150, 11, 19],
  ],
  attack: 0.7,
  fade: 0.74,
})
layer('echo', 'Reflection from cliff', 'turbine', 10.4, 9.2, 5, {
  space: 'yard',
  roughness: 0.64,
  loss: 0.61,
  low: 4,
  high: -8,
  occlusion: 0.28,
  activity: [0.4, 0.72, 0.86, 0.96, 0.94, 0.94, 0.92, 0.81, 0.63],
  path: [
    [-168, 9, -29],
    [-75, 9, -21],
    [-13, 8, -17],
    [53, 9, -24],
    [150, 13, -33],
  ],
  attack: 0.73,
  fade: 1.24,
})
layer('water', 'Puddle at threshold', 'splash', 19.5, 1.1, -5, {
  space: 'yard',
  pan: 0.32,
  sizeFactor: 0.62,
  roughness: 0.76,
  density: 0.42,
})
layer('close', 'Closing shutter', 'scrape', 20.4, 1.68, -5, {
  space: 'hangar',
  material: 'steel',
  sizeFactor: 2.6,
  loss: 0.91,
  roughness: 0.91,
  hardness: 0.46,
  activity: [0, 0.55, 0.62, 0.78, 0.8, 0.95, 0.65, 0.74, 0.76, 0],
  path: [
    [0.4, 3.2, 3],
    [1, -0.9, 3],
  ],
})
layer('slam', 'Rubber stop', 'strike', 21.99, 0.82, -3, {
  space: 'hangar',
  material: 'rubber',
  hardness: 0.46,
  loss: 0.43,
  sizeFactor: 1.4,
  path: [[0.45, -0.91, 1.7]],
})
layer('rim', 'End rattle', 'drop', 22.02, 1.21, -6, {
  space: 'hall',
  material: 'steel',
  hardness: 0.55,
  loss: 0.67,
  sizeFactor: 1.61,
  path: [[0.42, -0.82, 1.51]],
})
layer('exit', 'Footsteps away', 'walk', 22.84, 3.2, -1, {
  space: 'hall',
  material: 'stone',
  density: 0.51,
  sizeFactor: 1.1,
  loss: 0.72,
  roughness: 0.85,
  activity: [0.8, 0.95, 0.92, 0.75],
  path: [
    [-0.43, -1, 0.8],
    [-4.8, -1, 2],
  ],
})
doc.production = arrange(doc, {
  action: 'design',
  seconds: 28,
  seed: 6565,
  glue: 0.34,
  master: 2,
  ceiling: -1.8,
  effects,
})
validate(doc)
const plan = compile(doc)
const result = mix(plan)
const report = audioReport(plan, result)
for (const [name, data] of Object.entries({
  'Breakwater.openweld.json': JSON.stringify(doc, null, 2),
  'Breakwater.wav': wav(result.audio),
  'Mix.json': JSON.stringify(report, null, 2),
}))
  writeFileSync(join(dir, name), data)
console.log(report)
