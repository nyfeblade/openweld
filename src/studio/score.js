import { quartet } from './band/quartet.js'
import { trio, playTrio } from './band/trio.js'
import { acidBreaks, afterimage } from './breakcore.js'
import { assert, clamp, round, track, cue } from './plan.js'
import { random } from './synth.js'
import { designs } from './patch.js'

const qualities = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  7: [0, 4, 7, 10],
  '7sus4': [0, 5, 7, 10],
  9: [0, 4, 7, 10, 14],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  dim: [0, 3, 6],
  m7b5: [0, 3, 6, 10],
}
export const styles = {
  quartet,
  trio,
  breakcore: afterimage,
  tides: {
    name: 'Glass Tides',
    bpm: 94,
    swing: 0.14,
    form: ['intro', 'verse', 'lift', 'hook', 'outro'],
    chords: [
      'Fmaj9',
      'Em7',
      'Am9',
      'G6',
      'Fmaj9',
      'G6',
      'Am9',
      'Cmaj7',
      'Dm9',
      'Em7',
      'Fmaj9',
      'E7sus4',
      'Fmaj9',
      'Em7',
      'Am9',
      'G6',
      'Dm9',
      'G6',
      'Cmaj9',
      'Cmaj9',
    ],
  },
  lantern: {
    name: 'Paper Lanterns',
    bpm: 76,
    swing: 0.03,
    form: ['intro', 'verse', 'hook', 'outro'],
    chords: [
      'Dm9',
      'Bbmaj7',
      'Fadd9',
      'C',
      'Dm9',
      'Bbmaj7',
      'Gm7',
      'A7sus4',
      'Bbmaj7',
      'C',
      'Dm9',
      'Am7',
      'Gm7',
      'C7',
      'Fmaj9',
      'Fmaj9',
    ],
  },
  vector: {
    name: 'Night Drive',
    bpm: 116,
    swing: 0.055,
    form: ['intro', 'verse', 'lift', 'hook', 'hook', 'outro'],
    chords: [
      'Am7',
      'Fmaj7',
      'Cadd9',
      'Gsus4',
      'Am7',
      'Fmaj7',
      'Cadd9',
      'G',
      'Dm7',
      'Em7',
      'Fmaj7',
      'G',
      'Am7',
      'Fmaj7',
      'Cadd9',
      'G',
      'Am7',
      'Fmaj7',
      'Cadd9',
      'G',
      'Dm7',
      'Em7',
      'Am9',
      'Am9',
    ],
  },
}
export const formNames = ['intro', 'verse', 'lift', 'hook', 'break', 'outro']
export const pitch = (n, transpose) => {
  const m = typeof n === 'string' && /^([A-G])([#b]?)(.*)$/.exec(n)
  assert(m && Object.hasOwn(qualities, m[3]), 'Choose a chord such as C, Fmaj9, Am7, Bb or D7sus4')
  const pitchClass =
    ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] +
      (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) +
      transpose +
      24) %
    12
  return { root: pitchClass + (pitchClass > 7 ? 24 : 36), intervals: qualities[m[3]] }
}
const near = (n, k) => n + 12 * Math.round((k - n) / 12)
// Select a close inversion that moves the inner voices as little as possible.
export function voicing({ root, intervals }, last) {
  const tones = intervals.length > 4 ? intervals.slice(1) : intervals
  let best,
    cost = Infinity
  for (let i = 0; i < tones.length; i++) {
    const notes = tones.map((_, j) => root + tones[(i + j) % tones.length] + (i + j >= tones.length ? 12 : 0))
    for (const octave of [0, 12, 24, 36]) {
      const v = notes.map((n) => n + octave)
      if (v[0] < 48 || v.at(-1) > 72) continue
      const d = v.reduce(
        (s, n, j) => s + Math.abs(n - (last?.[j] ?? 52 + j * 4)) + 0.17 * Math.abs(n - 59),
        0,
      )
      if (d < cost) {
        best = v
        cost = d
      }
    }
  }
  return best ?? tones.map((i) => root + 12 + i)
}
// Beat, MIDI key, gate in beats. Answer the pickup with a longer descending phrase.
const themes = {
  tides: [
    [
      [0.5, 76, 0.42],
      [1, 79, 0.59],
      [1.75, 81, 0.97],
      [3, 79, 0.46],
      [3.5, 76, 0.37],
    ],
    [
      [0, 74, 1.12],
      [1.5, 71, 0.37],
      [2, 72, 0.25],
      [2.25, 71, 0.49],
      [3, 67, 0.68],
    ],
    [
      [0.5, 76, 0.39],
      [1, 79, 0.59],
      [1.75, 81, 0.79],
      [2.75, 83, 0.23],
      [3, 84, 0.84],
    ],
    [
      [0, 83, 0.64],
      [0.75, 79, 1.18],
      [2.5, 76, 0.67],
      [3.25, 74, 0.55],
    ],
  ],
  lantern: [
    [
      [0, 77, 1.42],
      [1.5, 76, 0.42],
      [2, 74, 1.76],
    ],
    [
      [0.5, 69, 0.89],
      [1.5, 72, 0.42],
      [2, 74, 1.23],
      [3.5, 77, 0.32],
    ],
    [
      [0, 79, 0.88],
      [1, 81, 1.43],
      [2.5, 77, 0.94],
    ],
    [
      [0, 76, 1.82],
      [2, 72, 1.67],
    ],
  ],
  vector: [
    [
      [0.5, 76, 0.47],
      [1.25, 76, 0.38],
      [2, 81, 0.7],
      [3, 79, 0.42],
      [3.5, 76, 0.36],
    ],
    [
      [0, 72, 1.25],
      [1.75, 74, 0.4],
      [2.5, 76, 0.95],
    ],
    [
      [0.5, 76, 0.4],
      [1.25, 76, 0.49],
      [2, 79, 0.7],
      [3, 84, 0.64],
    ],
    [
      [0, 83, 0.6],
      [0.75, 81, 0.44],
      [1.5, 79, 0.93],
      [3, 74, 0.68],
    ],
  ],
}
const bridge = [
  [
    [0, 77, 0.95],
    [1.5, 76, 0.46],
    [2, 74, 1.52],
  ],
  [
    [0.5, 71, 0.45],
    [1, 74, 0.72],
    [2, 76, 1.36],
  ],
  [
    [0, 81, 1.56],
    [2, 79, 0.44],
    [2.5, 77, 0.43],
    [3, 76, 0.91],
  ],
  [
    [0, 74, 1.92],
    [2.5, 71, 0.4],
    [3, 74, 0.48],
  ],
]
export function compose(opts = {}) {
  const { style = 'tides', transpose = 0, seed = 767, energy = 1, humanize = 1 } = opts
  assert(Object.hasOwn(styles, style), 'Choose tides, lantern, vector, breakcore, quartet or trio')
  const def = styles[style],
    { bpm = def.bpm, swing = def.swing, form = def.form, chords = def.chords, motif } = opts
  const soft = style === 'lantern',
    drive = style === 'vector'
  assert(
    Array.isArray(form) &&
      form.length &&
      form.length <= (['trio', 'quartet'].includes(style) ? 16 : 8) &&
      form.every((k) => formNames.includes(k) || (['trio', 'quartet'].includes(style) && k === 'solo')),
    'Choose 1–8 four-bar sections or up to 16 for trio or quartet',
  )
  assert(
    [bpm, energy, swing, transpose, seed, humanize].every(Number.isFinite) &&
      Number.isInteger(transpose) &&
      Math.abs(transpose) <= 24 &&
      bpm >= 30 &&
      bpm <= 240 &&
      energy >= 0 &&
      energy <= 1.35 &&
      swing >= 0 &&
      swing <= 0.6 &&
      humanize >= 0 &&
      humanize <= 2,
    'Check tempo, energy, swing, humanize or transpose',
  )
  assert(Array.isArray(chords) && chords.length && chords.length <= 32, 'Choose 1–32 chords')
  const harmony = chords.map((n) => pitch(n, transpose))
  if (motif)
    assert(
      Array.isArray(motif) &&
        motif.length > 0 &&
        motif.length <= 64 &&
        motif.every(
          (a) =>
            Array.isArray(a) &&
            a.length === 3 &&
            a.every(Number.isFinite) &&
            a[0] >= 0 &&
            a[0] < 16 &&
            Number.isInteger(a[1]) &&
            a[1] >= 1 &&
            a[1] <= 120 &&
            a[2] >= 0.025 &&
            a[2] <= 16,
        ),
      'Set motif as [beat within 16, MIDI note, duration in beats] triples',
    )
  const beat = 60 / bpm,
    bars = form.length * 4,
    seconds = round(bars * 4 * beat),
    rand = random(seed)
  assert(seconds <= 180, 'Choose fewer sections or a higher tempo for a 180 second edit')
  if (['trio', 'quartet'].includes(style))
    return playTrio(
      {
        style,
        bpm,
        form,
        seed,
        humanize,
        energy,
        swing,
        transpose,
        rand,
        motif,
        custom: opts.chords ? harmony : null,
        grit: opts.grit,
      },
      (s) => pitch(s, transpose),
      voicing,
    )
  if (style === 'breakcore')
    return acidBreaks({
      bpm,
      seed,
      beat,
      bars,
      seconds,
      form,
      harmony,
      motif,
      transpose,
      energy,
      swing,
      humanize,
      rand,
    })
  const tracks = []
  function lane(id, name, gain, send, other = {}) {
    const t = track('score_' + id, name, [], { gain, send, ...other })
    tracks.push(t)
    return t.cues
  }
  const lead = lane('theme', soft ? 'Felt melody' : drive ? 'Neon lead' : 'Sea glass', -4.2, 0.51, {
      echo: soft ? 0.22 : 0.29,
      delayBeats: 0.75,
    }),
    keys = lane('piano', 'Velvet keys', -5, 0.31, { pan: -0.17, low: -2, duck: drive ? 0.27 : 0 }),
    strings = lane('strings', 'Chamber', soft ? -5 : -8, 0.46, { duck: drive ? 0.42 : 0.06 }),
    arp = lane('arp', 'Harp', -5, 0.37, { pan: 0.29, echo: 0.32, delayBeats: 0.75 }),
    bass = lane('low', 'Round bass', -5, 0.045, { duck: drive ? 0.68 : 0.1 }),
    kick = lane('kick', 'Kick', -4.5, 0.025),
    snare = lane('snare', 'Snare & rim', -6, 0.29),
    hats = lane('hats', 'Cymbals', -2.5, 0.17, { pan: 0.15 }),
    air = lane('air', 'Transitions', -6, 0.46)
  let last
  const flip = drive ? 0.83 : 1
  for (let b = 0; b < bars; b++) {
    const m = b % 4,
      section = form[b >> 2],
      chord = harmony[b % harmony.length],
      root = chord.root,
      notes = voicing(chord, last)
    last = notes
    const intro = section === 'intro',
      hook = section === 'hook',
      lift = section === 'lift',
      outro = section === 'outro',
      breakdown = section === 'break'
    const ending = outro && m >= 2,
      live = !(intro || ending || breakdown),
      weight = clamp(
        { intro: 0.67, verse: 0.81, hook: 1, lift: 0.88, break: 0.57, outro: 0.69 }[section] *
          (0.57 + 0.43 * energy),
        0.33,
        1.15,
      )
    function note(lane, kind, pos, key, gate, v, pan = 0) {
      const swingDelay = Math.abs(((pos * 2) % 2) - 1) < 0.001 ? swing * 0.5 : 0
      const loose = lane === kick ? 0 : rand() * 0.018 * humanize
      const time = round(Math.max(0, (4 * b + pos + swingDelay) * beat + loose))
      const len = round(Math.min(seconds - time, gate * beat))
      if (len < 0.01) return
      const k = clamp(key, 1, 120)
      lane.push(
        cue('n' + lane.length, kind, time, len, {
          notes: [k],
          beats: round(clamp(gate, 0.125, 32)),
          velocity: round(clamp(v * weight * (1 + rand() * 0.12 * humanize), 0.02, 1.9)),
          pan: round(pan),
        }),
      )
    }
    if (b === bars - 1 && outro) continue
    // Stagger finger attacks and let the keyboard answer the bass off the beat.
    for (const [j, k] of notes.entries()) {
      const strum = j * 0.014 * humanize
      note(keys, 'tines', strum, k, ending ? 6.7 : soft ? 3.9 : 2.22, ending ? 0.8 : 0.57, (j - 1.5) * 0.14)
      if (live && !soft && !lift) note(keys, 'tines', 2.5 + strum, k, 0.97, 0.34, (j - 1.5) * 0.14)
      if ((intro && m >= 2) || hook || soft || lift || outro || breakdown)
        note(strings, 'bow', 0, k, ending ? 6.4 : 4.29, 0.68)
    }
    if (!intro || m >= 2) {
      const line = ending
        ? [[0, root, 5.7]]
        : soft || breakdown || intro
          ? [[0, root, 3.66]]
          : drive
            ? [
                [0, root, 1.38],
                [1.5, root + 12, 0.41],
                [2, root, 0.96],
                [3, root + 7, 0.39],
                [3.5, root + 12, 0.34],
              ]
            : [
                [0, root, 1.31],
                [1.5, root + 12, 0.44],
                [2.25, root, 0.79],
                [3.5, m % 2 ? root + 7 : root + 12, 0.37],
              ]
      for (const [pos, n, len] of line)
        note(bass, 'sub', pos, n < 30 ? n + 12 : n, len, soft ? 0.53 : pos === 0 ? 0.89 : 0.71)
    }
    if (!ending && (soft || hook || lift || intro || breakdown || drive)) {
      const order = soft ? [0, 1, 2, 1, 3, 2, 1, 2] : [0, 2, 1, 3, 2, 1, 3, 1]
      for (let i = 0; i < 8; i++) {
        if (!soft && !drive && i % 2 === 0) continue
        if (intro && m === 0 && i > 3) break
        note(
          arp,
          'harp',
          i * 0.5,
          notes[order[i] % notes.length] + (soft ? 0 : 12),
          0.85,
          (i % 3 ? 0.39 : 0.54) * (drive ? 1 : 0.84),
          rand() * 0.64,
        )
      }
    }
    const phrase = motif
      ? motif.filter((a) => Math.floor(a[0] / 4) === m).map(([p, n, d]) => [p % 4, n, d])
      : lift
        ? bridge[m]
        : themes[style][m]
    if (ending) note(lead, soft ? 'tines' : 'halo', 0, near(root, 75), 4.4, 0.87)
    else if (motif || !intro || m === 0 || m === 2) {
      for (let [i, [pos, n, len]] of phrase.entries()) {
        if (!motif && ((intro && i >= 3) || (breakdown && i % 2))) continue
        let k = n + transpose
        if (!motif && (opts.chords || outro || soft || lift)) {
          const possible = chord.intervals
            .map((v) => near(root + v, k))
            .sort((a, b) => Math.abs(a - k) - Math.abs(b - k))
          if (pos % 1 === 0 || len > 0.85) k = possible[0]
        }
        const v = i === 0 || len > 0.8 ? 0.97 : 0.79
        note(
          lead,
          intro ? 'harp' : soft ? 'tines' : hook || drive ? 'halo' : 'tines',
          pos,
          k,
          len,
          v,
          rand() * 0.12,
        )
        if (hook && i % 2 === 0) note(lead, 'tines', pos, k - 12, len, v * 0.45, -0.17)
      }
    }
    if (!soft && energy > 0.12 && (live || (intro && m >= 2)) && !(lift && m === 3)) {
      if (!intro)
        for (const pos of drive ? [0, 1, 2, 3] : m % 2 ? [0, 1.75, 2.5] : [0, 1.5, 2.25, 3.75]) {
          if (energy < 0.54 && pos % 1) continue
          note(kick, 'kit', pos, 36, 0.74, pos === 0 ? 1 : pos === 3.75 ? 0.48 : 0.82)
        }
      if (!intro)
        for (const pos of [1, 3]) {
          note(snare, 'kit', pos + 0.018, hook || drive ? 38 : 37, 0.56, hook ? 0.84 : 1)
          if (m === 3 && pos === 3) note(snare, 'kit', 3.5, 37, 0.33, 0.44, 0.25)
        }
      const step = drive && hook ? 0.25 : 0.5
      for (let pos = 0; pos < 4; pos += step) {
        if ((intro || energy < 0.6) && !(pos % 1)) continue
        const open = (pos === 3.5 && m % 2) || (drive && pos % 1 === 0.5)
        note(
          hats,
          'kit',
          pos,
          open ? 46 : 42,
          open ? 0.54 : 0.24,
          (pos % 1 === 0.5 ? 0.83 : pos % 1 ? 0.32 : 0.51) * flip,
          rand() * 0.53,
        )
      }
      if (hook && m === 0) note(hats, 'kit', 0, 49, 2, 0.81, -0.66)
    }
    if (m === 3 && b + 1 < bars && !outro) {
      air.push(
        cue('wash' + b, 'patch', round((b * 4 + 2) * beat), round(3.4 * beat), {
          velocity: soft ? 0.21 : 0.47,
          layers: [-0.77, 0.77].map((pan) => ({
            source: 'noise',
            filter: 'band',
            cutoff: [280, 780, 1800, 4500, 1260, 630],
            db: -10,
            amp: [0, 0.1, 0.29, 0.78, 0.19, 0],
            pan,
          })),
        }),
      )
    }
  }
  const fade = round(seconds - Math.min(1.23, beat * 1.7))
  for (const t of tracks)
    t.automation = [
      [fade, 0],
      [seconds, -72],
    ]
  return {
    seconds,
    bpm,
    seed,
    room: soft ? 0.925 : 0.81,
    ceiling: -1.5,
    master: 1,
    loop: false,
    tracks: tracks.filter((t) => t.cues.length),
  }
}
