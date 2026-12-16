// Original 16-bar D minor loop. Beat positions are stored as independent
// notes so every part can be played, edited, muted or exported on its own.
import { track, cue, round } from './plan.js'
export function sundive({ bpm = 144, seed = 731, transpose = 0 } = {}) {
  if (!Number.isFinite(bpm) || bpm < 60 || bpm > 210 || !Number.isInteger(transpose) || Math.abs(transpose) > 18)
    throw Error('Choose 60–210 BPM and transpose within 18 semitones')
  const s = 60 / bpm,
    tracks = []
  function layer(id, name, kind, gain, extra = {}) {
    const t = track(id, name, [], { gain, role: 'music', ...extra })
    tracks.push(t)
    return (b, k, len, v = 0.8, pan = 0) =>
      t.cues.push(
        cue('n' + t.cues.length, kind, round(b * s), round(len * s), {
          beats: len,
          notes: [k + (kind === 'kit' ? 0 : transpose)],
          velocity: v,
          pan,
        }),
      )
  }
  const beat = layer('beat', 'Kick & snare', 'kit', -4, {
      send: 0.04,
      comp: 0.23,
      inserts: [{ type: 'transient', attack: 0.14, sustain: 0.03 }],
    }),
    hats = layer('hats', 'High percussion', 'kit', 0, {
      send: 0.13,
      high: 1,
      inserts: [{ type: 'highpass', hz: 210 }],
    }),
    bass = layer('bass', 'Twin sub', 'reese', -6, {
      send: 0,
      duck: 0.63,
      inserts: [{ type: 'drive', db: 5, mix: 0.34 }],
    }),
    bed = layer('bed', 'Horizon', 'bloom', -9, {
      send: 0.42,
      duck: 0.49,
      inserts: [
        { type: 'highpass', hz: 145 },
        { type: 'width', width: 1.28 },
      ],
    }),
    arp = layer('arp', 'Glass steps', 'mallet', -7, {
      send: 0.21,
      duck: 0.38,
      inserts: [{ type: 'pingpong', beats: 0.75, mix: 0.32, feedback: 0.43 }],
    }),
    lead = layer('lead', 'Slipstream', 'prism', -3, {
      send: 0.25,
      duck: 0.26,
      inserts: [
        { type: 'highpass', hz: 175 },
        { type: 'pingpong', beats: 0.75, mix: 0.22, feedback: 0.4 },
      ],
    }),
    flare = layer('flare', 'Afterglow', 'analog', -6, {
      send: 0.26,
      duck: 0.71,
      inserts: [
        { type: 'phaser', mix: 0.2, hz: 0.18 },
        { type: 'chorus', mix: 0.25 },
      ],
    })
  const seq = [
    [38, 53, 57, 60, 64],
    [34, 53, 57, 62, 65],
    [29, 53, 57, 60, 67],
    [36, 52, 55, 60, 62],
    [38, 53, 57, 60, 64],
    [34, 53, 57, 62, 65],
    [41, 53, 57, 60, 67],
    [36, 52, 55, 60, 64],
    [31, 53, 58, 62, 65],
    [34, 53, 57, 62, 65],
    [38, 53, 57, 60, 64],
    [36, 52, 55, 60, 62],
    [34, 53, 57, 62, 65],
    [36, 52, 55, 60, 64],
    [38, 53, 57, 60, 65],
    [33, 52, 55, 61, 64],
  ]
  const hook = [
    [
      [0, 69, 0.68],
      [0.75, 72, 0.22],
      [1, 74, 1.29],
      [2.5, 76, 0.38],
      [3, 77, 0.7],
    ],
    [
      [0.25, 74, 0.59],
      [1, 72, 0.41],
      [1.5, 69, 1.15],
      [3, 65, 0.41],
      [3.5, 67, 0.41],
    ],
    [
      [0, 69, 0.94],
      [1.25, 72, 0.41],
      [1.75, 77, 1.19],
      [3, 76, 0.42],
      [3.5, 72, 0.37],
    ],
    [
      [0, 67, 1.41],
      [1.5, 64, 0.39],
      [2, 67, 0.64],
      [3.5, 69, 0.28],
    ],
    [
      [0, 74, 0.72],
      [0.75, 76, 0.23],
      [1, 77, 1.36],
      [2.5, 81, 0.43],
      [3, 79, 0.7],
    ],
    [
      [0, 77, 0.44],
      [0.5, 74, 1.61],
      [2.5, 72, 0.4],
      [3, 69, 0.4],
      [3.5, 65, 0.43],
    ],
    [
      [0, 69, 0.7],
      [0.75, 72, 0.35],
      [1.5, 74, 0.85],
      [2.5, 77, 0.39],
      [3, 76, 0.39],
      [3.5, 72, 0.45],
    ],
    [
      [0, 67, 1.1],
      [1.25, 69, 0.38],
      [2, 72, 1.34],
    ],
    [
      [0, 70, 1.33],
      [1.5, 69, 0.38],
      [2, 67, 1.68],
    ],
    [
      [0.5, 65, 0.65],
      [1.25, 69, 0.37],
      [1.75, 70, 0.63],
      [2.5, 74, 1.35],
    ],
    [
      [0, 72, 0.38],
      [0.5, 69, 1.38],
      [2, 65, 1.39],
    ],
    [
      [0.5, 64, 0.64],
      [1.25, 67, 0.31],
      [1.75, 72, 1.97],
    ],
    [
      [0, 74, 0.69],
      [0.75, 77, 0.39],
      [1.5, 81, 1.31],
      [3, 77, 0.6],
    ],
    [
      [0, 79, 0.71],
      [0.75, 76, 0.39],
      [1.5, 72, 0.68],
      [2.5, 67, 0.38],
      [3, 69, 0.72],
    ],
    [
      [0, 74, 1.46],
      [1.5, 72, 0.45],
      [2, 69, 0.6],
      [2.75, 65, 0.39],
      [3.25, 62, 0.65],
    ],
    [
      [0, 64, 0.8],
      [1, 67, 0.48],
      [1.5, 69, 0.97],
      [2.75, 73, 0.41],
      [3.5, 76, 0.38],
    ],
  ]
  for (let j = 0; j < 16; j++) {
    const [root, ...chord] = seq[j],
      t = j * 4,
      fill = j % 4 === 3
    for (let k = 0; k < 4; k++) {
      if (!(j === 15 && k === 3)) beat(t + k, 36, 0.82, k ? 0.94 : 1.06)
      if (k % 2) beat(t + k + 0.012, 38, 0.59, 0.81)
      hats(t + k + 0.5, 46, 0.44, 0.73, 0.21)
      hats(t + k + 0.26, 42, 0.17, 0.41, -0.29)
      hats(t + k + 0.766, 42, 0.14, k === 3 ? 0.62 : 0.32, 0.33)
      if (j % 2 === 1 && k === 2) hats(t + k + 0.757, 37, 0.31, 0.35, -0.33)
      for (const z of [0, 1]) {
        const a = k * 2 + z,
          n = chord[[0, 2, 3, 1, 2, 0, 1, 3][a]]
        arp(t + k + z * 0.5, n + 12, 0.42, a % 3 === 0 ? 0.76 : 0.49, a % 2 ? 0.29 : -0.23)
      }
      if (k !== 1 || j % 2) for (const n of chord.slice(0, 3)) flare(t + k + 0.47, n, 0.42, 0.58)
    }
    if (fill) for (let z = 0; z < 3; z++) beat(t + 3.25 + 0.25 * z, [45, 43, 41][z], 0.34, 0.46 + 0.12 * z)
    if (j % 4 === 0) hats(t, 49, 1.85, 0.72, -0.2)
    for (const [a, u, l] of [
      [0, 0, 0.93],
      [1, 0, 0.41],
      [1.5, 12, 0.43],
      [2, 0, 0.7],
      [2.75, 0, 0.41],
      [3.5, fill ? 7 : 12, 0.42],
    ])
      bass(t + a, root + u, l, 0.95)
    chord.forEach((n, i) => bed(t + i * 0.015, n, 3.92, 0.66, (i - 1.5) * 0.18))
    for (const [at, n, len] of hook[j]) lead(t + at, n, len, len > 0.5 ? 0.86 : 0.68)
  }
  const mixScenes = [
    ['Glide', [-3, -17, -7, -1, -6, -60, -60]],
    ['Chase', [0, -5, -2, -2, -2, -14, -60]],
    ['Flow', [0, 0, 0, -1, 0, -2, -12]],
    ['Overdrive', [0, 0, 0, 0, 0, 0, 0]],
    ['Drift', [-60, -60, -12, 0, -3, -5, -60]],
  ].map(([name, db]) => ({ name, levels: Object.fromEntries(tracks.map((t, i) => [t.id, db[i]])) }))
  return {
    bpm,
    seed,
    tracks,
    mixScenes,
    seconds: round(64 * s),
    master: 1,
    ceiling: -1.5,
    room: 0.42,
    loop: true,
    glue: 0.46,
  }
}
