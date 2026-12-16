import { library } from '../studio/band/library.js'
// A course is data, so player builds contain no executable project strings.
const finite = Number.isFinite
const vector = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(finite)
export function validateGame(doc) {
  const g = doc.game
  if (!g) return
  if (!doc.nodes.some((n) => n.id === g.player && !n.parent)) throw Error('Choose a top-level player')
  if (
    !vector(g.start) ||
    !vector(g.range, 4) ||
    !(g.range[0] < g.range[1] && g.range[2] < g.range[3]) ||
    !finite(g.end) ||
    g.end >= g.start[2]
  )
    throw Error('Check the flight corridor')
  if (
    !finite(g.seconds) ||
    g.seconds < 8 ||
    g.seconds > 180 ||
    !Number.isInteger(g.required) ||
    g.required < 1
  )
    throw Error('Check the game duration and goal')
  if (
    !Array.isArray(g.entities) ||
    g.entities.length > 160 ||
    !g.entities.every(
      (e) =>
        vector(e.p) &&
        ['gate', 'hazard', 'boost'].includes(e.kind) &&
        finite(e.radius) &&
        e.radius > 0.05 &&
        e.radius <= 20 &&
        e.p[2] < g.start[2] &&
        e.p[2] > g.end &&
        e.p[0] >= g.range[0] &&
        e.p[0] <= g.range[1] &&
        e.p[1] >= g.range[2] &&
        e.p[1] <= g.range[3],
    )
  )
    throw Error('Check route objects and bounds')
  if (g.rules !== undefined) {
    if (!Array.isArray(g.rules) || g.rules.length > 80) throw Error('Up to 80 game rules')
    for (const rule of g.rules) {
      if (
        !['gate', 'hazard', 'miss', 'boost'].includes(rule.event) ||
        ![rule.from ?? 'start', rule.next ?? 'start'].every((v) => typeof v === 'string' && v.length <= 48) ||
        !Number.isInteger(rule.minimum ?? 0) ||
        typeof (rule.message ?? '') !== 'string' ||
        (rule.message?.length ?? 0) > 84
      )
        throw Error('Check game event and state')
      if (
        rule.node !== undefined &&
        (!doc.nodes.some((n) => n.id === rule.node) || typeof rule.visible !== 'boolean')
      )
        throw Error('Choose a scene object and visibility')
      if (rule.sound !== undefined && !(finite(rule.sound) && rule.sound >= 40 && rule.sound <= 8000))
        throw Error('Choose a cue frequency in 40–8000 Hz')
    }
  }
  if (g.entities.filter((e) => e.kind === 'gate').length < g.required) throw Error('Add enough gates to win')
}
export function expedition() {
  const start = [0, 2.4, 23],
    end = -29
  const entities = [
    [-1.7, 2.1],
    [1, 1.7],
    [2, 2.6],
    [-1, 3.1],
    [-2.4, 1.6],
    [0, 2],
    [2.5, 1.9],
    [1.2, 3.6],
    [0, 4],
    [-2.4, 4.3],
    [0.1, 2.3],
    [2, 3.9],
  ].map(([x, y], i) => ({ p: [x, y, 19 - i * 4.06], radius: 1.08, kind: 'gate' }))
  for (let i = 0; i < 8; i++)
    entities.push({
      p: [i % 2 ? -2 : 2, 2.9, 17 - i * 5.9],
      kind: i === 3 ? 'boost' : 'hazard',
      radius: 0.78,
    })
  return {
    player: 'Diver',
    start,
    end,
    range: [-3.7, 3.7, 0.3, 5.5],
    seconds: 58,
    required: 8,
    entities,
    rules: [
      { event: 'gate', from: 'start', next: 'linked', message: 'First signal found', sound: 440 },
      {
        event: 'gate',
        from: 'linked',
        next: 'open',
        minimum: 8,
        message: 'Lock released',
        sound: 1174,
        node: 'Lock',
        visible: false,
      },
      { event: 'hazard', message: 'Hull damaged' },
      { event: 'boost', message: 'Hull repaired' },
    ],
  }
}
export function flight(g) {
  const state = {
    mode: 'start',
    visibility: new Map(),
    message: '',
    until: 0,
    p: g.start.slice(),
    v: [0, 0],
    health: 3,
    score: 0,
    elapsed: 0,
    phase: 'ready',
    combo: 0,
    flash: 0,
  }
  const list = g.entities.map((e, i) => ({ ...e, i, done: false })).sort((a, b) => b.p[2] - a.p[2])
  let acc = 0
  function advance(dt, input = [0, 0]) {
    if (state.phase !== 'playing') return []
    const events = []
    acc += Math.min(0.15, Math.max(0, dt))
    const step = 1 / 120
    while (acc >= step && state.phase === 'playing') {
      acc -= step
      const s = state
      s.elapsed = Math.min(g.seconds, s.elapsed + step)
      s.p[2] = g.start[2] + ((g.end - g.start[2]) * s.elapsed) / g.seconds
      s.flash = Math.max(0, s.flash - step)
      for (let k = 0; k < 2; k++) {
        s.v[k] += (Math.min(1, Math.max(-1, input[k])) * 4.4 - s.v[k]) * step * 9
        const x = s.p[k] + s.v[k] * step
        s.p[k] = Math.max(g.range[k * 2], Math.min(g.range[k * 2 + 1], x))
        if (s.p[k] !== x) s.v[k] = 0
      }
      for (const e of list) {
        if (e.done || s.p[2] > e.p[2]) continue
        const hit = Math.hypot(s.p[0] - e.p[0], s.p[1] - e.p[1]) <= e.radius
        e.done = true
        if (hit) {
          if (e.kind === 'gate') {
            s.score++
            s.combo++
          }
          if (e.kind === 'boost') s.health = Math.min(3, s.health + 1)
          if (e.kind === 'hazard') {
            s.health--
            s.combo = 0
            s.flash = 0.55
          }
          events.push(e.kind)
        } else if (e.kind === 'gate') {
          events.push('miss')
          s.combo = 0
        }
        const event = hit ? e.kind : e.kind === 'gate' ? 'miss' : null
        for (const rule of g.rules || []) {
          if (
            rule.event !== event ||
            (rule.from != null && rule.from !== s.mode) ||
            s.score < (rule.minimum ?? 0)
          )
            continue
          if (rule.node) s.visibility.set(rule.node, rule.visible)
          if (rule.message) {
            s.message = rule.message
            s.until = s.elapsed + 1.6
          }
          if (rule.sound) events.push(rule.sound)
          s.mode = rule.next ?? s.mode
          break
        }
      }
      if (s.health <= 0 || s.elapsed >= g.seconds)
        s.phase = s.health > 0 && s.score >= g.required ? 'won' : 'lost'
    }
    return events
  }
  return { state, list, advance }
}
export function gameFile(doc, player = __PLAYER__) {
  if (!doc.game) throw Error('Add a game configuration or open ECHOES')
  validateGame(doc)
  // The course plays its own procedural sounds. Only a track driving an
  // actor's mouth needs access to recorded instruments at runtime.
  const voices = new Set(doc.production?.actors?.map((a) => a.track))
  const banks = {}
  for (const t of doc.production?.tracks ?? [])
    if (voices.has(t.id)) {
      for (const q of t.cues) if (Object.hasOwn(library, q.kind)) banks[q.kind] = library[q.kind]
    }
  const recordings = JSON.stringify({ library: banks }).replaceAll('<', '\\u003c')
  const data = JSON.stringify(doc).replaceAll('<', '\\u003c')
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenWeld · Play</title><body style="margin:0;background:#020e17;color:#fff"><script type="application/json" id="project">' +
    data +
    '</script><script>' +
    'globalThis.OpenWeldRecordings=' +
    recordings +
    ';' +
    player.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>'
  )
}
