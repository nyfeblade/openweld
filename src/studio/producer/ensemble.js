import { pitch, voicing } from '../score.js'
import { random } from '../synth.js'
import { assert, clamp, round, track, cue, production, validateProduction } from '../plan.js'

export const ensembles = {
  acoustic: { name: 'Midnight ensemble', bpm: 94, lead: 'solo', swing: 0.19 },
  cinematic: { name: 'Chamber score', bpm: 78, lead: 'grand', swing: 0.035 },
  electronic: { name: 'Electronic pulse', bpm: 122, lead: 'prism', swing: 0.058 },
}
export const leads = ['grand', 'solo', 'wire', 'vocal', 'prism', 'felt', 'mallet', 'tines']
const chart = {
  intro: ['Am9', 'Fmaj7', 'Cmaj9', 'G6'],
  verse: ['Am9', 'Em7', 'Fmaj9', 'Cmaj9'],
  lift: ['Dm9', 'Em7', 'Fmaj9', 'E7sus4'],
  hook: ['Fmaj9', 'Cmaj9', 'G6', 'Am9'],
  break: ['Dm9', 'Fmaj7', 'Am7', 'E7'],
  outro: ['Fmaj9', 'Dm9', 'G7sus4', 'Cmaj9'],
}
export const sections = Object.keys(chart)
const arc = { intro: 0.57, verse: 0.76, lift: 0.86, hook: 0.94, break: 0.61, outro: 0.63 }
const roles = {
  grand: 'Grand piano',
  solo: 'Tenor sax',
  vocal: 'Vowel solo',
  wire: 'Picked string',
  prism: 'Prism',
  felt: 'Felt keys',
  tines: 'Electric piano',
  mallet: 'Mallet',
}
const nearest = (chord, key) =>
  chord.intervals
    .map((i) => chord.root + i + 12 * Math.round((key - chord.root - i) / 12))
    .sort((a, b) => Math.abs(key - a) - Math.abs(key - b))[0]
const steps = [0, 2, 4, 5, 7, 9, 11]
const degree = (i) => 60 + 12 * Math.floor(i / 7) + steps[((i % 7) + 7) % 7]

// A recurring cell has an independent rhythm and contour. Phrase endings
// answer the previous bar. Strong beats are voiced against the local chord.
function motifFor(rand) {
  const pick = (a) => a[Math.floor((rand() + 0.5) * a.length)]
  const rhythm = pick([
    [0, 0.75, 1, 2.5],
    [0.5, 1, 1.75, 2.5],
    [0, 1.5, 2, 2.75],
    [0.25, 1, 1.5, 2.25],
  ])
  const start = pick([0, 1, 2, 4]),
    a = pick([1, 2, 3]),
    b = pick([-2, -1, 1, 2])
  const notes = []
  for (let j = 0; j < 4; j++) {
    const contour = [
      [0, a, a + b, a - 1],
      [a - 1, 0, -2],
      [0, a, a + b, a + 2],
      [a + 1, 1, 0],
    ][j]
    const times = j % 2 ? (j === 1 ? [0, 1.25, 1.75] : [0, 0.75, 1.5]) : rhythm
    for (let i = 0; i < times.length; i++) {
      const span = (times[i + 1] ?? (j % 2 ? 3.08 : 3.83)) - times[i]
      notes.push([j * 4 + times[i], degree(start + contour[i]), round(span * (0.79 + rand() * 0.29))])
    }
  }
  return notes
}

export function writeEnsemble(doc, opts = {}) {
  const {
    ensemble = 'acoustic',
    seed = 767,
    transpose = 0,
    form = ['intro', 'verse', 'lift', 'hook', 'break', 'hook', 'outro'],
    chords,
  } = opts
  assert(Object.hasOwn(ensembles, ensemble), 'Choose acoustic, cinematic or electronic')
  const def = ensembles[ensemble],
    { lead = def.lead, bpm = def.bpm, swing = def.swing } = opts
  assert(leads.includes(lead), 'Choose a supported lead instrument')
  assert(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295, 'Use an unsigned 32-bit seed')
  assert(Number.isInteger(transpose) && Math.abs(transpose) <= 12, 'Transpose up to one octave')
  assert(
    Number.isFinite(bpm) && bpm >= 30 && bpm <= 240 && Number.isFinite(swing) && swing >= 0 && swing <= 0.6,
    'Check tempo and swing',
  )
  assert(
    Array.isArray(form) && form.length > 0 && form.length <= 12 && form.every((k) => sections.includes(k)),
    'Choose 1–12 four-bar sections',
  )
  if (chords !== undefined)
    assert(Array.isArray(chords) && chords.length > 0 && chords.length <= 48, 'Supply 1–48 chords')
  const rand = random(seed)
  const motif = opts.motif ?? motifFor(rand)
  assert(
    Array.isArray(motif) &&
      motif.length > 0 &&
      motif.length <= 48 &&
      motif.every(
        (n) =>
          Array.isArray(n) &&
          n.length === 3 &&
          n.every(Number.isFinite) &&
          n[0] >= 0 &&
          n[0] < 16 &&
          Number.isInteger(n[1]) &&
          n[1] >= 13 &&
          n[1] <= 108 &&
          n[2] >= 0.08 &&
          n[2] <= 8,
      ),
    'Supply [beat within 16, MIDI key 13–108, length in beats] for the theme',
  )
  const unit = 60 / bpm,
    bars = form.length * 4,
    seconds = round(bars * 4 * unit + 1.55)
  assert(seconds <= 180, 'Shorten the form or raise the tempo to stay under three minutes')
  const club = ensemble === 'electronic',
    film = ensemble === 'cinematic',
    jazz = ensemble === 'acoustic'
  const p = structuredClone(doc.production ?? production(doc))
  delete p.mixScenes
  delete p.liveRoom
  Object.assign(p, {
    seconds,
    bpm,
    seed,
    tracks: [],
    loop: false,
    room: film ? 0.47 : 0.27,
    master: 0,
    ceiling: -1.35,
    truePeak: true,
    glue: club ? 0.42 : 0.17,
    saturation: club ? 0.19 : 0.065,
    spill: jazz ? 0.15 : 0,
  })
  if (!club) p.liveRoom = { size: film ? 1.38 : 1.02, decay: film ? 1.9 : 1.03, lowCut: 126, width: 1.17 }
  function channel(id, name, gain, pan, send, props = {}) {
    const t = track(id, name, [], {
      role: 'music',
      gain,
      pan,
      send: club ? send : 0.045,
      comp: 0.17,
      ...(!club ? { mic: { send, position: pan * 1.65, depth: 0.38 }, tape: 0.12, texture: 0.77 } : {}),
      ...props,
    })
    p.tracks.push(t)
    return t
  }
  const main = channel(
    'theme',
    roles[lead],
    { solo: -1.5, grand: 1, vocal: -3, wire: -1, prism: -6 }[lead] ?? -3,
    0.045,
    0.265,
    { low: -1.6, ...(club ? { echo: 0.22, delayBeats: 0.75 } : {}) },
  )
  const keys = channel('harmony', club ? 'Electric piano' : 'Piano / chords', club ? -7 : -2.1, -0.205, 0.2, {
    resonance: 0.36,
    low: -2.8,
  })
  const line = channel('reply', lead === 'wire' ? 'Bell answers' : 'String answers', -1.8, 0.31, 0.34, {
    echo: 0.125,
    delayBeats: 0.75,
  })
  const bass = channel('bass', club ? 'Sub bass' : 'Double bass', club ? -6 : -2, 0, 0.088, { comp: 0.28 })
  const drums = channel(
    'rhythm',
    club ? 'Break kit' : 'Studio kit',
    film ? -5 : club ? -4 : -1.75,
    -0.015,
    0.13,
  )
  const bed = channel('air', club ? 'Bloom' : 'Chamber strings', -10, 0.04, 0.39, { low: -3.2 })
  if (club) bass.keyInput = { track: drums.id, depth: 0.275, attack: 4, release: 111 }
  const progress = form.flatMap((s, i) =>
    chart[s].map((name, j) => (chords ? chords[(4 * i + j) % chords.length] : name)),
  )
  const harmony = progress.map((s) => pitch(s, transpose))
  const hookAt = form.indexOf('hook')
  let prev, lastMelody
  for (let bar = 0; bar < bars; bar++) {
    const section = form[bar >> 2],
      m = bar % 4,
      end = bar === bars - 1,
      hook = section === 'hook',
      hush = section === 'break' || section === 'intro',
      out = section === 'outro'
    const lift = section === 'lift',
      returning = hook && bar >> 2 > hookAt
    const weight = arc[section] * (1 + 0.038 * m) * (returning ? 1.07 : 1)
    const chord = harmony[bar],
      next = harmony[(bar + 1) % bars]
    const notes = voicing(chord, prev)
    prev = notes
    const pulse = rand() * (club ? 0.003 : 0.013)
    function play(lane, kind, pos, key, len, v, extra = {}) {
      const loose = (lane === drums ? 0.28 : 1) * (club ? 0.005 : 0.016) * rand()
      const time = round(
        Math.max(0, (bar * 4 + pos + (pos % 1 === 0.5 ? swing * 0.5 : 0)) * unit + pulse + loose),
      )
      const duration = round(Math.min(len * unit, seconds - time - 0.25))
      if (duration < 0.018) return
      lane.cues.push(
        cue('e' + lane.cues.length, kind, time, duration, {
          notes: [clamp(key, 1, 120)],
          beats: round(clamp(len, 0.125, 32)),
          velocity: round(clamp(v * weight * (1 + rand() * 0.085), 0.03, 1.5)),
          ...extra,
        }),
      )
    }
    let phrase = motif.filter((n) => Math.floor(n[0] / 4) === m).sort((a, b) => a[0] - b[0])
    if (!opts.motif) {
      if (hush || out) phrase = phrase.filter((_, i) => i % 2 === 0)
      if (end) phrase = [[0, 72, 3.11]]
    }
    let release = 0,
      accent = 0
    for (let [i, [pos, n, gate]] of phrase.entries()) {
      pos %= 4
      const destination = n + transpose + (hook ? 5 : lift ? m : out ? -2 : 0)
      let key = opts.motif ? n + transpose : nearest(chord, destination)
      if (!opts.motif && pos % 1 && gate < 0.64 && !lift) {
        // Keep passing tones diatonic as the hook climbs.
        if (!chords && ![0, 2, 4, 5, 7, 9, 11].includes((destination - transpose) % 12)) key = destination + 1
        else if (!chords) key = destination
      }
      if (!opts.motif && i && key === lastMelody && gate > 0.41) {
        const alt = nearest(chord, key + (i % 2 ? 3 : -3))
        if (Math.abs(alt - key) <= 5) key = alt
      }
      if (!opts.motif && end) key = chord.root + 12 * Math.round((70 - chord.root) / 12)
      if (!opts.motif && returning && i === 1) key = nearest(chord, key + 3)
      if (!opts.motif && (lead === 'solo' || lead === 'vocal')) {
        const high = lead === 'solo' ? 74 : 72,
          low = lead === 'solo' ? 48 : 53
        const inRange = chord.intervals
          .flatMap((k) => [12, 24, 36, 48].map((o) => chord.root + o + k))
          .filter((k) => k >= low && k <= high)
        if (key > high || key < low) key = inRange.sort((a, b) => Math.abs(a - key) - Math.abs(b - key))[0]
      }
      if (!i) accent = pos
      let expr = {}
      if (lead === 'solo')
        expr = {
          art: !i
            ? 'tongue'
            : m === 3 && i === phrase.length - 1 && gate > 0.65 && !end
              ? 'fall'
              : gate < 0.4
                ? 'ghost'
                : 'slur',
          bend: i ? 0 : -24,
          glide: 0.073,
        }
      if (lead === 'vocal')
        expr = {
          syllable: hook ? 'ah' : i ? 'oo' : 'mm',
          target: gate > 0.8 ? 'oh' : i ? 'oo' : 'ah',
          vibrato: hook ? 0.56 : 0.32,
          breath: 0.34,
          bend: i && lastMelody ? clamp((lastMelody - key) * 33, -108, 108) : -28,
        }
      if (lead === 'grand') expr = { pedal: 0.102 }
      play(main, lead, pos, key, gate, i === 0 ? 0.94 : 0.8, expr)
      lastMelody = key
      release = Math.max(release, pos + gate)
    }
    // The accompaniment responds to the performed phrase, including user motifs.
    const attack = accent < 0.3 && !end && !hush ? 0.5 : 0
    for (const [j, key] of notes.entries()) {
      play(
        keys,
        club ? 'tines' : 'grand',
        attack + j * 0.019,
        key,
        end ? 3.68 : film ? 2.88 : 1.43,
        0.53 + 0.045 * j,
        club ? {} : { pedal: 0.19 },
      )
      if (!end && !hush && !out && release < 3.2)
        play(keys, club ? 'tines' : 'grand', Math.max(2.5, release) + j * 0.014, key, 0.53, 0.39)
      if ((film || hook || lift || out) && j !== 0)
        play(bed, club ? 'bloom' : 'bow', 0, key + (j === 1 ? -12 : 0), 3.97, 0.48)
    }
    if (!end && release < 3.37) {
      const from = Math.ceil((release + 0.035) * 4) / 4
      const response = nearest(chord, (lastMelody ?? 65) + (m % 2 ? -5 : 5))
      const inst = lead === 'wire' ? 'mallet' : 'wire'
      play(line, inst, from, response, 0.92, 0.77, { pick: 0.18, damping: 0.255 })
      if (from <= 3.25) play(line, inst, from + 0.42, nearest(next, response - 4), 0.64, 0.58)
    }
    const root = chord.root < 29 ? chord.root + 12 : chord.root
    const anchor = club ? 'sub' : 'upright'
    play(bass, anchor, 0, root, end || hush || out ? 3.68 : 1.37, 0.85)
    if (!end && !hush && !out) {
      play(bass, anchor, club ? 1.5 : 2, root + (m % 2 ? 12 : 7), 0.72, 0.65)
      const dest = next.root < 29 ? next.root + 12 : next.root
      play(bass, anchor, 3.5, dest + (root < dest ? -1 : 1), 0.39, 0.58, club ? {} : { art: 'mute' })
    }
    if (!end && (!hush || m > 1) && (!out || m < 2)) {
      const hit = (at, k, v) => play(drums, club ? 'breakkit' : 'studioKit', at, k, 0.31, v)
      for (const t of club ? [0, 1, 2, 3] : [0, m % 2 ? 2.5 : 2]) hit(t, 36, 0.85)
      if (!hush && !out) for (const t of [1, 3]) hit(t, hook || club ? 38 : 37, 0.62)
      for (let i = 0; i < (film ? 4 : 8); i++)
        hit(i * (film ? 1 : 0.5), hook && !club ? 51 : 42, i % 2 ? 0.33 : 0.42)
      if (m === 3 && !out && release < 3.4) {
        hit(3.5, 38, 0.37)
        hit(3.75, 48, 0.45)
      }
      if (!m && hook) hit(0, 49, 0.48)
    }
  }
  p.tracks = p.tracks.filter((t) => t.cues.length)
  p.producerScore = {
    ensemble,
    lead,
    seed,
    bpm,
    form: [...form],
    chords: progress,
    transpose,
    motif: structuredClone(motif),
  }
  return validateProduction(p)
}
