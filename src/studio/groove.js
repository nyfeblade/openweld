// One character per sixteenth. The sequencer prints standard editable note
// events, so a performance stays editable in the piano roll and portable to MIDI.
import { track, cue, assert, round } from './plan.js'
export const lanes = [
  ['Kick', 36],
  ['Snare', 38],
  ['Rim', 37],
  ['Closed hat', 42],
  ['Open hat', 46],
  ['Tom', 45],
  ['Crash', 49],
]
export const grooves = {
  surge: [
    '9...8...9...8...',
    '....8.......9...',
    '.......3......5.',
    '..636.636.535.63',
    '..6...6...6...6.',
    '................',
    '9...............',
  ],
  breaks: [
    '9.....8...9..6..',
    '....9....3..8...',
    '...5...4.......4',
    '7.437.637.427.43',
    '......5.......6.',
    '...............5',
    '................',
  ],
  garage: [
    '9........69...7.',
    '....8.......8...',
    '..4....5..4.....',
    '5..25..45..35..3',
    '..8...7...8...7.',
    '..............3.',
    '8...............',
  ],
  half: [
    '9..6..7.......6.',
    '........9.......',
    '....4.........4.',
    '6.446.336.336366',
    '......5.......5.',
    '...........3.46.',
    '7...............',
  ],
}
export function beatTrack(opt, id, bpm) {
  const { rows = grooves[opt.preset ?? 'surge'], bars = 4, swing = 0.1, fill = true, start = 0 } = opt
  assert(
    Array.isArray(rows) &&
      rows.length === lanes.length &&
      rows.every((r) => typeof r === 'string' && /^[.1-9]{16}$/.test(r)),
    'Use seven rows of 16 steps with . or 1–9',
  )
  assert(
    Number.isInteger(bars) &&
      bars >= 1 &&
      bars <= 16 &&
      Number.isFinite(swing) &&
      swing >= 0 &&
      swing <= 0.65 &&
      Number.isFinite(start) &&
      start >= 0 &&
      start < 180,
    'Choose 1–16 bars, 0–0.65 swing and a start in seconds',
  )
  const events = []
  for (let b = 0; b < bars; b++)
    for (let step = 0; step < 16; step++)
      for (let lane = 0; lane < 7; lane++) {
        let v = +rows[lane][step] || 0
        if (lane === 6 && b % 4) v = 0
        if (fill && b % 4 === 3 && step >= 12) {
          if (lane === 5) v = [0, 5, 7, 9][step - 12]
          if (lane === 3 && step % 2) v = 5
        }
        if (!v) continue
        const at = start + ((b * 4 + step * 0.25 + (step % 2 ? swing * 0.125 : 0)) * 60) / bpm
        const len = [0.78, 0.59, 0.28, 0.215, 0.55, 0.48, 1.25][lane]
        events.push(
          cue('k' + events.length, 'kit', round(at), round((len * 60) / bpm), {
            beats: len,
            notes: [lanes[lane][1]],
            velocity: round(v / 9),
            pan: [0, 0, -0.2, 0.23, -0.28, -0.16, 0.3][lane],
          }),
        )
      }
  assert(events.length && events.length <= 512, 'Use 1–512 drum hits. Shorten the pattern or lower the bar count.')
  return track(id, 'Beat · ' + (Object.hasOwn(grooves, opt.preset) ? opt.preset : 'Custom'), events, {
    gain: -4,
    send: 0.064,
    comp: 0.28,
    inserts: [{ type: 'transient', attack: 0.16, sustain: -0.08 }],
  })
}
