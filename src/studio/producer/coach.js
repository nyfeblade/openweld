import { assert, clamp, round, compile, validateProduction } from '../plan.js'
import { mix, rate } from '../audio.js'
import { phrase, single } from '../phrase.js'
import { arrange } from '../craft.js'
import { writeEnsemble, ensembles } from './ensemble.js'
import { listen, classify, drums } from './listen.js'
import { pitch } from '../score.js'

export const axes = ['presence', 'lift', 'warmth', 'bass', 'movement', 'space']
const limit = (x, n = 1) => round(clamp(x, -n, n))
const keywords = {
  presence: [
    /forward|clearer|lead up|closer|upfront|prominent/,
    /back seat|softer lead|quieter lead|distant/,
  ],
  lift: [/bigger|soar|punch|build|anthem|lift|dramatic/, /intimate|restrained|even dynamics|calm/],
  warmth: [/warm|mellow|dark|soften/, /bright|sparkle|crisp|shimmer|airy/],
  bass: [/heavy|deep|thick|more bass|low end/, /lighter|less bass|thin|tight bass/],
  movement: [
    /lively|develop|varied|busy|rewrite|variation|playful|more movement/,
    /simpler|sparse|simplify|minimal|still|less movement/,
  ],
  space: [/spacious|lush|wide|dream|hall|more reverb/, /dry|close mic|less reverb|small room/],
}
function values(input) {
  assert(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.entries(input).every(([k, v]) => axes.includes(k) && Number.isFinite(v) && Math.abs(v) <= 1),
    'Use producer controls from −1 to 1',
  )
  return input
}
export function wishes({ direction = '', controls = {}, profile = {} } = {}) {
  assert(
    typeof direction === 'string' && direction.length <= 500,
    'Describe the mix in 500 characters or less',
  )
  const result = {}
  values(profile)
  values(controls)
  for (const k of axes) {
    const [pos, neg] = keywords[k],
      text = direction.toLowerCase()
    result[k] =
      controls[k] ?? limit((profile[k] ?? 0) + 0.74 * (neg.test(text) ? -1 : pos.test(text) ? 1 : 0))
  }
  return result
}

// Incremental pairwise preference update. A vote carries no audio or personal
// identifiers. The caller decides whether to retain the profile.
export function learn(profile, control, choice) {
  assert(['A', 'B'].includes(choice), 'Vote for A or B')
  values(profile)
  values(control)
  const next = {}
  for (const axis of axes) {
    const old = profile[axis] ?? 0,
      step = (control[axis] ?? 0) - old
    next[axis] = limit(old + (choice === 'B' ? 0.38 : -0.25) * step)
  }
  return next
}

function targetFor(style, v) {
  const [rmsDB, airDB, bassDB, presence, lift] = {
    acoustic: [-19.8, -14.5, -1, -2.1, 2.8],
    cinematic: [-21, -17, -1.6, -2.8, 3.45],
    electronic: [-17.5, -12, 1.15, -3.3, 2.55],
  }[style]
  return {
    rmsDB,
    airDB: round(airDB - v.warmth * 4.2),
    bassDB: round(bassDB + v.bass * 3.2),
    presence: round(presence + v.presence * 4.4),
    lift: round(lift + v.lift * 2.3),
  }
}
function cost(r, target) {
  let penalty = r.clipped ? 100 : 0
  penalty += Math.max(0, -r.trimDB - 1) * 0.85 + Math.max(0, Math.abs(r.balanceDB) - 2) * 0.25
  for (const [k, w] of Object.entries({ airDB: 0.43, bassDB: 0.65, presence: 1, lift: 1.4, rmsDB: 0.65 }))
    if (r[k] !== null) penalty += w * Math.max(0, Math.abs(r[k] - target[k]) - 0.18)
  return round(penalty)
}
function hear(doc, p, cache) {
  const plan = compile({ ...doc, production: p })
  const result = mix(plan, { cache })
  return { p, report: listen(plan, result, p.producerScore), audio: result.audio }
}
function openParts(p, locks) {
  const solo = p.tracks.some((t) => t.solo)
  return p.tracks.filter(
    (t) => !locks.includes(t.id) && !t.mute && (!solo || t.solo) && classify(t) !== 'other',
  )
}
const atBeat = (q, p) => (q.time * p.bpm) / 60
const isIn = (q, p, start, end) => atBeat(q, p) >= start - 0.00021 && atBeat(q, p) < end - 0.00021

// Explicit requests are authoritative. Restrict them to editable music,
// then measure that arrangement before making any automatic mix changes.
function directives(p, available, edits) {
  assert(Array.isArray(edits) && edits.length <= 24, 'Use up to 24 producer edits')
  const messages = []
  for (const edit of edits) {
    const t = available.find((t) => t.id === edit?.track)
    assert(t, 'Choose an unlocked, audible musical track')
    const { op, start = 0, end = (p.seconds * p.bpm) / 60 } = edit
    assert(
      Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        end > start &&
        end <= (p.seconds * p.bpm) / 60 + 0.001,
      'Invalid edit beat range',
    )
    if (op === 'phrase') {
      phrase(p, edit)
    } else if (op === 'replace') {
      const inside = (q) => isIn(q, p, start, end)
      const candidates = t.cues.filter(inside)
      assert(candidates.length && candidates.every(single) && !t.zones, 'Choose a range of independent notes')
      const notes = edit.notes
      assert(
        Array.isArray(notes) &&
          notes.length &&
          notes.every(
            (n) =>
              Array.isArray(n) &&
              n[0] >= start &&
              n[0] < end &&
              n[0] + n[2] <= (p.seconds * p.bpm) / 60 + 0.001,
          ),
        'Use absolute beat positions within the phrase',
      )
      const instrument = candidates[0].kind
      assert(
        candidates.every((q) => q.kind === instrument),
        'Replace one instrument at a time',
      )
      const replacement = arrange(
        { production: p },
        { action: 'compose', bpm: p.bpm, seconds: p.seconds, parts: [{ instrument, notes }], replace: true },
      ).tracks[0]
      const kept = t.cues.filter((q) => !inside(q))
      const ids = new Set(kept.map((q) => q.id))
      let serial = 0
      for (const q of replacement.cues) {
        do {
          q.id = 'revision' + serial++
        } while (ids.has(q.id))
        kept.push(q)
      }
      t.cues = kept.sort((a, b) => a.time - b.time)
    } else if (op === 'mix') {
      const { props } = edit
      assert(
        props &&
          Object.keys(props).length &&
          Object.keys(props).every((k) =>
            ['gain', 'pan', 'low', 'high', 'send', 'comp', 'echo', 'delayBeats', 'inserts'].includes(k),
          ),
        'Use fader, EQ, send, compression, echo or inserts',
      )
      Object.assign(t, structuredClone(props))
    } else throw Error('Choose phrase, replace or mix')
    messages.push(t.name + ' · ' + op + (op === 'mix' ? '' : ' at beat ' + round(start)))
  }
  validateProduction(p)
  return messages
}

// Move weak accents and reply notes while preserving downbeats. For scores
// with no harmony map use pitch classes from the phrase itself.
function develop(p, parts, v, report, changes) {
  const meta = p.producerScore
  const tagged =
    meta?.bpm === p.bpm && !report.windows[0].name.startsWith('Bars ') && Array.isArray(meta?.chords)
  for (const t of parts) {
    const role = classify(t)
    if (Math.abs(v.space) > 0.03 && role !== 'bass') {
      const target = t.mic ?? t
      target.send = round(clamp((target.send ?? 0.16) + v.space * 0.21))
    }
    if (!['lead', 'reply', 'bass'].includes(role)) continue
    let count = 0
    const notes = t.cues
      .filter((q) => single(q) && !q.mute && q.velocity !== 0 && !drums.includes(q.kind))
      .sort((a, b) => a.time - b.time)
    for (const [i, q] of notes.entries()) {
      const beat = atBeat(q, p),
        bar = Math.floor((beat + 0.06) / 4)
      const w = report.windows[Math.min(report.windows.length - 1, Math.floor((beat + 0.06) / 16))]
      const weak = (beat + 0.06) % 4 > 0.62
      const amount = v.movement
      if (!weak || !amount || i === notes.length - 1 || !i) continue
      if ((i * 7 + bar * 13) % 17 >= Math.ceil(Math.abs(amount) * 11)) continue
      if (amount < 0) {
        q.velocity = round((q.velocity ?? 0.8) * (1 + 0.77 * amount))
        q.duration = round(Math.max(0.01, q.duration * (1 + 0.27 * amount)))
      } else {
        const key = q.notes[0]
        let pool = w?.pitchClasses ?? []
        if (
          tagged &&
          typeof meta.chords[bar] === 'string' &&
          Number.isInteger(meta.transpose) &&
          Math.abs(meta.transpose) <= 12
        ) {
          const chord = pitch(meta.chords[bar], meta.transpose)
          pool = chord.intervals.map((k) => (k + chord.root) % 12)
        }
        // Never collapse an existing interval to a unison. Preserve peaks
        // and troughs and the half-step pickup to the next bass downbeat.
        const left = notes[i - 1].notes[0],
          right = notes[i + 1].notes[0]
        if (role === 'bass' && Math.abs(key - right) === 1) continue
        const gap = (k) => Math.abs(left - k) + Math.abs(right - k)
        const options = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]
          .map((n) => key + n)
          .filter(
            (k) =>
              k > 0 &&
              k <= 120 &&
              pool.includes(k % 12) &&
              k !== left &&
              k !== right &&
              (k - left) * (key - left) >= 0 &&
              (k - right) * (key - right) >= 0 &&
              (q.kind !== 'solo' || (k >= 46 && k <= 74)) &&
              (role !== 'bass' || (k >= 27 && k <= 56)) &&
              gap(k) <= gap(key) + 6,
          )
        const newKey = options.sort((a, b) => gap(a) - gap(b) || Math.abs(a - key) - Math.abs(b - key))[0]
        if (!newKey) continue
        q.notes[0] = newKey
        q.velocity = round(Math.min(1.8, (q.velocity ?? 0.8) * 1.08))
        if (q.kind === 'solo') q.art = 'slur'
        if (q.kind === 'vocal') q.target = bar % 2 ? 'oh' : 'ah'
      }
      count++
    }
    if (count) changes.push(amountLabel(v.movement) + ' ' + count + ' notes on ' + t.name)
  }
  if (Math.abs(v.space) > 0.03 && parts.some((t) => classify(t) !== 'bass'))
    changes.push(v.space > 0 ? 'Increased room sends' : 'Reduced room sends')
}
function amountLabel(m) {
  return m < 0 ? 'Softened' : 'Revoiced'
}

function adapt(p, parts, r, target, speed) {
  const changes = []
  const shift = (obj, k, v, lo, hi) => {
    const before = obj[k] ?? 0
    obj[k] = round(clamp(before + v, lo, hi))
    return round(obj[k] - before)
  }
  const db = (n) => (n > 0 ? '+' : '') + n.toFixed(1) + ' dB'
  const correct = (k, max) => (r[k] === null ? 0 : limit((target[k] - r[k]) * speed, max))
  const lead = correct('presence', 3.7),
    bass = correct('bassDB', 2.15),
    air = correct('airDB', 2.75),
    lift = correct('lift', 3)
  let hookNotes = 0
  const usable = parts.filter((t) => r.tracks.some((v) => v.id === t.id && v.rmsDB > -80))
  for (const t of usable) {
    const role = classify(t)
    if (role === 'lead' && Math.abs(lead) > 0.26)
      changes.push(t.name + ' ' + db(shift(t, 'gain', lead, -90, 24)))
    if (Math.abs(bass) > 0.27) shift(t, 'low', bass * (role === 'bass' ? 1.17 : 0.74), -24, 24)
    if (Math.abs(air) > 0.35 && role !== 'bass') shift(t, 'high', air, -24, 24)
    if (Math.abs(lift) > 0.21) {
      for (const q of t.cues) {
        if (!single(q) || q.mute) continue
        const section = r.windows[Math.floor((atBeat(q, p) + 0.06) / 16)]?.name
        if (section !== 'hook' && section !== 'verse') continue
        q.velocity = round(
          clamp((q.velocity ?? 0.8) * 10 ** ((lift * (section === 'hook' ? 0.63 : -0.37)) / 20), 0, 2),
        )
        hookNotes++
      }
    }
  }
  if (hookNotes) changes.push('Hook vs verse touch ' + db(lift))
  if (Math.abs(bass) > 0.27) changes.push('Low shelf ' + db(bass))
  if (Math.abs(air) > 0.35 && usable.some((t) => classify(t) !== 'bass'))
    changes.push('High shelf ' + db(air))
  // Keep the session master unchanged when some tracks are protected.
  if (usable.length === p.tracks.length) {
    const trim = Math.min(correct('rmsDB', 5), (p.ceiling ?? -1.2) - r.peakDB + r.trimDB)
    if (Math.abs(trim) > 0.16) changes.push('Master ' + db(shift(p, 'master', trim, -60, 18)))
    if (!p.truePeak) {
      p.truePeak = true
      changes.push('Enabled true peak limiting')
    }
  }
  return changes
}

// Pure, provider-neutral render loop. Expose both takes and the decision
// history, leaving all commit and persistence decisions to the host.
export function produce(doc, options = {}, progress = () => {}) {
  const { source = 'session', locks = [], rounds = 2, edits = [] } = options
  assert(['session', 'new'].includes(source), 'Choose new or session')
  assert(Number.isInteger(rounds) && rounds >= 0 && rounds <= 4, 'Choose 0–4 mix passes')
  const p = source === 'new' ? writeEnsemble(doc, options) : structuredClone(doc.production)
  assert(p?.tracks?.length, 'Open a music session or choose a new score')
  const ensemble = options.ensemble ?? p.producerScore?.ensemble ?? 'acoustic'
  assert(Object.hasOwn(ensembles, ensemble), 'Unknown producer style')
  assert(
    Array.isArray(locks) && locks.every((id) => p.tracks.some((t) => t.id === id)),
    'Unknown protected track',
  )
  const control = wishes(options)
  const target = targetFor(ensemble, control)
  const cache = new Map()
  const history = []
  const run = (candidate, stage) => {
    progress(stage)
    return hear(doc, candidate, cache)
  }
  const print = (take, changes, accepted, stage) => {
    history.push({
      stage,
      accepted,
      changes,
      loss: cost(take.report, target),
      metrics: Object.fromEntries(Object.keys(target).map((k) => [k, take.report[k]])),
    })
  }
  const available = openParts(p, locks)
  assert(available.length, 'Choose at least one active music track to produce')
  const first = run(p, 'Rendering original')
  assert(first.report.rmsDB > -90, 'The master is silent. Check solo, mute and fader settings.')
  print(first, [], true, 'Original')
  let best = first
  const directed = structuredClone(p),
    parts = openParts(directed, locks)

  const messages = directives(directed, parts, edits)
  const pinned = new Set(edits.map((e) => e.track))
  develop(
    directed,
    parts.filter((t) => !pinned.has(t.id)),
    control,
    first.report,
    messages,
  )
  if (messages.length) {
    best = run(directed, 'Playing new phrases')
    assert(best.report.rmsDB > -90, 'The requested arrangement would silence the master')
    print(best, messages, true, 'Direction')
  }
  for (let i = 0; i < rounds; i++) {
    const next = structuredClone(best.p)
    const available = openParts(next, [...locks, ...pinned])
    if (!available.length) break
    const changes = adapt(
      next,
      available,
      best.report,
      target,
      0.92 * Math.pow(0.65, history.at(-1).accepted ? 0 : 1),
    )
    if (!changes.length) break
    const attempt = run(next, 'Mix pass ' + (i + 1) + ' of ' + rounds)
    const keep =
      attempt.report.rmsDB > -90 &&
      attempt.report.clipped <= best.report.clipped &&
      cost(attempt.report, target) < cost(best.report, target) - 0.005
    print(attempt, changes, keep, 'Pass ' + (i + 1))
    if (keep) best = attempt
    else if (!history.at(-2).accepted) break
  }
  const recommended =
    best.report.windows.find((w) => w.name === 'hook') ??
    best.report.windows.reduce((a, b) => (a.rmsDB > b.rmsDB ? a : b))
  return {
    before: first.p,
    after: best.p,
    a: first.audio,
    b: best.audio,
    summary: {
      ensemble,
      source,
      control,
      target,
      history,
      improved: best !== first,
      start: recommended.start,
      original: first.report,
      revised: best.report,
    },
  }
}

// Equal RMS avoids voting for a take just because its master is louder.
// Preserve the true exported levels and all relative dynamics.
export function matchGains({ original, revised }) {
  const quieter = Math.min(original.rmsDB, revised.rmsDB)
  return [original, revised].map((r) => 10 ** ((quieter - r.rmsDB) / 20))
}
export function excerpt(take, start = take.summary.start, seconds = 5) {
  assert(
    Number.isFinite(seconds) &&
      seconds >= 0.25 &&
      seconds <= 8 &&
      Number.isFinite(start) &&
      start >= 0 &&
      start < take.summary.original.seconds,
    'Choose a point inside the take and 0.25–8 seconds per side',
  )
  const begin = Math.floor(rate * start) * 2
  const n = Math.min(take.a.length - begin, Math.round(seconds * rate) * 2)
  const gap = Math.round(rate * 0.35) * 2
  const audio = new Float32Array(n * 2 + gap),
    gains = matchGains(take.summary)
  for (const [idx, src] of [take.a, take.b].entries()) {
    for (let j = 0; j < n; j++) {
      const fade = Math.min(1, (j >> 1) / 240, ((n - 1 - j) >> 1) / 240)
      audio[idx * (n + gap) + j] = src[begin + j] * gains[idx] * fade
    }
  }
  return { audio, seconds: round(n / (rate * 2)), start }
}

// An audio-capable host can feed back phrase edits and mix controls after
// hearing actual samples. A text host can use the same API with summaries.
export async function conduct(doc, initial, critic, turns = 2) {
  assert(
    typeof critic === 'function' && Number.isInteger(turns) && turns > 0 && turns <= 6,
    'Provide a critic and 1–6 turns',
  )
  let take = produce(doc, initial)
  const log = []
  for (let i = 0; i < turns; i++) {
    const clip = excerpt(take, initial.start, initial.seconds)
    const response = await critic({
      turn: i + 1,
      summary: structuredClone(take.summary),
      sampleRate: rate,
      channels: 2,
      ...clip,
    })
    assert(response && ['A', 'B'].includes(response.choice), 'Critic must choose A or B')
    log.push({ summary: take.summary, choice: response.choice })
    const chosen = response.choice === 'A' ? take.before : take.after
    if (!response.revise || i + 1 === turns) return { production: chosen, log }
    take = produce(
      { ...doc, production: chosen },
      {
        ensemble: take.summary.ensemble,
        profile: initial.profile,
        ...response.revise,
        source: 'session',
        locks: [...new Set([...(initial.locks ?? []), ...(response.revise.locks ?? [])])],
      },
    )
  }
}
