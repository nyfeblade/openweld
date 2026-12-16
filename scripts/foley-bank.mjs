// Rebuild the small dry sound library for Riftcoast. Run from OpenWeld.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { printBank } from '../src/studio/foleyBank.js'
import { wav } from '../src/studio/audio.js'
import { blank } from '../src/engine.js'
import { production, compile, track, cue } from '../src/studio/plan.js'
const dir = process.argv[2] ?? 'Foley'
mkdirSync(dir, { recursive: true })
// Use the clips embedded in the example by default. For re-extraction,
// place Freesound HQ previews under <directory>/<sound id>.mp3.
const clips = process.argv[3]
const existing = clips
  ? null
  : JSON.parse(readFileSync(new URL('../examples/Riftcoast.openweld.json', import.meta.url), 'utf8'))
      .production.tracks
function take(id, user, sound, at, seconds, hp, blend, grain, scatter, tracking, speed = 1) {
  const pcm = clips
    ? execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        join(clips, sound + '.mp3'),
        '-ss',
        String(at),
        '-t',
        String(seconds),
        '-af',
        'highpass=f=' + hp,
        '-ar',
        '48000',
        '-ac',
        '1',
        '-f',
        's16le',
        '-',
      ]).toString('base64')
    : existing.find((t) => t.id === id)?.cues[0].texture?.pcm
  if (!pcm || Buffer.from(pcm, 'base64').length !== Math.round(seconds * 48000) * 2)
    throw Error('Missing excerpt for ' + id)
  return {
    pcm,
    source: user + ' · CC0 1.0 · https://freesound.org/people/' + user + '/sounds/' + sound + '/',
    blend,
    grain,
    scatter,
    tracking,
    speed,
  }
}
const doc = blank()
doc.name = 'Riftcoast · Game emitters'
let time = 0
const tracks = []
function add(id, foley, duration, material, settings = {}) {
  const q = cue('voice', 'foley', time, duration, { foley, material, velocity: 1, space: 'dry', ...settings })
  tracks.push(track(id, id, [q], { send: 0 }))
  time += duration + 0.25
}
add('turbine', 'turbine', 3, 'steel', { activity: [0.78], gameLoop: true, roughness: 0.95 })
add('air', 'wind', 3, 'cloth', { activity: [0.84], gameLoop: true, roughness: 0.94 })
add('touchdown', 'touchdown', 1.3, 'rubber')
add('actuator', 'actuator', 1.08, 'steel', { loss: 0.79 })
add('pulse', 'plasma', 0.33, 'steel')
add('metal', 'strike', 0.68, 'steel', { loss: 0.68, sizeFactor: 1.39, hardness: 0.94 })
add('water', 'splash', 1.15, 'water', { sizeFactor: 0.67, roughness: 0.88 })
add('earth', 'strike', 0.46, 'stone', { hardness: 0.29, loss: 0.86, sizeFactor: 1.75, roughness: 0.95 })
add('intake', 'impeller', 3.12, 'steel', { activity: [0.76], gameLoop: true, roughness: 0.72, density: 0.64 })
add('exhaust', 'exhaust', 3.58, 'steel', { activity: [0.81], gameLoop: true, roughness: 0.97, density: 0.86 })
add('rolling', 'rolling', 2.21, 'rubber', { activity: [0.76], gameLoop: true, roughness: 0.88, loss: 0.64 })
add('fittings', 'chatter', 2.47, 'plastic', { activity: [0.78], gameLoop: true, roughness: 0.8, loss: 0.71 })
add('vent', 'vent', 5.83, 'plastic', {
  activity: [0.72],
  gameLoop: true,
  texture: take('vent', 'klangfabrik', 156645, 2, 4, 30, 0.9, 1.12, 0.45, 0.1, 1.12),
})
add('surf', 'surf', 6.8, 'water', {
  texture: take('surf', 'keithpeter', 124405, 14, 5, 58, 0.91, 1.35, 0.43, 0),
  activity: [0.71, 0.92, 0.83, 0.72, 0.66, 0.71],
  gameLoop: true,
})
add('rain', 'rain', 5.45, 'glass', {
  texture: take('rain', 'eRobb4', 344463, 4, 4, 84, 0.79, 0.46, 0.94, 0),
  activity: [0.78],
  density: 0.69,
  hardness: 0.49,
  loss: 0.88,
  gameLoop: true,
})
add('joint', 'strike', 0.29, 'rubber', { hardness: 0.48, loss: 0.93, sizeFactor: 1.16 })
add('idle', 'turbine', 4.88, 'steel', {
  activity: [0.5],
  gameLoop: true,
  texture: take('idle', 'clif_creates', 251967, 2, 4, 41, 0.94, 0.79, 0.86, 0.22),
})
add('roar', 'exhaust', 5.14, 'steel', {
  activity: [0.89],
  gameLoop: true,
  texture: take('roar', 'clif_creates', 251959, 9.47, 1.48, 30, 0.88, 0.28, 0.98, 0.08, 0.92),
})
doc.production = production(doc, { seed: 19704, seconds: time, tracks })
const files = printBank(compile(doc), wav)
const manifest = JSON.parse(new TextDecoder().decode(files['Bank.json']))
for (const event of manifest.events) {
  const file = event.key.split('/')[0] + '.wav'
  writeFileSync(join(dir, file), files[event.file])
  event.file = file
}
writeFileSync(join(dir, 'Bank.json'), JSON.stringify(manifest, null, 2))
writeFileSync(join(dir, 'Game.openweld.json'), JSON.stringify(doc, null, 2))
console.table(manifest.events)
