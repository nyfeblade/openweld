// Everything expands to normal clips, fader envelopes and inserts. No
// hidden transport, playback callback or baked loops in a generated song.
import { cue, track, clamp, round } from './plan.js'
export const afterimage = {
  name: 'Afterimage · Acid breaks',
  bpm: 174,
  swing: 0.073,
  form: ['intro', 'verse', 'lift', 'hook', 'break', 'lift', 'hook', 'outro'],
  chords: ['Dm9', 'Bbmaj7', 'Gm9', 'A7', 'Dm9', 'Bbmaj7', 'Fmaj7', 'Cadd9'],
}
const grid = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const near = (k, center) => k + 12 * Math.round((center - k) / 12)
const note = (ch, i, center) => near(ch.root + ch.intervals[i % ch.intervals.length], center)
const kicks = [
  [0, 3, 10, 14],
  [0, 6, 9, 11],
  [0, 2, 7, 10, 15],
  [0, 3, 6, 10],
]
const hooks = [
  [
    [0, 2, 1.25],
    [1.5, 3, 0.45],
    [2, 1, 0.72],
    [2.75, 0, 0.4],
    [3.5, 2, 0.45],
  ],
  [
    [0, 3, 0.7],
    [0.75, 2, 1.2],
    [2.5, 1, 0.4],
    [3, 2, 0.76],
  ],
  [
    [0, 1, 0.8],
    [1, 0, 0.45],
    [1.75, 3, 0.7],
    [2.5, 2, 0.4],
    [3, 1, 0.85],
  ],
  [
    [0.5, 0, 0.45],
    [1, 2, 0.42],
    [1.5, 3, 0.4],
    [2, 1, 1.42],
  ],
]
export function acidBreaks({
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
}) {
  const tracks = []
  const lane = (id, name, gain, send = 0, depth = 0, extras = {}) => {
    const t = track(id, name, [], { role: 'music', gain, send, comp: 0.12, ...extras })
    if (depth) t.keyInput = { track: 'kick', depth, attack: 1.3, release: (100 * 174) / bpm }
    tracks.push(t)
    return t
  }
  const kick = lane('kick', '01 / Pressure', -1.7),
    snare = lane('snare', '02 / Wire & ghosts', 0.8, 0.086, 0, {
      inserts: [
        { type: 'transient', attack: 0.16, sustain: -0.24 },
        { type: 'lowpass', hz: 10600 },
        { type: 'bell', hz: 218, db: 2.3, q: 1.3 },
      ],
    }),
    hats = lane('tops', '03 / Nickel', -1.3, 0.08, 0, { inserts: [{ type: 'highpass', hz: 480 }] }),
    breaks = lane('cuts', '04 / Split break', -2, 0.07, 0, {
      pan: -0.13,
      inserts: [{ type: 'highpass', hz: 148 }],
    }),
    bass = lane('sub', '05 / Undertow', 0.56, 0, 0.8, { inserts: [{ type: 'lowpass', hz: 330 }] }),
    acid = lane('acid', '06 / Acid line', -1, 0.095, 0.39, {
      echo: 0.125,
      delayBeats: 0.75,
      inserts: [{ type: 'highpass', hz: 105 }],
    }),
    glass = lane('glass', '07 / Suspended glass', -5, 0.39, 0.46, {
      echo: 0.22,
      delayBeats: 0.75,
      pan: 0.29,
      low: -5,
    }),
    pad = lane('pad', '08 / Air', -6.4, 0.36, 0.56, {
      inserts: [
        { type: 'highpass', hz: 220 },
        { type: 'chorus', mix: 0.22 },
      ],
    }),
    arp = lane('arp', '09 / Seven saws', -0.9, 0.18, 0.48, {
      pan: -0.22,
      echo: 0.18,
      delayBeats: 0.75,
      inserts: [{ type: 'highpass', hz: 255 }],
    }),
    lead = lane('lead', '10 / Afterimage', 0.3, 0.29, 0.36, {
      echo: 0.24,
      delayBeats: 0.75,
      inserts: [{ type: 'highpass', hz: 190 }],
    }),
    fx = lane('cymbals', '11 / Reversals', -4, 0.39)
  const add = (lane, kind, start, length, notes, velocity, props = {}) => {
    const time = round(start * beat),
      duration = round(Math.min(seconds - time, beat * length))
    if (duration < 0.01 || !notes.some(Boolean)) return
    lane.cues.push(
      cue('p' + lane.cues.length, kind, time, duration, {
        notes,
        beats: round(Math.max(0.125, Math.min(32, length / notes.length))),
        velocity: round(clamp(velocity * (0.36 + 0.64 * energy), 0, 1.9)),
        ...props,
      }),
    )
  }
  const stumble = (lane, at, length, props) => {
    if (lane.inserts.length < 8)
      lane.inserts.push({
        type: 'glitch',
        startBeat: at,
        durationBeats: length,
        beats: 0.125,
        repeats: 4,
        fade: 2,
        ...props,
      })
  }
  for (let b = 0; b < bars; b++) {
    const start = b * 4,
      i = b % 4,
      section = b >> 2,
      part = form[section],
      last = b === bars - 1
    const intro = part === 'intro',
      half = part === 'break',
      build = part === 'lift',
      out = part === 'outro',
      hook = part === 'hook'
    const thin = intro || half || out,
      pre = i === 3 && form[section + 1] === 'hook'
    const live = !thin || (intro && i > 1) || (out && i < 2)
    const ch = harmony[(out && i > 1 ? 0 : b) % harmony.length],
      root = near(ch.root, 36)
    const lift = hook ? 0.95 : build ? 0.45 + 0.15 * i : thin ? 0.27 : 0.51
    const shuffle = (idx) => round(clamp((idx % 2 ? swing * 0.44 : 0) + rand() * 0.062 * humanize, -0.4, 0.4))
    const pattern = (t, kind, notes, velocity, levels, other = {}, at = start, length = 4) => {
      add(t, kind, at, length, notes, velocity, {
        locks: { velocity: levels.map((v) => round(v)), timing: notes.map((_, k) => shuffle(k)), ...other },
      })
    }
    // Leave the kick on the grid. Ghost notes, hats and fills can drag.
    const drum = live ? kicks[(i + (section % 3)) % 4] : [0, 10]
    const kickSteps = grid(16, (k) =>
      drum.includes(k) && !(pre && k >= 8) && !(out && i > 1) && !(intro && i === 0 && k > 0) ? 36 : 0,
    )
    add(kick, 'breakkit', start, 4, kickSteps, live ? 1.08 : 0.79, {
      locks: {
        velocity: [1, 0.6, 0.62, 0.77, 0.8, 0.65, 0.86, 0.7, 0.9, 0.82, 0.93, 0.65, 0.7, 0.75, 0.82, 0.63],
      },
    })
    if ((!intro || i > 0) && (!out || i < 2)) {
      const main = live ? [4, 12] : [8]
      const sn = grid(16, (k) => {
        if (pre && k >= 8) return 0
        if (main.includes(k)) return 38
        if (live && ([7, 13 + (i % 3)].includes(k) || (k === 2 && i % 2))) return k === 7 ? 40 : 38
        return 0
      })
      pattern(
        snare,
        'breakkit',
        sn,
        1.09,
        sn.map((_, k) => (main.includes(k) ? 1 : 0.24 + rand() * 0.16)),
      )
      const top = grid(16, (k) => {
        if (pre && k > 9) return 0
        if (!live && k % 4 !== 2) return 0
        if (k % 4 === 2) return k === 6 || hook ? 46 : 42
        if (k % 2 && rand() > 0.12 * energy) return 0
        return k % 2 ? 70 : 42
      })
      pattern(
        hats,
        'breakkit',
        top,
        0.86,
        top.map((_, k) => (k % 4 === 2 ? 0.91 : k % 2 ? 0.36 : 0.53) + rand() * 0.17),
      )
    }
    if (live) {
      const slices = grid(16, (k) => {
        if (pre && k >= 8) return 0
        if (k % 8 === 4) return hook ? 39 : 0
        if (k === 3 || k === 9) return 37
        if (k === 14) return i % 2 ? 45 : 40
        if (!thin && rand() < -0.26) return [43, 44, 56, 40][k % 4]
        return 0
      })
      pattern(
        breaks,
        'breakkit',
        slices,
        0.71,
        slices.map((_, k) => (k % 8 === 4 ? 1 : 0.5 + rand() * 0.35)),
      )
    }
    if ((i === 3 && !out && !last) || (build && i === 2)) {
      const count = pre ? 12 : 8,
        end = pre ? 3.5 : 4
      const roll = grid(count, (k) => (k % 4 === 3 ? 40 : 38))
      pattern(
        breaks,
        'breakkit',
        roll,
        0.94,
        roll.map((_, k) => 0.22 + 0.82 * ((k + 1) / count) ** 2),
        { gate: 0.91 },
        start + end - count / 8,
        count / 8,
      )
      if (!pre) stumble(snare, start + 3, 1, { repeats: 8, step: i % 2 ? 0.84 : -0.7, decay: 0.13 })
      if (pre) stumble(breaks, start + 3, 0.5, { step: 1.7 })
    }
    if (hook && i % 2 === 1) {
      const at = start + (i === 1 ? 1 : 2)
      stumble(breaks, at, 0.75, { repeats: 6, reverse: 2, step: 1.2, decay: 0.067 })
      stumble(hats, at, 1, { repeats: 4, beats: 0.0625, step: -1.5, reverse: 2 })
      if (i === 1) stumble(snare, at, 0.5, { repeats: 4, step: -1.2, decay: 0.13 })
      else stumble(arp, at + 0.25, 1.5, { repeats: 4, reverse: 2, step: -1, decay: 0.1 })
    }
    if ((i === 0 && !intro) || (hook && i === 2)) add(fx, 'breakkit', start, 2, [49], hook ? 1 : 0.74)
    if (i === 3 && !last) add(fx, 'breakkit', start + (pre ? 1.5 : 2), 2, [52], 0.91, { locks: { gate: 1 } })
    if (!last) {
      const seq = thin
        ? [[0, 3.4, root]]
        : [
            [0, 1.33, root],
            [1.5, 0.78, root],
            [2.5, 0.85, root],
            [3.5, 0.39, root + 12],
          ]
      for (const [offset, len, k] of seq) {
        if (pre && offset > 1) continue
        add(bass, hook && i % 2 ? 'reese' : 'sub', start + offset, len, [k], thin ? 0.66 : 0.94)
      }
    }
    if (!thin || (intro && i > 0) || (out && i < 2) || (half && i === 3)) {
      const a = near(root, 45),
        fifth = note(ch, 2, a + 7),
        third = note(ch, 1, a + 3)
      const riff = [a, 0, a + 12, a, 0, fifth, a, 0, a + 12, third, 0, a, 0, fifth, a + 12, 0]
      if (i % 2) {
        riff[3] = 0
        riff[7] = third
        riff[10] = fifth
        riff[11] = a + 12
        riff[15] = a
      }
      if (hook && section > 3) {
        riff[1] = a + 12
        riff[8] = fifth
        riff[12] = third
      }
      if (pre) riff.fill(0, 12)
      pattern(
        acid,
        'acid',
        riff,
        0.94,
        riff.map((_, k) => [1, 0.71, 0.89, 0.68][k % 4] + rand() * 0.13),
        {
          accent: [0.95, 0.15, 0.5, 0.17, 0.2, 0.76, 0.26, 0.2],
          slide: [0, 0, 0.42, 0, 0, 0, 0.15, 0.31, 0, 0.45, 0, 0.1, 0, 0, 0.56, 0],
          gate: [1.16, 0.72, 0.93, 0.57, 0.69, 0.81, 1.3, 0.79],
          cutoff: riff.map((_, k) =>
            round(clamp(0.065 + 0.57 * lift + 0.19 * Math.sin((k + 16 * b) * 0.15) + rand() * 0.12, 0, 1)),
          ),
          resonance: round(0.71 + 0.13 * lift),
        },
      )
      if (pre) stumble(acid, start + 2.5, 0.5, { reverse: 2, step: -1.25, decay: 0.08 })
    }
    const voicing = ch.intervals.slice(0, 4).map((_, j) => note(ch, j, [57, 61, 67, 69][j]))
    if (!last)
      for (const [j, n] of voicing.entries()) {
        add(pad, 'bloom', start, pre ? 2.4 : 4.15, [n], thin ? 0.55 : 0.33, { pan: j % 2 ? 0.12 : -0.12 })
        if (thin || i % 2 === 0) add(glass, 'tines', start + 0.02 * j, 2.5, [n + 12], thin ? 0.49 : 0.27)
      }
    if (live && !intro && !out) {
      const order = section >= 4 ? [3, 2, 0, 2, 1, 0, 2, 1] : [0, 2, 3, 2, 1, 2, 0, 3]
      const keys = grid(16, (k) =>
        (pre && k >= 12) || (!hook && k % 2 === 0) || (hook && k % 4 === 0) ? 0 : voicing[order[k % 8]] + 12,
      )
      pattern(arp, 'supersaw', keys, 0.69, [0.7, 0.62, 1, 0.7], {
        gate: 0.83,
        cutoff: round(0.27 + 0.49 * lift),
      })
    }
    const phrase = motif
      ? motif
          .filter(([at]) => Math.floor(at / 4) === i)
          .map(([at, k, len]) => [at % 4, clamp(k + transpose, 1, 120), len])
      : hooks[i].map(([at, tone, len]) => [at, note(ch, tone, 74 + (i === 2 ? 3 : 0)), len])
    if (hook || thin || (build && i < 2) || motif)
      for (const [j, [at, k, len]] of phrase.entries()) {
        if (!motif && ((last && out) || (intro && i < 2 && j % 2) || (pre && at > 1.9))) continue
        const front = hook || build
        add(lead, front ? 'supersaw' : 'mallet', start + at, len, [k], front ? 0.96 : 0.63, {
          locks: { cutoff: round(0.34 + 0.48 * lift) },
          pan: round(rand() * 0.16),
        })
        if (hook && section > 3 && j === 0)
          add(glass, 'tines', start + at, len, [Math.min(120, k + 12)], 0.45)
      }
    if (out && last && !motif) add(lead, 'mallet', start, 2, [near(ch.root, 74)], 0.53)
  }
  const used = tracks.filter((t) => t.cues.length)
  for (const t of used) {
    if (!kick.cues.length) delete t.keyInput
    t.automation = [
      [round(seconds - Math.min(1.05, beat * 2)), 0],
      [seconds, -74],
    ]
  }
  return {
    seconds,
    bpm,
    seed,
    room: 0.57,
    ceiling: -2.25,
    master: 2,
    loop: false,
    glue: 0.29,
    saturation: 0.4,
    truePeak: true,
    tracks: used,
  }
}
