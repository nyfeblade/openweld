// The player writes editable notes in quarter beats. It never renders a loop.
// A single player has to stop the string before moving to the next position.
const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const pc = (x) => ((x % 12) + 12) % 12
const distance = (a, b) => Math.abs(a - b)

function choices(pitch, lo, hi) {
  const keys = []
  for (let k = lo + pc(pitch - lo); k <= hi; k += 12) keys.push(k)
  return keys
}

// Plan the whole succession of roots. Picking the closest note individually
// can strand the line in the top octave when the chords ascend chromatically.
function register(bars) {
  const roots = []
  let layer = []
  for (const bar of bars) {
    const target = bar.section === 'end' ? 32 : bar.section === 'solo' ? 38 : 34
    layer = choices(bar.root ?? target, 28, 44).map((key) => {
      const registerCost = .086 * (key - target) ** 2
      let cost = Infinity, parent
      for (const from of layer) {
        const leap = distance(key, from.key)
        const trial = from.cost + .45 * leap + .37 * Math.max(0, leap - 5) ** 2
        if (trial < cost) {
          cost = trial
          parent = from
        }
      }
      return { key, parent, cost: registerCost + (parent ? cost : 0) }
    })
  }
  let choice = layer.sort((a, b) => a.cost - b.cost)[0]
  while (choice) {
    roots.push(choice.key)
    choice = choice.parent
  }
  return roots.reverse()
}

// [sixteenth, role, relative accent, fraction of the gap to play].
// A little space at the end of a phrase is as deliberate as an extra pickup.
const lines = {
  pedal: [[0, 'root', .94, .8]],
  breathe: [[0, 'root', .94, .87], [11, 'fifth', .72, .65]],
  two: [[0, 'root', 1, .9], [8, 'fifth', .86, .8]],
  answer: [[0, 'root', 1, .81], [6, 'third', .79, .71], [10, 'fifth', .89, .64]],
  turn: [[0, 'root', 1, .87], [8, 'third', .84, .72], [14, 'lead', .77, .86]],
  push: [[0, 'root', 1, .8], [7, 'ghost', .34, .58], [8, 'fifth', .87, .67], [14, 'lead', .79, .84]],
  octave: [[0, 'root', 1, .78], [6, 'octave', .8, .56], [9, 'mute', .42, .73], [10, 'fifth', .9, .82]],
  chorus: [[0, 'root', 1, .86], [5, 'mute', .38, .61], [6, 'root', .79, .73], [8, 'fifth', .91, .76], [14, 'lead', .79, .86]],
  climb: [[0, 'root', 1, .86], [4, 'third', .84, .8], [8, 'fifth', .9, .78], [12, 'walk', .83, .87]],
  walk: [[0, 'root', 1, .88], [4, 'walk', .84, .85], [8, 'third', .91, .84], [12, 'lead', .81, .88]],
  pickup: [[0, 'root', 1, .8], [6, 'fifth', .84, .66], [10, 'walk', .83, .69], [12, 'third', .8, .83], [14, 'lead', .76, .8]],
  space: [[0, 'root', .95, .43], [6, 'mute', .36, .58]],
  final: [[0, 'root', 1, 1]],
}

const phrases = {
  intro: ['pedal', 'breathe', 'pedal', 'two'],
  verse: ['two', 'answer', 'two', 'turn', 'two', 'breathe', 'answer', 'push'],
  lift: ['two', 'turn', 'climb', 'pickup'],
  hook: ['chorus', 'octave', 'answer', 'push', 'chorus', 'answer', 'octave', 'pickup'],
  break: ['space', 'pedal', 'breathe', 'turn'],
  solo: ['walk', 'climb', 'walk', 'push', 'climb', 'turn', 'walk', 'pickup'],
  outro: ['two', 'breathe', 'turn', 'pedal'],
}

function pattern(bar, next, i, rand) {
  const { section, energy, index = i, count } = bar
  if (section === 'end') return lines.final
  if (next?.section === 'end') return energy > .45 ? lines.turn : lines.breathe
  if (energy < .2) return index % 4 === 3 && energy > .12 ? lines.breathe : lines.pedal
  const phrase = phrases[section] || phrases.verse
  if (index + 1 === count && next?.energy > energy + .08) return energy > .53 ? lines.pickup : lines.push
  if (index % 4 === 2 && energy > .42 && rand() < .34) return energy > .7 ? lines.octave : lines.turn
  return lines[phrase[index % phrase.length]]
}

function pitch(role, chord, root, before, next, following, rand) {
  if (role === 'root') return root
  if (role === 'octave') return root >= 36 && next < root ? root - 12 : root + 12
  if (role === 'mute' || role === 'ghost') return before
  if (role === 'lead') {
    // Approach from the playing hand's side of the next chord. A repeated
    // bass note can be enclosed from either side.
    const direction = Math.sign(before - next) || (rand() < .52 ? -1 : 1)
    return next + direction * (distance(before, next) === 1 ? -1 : 1)
  }
  const notes = [...new Set(chord.map(pc))].filter((n) => n !== 0)
  if (!notes.length) return root
  const goal = role === 'fifth' ? 7 : role === 'third' ? 3.5 : null
  const targets = notes.flatMap((n) => choices(root + n, 28, 50).map((key) => {
    const repeats = key === before || (!following && key === next)
    const takesThird = role === 'walk' && following === 'third' && n >= 3 && n <= 5
    const repeat = repeats || takesThird ? 8 : 0
    const miss = goal === null ? 0 : 3 * distance(n, goal)
    // Look ahead on a walking note, letting nearby sevenths or sixths carry
    // the line when a fifth would only retrace the preceding two notes.
    const stretch = (steps) => .29 * Math.max(0, steps - 6) ** 2
    const from = distance(key, before), to = distance(key, next)
    const travel = from * .55 + stretch(from) + to * (goal === null ? .65 : .24) + stretch(to)
    return { key, cost: repeat + miss + travel + rand() * .45 }
  }))
  return targets.sort((a, b) => a.cost - b.cost)[0].key
}

export function bassist(bars, { seed = 42, swing = .23, humanize = 1 } = {}) {
  // Local PRNG keeps a drum or piano edit from altering the bass.
  let state = (seed ^ 0x50495a5a) >>> 0
  const rand = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296)
  const feel = clip(humanize, 0, 2)
  const jitter = () => (rand() + rand() - 1) * feel
  const roots = register(bars)
  const attacks = []
  let before
  bars.forEach((bar, i) => {
    if (!(bar.energy > 0) || (bar.section === 'end' && bars[i - 1]?.section === 'end')) {
      before = undefined
      return
    }
    const root = roots[i]
    const next = bars[i + 1]?.energy > 0 ? roots[i + 1] : undefined
    const velocity = .34 + .54 * clip(bar.energy, 0, 1)
    const pocket = (.011 + .007 * Math.sin((bar.index ?? i) * Math.PI / 2)) * feel
    const patternNotes = pattern(bar, bars[i + 1], i, rand)
    for (const [j, [step, role, accent, gate]] of patternNotes.entries()) {
      if (role === 'lead' && next === undefined) continue
      const key = pitch(
        role, bar.intervals || [0, 7], root, before ?? root, next ?? root, patternNotes[j + 1]?.[1], rand,
      )
      const art = role === 'mute' || role === 'ghost' ? role : 'pluck'
      const late = step % 2 ? clip(swing, 0, .5) / 4 : 0
      const lag = pocket + .014 * jitter() - (role === 'lead' ? .019 * feel : 0)
      const at = 4 * i + step / 4 + late + lag
      const event = {
        at, key, art, velocity: clip(velocity * accent * (1 + .066 * jitter()), .03, .96),
        cents: 3 * jitter(),
      }
      const leap = before == null ? 0 : key - before
      if (art === 'pluck') {
        // Partial shifts slide into the new stop. Never shift an entire
        // octave or bend every attack in a repeated groove.
        if (bar.section !== 'end' && Math.abs(leap) >= 2 && (role === 'lead' || rand() < .21)) {
          event.bend = -Math.sign(leap) * Math.min(115, Math.abs(leap) * (14 + 10 * rand()))
          event.glide = .054 + .052 * rand()
        }
        before = key
      }
      attacks.push({ event, gate, leap, end: 4 * (i + 1), final: bar.section === 'end' })
    }
  })

  const result = []
  for (const [i, { event, gate, leap, end, final }] of attacks.entries()) {
    const { at, key, velocity, art } = event
    const stop = Math.min(end, attacks[i + 1]?.event.at ?? end)
    const span = stop - at
    event.duration = final ? span : clip(span * (gate + .042 * jitter()), .07, span - .046)
    result.push(event)
    if (art !== 'pluck' || final) continue
    if (Math.abs(leap) >= 5 && rand() < .56) {
      result.push({ at: at - .053, key, velocity: velocity * .089, duration: .09, art: 'noise' })
    }
    const off = at + event.duration
    if (stop - off > .135 && (rand() < .41 || event.duration >= 1.9)) {
      result.push({ at: off, key, velocity: velocity * .084, duration: .13, art: 'release' })
    }
  }
  return result.sort((a, b) => a.at - b.at)
}
