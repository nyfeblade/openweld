import { rate, audioReport } from '../audio.js'
import { stepAt } from '../sequence.js'
import { melodic, round, clamp } from '../plan.js'
import { sections } from './ensemble.js'

export const drums = ['studioKit', 'kit', 'drums', 'breakkit']
const db = (x) => round(10 * Math.log10(Math.max(1e-12, x)))
const mean = (values) => values.reduce((s, n) => s + n, 0) / Math.max(values.length, 1)
export const classify = (t) => {
  if (t.role === 'dialogue' || t.role === 'effects') return 'other'
  const q = t.cues.find((c) => melodic.includes(c.kind))
  if (!q) return t.role === 'music' ? 'bed' : 'other'
  if (drums.includes(q.kind)) return 'drums'
  if (['bass', 'sub', 'reese', 'upright'].includes(q.kind) || /bass|low$/i.test(t.id)) return 'bass'
  if (['vocal', 'solo'].includes(q.kind) || /theme|melody|lead|solo|tenor/i.test(t.id)) return 'lead'
  if (/reply|answer/i.test(t.id)) return 'reply'
  return 'bed'
}
// Collapse repeated patterns and single-note cues to the same attack grid.
// Window boundaries use the nearest sixteenth for humanised downbeats.
function countNotes(track, plan, windows) {
  const keys = new Set(),
    role = classify(track),
    isKit = role === 'drums'
  let count = 0
  for (const q of track.cues) {
    if (!melodic.includes(q.kind) || q.mute || q.velocity === 0 || q.art === 'noise' || q.art === 'release')
      continue
    const length = ((q.beats ?? (q.kind === 'pad' ? 4 : 1)) * 60) / plan.bpm
    const notes =
      q.notes ?? (['pad', 'bass'].includes(q.kind) ? [38, 34, 41, 36] : [62, 69, 65, 69, 60, 65, 64, 57])
    const end = Math.min(plan.seconds, q.time + q.duration)
    for (let i = 0; q.time + i * length < end - 0.000051 && (q.repeat || i < notes.length); i++) {
      const key = notes[i % notes.length]
      if (!key) continue
      const mod = stepAt(q.locks, i, length)
      const time = Math.max(0, q.time + (i + mod.timing) * length)
      if (!mod.velocity || time >= end) continue
      const w = windows[Math.min(windows.length - 1, Math.floor(((time * plan.bpm) / 60 + 0.07) / 16))]
      w.onsets++
      count++
      const k = clamp(Math.round(key + (q.pitch ?? 0)), 1, 127)
      keys.add(k)
      if (!isKit) w.classes[k % 12]++
      if (role === 'lead') {
        w.lead.push(k)
        w.occupied += Math.min(length * (mod.gate ?? 1), end - time)
      }
    }
  }
  return { onsets: count, pitches: keys.size }
}

// Evaluate post-master PCM. Measure both channels independently so a wide
// stereo image cannot make the bass or treble vanish from the estimate.
export function listen(plan, render, score) {
  const info = audioReport(plan, render),
    song = render.audio,
    span = 960 / plan.bpm
  const tagged =
    score?.bpm === plan.bpm &&
    Array.isArray(score.form) &&
    score.form.length > 0 &&
    score.form.length <= 12 &&
    score.form.every((v) => sections.includes(v)) &&
    Math.abs(score.form.length * span + 1.55 - plan.seconds) < 0.01
  const count = tagged ? score.form.length : Math.max(1, Math.ceil(plan.seconds / span - 0.001))
  const windows = Array.from({ length: count }, (_, i) => ({
    name: tagged
      ? score.form[i]
      : 'Bars ' + (i * 4 + 1) + '–' + Math.min(i * 4 + 4, Math.ceil((plan.seconds / span) * 4)),
    bar: i * 4 + 1,
    start: round(i * span),
    end: round(i === count - 1 ? plan.seconds : (i + 1) * span),
    onsets: 0,
    lead: [],
    classes: Array(12).fill(0),
    occupied: 0,
  }))
  const tracks = info.tracks.map((t) => {
    const source = plan.tracks.find((v) => v.id === t.id)
    return { ...t, role: classify(source), ...(t.active ? countNotes(source, plan, windows) : {}) }
  })
  let lo = 0,
    mid = 0,
    hi = 0
  const f = 1 - Math.exp((-Math.PI * 2 * 180) / rate),
    g = 1 - Math.exp((-Math.PI * 2 * 3800) / rate)
  const a = [0, 0],
    b = [0, 0]
  for (const w of windows) {
    let power = 0,
      peak = 0,
      short = 0,
      max = 0
    const start = Math.round(w.start * rate) * 2,
      end = w === windows.at(-1) ? song.length : Math.round(w.end * rate) * 2
    for (let i = start; i < end; i++) {
      const v = song[i],
        ch = i & 1,
        sq = v * v
      a[ch] += f * (v - a[ch])
      b[ch] += g * (v - b[ch])
      lo += a[ch] ** 2
      mid += (b[ch] - a[ch]) ** 2
      hi += (v - b[ch]) ** 2
      power += sq
      peak = Math.max(peak, sq)
      short += sq
      if ((i - start + 1) % 9600 === 0) {
        max = Math.max(max, short / 9600)
        short = 0
      }
    }
    w.rmsDB = db(power / Math.max(1, end - start))
    w.peakDB = db(peak)
    w.max100msDB = db(Math.max(max, short / 9600))
    w.leadKeys = new Set(w.lead).size
    w.leadOccupancy = round(clamp(w.occupied / (w.end - w.start)))
    w.pitchClasses = w.classes
      .map((v, i) => [i, v])
      .filter((x) => x[1])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map((x) => x[0])
    delete w.classes
    delete w.occupied
    w.lead = w.lead.slice(0, 24)
  }
  const bassDB = round(db(lo) - db(mid)),
    airDB = round(db(hi) - db(mid))
  const live = tracks.filter((t) => t.active && t.rmsDB > -80 && t.role !== 'other')
  const lead = live.filter((t) => t.role === 'lead'),
    bed = live.filter((t) => t.role !== 'lead')
  const bus = (ts) => db(ts.reduce((s, t) => s + 10 ** (t.rmsDB / 10), 0))
  const presence = lead.length && bed.length ? round(bus(lead) - bus(bed)) : null
  const loud = windows.filter((w) => w.rmsDB > -70)
  const hooks = loud.filter((w) => w.name === 'hook'),
    verses = loud.filter((w) => w.name === 'verse')
  const lift =
    hooks.length && verses.length
      ? round(mean(hooks.map((w) => w.rmsDB)) - mean(verses.map((w) => w.rmsDB)))
      : null
  const findings = info.issues.slice()
  if (lift !== null && lift < 1.5) findings.push('Hooks rise less than 1.5 dB above the verses.')
  if (presence !== null && presence < -7)
    findings.push('The lead sits more than 7 dB below the combined backing tracks.')
  if (bassDB > 4) findings.push('Strong low end. Check how the bass and kick overlap.')
  if (airDB > -4) findings.push('Bright upper register. Listen to cymbals and lead attacks.')
  for (const w of windows) {
    if (w.lead.length >= 6 && w.leadKeys <= 2)
      findings.push('Bar ' + w.bar + ' starts a phrase with very little pitch movement.')
    if (w.leadOccupancy > 0.92)
      findings.push('Bar ' + w.bar + ' starts a sustained lead passage with little room for a response.')
  }
  return {
    seconds: plan.seconds,
    bpm: plan.bpm,
    peakDB: info.peakDB,
    rmsDB: info.rmsDB,
    clipped: info.clipped,
    trimDB: info.trimDB,
    correlation: info.correlation,
    balanceDB: info.balanceDB,
    bassDB,
    airDB,
    presence,
    lift,
    tracks,
    windows,
    findings,
  }
}
