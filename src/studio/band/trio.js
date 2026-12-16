import { assert, round, track, cue, clamp } from '../plan.js'
import { drummer } from '../drummer.js'
import { bassist } from '../bassist.js'
import { chart as coastChanges, players } from './quartet.js'
import { pianist } from './pianist.js'
const verse = ['Fm9', 'Bbm9', 'Eb9', 'Abmaj9', 'Dbmaj9', 'Gm7b5', 'C7', 'Fm9']
const changes = {
  intro: ['Fm9', 'Dbmaj9', 'Abmaj9', 'C7'],
  verse,
  solo: verse,
  lift: ['Bbm9', 'Cm7', 'Dbmaj9', 'C7sus4'],
  hook: ['Dbmaj9', 'Eb9', 'Cm7', 'Fm9', 'Bbm9', 'Eb9', 'Abmaj9', 'C7'],
  break: ['Fm9', 'Fm9', 'Bbm9', 'C7'],
  outro: ['Dbmaj9', 'C7', 'Fm9', 'Bb9', 'Bbm9', 'C7'],
  end: ['Fm9'],
}
export const trio = {
  name: 'The Last Booth · Studio trio',
  bpm: 88,
  swing: 0.22,
  form: [
    'intro',
    'verse',
    'verse',
    'lift',
    'hook',
    'hook',
    'break',
    'solo',
    'solo',
    'hook',
    'hook',
    'outro',
    'outro',
  ],
  chords: verse,
}
function chart(form, custom, parse, amount, progression) {
  const bars = []
  let hooks = 0
  for (let i = 0; i < form.length;) {
    const name = form[i]
    let sections = 1
    while (form[i + sections] === name) sections++
    if (name === 'hook') hooks++
    const coda = name === 'outro' && i + sections === form.length
    const length = sections * 4,
      play = length - (coda ? 2 : 0)
    for (let j = 0; j < length; j++) {
      const section = j >= play ? 'end' : name
      const index = j >= play ? j - play : j,
        count = j >= play ? 2 : play
      const u = index / Math.max(1, count - 1)
      const feel = {
        intro: 0.06 + 0.23 * u,
        verse: 0.47 + 0.08 * u,
        lift: 0.55 + 0.25 * u,
        hook: (hooks > 1 ? 0.93 : 0.81) - 0.045 * Math.cos(6 * u),
        break: 0.14 + 0.15 * u,
        solo: 0.58 + 0.24 * u,
        outro: 0.45 - 0.31 * u,
        end: 0.19,
      }[section]
      const energy = clamp(feel * amount)
      const options = progression[section]
      const chord = custom ? custom[bars.length % custom.length] : parse(options[index % options.length])
      bars.push({ ...chord, energy, index, count, section })
    }
    i += sections
  }
  return bars
}
// Shared pulse with correlated tempo fluctuations, pickups and phrase
// endings. Independent hands and feet are placed on the same clock.
export function pulseMap(bars, bpm, humanize, rand) {
  const beat = 60 / bpm,
    edges = [0.24]
  let drift = 0
  for (const b of bars) {
    for (let k = 0; k < 4; k++) {
      drift = 0.81 * drift + 0.006 * rand()
      const rit = b.section === 'end' ? 0.15 : b.section === 'outro' ? 0.18 * (b.index / b.count) ** 3 : 0
      const cadence = b.index % 4 === 3 && k === 3 ? 0.027 : 0
      const pace = (0.5 - b.energy) * 0.044 + drift + rit + cadence + 0.004 * rand()
      edges.push(edges.at(-1) + beat * (1 + pace * humanize))
    }
  }
  return (pos) => {
    const i = clamp(Math.floor(pos), 0, edges.length - 2)
    return edges[i] + (pos - i) * (edges[i + 1] - edges[i])
  }
}
export function playTrio(opts, parse, voicing) {
  const { bpm, form, humanize, rand, seed, energy, swing, transpose, motif, custom } = opts
  const live = opts.style === 'quartet'
  const bars = chart(form, custom, parse, energy, live ? coastChanges : changes)
  const secondsAt = pulseMap(bars, bpm, humanize, rand)
  const seconds = round(secondsAt(bars.length * 4) + 1.7)
  assert(seconds <= 180, 'Leave time for the final pedal release. Use fewer sections or a faster tempo.')
  const { left, right, horn } = live ? players(bars, opts, voicing) : pianist(bars, { ...opts, rand })
  const drum = drummer(bars, { seed, swing, humanize })
  const bass = bassist(bars, { seed, swing, humanize })
  const grit = opts.grit ?? 0.79
  assert(Number.isFinite(grit) && grit >= 0 && grit <= 1, 'Use grit from 0 to 1')
  const channels = []
  function mic(id, name, kind, events, gain, pan, send, position, depth, tape, settings = {}) {
    const cues = []
    for (const event of events.sort((a, b) => a.at - b.at)) {
      const { at, key, velocity, duration = 0.17, until } = event
      const time = round(Math.max(0, secondsAt(at)))
      const len = round(Math.min(seconds - time, secondsAt(at + duration) - time))
      if (len < 0.01 || !velocity) continue
      const props = {
        notes: [key],
        beats: clamp(round((len * bpm) / 60), 0.125, 32),
        velocity: round(velocity),
      }
      for (const k of ['art', 'bend', 'glide', 'cents', 'pan', 'pedalUp', 'pedalDown'])
        if (event[k] !== undefined && event[k] !== false) props[k] = event[k]
      if (until && secondsAt(until) > time + len) props.pedal = round(secondsAt(until) - time - len)
      cues.push(cue('n' + cues.length, kind, time, len, props))
    }
    if (!cues.length) return
    // The ensemble breathes together through a turnaround. Write
    // automation against the performed beat clock, not grid seconds.
    const rides = live
      ? bars.map(({ section, energy }, i) => [
          round(secondsAt(i * 4)),
          round(
            {
              intro: -3.1,
              verse: -1.7,
              break: -4.7,
              solo: -0.8,
              lift: -1.1,
              hook: 0,
              outro: -2.1,
              end: -3.2,
            }[section] +
              (energy - 0.6) * 1.45,
          ),
        ])
      : []
    channels.push(
      track(id, name, cues, {
        role: 'music',
        gain,
        pan,
        send: 0,
        comp: 0.18,
        texture: round(0.6 + grit * 1.26),
        tape: round(tape * grit),
        mic: { send, position, depth },
        automation: [...rides, [round(seconds - 0.93), rides.at(-1)?.[1] ?? 0], [seconds, -80]],
        ...settings,
      }),
    )
  }
  mic('melody', 'Grand / treble', 'grand', right, 1.55, -0.066, 0.22, -0.15, 0.36, 0.47, { low: -1.3 })
  mic('changes', 'Grand / left hand', 'grand', left, -0.88, -0.162, 0.19, -0.29, 0.39, 0.5, {
    inserts: [{ type: 'highpass', hz: 63 }],
  })
  mic('upright', 'Upright / bridge', 'upright', bass, -1.25, 0.012, 0.12, 0.03, 0.54, 0.56, {
    comp: 0.29,
    inserts: [{ type: 'highpass', hz: 32 }],
  })
  const drums = (...keys) => drum.filter((e) => keys.includes(e.key))
  mic('kick', 'Kit / kick', 'studioKit', drums(36), -1.2, 0.01, 0.112, 0.14, 0.7, 0.67)
  mic(
    'shells',
    'Kit / snare & toms',
    'studioKit',
    drums(37, 38, 39, 40, 43, 48),
    -1.18,
    -0.045,
    0.21,
    0.13,
    0.71,
    0.7,
    { low: -0.7 },
  )
  mic(
    'metal',
    'Kit / cymbals',
    'studioKit',
    drums(23, 42, 44, 46, 49, 51, 53),
    0.48,
    0.02,
    0.21,
    0.37,
    0.74,
    0.43,
    { inserts: [{ type: 'highpass', hz: 200 }] },
  )
  if (live) {
    for (const channel of channels) {
      if (channel.id === 'changes' || channel.id === 'melody') {
        channel.pan -= 0.098
        channel.resonance = 0.48
        channel.gain -= channel.id === 'changes' ? 1.55 : 0.5
      }
    }
    mic('tenor', 'Tenor / ribbon', 'solo', horn, -1.55, 0.143, 0.256, 0.29, 0.29, 0.41, {
      comp: 0.27,
      inserts: [{ type: 'highpass', hz: 99 }],
    })
  }
  return {
    ...(live ? { spill: 0.33 } : {}),
    bpm,
    seconds,
    seed,
    room: 0.44,
    liveRoom: {
      size: 0.91,
      decay: 1.09,
      damping: 0.48,
      width: 1.08,
      predelay: 7,
      lowCut: 125,
      balance: 0.54,
    },
    loop: false,
    tracks: channels,
    master: 6,
    ceiling: -1.8,
    glue: 0.42,
    saturation: 0.47,
    truePeak: true,
  }
}
