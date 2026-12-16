import { samplerCatalog } from './resample/catalog.js'
import { liveRoomControls } from './liveRoom.js'
import { laneRanges, validateLocks } from './sequence.js'
import { takeTexture } from './texture.js'
import { captureModes } from './modal.js'
import { foleyModels, validateFoley } from './foley.js'
import { rooms, roomTail, validateSpace } from './space.js'
import { sundive } from './sundive.js'
import { grooves, beatTrack, lanes } from './groove.js'
import { inserts } from './inserts.js'
import { assert, track, cue, production, validateProduction, clamp, round, melodic } from './plan.js'
import { designs, sources, curves } from './patch.js'
import { compose, styles, formNames } from './score.js'

export function soundCatalog() {
  return {
    resample: samplerCatalog,
    producer:{
      workflow:'listen analyses the master and score. produce previews a session or new composition. includeAudio:true returns A and B in one level-matched preview. To commit repeat producer options with revision, takeId and choice A or B. To replace existing audio with a new composition add replace:true.',
      producer:{source:'new',ensemble:'acoustic',form:['verse','hook','outro'],seed:767,direction:'warm, varied, bigger hook',rounds:2},
      ensembles:['acoustic','electronic','cinematic'],leads:['grand','solo','wire','vocal','prism','felt','mallet','tines'],
      feedback:'Inside producer set controls or profile with presence, lift, warmth, bass, movement and space from -1 to 1. Set locks to protected track IDs. Use edits for explicit phrase, mix or replace requests. A replace edit takes track, start, end and notes in absolute beats. See Sound studio in the guide.',
      instruments:'wire models pick position and string damping. vocal uses syllable and target from ah, eh, ee, oh, oo, mm plus vibrato, breath, bend and glide as the sixth note field.'
    },
    stepLanes: laneRanges,
    sequence:
      'Try parts:[{id:"riff",instrument:"acid",steps:[41,0,53,48],beats:0.25,cycles:4,locks:{slide:[0,0,0.5,0],cutoff:[0.3,0.65,0.8]}}]. Put multiple clips in patterns:[{start,steps,beats,cycles,locks,velocity,pan}] on one part. Pattern start and beats are in quarter notes. Use locks on notes or parts. Each lane is a number or 1–128 cyclic values. Velocity multiplies strikes, timing offsets and gates scale by step. Acid uses cutoff, resonance, slide and accent. Supersaw uses cutoff and slide. Breakkit uses GM keys 35–56, 70 and 75. A track can follow another with keyInput:{track,depth,attack,release}, depth 0–1, times in ms. Add saturation 0–1 and truePeak:true to the master.',
    recording: {
      mix: liveRoomControls,
      usage:
        'compose with style quartet (Night Ferry with solo tenor sax) or trio, 4-bar sections including solo, grit from 0 to 1. For parts choose solo (tenor with optional art tongue/slur/ghost/accent/fall), grand, studioKit or upright. Track mic accepts send, position and depth. Set shared liveRoom with size, decay, damping, width, lowCut, predelay and balance. Tape drive per track 0–1, texture 0–2. Note tuple sixth field accepts an articulation object with pedal in seconds or art (pluck, mute, ghost, release, noise), bend cents and glide seconds.',
    },
    styles: { ...styles, sundive: { name: 'Slipstream', bpm: 144, bars: 16 } },
    groove: {
      presets: grooves,
      lanes,
      usage:
        'design or compose with beat:{preset,bars,swing,fill,start} or beat:{rows,bars}. Seven rows of 16 characters, . rest, 1-9 velocity. Start in seconds.',
    },
    live: 'mixScenes:[{name,levels:{trackId:dB}}], -60 off through 0 full. glue 0–1 links bus compression across stems. Each part can include ride:[[seconds,linearGain]] after effects.',
    formNames,
    inserts,
    insertGuide:
      'Ordered inserts use type plus parameters. Values in catalog are [min,max,default,step]. Up to eight per track, bypass:true to disable.',
    soundstage:
      'Set soundstage:{listener:[[seconds,x,y,z,yawDegrees]],boxes:[{min:[x,y,z],max:[x,y,z],material:"concrete"}]} for world-space moving receivers, finite reflections and occlusion on cues with path or follow. Materials concrete, metal, glass, wood, water, textile, foam.',
    foley: foleyModels,
    texture:
      'Layer a recorded take on a Foley model with texture:{track,cue,blend:.68,grain:.43,scatter:.83,speed:1,tracking:.22,source}. 0.25–12 seconds from trim. Grain .06–1.8 seconds, speed .35–2, other controls 0–1.',
    spaces: Object.keys(rooms),
    foleyGuide:
      'Use effects:[{foley:"walk",material:"wood",space:"hall",duration:3,path:[[-3,0,2],[3,0,2]]}]. Use directivity -1 rear to 1 forward along a path, or set emissionAxis:[x,y,z] for fixed orientation. Set sizeFactor .2–5, hardness, roughness, loss, density and reflections 0–1. Curves use activity:[0.1,1,0.3] with 1–32 samples. Positions [x,y,z] metres at even times, X right Y up. Or use node, follow:true and listener:[x,y,z] for the scene trajectory. To infer a resonant object use capture:{track, cue} with an isolated recorded tap, or modes:[[Hz, decay seconds, relative gain]] for contact sounds and rain. gameLoop:true crossfades the raw source in foleyBank ZIP export.',
    designs,
    sources,
    curves,
    melodic,
    score:
      'Supply a style or write parts directly. Each section is four bars. Motif triples are [beat, MIDI note, gate in beats]. Parts accept locks and keyInput. Each part has id, instrument, notes as [beat, MIDI note, gate in beats, velocity, pan].',
    design:
      'Each effect has preset or layers, time, duration and optional id, pitch, velocity, pan, node, trigger, frame, send, echo. Curves accept evenly spaced values. Use offset and length as fractions, attack and release in seconds, decay as inverse seconds, db as layer gain. Choose filter low/band/high, q, drive, drift, flutter, depth or partials [ratio, gain, decay]. For grains set count, grain seconds, cents, spread and scatter.',
    review:
      'Inspect a complete mix, audition sections and tails, adjust cues or track levels through openweld_apply and repeat. Export a WAV and deliver the editable session.',
  }
}

export function designTrack(x, id) {
  assert(x && typeof x === 'object', 'Set a sound design')
  if (x.preset != null) assert(Object.hasOwn(designs, x.preset), 'Choose a sound preset')
  const f = x.foley !== undefined
  if (f)
    assert(
      Object.hasOwn(foleyModels, x.foley) && !x.preset && !x.layers,
      'Choose a single Foley model or patch',
    )
  const d = f ? foleyModels[x.foley] : designs[x.preset]
  assert(d || x.layers, 'Choose a preset, Foley model or layers')
  const { time = 0, duration = d?.duration ?? 1, layers = d?.layers, name = d?.name ?? 'Custom sound' } = x
  assert(typeof name === 'string' && name.length <= 120, 'Choose a short track name')
  const q = f
    ? cue('sound', 'foley', time, duration, {
        foley: x.foley,
        material: x.material ?? 'auto',
        space: x.space ?? d.space,
        velocity: 1,
      })
    : cue('sound', 'patch', time, duration, { layers: structuredClone(layers), velocity: 1 })
  if (f)
    for (const k of [
      'activity',
      'loss',
      'hardness',
      'roughness',
      'density',
      'sizeFactor',
      'reflections',
      'path',
      'follow',
      'listener',
      'gameLoop',
      'width',
      'modes',
      'texture',
      'directivity',
      'emissionAxis',
    ])
      if (x[k] !== undefined) q[k] = structuredClone(x[k])
  for (const k of [
    'velocity',
    'pitch',
    'pan',
    'trigger',
    'node',
    'frame',
    'distance',
    'occlusion',
    'repeat',
    'interval',
    'attack',
    'fade',
  ])
    if (x[k] !== undefined) q[k] = x[k]
  if (f) {
    validateFoley(q)
    validateSpace(q)
  }
  const t = track(x.id ?? id, name, [q], { send: f ? 0 : 0.23 })
  for (const k of [
    'gain',
    'send',
    'comp',
    'low',
    'high',
    'echo',
    'delayBeats',
    'duck',
    'automation',
    'ride',
    'keyInput',
    'mic',
    'tape',
    'resonance',
    'inserts',
  ])
    if (x[k] !== undefined) t[k] = x[k]
  return t
}
function stepPattern(x, bpm, id = 'pattern') {
  if (x.locks !== undefined) validateLocks(x.locks)
  const { steps, start = 0, cycles = 1, beats = 0.25, velocity = 0.8, pan = 0, locks } = x
  assert(
    Array.isArray(steps) && steps.length > 0 && steps.length <= 128 && !x.notes,
    'Use 1–128 steps or a note list per part',
  )
  assert(
    Number.isInteger(cycles) &&
      cycles >= 1 &&
      cycles <= 128 &&
      Number.isFinite(start) &&
      Number.isFinite(beats) &&
      beats >= 0.125 &&
      beats <= 32,
    'Check pattern start, step length and repeat count',
  )
  const length = (steps.length * beats * cycles * 60) / bpm
  assert(length <= 60, 'Use a pattern of 60 seconds or less')
  return [
    cue(id, x.instrument, round((start * 60) / bpm), round(length), {
      notes: [...steps],
      beats,
      velocity,
      pan,
      repeat: cycles > 1,
      ...(locks ? { locks: structuredClone(locks) } : {}),
    }),
  ]
}
function partTrack(x, i, bpm) {
  assert(
    melodic.includes(x?.instrument) &&
      (x.patterns !== undefined ||
        x.steps !== undefined ||
        (Array.isArray(x.notes) && x.notes.length <= 512)),
    'Choose an instrument and up to 512 notes per part',
  )
  if (x.locks !== undefined) validateLocks(x.locks)
  if (x.patterns !== undefined)
    assert(
      Array.isArray(x.patterns) && x.patterns.length > 0 && x.patterns.length <= 512 && !x.steps && !x.notes,
      'Supply 1–512 patterns without a top-level steps or notes array',
    )
  const events =
    x.patterns !== undefined
      ? x.patterns.flatMap((pat, i) => {
          assert(pat && typeof pat === 'object' && !Array.isArray(pat), 'Use an object for each pattern')
          return stepPattern(
            { velocity: x.velocity, pan: x.pan, locks: x.locks, ...pat, instrument: x.instrument },
            bpm,
            'pattern' + i,
          )
        })
      : x.steps !== undefined
        ? stepPattern(x, bpm)
        : x.notes.map((row, n) => {
            assert(
              Array.isArray(row) &&
                row.length >= 3 &&
                row.length <= 6 &&
                row.slice(0, 5).every(Number.isFinite),
              'Use [beat, note, gate, velocity, pan, articulation] tuples',
            )
            const [start, k, gate, velocity = 0.8, pan = 0, expression = {}] = row
            assert(
              expression &&
                typeof expression === 'object' &&
                !Array.isArray(expression) &&
                Object.keys(expression).every((key) =>
                  ['art', 'pedal', 'cents', 'bend', 'glide', 'pedalDown', 'pedalUp','pick','damping','breath','vibrato','syllable','target'].includes(key),
                ),
              'Invalid articulation options',
            )
            return cue('n' + n, x.instrument, round((start * 60) / bpm), round((gate * 60) / bpm), {
              ...(x.locks
                ? {
                    locks: Object.fromEntries(
                      Object.entries(x.locks).map(([k, v]) => [k, Array.isArray(v) ? v[n % v.length] : v]),
                    ),
                  }
                : {}),
              ...expression,
              notes: [k],
              velocity,
              pan,
              beats: round(clamp(gate, 0.125, 32)),
            })
          })
  const { id = 'part' + i, name = x.instrument } = x
  assert(typeof name === 'string' && name.length <= 120, 'Choose a short part name')
  const t = track(id, name, events)
  for (const k of [
    'gain',
    'send',
    'comp',
    'low',
    'high',
    'echo',
    'delayBeats',
    'duck',
    'automation',
    'ride',
    'keyInput',
    'texture',
    'mic',
    'tape',
    'resonance',
    'inserts',
  ])
    if (x[k] !== undefined) t[k] = x[k]
  return t
}
// Edits are built on a copy. Only an explicit replace can discard existing audio.
// Preserve the selected clip, graphics, visual effects and asset library.
export function arrange(doc, options) {
  const { action, parts = [], effects = [], replace = false } = options
  assert(['compose', 'design'].includes(action), 'Choose compose or design')
  assert(
    Array.isArray(parts) && Array.isArray(effects) && parts.length + effects.length <= 24,
    'Choose up to 24 tracks',
  )
  assert(
    action === 'compose' ||
      effects.length ||
      parts.length ||
      options.beat ||
      options.soundstage !== undefined,
    'Include effects or parts',
  )
  const p = structuredClone(doc.production ?? production(doc, { tracks: [] }))
  if (replace === true) {
    p.tracks = []
    delete p.mixScenes
    delete p.producerScore
  }
  if (options.soundstage === null) delete p.soundstage
  else if (options.soundstage !== undefined) p.soundstage = structuredClone(options.soundstage)
  const musical = action === 'compose' && (options.style != null || !parts.length)
  if (musical) {
    assert(
      !p.tracks.some((t) => t.cues.length),
      'Use replace:true to replace an existing arrangement or add parts without a style',
    )
    delete p.producerScore
    Object.assign(p, options.style === 'sundive' ? sundive(options) : compose(options))
  } else {
    for (const k of ['seed', 'bpm']) if (options[k] != null) p[k] = options[k]
  }
  for (const [i, x] of parts.entries()) p.tracks.push(partTrack(x, i, p.bpm))
  for (let x of effects) {
    if (x?.texture?.track !== undefined) {
      assert(x.foley, 'Choose a Foley model for recorded texture')
      const ref = doc.production?.tracks
        .find((t) => t.id === x.texture.track)
        ?.cues.find((c) => c.id === x.texture.cue)
      x = { ...x, texture: takeTexture(ref, x.texture) }
    }
    let n = 1
    while (p.tracks.some((t) => t.id === 'fx' + n)) n++
    if (x?.capture !== undefined) {
      assert(x.foley && !x.modes, 'Use capture on a Foley sound without custom modes')
      const ref = doc.production?.tracks
        .find((t) => t.id === x.capture?.track)
        ?.cues.find((q) => q.id === x.capture?.cue)
      p.tracks.push(designTrack({ ...x, modes: captureModes(ref) }, 'fx' + n))
    } else p.tracks.push(designTrack(x, 'fx' + n))
  }
  if (options.beat) {
    let n = 1
    while (p.tracks.some((t) => t.id === 'beat' + n)) n++
    p.tracks.push(beatTrack(options.beat, 'beat' + n, p.bpm))
  }
  for (const k of [
    'seconds',
    'master',
    'room',
    'ceiling',
    'loop',
    'glue',
    'saturation',
    'liveRoom',
    'spill',
    'truePeak',
    'mixScenes',
  ])
    if (options[k] != null) p[k] = options[k]
  if (options.seconds == null && !musical) {
    let end = 0
    for (const t of p.tracks)
      for (const q of t.cues)
        if (!q.trigger || q.trigger === 'time')
          end = Math.max(
            end,
            q.time +
              q.duration +
              (q.pedal ?? 0) +
              (q.kind === 'studioKit' ? 1.3 : 0) +
              (q.kind === 'foley' ? roomTail(q) : 0),
          )
    p.seconds = Math.max(
      !doc.production || replace === true ? 2 : p.seconds,
      Math.min(180, round(end + 0.55)),
    )
  }
  return validateProduction(p)
}
