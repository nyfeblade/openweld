// Phrases in sixteenths. A rest at a cadence matters as much as another
// note. The last eight bars give the theme back to the piano alone.
const verse = [
  [
    [0, 72, 4],
    [6, 75, 2],
    [8, 77, 5],
    [14, 72, 2],
  ],
  [
    [1, 73, 3],
    [4, 72, 2],
    [7, 70, 5],
    [14, 68, 1.5],
  ],
  [
    [0, 67, 3],
    [4, 70, 1.6],
    [6, 72, 1.5],
    [8, 77, 3],
    [12, 75, 2],
  ],
  [
    [0, 72, 8],
    [11, 67, 1.45],
    [13, 68, 1.6],
  ],
  [
    [0, 72, 4.5],
    [6, 75, 1.5],
    [8, 77, 3],
    [12, 80, 2.5],
  ],
  [
    [0, 77, 2],
    [3, 73, 3],
    [7, 70, 5],
  ],
  [
    [2, 68, 1.5],
    [4, 67, 4.4],
    [10, 64, 2.7],
    [14, 67, 1.6],
  ],
  [
    [0, 65, 7],
    [9, 60, 2],
    [12, 63, 2],
  ],
]
const hook = [
  [
    [0, 80, 5.4],
    [6, 77, 1.45],
    [8, 75, 2.4],
    [11, 73, 2.1],
    [14, 72, 2],
  ],
  [
    [1, 70, 3.8],
    [6, 72, 1.6],
    [8, 75, 5],
    [15, 70, 0.78],
  ],
  [
    [0, 67, 3.5],
    [5, 70, 1.8],
    [8, 72, 3],
    [12, 75, 2],
  ],
  [
    [0, 77, 5.7],
    [7, 72, 2],
    [10, 68, 2.6],
    [14, 72, 1.5],
  ],
  [
    [0, 80, 5.6],
    [6, 77, 1.55],
    [8, 75, 3.1],
    [12, 73, 1.3],
    [14, 72, 1.5],
  ],
  [
    [0, 70, 2.6],
    [3, 72, 2.8],
    [7, 73, 2.2],
    [10, 75, 4.7],
  ],
  [
    [0, 79, 2],
    [3, 77, 1.2],
    [5, 75, 1.6],
    [8, 72, 6],
  ],
  [
    [0, 73, 3],
    [3, 72, 2],
    [6, 70, 2.7],
    [10, 67, 1.3],
    [12, 64, 2.8],
  ],
]
const lead = {
  verse,
  hook,
  intro: [
    [
      [3, 72, 2.7],
      [7, 75, 2.3],
      [10, 77, 4.1],
    ],
    [
      [1, 75, 2],
      [4, 72, 7],
    ],
    [
      [2, 67, 1.6],
      [4, 68, 2.4],
      [7, 72, 4.7],
      [13, 70, 1.2],
    ],
    [
      [0, 67, 4.3],
      [6, 64, 3],
      [13, 60, 1.2],
      [15, 63, 0.8],
    ],
  ],
  lift: [
    [
      [2, 65, 2],
      [5, 68, 2.7],
      [8, 70, 4.2],
      [14, 73, 1.8],
    ],
    [
      [0, 72, 2],
      [4, 70, 1.6],
      [6, 67, 5.5],
    ],
    [
      [0, 68, 2.5],
      [3, 72, 1.6],
      [6, 73, 2.3],
      [10, 77, 3],
    ],
    [
      [1, 75, 1.9],
      [4, 73, 1.6],
      [6, 72, 3],
      [12, 67, 1.5],
      [14, 72, 1.6],
    ],
  ],
  break: [
    [
      [0, 65, 6],
      [12, 60, 2],
    ],
    [],
    [
      [2, 61, 1.8],
      [5, 65, 2],
      [8, 68, 3],
      [13, 72, 2],
    ],
    [
      [0, 70, 2],
      [4, 67, 5.3],
      [14, 64, 1.6],
    ],
  ],
  solo: [
    [
      [0, 65, 2],
      [3, 68, 1],
      [5, 72, 1.7],
      [7, 75, 1.1],
      [8, 77, 2],
      [11, 75, 1.2],
      [13, 72, 1],
      [14, 68, 1],
    ],
    [
      [1, 70, 1.7],
      [4, 73, 3.6],
      [9, 72, 1.8],
      [11, 70, 1.2],
      [13, 68, 1.2],
      [15, 65, 0.8],
    ],
    [
      [0, 67, 1.45],
      [2, 70, 1],
      [3, 73, 1],
      [4, 77, 2.6],
      [9, 75, 1.5],
      [11, 73, 1.2],
      [12, 70, 1.7],
      [14, 67, 1.55],
    ],
    [
      [0, 68, 1.5],
      [2, 72, 1.4],
      [5, 75, 1.7],
      [7, 79, 2],
      [10, 80, 3.35],
    ],
    [
      [0, 84, 1.6],
      [2, 80, 1.5],
      [4, 77, 2.7],
      [8, 75, 1.55],
      [10, 77, 1.3],
      [12, 80, 1.5],
      [14, 84, 1.6],
    ],
    [
      [0, 85, 2.7],
      [3, 82, 1.55],
      [5, 79, 1.2],
      [7, 77, 1.5],
      [9, 73, 2.2],
      [13, 70, 1.5],
    ],
    [
      [0, 67, 2],
      [3, 70, 1.4],
      [5, 72, 0.95],
      [6, 73, 0.9],
      [7, 76, 1.8],
      [10, 79, 2.7],
      [14, 76, 1.6],
    ],
    [
      [0, 77, 2],
      [3, 72, 1.65],
      [5, 68, 1.5],
      [7, 65, 4.6],
      [12, 68, 1.5],
      [14, 72, 1.8],
    ],
  ],
  outro: [
    hook[0],
    [
      [0, 70, 2.3],
      [4, 67, 2],
      [7, 64, 5.2],
    ],
    [
      [0, 65, 7.2],
      [10, 68, 1.4],
      [12, 72, 1.8],
      [14, 75, 1.5],
    ],
    [
      [0, 77, 6.8],
      [10, 74, 1.7],
      [12, 72, 2],
    ],
    [
      [0, 73, 3.8],
      [6, 72, 2.6],
      [10, 68, 4],
    ],
    [
      [0, 67, 4.7],
      [6, 64, 4.5],
    ],
  ],
  end: [
    [
      [0.4, 65, 6.2],
      [7.5, 72, 4],
      [12, 79, 9],
    ],
    [],
  ],
}
const bound = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const nearest = (pitch, target) => pitch + 12 * Math.round((target - pitch) / 12)
function closest(bar, k) {
  return bar.intervals
    .map((i) => nearest(bar.root + i, k))
    .sort((a, b) => Math.abs(a - k) - Math.abs(b - k))[0]
}
function voicing(bar) {
  // Piano shells above the bass. Move by common tones through changes.
  const { root, intervals: tones } = bar
  const stack = [tones[1], tones[3] ?? tones[2], tones[4] ?? tones[2]]
  const keys = [...new Set(stack.map((i) => nearest(root + i, 55)))].sort((a, b) => a - b)
  if (keys.length > 2 && keys[1] - keys[0] <= 1) {
    keys[0] += 12
    keys.sort((a, b) => a - b)
  }
  return keys
}
export function pianist(bars, { rand, transpose, swing, humanize, motif, custom }) {
  const right = [],
    left = []
  let hooks = 0
  const nudge = (a) => (rand() + rand()) * humanize * a
  const scale = (n) => bound(n, 0.056, 1)
  for (let b = 0; b < bars.length; b++) {
    const bar = bars[b],
      { index, section, energy } = bar
    if (!index && section === 'hook') hooks++
    const hush = ['intro', 'break', 'outro', 'end'].includes(section)
    const start = b * 4,
      end = section === 'end',
      solo = section === 'solo'
    if (end && index > 0) continue
    const drift = nudge(0.014)
    const time = (t) => start + t / 4 + (t % 2 === 1 ? swing * 0.25 : 0) + drift
    const stack = voicing(bar)
    const bass = nearest(bar.root, 42)
    const patterns = [
      [
        [0.2, 5],
        [7, 3],
        [13, 1.75],
      ],
      [
        [1, 4],
        [10, 3.6],
      ],
      [
        [0, 5],
        [6, 2.1],
        [11, 2],
      ],
      [
        [1.8, 4],
        [8, 3.8],
      ],
    ]
    const comp = hush
      ? [[0.1, end ? 9 : 6.2], ...(!end && index % 2 === 0 ? [[9, 3.9]] : [])]
      : patterns[(b + Number(solo)) % 4]
    const weight = 0.32 + 0.47 * energy
    if (hush || (b % 4 === 0 && section !== 'solo')) {
      left.push({
        at: start + nudge(0.009),
        key: bass,
        duration: end ? 2.3 : 1.22,
        velocity: scale(0.32 + 0.2 * energy),
        until: start + (end ? 6 : 2),
        pedalDown: true,
      })
    }
    for (const [j, [tick, length]] of comp.entries()) {
      const strike = time(tick) + nudge(0.014) + (hush ? 0.104 : 0)
      const sorted = j === 1 && rand() > 0.04 ? stack.slice().reverse() : stack
      const hold = end
        ? start + 6.15
        : hush
          ? start + 3.77
          : Math.min(start + 3.88, strike + length / 4 + 0.37)
      for (const [n, key] of sorted.entries()) {
        const at = strike + n * (hush ? 0.038 : 0.016) + nudge(0.009)
        const velocity =
          weight * (j === 0 ? 0.72 : j === 1 ? 0.59 : 0.46) + nudge(0.052) + (n === 0 ? 0.025 : 0)
        const duration = (length / 4) * (0.74 + nudge(0.11))
        left.push({
          at,
          key,
          duration,
          velocity: scale(velocity),
          until: hold,
          pedalDown: !hush && !j && !n,
          pedalUp: j === comp.length - 1 && !n,
        })
      }
    }
    const line = lead[section] ?? verse
    const phrase =
      motif && !end
        ? motif.filter(([at]) => Math.floor(at / 4) === b % 4).map(([at, k, d]) => [(at % 4) * 4, k, d * 4])
        : line[index % line.length]
    for (const [j, [tick, n, len]] of phrase.entries()) {
      const at = time(tick) + 0.018 * humanize + nudge(hush ? 0.028 : 0.016)
      let key = n + transpose
      if (custom && !motif) key = closest(bar, key)
      key = bound(key, 21, 104)
      const turn = section === 'hook' && hooks > 1
      const accent = (j === 0 ? 0.074 : 0) + (len >= 3 ? 0.049 : -0.035)
      const velocity = scale(0.31 + energy * 0.47 + accent + nudge(0.063))
      const duration = (len / 4) * (0.86 + nudge(0.12))
      const until = Math.min(start + (end ? 6.16 : 3.87), at + duration + (hush ? 0.98 : solo ? 0.04 : 0.23))
      right.push({ at, key, velocity, duration, until })
      if ((turn || solo) && j === 0 && len >= 1.6 && key >= 72) {
        right.push({
          at: at - 0.014,
          key: key - 12,
          velocity: velocity * 0.65,
          duration: duration * 0.87,
          until,
        })
      }
      if (!motif && (solo || turn || section === 'verse') && j === 1 && index % 3 === 0 && tick > 1) {
        right.push({ at: at - 0.098, key: key - 1, velocity: velocity * 0.51, duration: 0.067 })
      }
    }
  }
  return { left, right }
}
