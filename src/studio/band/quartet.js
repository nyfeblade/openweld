// Night Ferry. The pickup, melody and responses are written in concert
// pitch, in sixteenths. Comping and drum accents listen for phrase gaps.
import { clamp } from '../plan.js'
const verse = ['Dm9', 'G9', 'Cmaj9', 'Fmaj9', 'Bm7b5', 'E7', 'Am9', 'A7']
export const quartet = {
  name: 'Night Ferry · Tenor quartet',
  bpm: 94,
  swing: 0.24,
  form: ['intro', 'verse', 'verse', 'hook', 'hook', 'break', 'solo', 'solo', 'lift', 'hook', 'hook', 'outro'],
  chords: verse,
}
export const chart = {
  intro: ['Dm9', 'G9', 'Bbmaj9', 'A7sus4'],
  verse,
  hook: ['Bbmaj9', 'C9', 'Fmaj9', 'Dm9', 'Gm9', 'C9', 'Em7b5', 'A7'],
  break: ['Dm9', 'G9', 'Dm9', 'A7'],
  solo: ['Dm9', 'G9', 'Em7', 'A7', 'Dm9', 'Bbmaj9', 'Em7b5', 'A7'],
  lift: ['Gm9', 'C9', 'Fmaj9', 'F7'],
  outro: ['Gm9', 'A7'],
  end: ['Dm9'],
}
// tick, key, gate, attack. Long notes leave space for real vibrato.
const melodies = {
  intro: [
    [],
    [],
    [],
    [
      [11, 52, 1.6],
      [13, 55, 1],
      [14, 57, 2],
    ],
  ],
  verse: [
    [
      [0, 60, 5.3],
      [6, 62, 1.8],
      [8, 65, 5.2, 'slur'],
    ],
    [
      [1, 64, 1],
      [2, 62, 3.4],
      [6, 59, 5, 'fall'],
    ],
    [
      [0, 55, 2.8],
      [3, 59, 1],
      [4, 62, 2],
      [6, 64, 6.4],
    ],
    [
      [1, 60, 1.6],
      [3, 57, 8.4, 'slur'],
    ],
    [
      [2, 57, 2],
      [4, 60, 1],
      [5, 62, 1],
      [6, 65, 4.3],
      [11, 62, 2],
    ],
    [
      [0, 59, 4],
      [4, 56, 2.6],
      [7, 59, 1],
      [8, 62, 1.9],
      [10, 64, 4.2],
    ],
    [
      [0, 60, 6.6],
      [7, 59, 1],
      [8, 57, 5.1, 'fall'],
    ],
    [
      [8, 55, 1.3, 'ghost'],
      [10, 57, 2],
      [12, 61, 2],
      [14, 64, 2],
    ],
  ],
  hook: [
    [
      [0, 65, 5.6, 'accent'],
      [6, 69, 2],
      [8, 67, 1.6],
      [10, 65, 4.2, 'slur'],
    ],
    [
      [0, 64, 2],
      [2, 62, 6.8],
      [11, 60, 1],
      [12, 58, 2.8, 'fall'],
    ],
    [
      [0, 57, 2.6],
      [3, 60, 1],
      [4, 64, 2],
      [6, 65, 7.2],
    ],
    [
      [1, 60, 2.7],
      [4, 57, 4.9, 'fall'],
    ],
    [
      [0, 58, 3.8],
      [4, 62, 1.5],
      [6, 65, 2],
      [8, 69, 4.6],
      [13, 67, 1.3],
    ],
    [
      [0, 64, 5.5],
      [6, 62, 1.8],
      [8, 60, 3.6],
      [12, 58, 1.5],
    ],
    [
      [0, 55, 4.6],
      [6, 58, 2],
      [8, 62, 4.5],
    ],
    [
      [0, 61, 5.2],
      [6, 57, 1.7],
      [8, 55, 5.2, 'fall'],
    ],
  ],
  break: [
    [],
    [],
    [],
    [
      [14, 52, 1],
      [15, 53, 1],
    ],
  ],
  solo: [
    [
      [0, 57, 1.8],
      [2, 60, 1.1],
      [3, 61, 1],
      [4, 62, 3.5],
      [8, 57, 1.5],
      [10, 53, 3],
    ],
    [
      [0, 52, 5.4],
      [6, 55, 1],
      [7, 57, 1],
      [8, 59, 1.9],
      [10, 62, 4.2],
    ],
    [
      [1, 64, 2.7],
      [4, 67, 1.8],
      [6, 66, 1],
      [7, 64, 1],
      [8, 62, 4.8, 'fall'],
    ],
    [
      [5, 61, 1.7],
      [7, 62, 1],
      [8, 64, 1],
      [9, 67, 1],
      [10, 69, 4.7],
    ],
    [
      [0, 65, 2],
      [2, 62, 1.7],
      [4, 60, 3.9],
      [8, 57, 5.3],
    ],
    [
      [2, 58, 1.6],
      [4, 62, 1.6],
      [6, 65, 5.6],
      [12, 64, 1],
      [13, 62, 1.8],
    ],
    [
      [0, 55, 1.9],
      [2, 58, 3.6],
      [6, 62, 2],
      [8, 65, 2],
      [10, 67, 1.8],
      [12, 70, 2.8, 'accent'],
    ],
    [
      [0, 69, 4.5],
      [5, 67, 1],
      [6, 64, 1],
      [7, 61, 1],
      [8, 57, 5.9, 'fall'],
    ],
  ],
  lift: [
    [
      [0, 58, 6.1],
      [8, 62, 2],
      [10, 65, 4.1],
    ],
    [
      [0, 64, 2],
      [2, 67, 7.4],
    ],
    [
      [2, 69, 5.7],
      [8, 65, 4.9],
    ],
    [
      [0, 63, 6.4],
      [10, 60, 1.7],
      [12, 63, 3.3],
    ],
  ],
  outro: [
    [
      [0, 58, 4],
      [4, 62, 3.4],
      [8, 65, 5.6],
    ],
    [
      [0, 64, 5.9],
      [6, 61, 1.7],
      [8, 57, 6.5],
    ],
  ],
  end: [[[0, 62, 11, 'fall']], []],
}
const echo = [
  [
    [1, 69, 1],
    [2, 72, 2],
    [4, 76, 5],
    [11, 74, 1.4],
    [13, 72, 2.2],
  ],
  [
    [1, 71, 5],
    [7, 69, 1],
    [8, 67, 4.1],
  ],
  [
    [0, 65, 2],
    [2, 69, 1.7],
    [4, 74, 5],
    [11, 72, 2],
    [13, 69, 2],
  ],
  [
    [0, 67, 3.4],
    [5, 64, 4.8],
  ],
]
const answer = [
  [
    [10, 72, 1.9],
    [12, 69, 2.8],
  ],
  [
    [11, 71, 1],
    [12, 74, 2.9],
  ],
  [
    [10, 67, 1.8],
    [12, 71, 1.8],
    [14, 72, 1.5],
  ],
  [
    [10, 76, 1.8],
    [12, 72, 3.2],
  ],
]
const cycle = (seq, i) => seq[i % seq.length]
const range = (n, lo, hi) => {
  while (n < lo) n += 12
  while (n > hi) n -= 12
  return n
}
function chordTone(b, key) {
  const pitches = b.intervals.map((t) => b.root + t)
  return pitches
    .map((n) => n + 12 * Math.round((key - n) / 12))
    .sort((a, c) => Math.abs(key - a) - Math.abs(key - c))[0]
}
export function players(bars, { rand, humanize: h, swing, transpose, motif, custom }, voicing) {
  const right = [],
    left = [],
    horn = []
  let last,
    chorus = 0
  const at = (i, t) => i * 4 + t / 4 + (t % 2 ? swing * 0.23 : 0)
  for (const [i, b] of bars.entries()) {
    const { section: s, index: j, energy: e } = b
    if (!j && s === 'hook') chorus++
    const final = s === 'end'
    if (final && j) continue
    const intro = s === 'break' || s === 'intro'
    const rows = motif
      ? motif
          .filter((n) => Math.floor(n[0] / 4) === i % 4)
          .map(([t, key, len]) => [4 * (t % 4), key, 4 * len])
      : cycle(melodies[s], j)
    const reed = rows.map((n) => n.slice())
    if (!motif && s === 'hook' && chorus > 1) {
      if (j === 0) reed.splice(0, 1, [0, 65, 3.6], [4, 67, 2])
      if (j === 3) reed.splice(0, 2, [1, 64, 2.9], [4, 65, 1.8], [6, 69, 4.4, 'fall'])
      if (j === 7) reed.splice(0, 3, [0, 64, 4], [4, 61, 2], [6, 57, 7, 'fall'])
    }
    for (const [n, [tick, pitch, len, art]] of reed.entries()) {
      const key = custom && !motif ? chordTone(b, pitch + transpose) : pitch + transpose
      const velocity =
        (0.57 + e * 0.24) * (len < 1.5 ? 0.69 : 1) * (1 + h * (0.076 * rand() - 0.045 * Math.sin(n * 1.9)))
      const pickup = at(i, tick) + h * (0.016 + rand() * 0.021)
      const scoop = n === 0 && len > 3 && !art
      horn.push({
        at: pickup,
        key: range(key, 46, 74),
        velocity: clamp(velocity, 0.13, 1),
        duration: len / 4,
        art,
        ...(scoop ? { bend: -Math.round((18 + 23 * Math.abs(rand())) * h), glide: 0.105 } : {}),
        cents: Math.round(6 * rand() * h),
      })
    }
    // Choose inner voices before deciding where to answer the tenor.
    const chord = voicing(b, last)
    last = chord
    const rhythm = final
      ? [[0, 10]]
      : intro
        ? [
            [0, 5],
            [9, 3],
          ]
        : cycle(
            [
              [
                [0, 5],
                [10, 2.3],
              ],
              [
                [2, 3],
                [8, 4],
              ],
              [
                [0, 4],
                [7, 2],
                [11, 2.4],
              ],
              [[0, 6]],
            ],
            j + chorus,
          )
    for (const [tick, len] of rhythm) {
      const onset = at(i, tick) + h * (0.009 + 0.024 * rand())
      const roll = h * (0.009 + rand() * 0.007)
      const voices = tick > 0 && chord.length > 3 ? chord.slice(1) : chord
      const strength = (0.37 + 0.18 * e) * (tick ? 0.78 : 1)
      for (const [v, key] of voices.entries()) {
        const down = onset + roll * v
        left.push({
          at: down,
          key,
          velocity: strength * (1 + h * rand() * 0.12) * (v === 0 ? 0.86 : 1),
          duration: len * 0.25,
          until: final ? i * 4 + 6 : Math.min(i * 4 + 3.98, down + len * 0.25 + (tick === 0 ? 0.55 : 0.12)),
          pedalDown: v === 0 && !tick,
          pedalUp: v === 0 && !tick,
        })
      }
    }
    let replies = intro ? cycle(echo, j) : reed.every(([t, , len]) => t + len <= 11) ? cycle(answer, j) : []
    if (final)
      replies = [
        [0, 77, 3],
        [3, 76, 4],
        [7, 72, 3],
        [10, 69, 4],
        [14, 64, 7],
      ]
    if (s === 'break') replies = cycle(echo, 3 - (j % 4)).map(([tick, n, len]) => [tick, n + 5, len])
    for (const [tick, key, len] of replies) {
      const down = at(i, tick) + h * (0.017 * rand() + 0.008)
      right.push({
        at: down,
        key: range(chordTone(b, key + transpose), 64, 86),
        duration: len / 4,
        velocity: (intro ? 0.65 : final ? 0.42 : 0.54) * (1 + rand() * 0.15 * h),
        until: down + len * 0.25 + 0.32,
      })
    }
  }
  horn.sort((a, b) => a.at - b.at)
  for (let i = 0; i < horn.length - 1; i++) {
    const gap = horn[i + 1].at - horn[i].at
    if (horn[i].duration > gap - 0.06) horn[i].duration = Math.max(0.015, gap - 0.005)
  }
  return { left, right, horn }
}
