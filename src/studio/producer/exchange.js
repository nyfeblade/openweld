import { assert, round } from '../plan.js'
import { single } from '../phrase.js'
import { wishes } from './coach.js'

// Plain text is the lowest common denominator. Keep the exchange independent
// of a network, API key, vendor SDK, or particular model's tool schema.
export function brief(pair, position = 0) {
  const info = pair?.summary
  const common = [
    'You are arranging an editable piece in OpenWeld. Return one JSON object only.',
    'Prefer an intentional musical change over maximizing loudness. Follow the user’s brief.',
    'controls are signed numbers from -1 to 1. Use presence for lead balance, warmth for softer highs, bass for low end, lift for hook versus verse, movement for more varied pitches or simpler phrasing, and space for room sends.',
    'Mix passes run after explicit edits. rounds is an integer from 0 to 4. Choose 0 for exact changes only.',
  ]
  if (!pair)
    return [
      ...common,
      'Write a new composition. Allowed ensembles are acoustic, cinematic and electronic. Leads include grand, solo (tenor), wire (plucked string), vocal (synthetic vowels), mallet, prism, tines and felt.',
      'Each form item is four bars. Use intro, verse, lift, hook, break or outro. Keep the full song under 178 seconds. Use one chord name per bar. Motif notes use [position in beats from 0 to under 16, MIDI key, duration in beats].',
      'For example, ' +
        JSON.stringify({
          ensemble: 'acoustic',
          lead: 'solo',
          bpm: 96,
          seed: 201,
          form: ['verse', 'hook', 'outro'],
          chords: ['Am9', 'Fmaj7', 'Cmaj9', 'G6'],
          motif: [
            [0, 64, 1],
            [1.5, 67, 0.5],
            [2, 69, 1.1],
            [4, 65, 2],
            [8, 67, 0.6],
            [9, 72, 2],
            [12, 71, 2],
          ],
          controls: { lift: 0.5 },
          rounds: 2,
        }),
    ].join('\n')
  const start = round(Math.max(0, Math.min(position, info.original.seconds - 8)))
  const show = (p) =>
    p.tracks.map((t) => ({
      track: t.id,
      gain: t.gain,
      notes: t.cues
        .filter((q) => single(q) && q.time >= start - 0.025 && q.time < start + 8)
        .slice(0, 48)
        .map((q) => [round((q.time * p.bpm) / 60), q.notes[0], round((q.duration * p.bpm) / 60), q.velocity]),
    }))
  return [
    ...common,
    'Compare take A and take B. An optional RMS-matched excerpt starts at ' +
      start +
      ' s. The original plays first, then 350 ms of silence, then the revision. If audio is unavailable, rely on score and meter evidence and say so in reason.',
    'Choose A or B. Optionally supply revise to make a new comparison against that choice. Give a short reason. Example response',
    JSON.stringify({
      choice: 'B',
      reason: 'Make more space for the theme.',
      revise: { controls: { presence: 0.45 }, rounds: 1 },
    }),
    'Inside revise, edits is an optional array. Use op phrase with track, start, end (absolute quarter-note beats), transpose, length or velocity multiplier. For op replace, use the same range and notes as [absolute beat, MIDI key, gate in beats, velocity]. For op mix, give track and props such as gain, low or high in dB, or pan in [-1,1]. Protect important parts with locks (an array of track IDs). Use existing IDs. Any edits must fit within the song.',
    'Measurements are in dB. Onsets are score events. Each window spans four bars. The target describes the requested mix, not a judgment of quality.',
    JSON.stringify({
      summary: info,
      excerpt: { start, tracksA: show(pair.before), tracksB: show(pair.after) },
    }),
  ].join('\n')
}
const object = (v) => v && typeof v === 'object' && !Array.isArray(v)
export function readReply(text, pair) {
  assert(typeof text === 'string' && text.length <= 64000, 'Paste a JSON reply under 64,001 characters')
  const answer = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''))
  assert(object(answer), 'Paste a JSON object')
  if (pair) {
    assert(
      ['A', 'B'].includes(answer.choice) &&
        Object.keys(answer).every((k) => ['choice', 'reason', 'revise'].includes(k)),
      'Choose A or B with optional reason and revise',
    )
    assert(
      answer.reason === undefined || (typeof answer.reason === 'string' && answer.reason.length <= 600),
      'Use a short reason',
    )
    if (!answer.revise) return { choice: answer.choice, reason: answer.reason }
  }
  const options = pair ? answer.revise : answer
  const keys = pair
    ? ['edits', 'locks']
    : ['form', 'motif', 'chords', 'bpm', 'lead', 'seed', 'swing', 'transpose']
  assert(
    object(options) &&
      Object.keys(options).length &&
      Object.keys(options).every((k) => [...keys, 'ensemble', 'controls', 'direction', 'rounds'].includes(k)),
    'Unexpected producer setting',
  )
  wishes(options)
  return {
    choice: answer.choice,
    reason: answer.reason,
    recipe: { ...options, source: pair ? 'session' : 'new' },
  }
}
