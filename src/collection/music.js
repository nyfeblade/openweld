import { track, cue, round } from '../studio/plan.js'
import { designs } from '../studio/patch.js'
import { random } from './stage.js'

const hp = (hz) => ({ type: 'highpass', hz }),
  chorus = (mix = 0.27) => ({ type: 'chorus', mix }),
  eq = (hz, db) => ({ type: 'bell', hz, db }),
  drive = (db) => ({ type: 'drive', db })
// Scores are plain, individual note cues so a phrase can be reharmonized after generation.
export function ensemble(p, room, master) {
  p.room = room
  p.master = master
  const rand = random(167),
    unit = 60 / p.bpm
  const lane = (id, name, kind, gain, send, props = {}) => {
    const t = track(id, name, [], {
      gain,
      send,
      automation: [
        [0, 0],
        [p.seconds - 0.84, 0],
        [p.seconds, -48],
      ],
      ...props,
    })
    p.tracks.push(t)
    return (beat, k, len, velocity = 0.7, pan = 0) => {
      const dur = round(len * unit),
        time = round(beat * unit)
      t.cues.push(
        cue('note' + t.cues.length, kind, time, dur, {
          beats: Math.max(0.125, len),
          notes: [k],
          velocity: round(velocity * (0.958 + 0.084 * rand())),
          pan,
        }),
      )
    }
  }
  const sound = (id, name, gain, send) => {
    const t = track(id, name, [], { gain, send })
    p.tracks.push(t)
    return (time, source, velocity = 1, pan = 0, pitch = 0, duration) => {
      const preset = designs[source]
      const props = { velocity, pan, pitch }
      if (preset) props.layers = structuredClone(preset.layers)
      t.cues.push(
        cue(
          'fx' + t.cues.length,
          preset ? 'patch' : source,
          round(time),
          duration ?? preset?.duration ?? 0.7,
          props,
        ),
      )
    }
  }
  return { lane, sound }
}
export function brass(p) {
  const { lane, sound } = ensemble(p, 0.43, 1)
  const keys = lane('stabs', 'Cut brass', 'analog', -3, 0.27, {
    inserts: [hp(146), chorus(0.17)],
    echo: 0.18,
    delayBeats: 0.75,
    duck: 0.31,
  })
  const bass = lane('bass', 'Midnight sub', 'sub', -3, 0.04, { duck: 0.58, inserts: [drive(7)] })
  const top = lane('top', 'Focal point', 'tines', -2, 0.33, {
    echo: 0.32,
    delayBeats: 0.75,
    inserts: [eq(2400, 3)],
  })
  const kick = lane('kick', 'Floor', 'kit', -3, 0.01)
  const snare = lane('rim', 'Rimshots', 'kit', -4, 0.16, { inserts: [hp(115), drive(6)] })
  const hats = lane('hats', 'Foil', 'kit', -4, 0.18, { pan: 0.18 })
  const chords = [
    [50, 57, 60, 64],
    [46, 53, 57, 62],
    [48, 55, 58, 62],
    [45, 52, 57, 60],
    [46, 53, 57, 62],
    [50, 57, 60, 65],
  ]
  chords.forEach((ch, b) => {
    const a = b * 4
    for (const [i, n] of ch.entries()) {
      keys(a + i * 0.018, n, b === 5 ? 2.35 : 0.82, 0.58, (i - 1.5) * 0.24)
      if (b < 3 || b === 4) keys(a + 2.53 + i * 0.01, n, 0.42, 0.45)
    }
    if (b === 3) return
    bass(a, ch[0] - 12, b === 5 ? 2.46 : 1.29, 0.85)
    kick(a, 36, 0.77, 0.96)
    if (b === 5) return
    bass(a + 1.53, ch[0] - 12, 0.41, 0.7)
    bass(a + 2.55, ch[0], 0.51, 0.58)
    kick(a + 2, 36, 0.74, 0.87)
    if (b === 1 || b === 4) kick(a + 3.52, 36, 0.48, 0.62)
    snare(a + 1.018, 37, 0.41, 0.69)
    snare(a + 3.01, 38, 0.71, 0.77)
    for (let i = 0; i < 8; i++)
      hats(a + i * 0.5 + (i % 2) * 0.031, i === 5 ? 46 : 42, 0.38, i % 2 ? 0.63 : 0.33)
  })
  for (const row of [
    [0.51, 74, 1.6],
    [2, 72, 0.52],
    [2.59, 69, 0.83],
    [3.53, 65, 1.3],
    [5.5, 69, 0.79],
    [6, 74, 1.63],
    [8.49, 76, 1.42],
    [10, 74, 0.52],
    [10.52, 72, 0.68],
    [15, 65, 0.52],
    [15.51, 69, 0.48],
    [16, 74, 1.8],
    [18, 77, 1],
    [19.51, 76, 0.45],
    [20, 74, 2.7],
  ])
    top(...row)
  const clicks = sound('iris', 'Iris & ratchet', -5, 0.22)
  for (let i = 0; i < 13; i++)
    clicks(4.04 + 0.082 * i, 'tick', 0.48 + 0.13 * (i % 3), -0.27, 3 + i * 0.15, 0.115)
  clicks(5.99, 'shutter', 1.24)
  clicks(6.279, 'latch', 0.68, 0.15, -7)
  clicks(7.5, 'pulse', 0.88)
  for (const t of [2.34, 6.84, 9.34]) clicks(t, 'swish', 0.56, 0, -8, 1.06)
}
export function abyss(p) {
  const { lane, sound } = ensemble(p, 0.84, 4.65)
  const bed = lane('halo', 'Undertow', 'bow', -7, 0.58, {
    inserts: [hp(108), chorus(0.33), { type: 'width', width: 1.45 }],
  })
  const sub = lane('sub', 'Hydrophone', 'sub', -8, 0.15, {
    inserts: [{ type: 'tremolo', beats: 3, spread: 0, depth: 0.55 }],
  })
  const arps = lane('ripples', 'Refraction', 'harp', -5, 0.56, {
    echo: 0.47,
    delayBeats: 0.75,
    inserts: [chorus(0.4)],
  })
  const high = lane('bloom', 'Blue lantern', 'halo', -5, 0.51, {
    echo: 0.39,
    delayBeats: 1.5,
    inserts: [hp(365)],
  })
  const chords = [
    [37, 56, 59, 63, 64],
    [33, 52, 56, 59, 64],
    [40, 52, 56, 59, 66],
    [35, 54, 57, 61, 64],
  ]
  chords.forEach(([root, ...notes], j) => {
    const b = 6 * j
    sub(b, root, 5.86, 0.84)
    notes.forEach((k, i) => bed(b + 0.07 * i, k, 5.71, 0.56, (i - 1.5) * 0.26))
    const pattern = [0, 2, 3, 1, 2, 3, 1, 2, 3]
    for (let i = 0; i < pattern.length; i++)
      arps(
        b + i * 0.5 + 0.03 * (i % 2),
        notes[pattern[i]] + 12,
        1.28,
        0.36 + (i % 3 === 0 ? 0.19 : 0),
        Math.sin(i * 2) * 0.43,
      )
  })
  for (const row of [
    [1, 76, 1.7],
    [2.98, 75, 1.54],
    [4.55, 71, 1.15],
    [6.5, 68, 2.4],
    [9.01, 71, 1.3],
    [10.63, 73, 0.95],
    [12.05, 78, 2.6],
    [15, 76, 1.12],
    [16.5, 71, 1.08],
    [18, 73, 1.2],
    [19.5, 71, 1],
    [21, 68, 2.66],
  ])
    high(...row, 0.55)
  const water = sound('depth', 'Pressure waves', -8, 0.66)
  for (let i = 0; i < 8; i++) {
    water(0.25 + 2 * i, 'pulse', 0.48, 0, -3, 0.96)
    if (i % 2 === 0) water(i * 2, 'lagoon', 0.7, i % 4 ? 0.37 : -0.42, -4, 3.88)
  }
}
export function dusk(p) {
  const { lane, sound } = ensemble(p, 0.68, 4.6)
  const notes = lane('piano', 'Felt & wood', 'felt', -4, 0.49, {
    pan: 0.13,
    inserts: [hp(76), eq(2250, 2), chorus(0.12)],
  })
  const cello = lane('slow', 'Horizon', 'bow', -9, 0.55, { inserts: [{ type: 'lowpass', hz: 1780 }] })
  const shak = lane('reeds', 'River flute', 'reed', -7, 0.62, {
    pan: 0.13,
    echo: 0.16,
    delayBeats: 1.5,
    inserts: [hp(200), eq(1600, -2)],
  })
  const pluck = lane('pluck', 'Water drops', 'harp', -9, 0.45, { pan: -0.28, echo: 0.23 })
  const chords = [
    [38, 45, 57, 62, 64],
    [34, 41, 53, 57, 62],
    [41, 48, 57, 60, 65],
    [36, 43, 55, 62, 64],
    [38, 45, 57, 62, 65],
  ]
  chords.forEach(([low, ...ch], j) => {
    const b = j * 4
    cello(b, low, 3.97, 0.75)
    cello(b + 0.11, ch[0], 3.83, 0.5, 0.25)
    notes(b, low + 12, 3.68, 0.71)
    for (let i = 0; i < 4; i++)
      notes(b + 0.26 + i * 0.496, ch[[1, 2, 3, 2][i]], 2.2, 0.59 + i * 0.028, i * 0.13 - 0.3)
    if (j < 4) pluck(b + 2.55, ch[3] + 12, 1.63, 0.55)
    if (j === 1 || j === 3) pluck(b + 3.29, ch[2] + 12, 1.1, 0.52)
  })
  for (const row of [
    [0.97, 69, 0.83],
    [1.89, 72, 0.29],
    [2.2, 74, 1.69],
    [4.21, 77, 1.42],
    [5.73, 74, 1.3],
    [7.42, 72, 0.49],
    [8.04, 69, 1.9],
    [10.25, 65, 0.88],
    [11.21, 69, 0.61],
    [12.1, 67, 1.62],
    [14, 64, 0.8],
    [14.89, 65, 0.4],
    [15.4, 64, 0.43],
    [16, 62, 3.02],
  ])
    shak(...row, 0.74)
  const lake = sound('lake', 'Paddle & shore', -4, 0.19)
  for (let i = 0; i < 4; i++) lake(i * 3.66, 'shore', 0.94, i % 2 ? 0.4 : -0.4, i % 2 ? -2 : 1, 5)
  for (let i = 0; i < 6; i++) lake(1.16 + 2.54 * i, 'drip', 0.29, -0.17, -6)
}
