import { syllables } from './producer/voices.js'
import { liveRoomControls } from './liveRoom.js'
import { validateLocks } from './sequence.js'
// Shared clock for the camera, particle systems and the offline audio renderer.
import { parseCaptions } from '../finish/captions.js'
import { validateRack } from './inserts.js'
import { validateDirection, roles, emotions, framing, bindings } from '../director.js'
import { validateStage } from './acousticField.js'
import { validateSpace, validatePath, roomTail } from './space.js'
import { validateFoley, foleyModels } from './foley.js'
import { validatePatch } from './patch.js'
import { Vector3, Matrix4, Euler, Quaternion } from 'three'
export const modes = ['assembly', 'product', 'explainer', 'orbit', 'director']
export const sampleVoices = ['grand', 'upright', 'studioKit', 'solo']
export const performers = [
  ...sampleVoices,
  'wire',
  'vocal',
  'acid',
  'supersaw',
  'breakkit',
  'tines',
  'bow',
  'sub',
  'halo',
  'kit',
  'harp',
  'felt',
  'reed',
  'analog',
  'string',
  'morph',
  'grains',
  'prism',
  'reese',
  'bloom',
  'mallet',
]
export const melodic = ['keys', 'bass', 'pluck', 'drums', 'pad', ...performers]
export const voices = [
  'foley',
  'patch',
  ...performers,
  'impact',
  'latch',
  'tick',
  'gear',
  'step',
  'fabric',
  'swish',
  'drip',
  'rain',
  'wind',
  'motor',
  'chime',
  'pulse',
  'keys',
  'pad',
  'bass',
  'pluck',
  'drums',
  'sample',
]
export const surfaces = [
  'auto',
  'steel',
  'brass',
  'glass',
  'wood',
  'plastic',
  'rubber',
  'stone',
  'water',
  'cloth',
]
export const triggers = ['time', 'frame', 'release', 'open', 'return', 'seat', 'chapter']
export const fxTypes = ['sparks', 'smoke', 'flame', 'splash', 'shards', 'dust']
export const shapes = ['title', 'label', 'ring', 'rule', 'play', 'check', 'diamond', 'panel', 'wave']
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const round = (x) => Math.round(10000 * x) / 10000
export const assert = (ok, msg) => {
  if (!ok) throw Error(msg)
}
export function direction(mode, t, count) {
  let shot = 'assembly',
    index = -1,
    u = t,
    p = t
  if (mode === 'explainer') {
    if (t < 0.1) {
      shot = 'intro'
      u = t / 0.1
      p = 0
    } else if (t < 0.305) {
      u = (t - 0.1) / 0.205
      p = 0.105 + u * 0.3
    } else if (t < 0.822) {
      shot = 'part'
      let step = ((t - 0.305) / 0.517) * count
      index = Math.min(count - 1, Math.floor(step))
      u = step - index
      p = 0.41 + (0.28 * (t - 0.305)) / 0.517
    } else if (t < 0.93) {
      u = (t - 0.822) / 0.108
      p = 0.694 + 0.236 * u
    } else {
      shot = 'outro'
      u = (t - 0.93) / 0.07
      p = 1
    }
  } else if (mode === 'product') {
    if (t < 0.229) {
      shot = 'dial'
      u = t / 0.229
      p = 0
    } else if (t < 0.437) {
      shot = 'crown'
      u = (t - 0.229) / 0.208
      p = 0
    } else if (t < 0.811) {
      u = (t - 0.437) / 0.374
      p = 0.087 + 0.838 * u
    } else {
      shot = 'outro'
      u = (t - 0.811) / 0.189
      p = 1
    }
    if (!count) {
      if (shot === 'assembly') shot = 'orbit'
      p = t
    }
  } else if (mode === 'orbit') shot = 'orbit'
  return { shot, index, u, p }
}
function invert(mode, x, n) {
  if (mode === 'assembly' || mode === 'orbit' || mode === 'director') return x
  let lo = 0,
    hi = 1
  for (let i = 0; i < 25; i++) {
    const mid = (lo + hi) / 2
    if (direction(mode, mid, n).p < x) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
export function filmClip(s, mode, name) {
  const c = name
    ? s.clips.find((c) => c.name === name)
    : s.clips.find((c) => !!c.assembly === !['orbit', 'director'].includes(mode))
  assert(c || !name, 'Unknown production clip ' + name)
  return c ?? s.clips[0]
}
export function track(id, name, cues = [], props = {}) {
  return { id, name, gain: 0, pan: 0, low: 0, high: 0, send: 0.16, comp: 0.22, cues, ...props }
}
export function cue(id, kind, time, duration, props = {}) {
  return { id, kind, time, duration, velocity: 0.8, ...props }
}
export function production(s, custom = {}) {
  const c = s.clips.find((c) => c.assembly) ?? s.clips[0]
  const parts = c.assembly?.parts ?? [],
    movers = parts.filter((p) => p.offset.some(Boolean))
  const motion = [],
    contacts = []
  for (const [i, p] of movers.entries()) {
    const pan = (i / Math.max(1, movers.length - 1) - 0.5) * 1.05
    const bind = { node: p.id, pan, material: 'auto', pitch: -2 + (i % 7) }
    motion.push(
      cue('glide' + i, 'swish', 0, 0.85, { ...bind, trigger: 'release', velocity: 0.52 }),
      cue('close' + i, 'swish', 0, 0.8, { ...bind, trigger: 'return', velocity: 0.47 }),
    )
    contacts.push(
      cue('free' + i, 'latch', 0, 0.29, { ...bind, trigger: 'release', velocity: 0.67 }),
      cue('lock' + i, 'impact', 0, 0.54, { ...bind, trigger: 'seat', velocity: 0.92 }),
    )
  }
  if (!movers.length) {
    motion.push(cue('pass', 'swish', 0.4, 1.3), cue('pass2', 'swish', 3.6, 1.25, { pan: 0.55 }))
    contacts.push(
      cue('hit', 'impact', 0.45, 0.94, { material: 'steel' }),
      cue('hit2', 'latch', 3.82, 0.36, { material: 'wood' }),
    )
  }
  const song = { notes: [38, 34, 41, 36], beats: 4, repeat: true, fit: true, velocity: 0.78 }
  const watch = s.product?.profile === 'meridian'
  return {
    seconds: 16,
    bpm: 90,
    seed: 346,
    room: 0.42,
    master: 0,
    ceiling: -1.2,
    loop: false,
    mode: c.assembly ? 'assembly' : 'orbit',
    clip: c.name,
    tracks: [
      track(
        'mechanism',
        watch ? 'Escapement' : 'Mechanism',
        [
          cue('drive', watch ? 'tick' : 'gear', 0, 0.13, {
            interval: watch ? 0.5 : 1,
            repeat: true,
            material: 'brass',
            velocity: 0.62,
          }),
        ],
        { gain: -4, pan: 0.1, send: 0.1 },
      ),
      track('contact', 'Contacts', contacts, { send: 0.21 }),
      track('motion', 'Air & motion', motion, { send: 0.3, gain: -3 }),
      track(
        'keys',
        'Felt keys',
        [
          cue('phrase', 'keys', 0, 16, {
            ...song,
            notes: [74, 69, 65, 69, 72, 69, 65, 62, 72, 69, 64, 65, 67, 64, 62, 67],
            beats: 1,
          }),
        ],
        { gain: -4, send: 0.39, pan: -0.14 },
      ),
      track('strings', 'Glass pad', [cue('bed', 'pad', 0, 16, song)], { gain: -4, send: 0.32 }),
      track('bass', 'Low pulse', [cue('root', 'bass', 0, 16, song)], { gain: -3, send: 0.04 }),
    ],
    effects: [],
    graphics: [],
    library: [],
    ...custom,
  }
}
const validID = (x) => typeof x === 'string' && /^[\w-]{1,80}$/.test(x) && !(x in Object.prototype)
function group(items, max, title) {
  assert(Array.isArray(items) && items.length <= max, 'Check ' + title + ' (up to ' + max + ')')
  const ids = new Set()
  for (const a of items) {
    assert(validID(a?.id) && !ids.has(a.id), 'Missing or duplicate ' + title + ' ID')
    ids.add(a.id)
  }
}
function limits(item, ranges) {
  for (const [k, [lo, hi]] of Object.entries(ranges)) {
    const x = item[k]
    if (x !== undefined)
      assert(Number.isFinite(x) && x >= lo && x <= hi, k + ' must be between ' + lo + ' and ' + hi)
  }
}
function validateRoom(obj, local) {
  assert(
    obj && typeof obj === 'object' && !Array.isArray(obj),
    'Supply a studio room or microphone placement',
  )
  for (const key of Object.keys(obj))
    assert(
      Object.hasOwn(liveRoomControls, key) && ['send', 'position', 'depth'].includes(key) === local,
      'Unknown room parameter ' + key,
    )
  limits(obj, liveRoomControls)
}
export function validateProduction(p) {
  assert(p && modes.includes(p.mode), 'Choose a film mode')
  assert(Number.isFinite(p.seconds) && Number.isFinite(p.bpm), 'Set duration and tempo')
  limits(p, {
    seconds: [2, 180],
    spill: [0, 1],
    bpm: [30, 240],
    room: [0, 1],
    master: [-60, 18],
    ceiling: [-24, 0],
    seed: [0, 4294967295],
  })
  if (p.truePeak !== undefined) assert(typeof p.truePeak === 'boolean', 'Use a boolean for truePeak')
  limits(p, { glue: [0, 1], saturation: [0, 1] })
  if (p.mixScenes != null) {
    assert(Array.isArray(p.mixScenes) && p.mixScenes.length <= 8, 'Choose up to eight live scenes')
    for (const s of p.mixScenes) {
      assert(
        typeof s?.name === 'string' &&
          s.name.trim().length &&
          s.name.length <= 32 &&
          s.levels &&
          typeof s.levels === 'object' &&
          !Array.isArray(s.levels),
        'Each scene needs a short name and levels by track ID',
      )
      assert(
        Object.entries(s.levels).length <= 24 &&
          Object.entries(s.levels).every(
            ([id, v]) => validID(id) && Number.isFinite(v) && v >= -60 && v <= 0,
          ),
        'Set scene levels between -60 and 0 dB',
      )
    }
  }
  if (p.soundstage != null) validateStage(p.soundstage)
  validateDirection(p)
  if (p.captions !== undefined) parseCaptions(p.captions)
  limits(p, { duckDb: [0, 18] })
  if (p.levelVoice !== undefined) assert(typeof p.levelVoice === 'boolean', 'Use a boolean for take matching')
  const { actors = [], beats = [] } = p
  group(actors, 24, 'actor')
  assert(Array.isArray(beats) && beats.length <= 512, 'Use up to 512 acting beats')
  for (const a of actors) {
    limits(a, { strength: [0, 1.5], height: [0.001, 10000] })
    for (const k of [...bindings, 'track'])
      if (a[k] !== undefined && a[k] !== '') assert(validID(a[k]), 'Check actor ' + k)
  }
  for (const b of beats) {
    assert(
      Number.isFinite(b?.time) && actors.some((a) => a.id === b.actor),
      'Each beat needs a time and a cast member',
    )
    limits(b, { time: [0, 180], duration: [0.08, 180], strength: [0, 1.5] })
    if (b.emotion !== undefined) assert(emotions.includes(b.emotion), 'Unknown emotion')
    if (b.frame !== undefined && b.frame !== '') assert(framing.includes(b.frame), 'Unknown shot size')
    if (b.lookAt) assert(validID(b.lookAt), 'Choose a gaze target')
    if (b.intent !== undefined)
      assert(
        typeof b.intent === 'string' && b.intent.length <= 240,
        'Keep the beat description under 241 characters',
      )
  }
  if (p.liveRoom !== undefined) validateRoom(p.liveRoom, false)
  group(p.tracks, 24, 'track')
  group(p.effects, 24, 'effect')
  group(p.graphics, 64, 'graphic')
  group(p.library, 128, 'asset')
  let total = 0,
    bytes = 0
  for (const t of p.tracks) {
    if (t.role !== undefined) assert(roles.includes(t.role), 'Unknown mix role')
    validateRack(t.inserts)
    if (t.mic !== undefined) validateRoom(t.mic, true)
    limits(t, { texture: [0, 2], tape: [0, 1], resonance: [0, 1] })
    if (t.keyInput !== undefined) {
      const key = t.keyInput
      assert(
        key && key.track !== t.id && p.tracks.some((s) => s.id === key.track),
        'Choose a different existing track as sidechain key',
      )
      limits(key, { depth: [0, 1], attack: [0.1, 200], release: [5, 2000] })
    }
    if (t.ride != null) {
      let last = -1
      assert(Array.isArray(t.ride) && t.ride.length <= 4096, 'Use up to 4096 live automation points')
      for (const a of t.ride) {
        assert(
          Array.isArray(a) &&
            a.length === 2 &&
            a.every(Number.isFinite) &&
            a[0] > last &&
            a[0] >= 0 &&
            a[0] <= 180 &&
            a[1] >= 0 &&
            a[1] <= 1,
          'Live automation uses ascending [seconds, linear level] pairs',
        )
        last = a[0]
      }
    }
    if (t.zones != null) {
      assert(Array.isArray(t.zones) && t.zones.length <= 48, 'Use up to 48 sample zones')
      for (const z of t.zones) {
        assert(Number.isInteger(z.root) && z.root >= 1 && z.root <= 120, 'Use MIDI root notes 1–120')
        limits(z, { strength: [0, 2], trim: [0, 60] })
        for (const key of ['pcm', 'pcmRight']) {
          if (key === 'pcmRight' && z[key] === undefined) continue
          const pcm = z[key]
          assert(
            typeof pcm === 'string' &&
              pcm.length > 0 &&
              pcm.length % 4 === 0 &&
              /^[A-Za-z0-9+/]+={0,2}$/.test(pcm) &&
              pcm.length === z.pcm.length,
            'Invalid sample zone data',
          )
          bytes += pcm.length
        }
      }
    }
    group(t.cues, t.cues?.every?.((q) => sampleVoices.includes(q?.kind)) ? 2048 : 512, 'cue')
    limits(t, { gain: [-90, 24], pan: [-1, 1], send: [0, 1], comp: [0, 1], low: [-24, 24], high: [-24, 24] })
    limits(t, { echo: [0, 0.8], delayBeats: [0.0625, 4], duck: [0, 1] })
    if (t.automation) {
      let last = -1
      assert(Array.isArray(t.automation) && t.automation.length <= 512, 'Check automation')
      for (const xy of t.automation) {
        assert(
          Array.isArray(xy) &&
            xy.length === 2 &&
            xy.every(Number.isFinite) &&
            xy[0] > last &&
            xy[0] <= 180 &&
            xy[0] >= 0 &&
            xy[1] >= -90 &&
            xy[1] <= 24,
          'Use ascending [seconds, dB] automation',
        )
        last = xy[0]
      }
    }
    for (const q of t.cues) {
      total++
      if (q.caption !== undefined)
        assert(
          typeof q.caption === 'string' && q.caption.length <= 1500 && !q.caption.includes('\0'),
          'Use plain caption text under 1501 characters',
        )
      assert(voices.includes(q.kind), 'Unknown instrument ' + q.kind)
      assert(!q.material || surfaces.includes(q.material), 'Unknown surface')
      limits(q, {
        interval: [0.025, 60],
        velocity: [0, 2],
        pitch: [-36, 36],
        pan: [-1, 1],
        beats: [0.125, 32],
        distance: [0, 100],
        occlusion: [0, 1],
        width: [0, 1],
        trim: [0, 60],
        attack: [0, 60],
        fade: [0, 60],
      })
      if (q.kind === 'vocal') {
        for (const key of ['syllable','target']) if (q[key] !== undefined)
          assert(syllables.includes(q[key]),'Choose a vowel or hum for the vocal')
        limits(q, {breath:[0,1],vibrato:[0,1]})
      }
      if(q.kind==='wire')limits(q,{pick:[.05,.95],damping:[0,1]})
      if (q.art !== undefined)
        assert(
          q.kind === 'solo'
            ? ['accent', 'tongue', 'slur', 'ghost', 'fall'].includes(q.art)
            : q.kind === 'upright' && ['pluck', 'mute', 'ghost', 'noise', 'release'].includes(q.art),
          'Choose an articulation for this instrument',
        )
      limits(q, { bend: [-2400, 2400], glide: [0, 1], pedal: [0, 12], cents: [-150, 150] })
      for (const f of ['pedalDown', 'pedalUp'])
        if (q[f] !== undefined) assert(typeof q[f] === 'boolean', 'Use a boolean for pedal changes')
      if (q.locks !== undefined) {
        assert(melodic.includes(q.kind), 'Use step locks on a note instrument')
        validateLocks(q.locks)
      }
      if (q.notes)
        assert(
          Array.isArray(q.notes) &&
            q.notes.length > 0 &&
            q.notes.length <= 128 &&
            q.notes.every((k) => Number.isInteger(k) && k >= 0 && k <= 120),
          'Enter MIDI notes 0–120. Zero is a rest.',
        )
      if (q.kind === 'patch') validatePatch(q.layers)
      if (q.kind === 'foley') {
        validateFoley(q)
        bytes += q.texture?.pcm.length ?? 0
      }
      if (q.kind === 'foley' || q.kind === 'sample') validateSpace(q)
      if (q.kind === 'sample') {
        assert(
          typeof q.pcm === 'string' && q.pcm.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(q.pcm),
          'Import a 48 kHz PCM sample',
        )
        bytes += q.pcm.length
        if (q.pcmRight !== undefined) {
          assert(
            typeof q.pcmRight === 'string' &&
              q.pcmRight.length === q.pcm.length &&
              q.pcmRight.indexOf('=') === q.pcm.indexOf('=') &&
              /^[A-Za-z0-9+/]+={0,2}$/.test(q.pcmRight),
            'Stereo samples require matching PCM lengths',
          )
          bytes += q.pcmRight.length
        }
      }
    }
  }
  assert(total <= 6144 && bytes <= 32000000, 'Reduce sample data or the number of cues')
  for (const a of [...p.tracks.flatMap((t) => t.cues), ...p.effects, ...p.graphics]) {
    assert(Number.isFinite(a.time) && Number.isFinite(a.duration), 'Set a time and duration')
    limits(a, {
      time: [-60, 180],
      duration: [0.01, 60],
      frame: [0, 36000],
      size: [0.001, 2000],
      speed: [0, 50],
      spread: [0, 10],
      gravity: [-50, 50],
      count: [1, 5000],
      x: [-2, 2],
      y: [-2, 2],
      opacity: [0, 1],
    })
    if (a.trigger) assert(triggers.includes(a.trigger), 'Unknown cue trigger')
    if (a.color) assert(/^#[0-9a-f]{6}$/i.test(a.color), 'Use a six-digit hex color')
  }
  for (const a of p.effects) {
    assert(fxTypes.includes(a.kind), 'Unknown particle type')
    assert(
      !a.position ||
        (Array.isArray(a.position) && a.position.length === 3 && a.position.every(Number.isFinite)),
      'Set a valid emitter position',
    )
  }
  for (const a of p.graphics)
    assert(
      shapes.includes(a.kind) && typeof a.text === 'string' && a.text.length <= 200,
      'Check graphic shape or text',
    )
  return p
}
export function editProduction(s, op) {
  if (op.op === 'sampler') {
    const tracks = s.production?.tracks || []
    const target = tracks.find((t) => t.id === op.track)
    assert(target && Array.isArray(op.zones) && op.zones.length <= 48, 'Choose a target and up to 48 zones')
    target.zones = op.zones.map(({ track, cue, root, strength = 0.8 }) => {
      const q = tracks.find((t) => t.id === track)?.cues.find((q) => q.id === cue)
      assert(q?.kind === 'sample', 'Choose an imported sample cue')
      return { root, strength, pcm: q.pcm, pcmRight: q.pcmRight, trim: q.trim ?? 0 }
    })
    return
  }
  if (op.op === 'production') {
    if (op.clear) {
      delete s.production
      return
    }
    s.production = op.reset || !s.production ? production(s, op.props) : { ...s.production, ...op.props }
    return
  }
  const p = (s.production ??= production(s, op.op === 'shot' ? { tracks: [] } : {}))
  if (op.op === 'shot') {
    const shots = (p.shots ??= [])
    const i = shots.findIndex((a) => a.time === op.time)
    if (op.remove) {
      assert(i >= 0, 'Camera key not found')
      shots.splice(i, 1)
    } else {
      const k = { ...shots[i], ...op.props, time: op.time }
      if (i >= 0) shots[i] = k
      else shots.push(k)
      shots.sort((a, b) => a.time - b.time)
      p.mode = 'director'
    }
    return
  }
  const list =
    op.op === 'cue'
      ? p.tracks.find((t) => t.id === op.track)?.cues
      : p[{ track: 'tracks', effect: 'effects', graphic: 'graphics', asset: 'library' }[op.op]]
  assert(list, 'Choose a track')
  const i = list.findIndex((q) => q.id === op.id)
  if (op.remove) {
    assert(i !== -1, 'Unknown item')
    if (op.op === 'track') for (const t of p.tracks) if (t.keyInput?.track === op.id) delete t.keyInput
    list.splice(i, 1)
    return
  }
  const item = {
    ...(i === -1 ? (op.op === 'track' ? track(op.id, op.id) : {}) : list[i]),
    ...op.props,
    id: op.id,
  }
  if (i === -1) list.push(item)
  else list[i] = item
}
function surface(s, node, mat) {
  if (mat && mat !== 'auto') return mat
  const id = node?.mat
  const m = s.materials[id]
  if (surfaces.includes(m?.acoustic) && m.acoustic !== 'auto') return m.acoustic
  const label = (id + ' ' + node?.id).toLowerCase()
  for (const [re, name] of [
    [/glass|crystal|glaze|bezel/, 'glass'],
    [/brass|gold|calibre|handset/, 'brass'],
    [/wood|oak/, 'wood'],
    [/rubber|leather/, 'rubber'],
    [/cloth|silk|fabric/, 'cloth'],
    [/plastic|display|acrylic/, 'plastic'],
    [/stone|marble/, 'stone'],
    [/steel|metal|case/, 'steel'],
  ])
    if (re.test(label)) return name
  return m && m.metalness < 0.45 ? 'plastic' : 'steel'
}
// Evaluate a small transform chain at the instant of a sound. No geometry or GPU required.
function world(map, clip, node, f) {
  const v = new Vector3(),
    q = new Quaternion(),
    a = new Matrix4()
  for (let n = node; n; n = map.get(n.parent)) {
    function at(k, def) {
      const keys = clip.keys[n.id]?.filter((x) => x[k])
      if (!keys?.length) return n[k] ?? def
      const i = keys.findIndex((x) => x.f >= f)
      if (i <= 0) return keys[i < 0 ? keys.length - 1 : 0][k]
      const x = keys[i - 1],
        y = keys[i],
        u = (f - x.f) / (y.f - x.f)
      return x[k].map((v, j) => v + (y[k][j] - v) * u)
    }
    const r = at('r', [0, 0, 0]).map((x) => (x * Math.PI) / 180)
    q.setFromEuler(new Euler(...r))
    v.applyMatrix4(a.compose(new Vector3(...at('p', [0, 0, 0])), q, new Vector3(...at('s', [1, 1, 1]))))
  }
  return v
}
export function compile(s, opts = {}) {
  const p = validateProduction(s.production ?? production(s))
  const mode = opts.mode ?? p.mode,
    seconds = opts.seconds ?? p.seconds
  assert(
    modes.includes(mode) && Number.isFinite(seconds) && seconds > 0 && seconds <= 180.1,
    'Invalid production timing',
  )
  const clip = filmClip(s, mode, opts.clip ?? (mode === p.mode ? p.clip : null))
  const parts = clip.assembly?.parts ?? [],
    map = new Map(s.nodes.map((n) => [n.id, n]))
  const issues = [],
    times = new Map()
  if (mode === 'director')
    for (const k of p.shots || []) {
      if (k.focusOn && !map.has(k.focusOn)) issues.push('Missing focus target ' + k.focusOn)
      if (k.follow && !map.has(k.follow)) issues.push('Camera references missing node ' + k.follow)
      if (k.time > seconds + 0.001) issues.push('Camera key outside the edit at ' + k.time + 's')
    }
  for (const a of p.actors ?? []) {
    if (a.track && !p.tracks.some((t) => t.id === a.track)) issues.push(a.id + ' has no track ' + a.track)
    for (const key of bindings)
      if (a[key] && !map.has(a[key])) issues.push(a.id + ' has no ' + key + ' node ' + a[key])
  }
  for (const b of p.beats ?? []) {
    if (b.lookAt && !map.has(b.lookAt)) issues.push('Missing gaze target ' + b.lookAt)
    if (b.time >= seconds) issues.push('Beat outside the edit at ' + b.time + 's')
  }
  function resolve(e, trackID) {
    const node = e.node ? map.get(e.node) : null
    let time = e.time,
      trigger = e.trigger ?? 'time',
      u = null
    if (e.node && !node) {
      issues.push(e.id + ' references a missing node ' + e.node)
      return null
    }
    if (trigger === 'chapter') {
      const i = parts.findIndex((p) => p.id === e.node)
      if (i < 0 || mode !== 'explainer') return null
      time += seconds * (0.305 + (0.517 * i) / parts.length)
    } else if (trigger === 'frame') {
      u = (e.frame ?? 0) / clip.end
      time += seconds * invert(mode, u, parts.length)
    } else if (trigger !== 'time') {
      if (!times.has(e.node)) {
        const list = (clip.keys[e.node] || []).filter((x) => x.p)
        if (list.length < 3) {
          issues.push('No separation keys for ' + (e.node || e.id))
          return null
        }
        const first = list[0].p
        const ds = list.map((k) => Math.hypot(...k.p.map((v, j) => v - first[j])))
        const d = Math.max(...ds)
        if (d < 1e-7) {
          issues.push('Stationary part ' + e.node)
          return null
        }
        const entry = (x) => list[ds.findIndex((v) => v >= x * d)].f / clip.end
        const exit = (x) => list[ds.findLastIndex((v) => v >= x * d)].f / clip.end
        times.set(e.node, {
          release: entry(0.008),
          open: entry(0.992),
          return: exit(0.992),
          seat: exit(0.008),
        })
      }
      u = times.get(e.node)[trigger]
      time += seconds * invert(mode, u, parts.length)
    }
    if (time >= seconds || time + e.duration <= 0) {
      issues.push(e.id + ' is outside the edit')
      return null
    }
    const t = clamp(time / seconds),
      f = (u ?? direction(mode, t, parts.length).p) * clip.end
    const v = node ? world(map, clip, node, f) : new Vector3()
    const roomX = Math.tanh(v.x * 0.4 + v.z * 0.26)
    const duration = e.fit ? seconds - time : e.duration
    const spatial = e.kind === 'foley' || (e.kind === 'sample' && (e.space || e.follow || e.path))
    const model = e.kind === 'foley' ? foleyModels[e.foley ?? 'strike'] : null
    const useDefault = model && !node && (!e.material || e.material === 'auto')
    const out = {
      ...e,
      time: round(time),
      duration,
      material: surface(s, node, useDefault ? model.material : e.material),
      pan: clamp((e.pan || 0) + (spatial && (e.follow || e.path) ? 0 : roomX * 0.42), -1, 1),
      distance: e.distance ?? v.length() * 0.17,
    }
    if (spatial) {
      out.space ??= model?.space ?? 'dry'
      if (e.follow) {
        const listener = new Vector3(...(p.soundstage ? [0, 0, 0] : (e.listener ?? [0, 0, 0])))
        const count = Math.min(160, Math.max(2, Math.ceil(duration * 24)))
        out.path = Array.from({ length: count + 1 }, (_, i) => {
          const t = clamp((time + (i / count) * duration) / seconds)
          return world(map, clip, node, direction(mode, t, parts.length).p * clip.end)
            .sub(listener)
            .toArray()
        })
      }
      if (out.path) validatePath(out.path, duration, 161)
      delete out.stageReach
      if (out.path && p.soundstage)
        out.stageReach = Math.max(...p.soundstage.listener.map((k) => Math.hypot(k[1], k[2], k[3])))
      if (!p.loop && time + duration + roomTail(out) > seconds + 0.025)
        issues.push(trackID + '/' + e.id + ' may lose its acoustic tail. Extend the session.')
    }
    return out
  }
  const tracks = p.tracks.map(({ cues, ...t }) => ({
    ...t,
    cues: cues.map((q) => resolve(q, t.id)).filter(Boolean),
  }))
  const effects = p.effects.map(resolve).filter(Boolean),
    graphics = p.graphics.map(resolve).filter(Boolean)
  return {
    mode,
    clip: clip.name,
    seconds,
    bpm: p.bpm,
    seed: p.seed,
    room: p.room,
    liveRoom: p.liveRoom,
    spill: p.spill,
    soundstage: p.soundstage,
    master: p.master,
    glue: p.glue ?? 0,
    truePeak: p.truePeak ?? false,
    saturation: p.saturation ?? 0,
    mixScenes: p.mixScenes ?? [],
    ceiling: p.ceiling,
    loop: p.loop,
    actors: p.actors ?? [],
    beats: p.beats ?? [],
    duckDb: p.duckDb ?? 0,
    levelVoice: p.levelVoice ?? false,
    tracks,
    effects,
    graphics,
    issues: [...new Set(issues)],
  }
}
