// A complete two-minute song built through the same parts API available to agents.
// Every position is a quarter-note count at 160 BPM.
import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { blank, validate } from '../src/engine.js'
import { arrange } from '../src/studio/craft.js'
import { compile, round } from '../src/studio/plan.js'
import { mix, wav, audioReport } from '../src/studio/audio.js'
import { midi } from '../src/studio/midi.js'
const dest = process.argv[2] ?? 'Sound'
mkdirSync(dest, { recursive: true })
const parts = [],
  repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i))
const part = (id, name, instrument, gain, send, depth = 0, other = {}) => {
  const patterns = []
  parts.push({
    id,
    name,
    instrument,
    gain,
    send,
    comp: 0.14,
    patterns,
    ...(depth ? { keyInput: { track: 'pulse', depth, attack: 1.4, release: 126 } } : {}),
    ...other,
  })
  return (start, steps, beats, velocity = 1, locks = {}, cycles = 1, pan = 0) =>
    patterns.push({ start, steps, beats, velocity, locks, cycles, pan })
}
const pulse = part('pulse', 'Undercurrent', 'breakkit', -0.9, 0)
const drums = part('breaks', 'Cut glass', 'breakkit', 0.25, 0.087, 0, {
  inserts: [
    { type: 'lowpass', hz: 9200 },
    { type: 'bell', hz: 192, q: 1.1, db: 2.8 },
    ...[63, 126, 222, 286].map((startBeat, i) => ({
      type: 'glitch',
      startBeat,
      durationBeats: 1,
      beats: 0.125,
      repeats: 4,
      reverse: i % 2 ? 2 : 0,
      step: i % 2 ? 0.77 : -0.9,
      decay: 0.11,
    })),
  ],
})
const metal = part('ride', 'Tape hiss', 'breakkit', -1, 0.12, 0, { pan: 0.19 })
const sub = part('depth', 'Continental shelf', 'reese', 1, 0, 0.69, {
  inserts: [{ type: 'lowpass', hz: 430 }],
})
const chords = part('keys', 'Window light', 'tines', -5, 0.34, 0.29, {
  pan: -0.21,
  echo: 0.17,
  delayBeats: 0.75,
})
const silk = part('wash', 'In suspension', 'bloom', -8.4, 0.54, 0.47, { low: -3 })
const riff = part('steps', 'Ripples', 'acid', -4, 0.08, 0.48, {
  echo: 0.22,
  delayBeats: 0.75,
  pan: -0.12,
  inserts: [{ type: 'highpass', hz: 150 }],
})
const echo = part('bell', 'Answer', 'mallet', -5, 0.42, 0.36, { pan: 0.28, echo: 0.31, delayBeats: 1.5 })
const lead = part('theme', 'Undertow', 'supersaw', 0.35, 0.28, 0.38, {
  echo: 0.23,
  delayBeats: 0.75,
  inserts: [{ type: 'highpass', hz: 185 }],
})
const air = part('sky', 'Sea mist', 'breakkit', -4, 0.48)
// Close inversions keep common notes still behind the moving bass.
const harmony = [
  [33, 55, 60, 64, 71],
  [29, 57, 60, 64, 67],
  [36, 55, 59, 64, 67],
  [31, 57, 59, 62, 67],
  [33, 55, 60, 64, 71],
  [29, 57, 60, 64, 67],
  [38, 57, 60, 65, 69],
  [40, 56, 59, 62, 64],
]
const phrases = [
  [
    [0, 76, 1.4],
    [1.5, 72, 0.48],
    [2, 71, 0.7],
    [2.75, 69, 2.1],
    [5.5, 72, 0.35],
    [6, 76, 0.44],
    [6.75, 79, 0.95],
  ],
  [
    [0, 81, 1.9],
    [2, 79, 0.35],
    [2.5, 76, 1.75],
    [4.75, 72, 1.8],
    [7, 69, 0.5],
  ],
  [
    [0, 67, 0.9],
    [1, 71, 0.46],
    [1.5, 72, 1.8],
    [3.5, 76, 1.35],
    [5, 79, 0.45],
    [5.5, 76, 1.9],
  ],
  [
    [0, 74, 2.38],
    [2.5, 71, 1.7],
    [4.5, 69, 0.65],
    [5.25, 67, 1.23],
    [7, 71, 0.7],
  ],
]
for (let b = 0; b < 80; b++) {
  const at = b * 4,
    chord = (b >> 1) % 8,
    [root, ...tones] = harmony[chord],
    ending = b >= 76
  const bright = (b >= 16 && b < 32) || (b >= 56 && b < 72),
    hush = b < 8 || (b >= 32 && b < 40) || b >= 72
  const build = (b >= 12 && b < 16) || (b >= 48 && b < 56)
  const gate = [15, 31, 55, 71].includes(b)
  const rise = bright ? 0.91 : build ? 0.45 + 0.1 * (b % 4) : hush ? 0.16 : 0.42
  if (!hush || b === 4 || b === 36 || b === 72) {
    const hits = hush
      ? [0]
      : build
        ? [0, 4, 8, 12]
        : [
            [0, 10],
            [0, 7, 10],
            [0, 6, 10],
            [0, 3, 9, 14],
          ][b % 4]
    pulse(
      at,
      repeat(16, (k) => (hits.includes(k) && !(gate && k >= 8) ? 36 : 0)),
      0.25,
      hush ? 0.75 : 1.05,
      { velocity: [1, 0.65, 0.89, 0.54] },
    )
  }
  if (!hush) {
    const half = b >= 40 && b < 48
    const sn = half ? [8] : [4, 12]
    drums(
      at,
      repeat(16, (k) =>
        gate && k >= 8 ? 0 : sn.includes(k) ? 38 : [3, 7, 13, 15].includes(k) ? (k === 7 ? 40 : 37) : 0,
      ),
      0.25,
      1.01,
      {
        timing: [0.01, 0.04, 0, 0.066],
        velocity: repeat(16, (k) => (sn.includes(k) ? 1 : k === 7 ? 0.36 : 0.24)),
      },
    )
    if (bright && b % 2) drums(at + 1, [39, 0, 0, 39], 0.6667, 0.45, { timing: [0.02, 0] })
    metal(
      at,
      repeat(16, (k) => (gate && k > 9 ? 0 : k % 4 === 2 ? 46 : k % 2 ? (bright ? 70 : 0) : 42)),
      0.25,
      0.78,
      { velocity: [0.55, 0.29, 1, 0.41], timing: [0, 0.079] },
    )
    if (bright && b % 4 === 2) metal(at, [51, 51, 51, 51], 1, 0.51)
    if (gate || b % 8 === 7) {
      drums(at + 2, [38, 40, 38, 37, 38, 40, 38, 38], 0.125, 0.96, {
        velocity: [0.45, 0.3, 0.55, 0.36, 0.7, 0.63, 0.86, 1],
        gate: 0.92,
      })
      air(at + 1.5, [52], 2, 0.93, { gate: 1 })
    }
  }
  if ([8, 16, 32, 40, 56, 64, 72].includes(b)) air(at, [49], 3, 0.84)
  if (b >= 4 && !ending) {
    const r = root === 29 ? 41 : root
    if (bright || build)
      sub(at, [r, r, r, r + 12], 1, 0.97, {
        velocity: [1, 0.74, 0.87, gate ? 0 : 0.53],
        gate: [1, 0.67, 1, 0.58],
      })
    else sub(at, [r], 3.85, hush ? 0.59 : 0.89)
  }
  if (b % 2 === 0 && b < 78) {
    for (const [i, n] of tones.entries()) {
      const pitch = ending ? [57, 60, 64, 71][i] : n
      silk(at, [pitch], ending ? 6.6 : 7.93, hush ? 0.55 : 0.38)
      chords(at + 0.031 * i, [pitch], 3.8, 0.56)
      if (!ending) chords(at + 4.5 + 0.02 * i, [pitch], 1.47, 0.32)
    }
    const phrase = phrases[chord % 4]
    for (let [j, [offset, key, len]] of phrase.entries()) {
      if (chord === 7 && key === 67) key = 68
      if (ending) continue
      if (bright || (b >= 40 && b < 48)) {
        if (chord === 6 && key === 71) key = 69
        if (b >= 64 && j === 0) key += 12
        lead(at + offset, [key], len, bright ? 0.96 : 0.6, { cutoff: bright ? 0.74 : 0.26 })
      }
      if (hush || j % 3 === 1 || b >= 64)
        echo(at + offset, [key + (b >= 32 && b < 40 ? -12 : 0)], len + 0.45, hush ? 0.69 : 0.46)
    }
  }
  if (!hush && (b < 32 || b >= 44)) {
    const [a, c, d, e] = tones
    const notes =
      b % 2
        ? [0, e, d, 0, c, 0, a, c, 0, d, 0, c, e, 0, d, 0]
        : [0, 0, c, d, 0, e, a, 0, c, 0, d, e, 0, a, 0, d]
    if (gate) notes.fill(0, 9)
    riff(at, notes, 0.25, 0.78, {
      velocity: [0.83, 0.51, 0.9, 0.65],
      slide: [0, 0.23, 0, 0.36],
      timing: [0, 0.053],
      gate: [0.6, 0.82],
      cutoff: notes.map((_, i) => round(0.08 + 0.45 * rise + 0.074 * Math.sin((i + 16 * b) * 0.123))),
      resonance: 0.69,
    })
  }
}
echo(304, [76, 72, 69], 1.5, 0.65)
for (const t of parts)
  t.automation = [
    [0, 0],
    [115, 0],
    [119.96, -80],
  ]
const doc = blank()
doc.name = 'Undertow'
doc.production = arrange(doc, {
  action: 'compose',
  bpm: 160,
  parts,
  seed: 729,
  seconds: 120,
  truePeak: true,
  saturation: 0.42,
  glue: 0.31,
  room: 0.68,
  master: 2,
  ceiling: -2.1,
})
validate(doc)
const plan = compile(doc)
const save = (ext, data) => writeFileSync(join(dest, 'Undertow' + ext), data)
save('.openweld.json', JSON.stringify(doc))
save('.mid', midi(plan))
const result = mix(plan),
  report = audioReport(plan, result)
console.log(report.issues, report.peakDB, report.rmsDB, report.correlation)
save('.wav', wav(result.audio))
save('-report.json', JSON.stringify(report, null, 2))
