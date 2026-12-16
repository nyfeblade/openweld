import { scene, patches } from './scenes.js'
import { track, cue, compile, clamp } from '../plan.js'
import { foleyModels } from '../foley.js'
import { random, hash } from '../synth.js'
import { mix, wav } from '../audio.js'
import { strToU8, zipSync } from 'fflate'
export const end = (l) => l.start + l.duration + (l.count > 1 ? l.span : 0)
export function check(s) {
  if (
    s?.format !== 'OpenWeld.FoleyLab' ||
    s.version !== 1 ||
    typeof s.title !== 'string' ||
    typeof s.description !== 'string' ||
    !Number.isInteger(s.fps) ||
    s.fps < 12 ||
    s.fps > 120 ||
    !Number.isFinite(s.seconds) ||
    s.seconds < 2 ||
    s.seconds > 30 ||
    typeof s.film !== 'string' ||
    !Number.isFinite(s.offset) ||
    s.offset < 0 ||
    !Number.isInteger(s.serial) ||
    s.serial > 1000000 ||
    s.serial < 1 ||
    !Number.isInteger(s.seed) ||
    s.seed < 0 ||
    s.seed > 4294967295 ||
    !Number.isFinite(s.master) ||
    s.master > 18 ||
    s.master < -60 ||
    !Number.isFinite(s.frame) ||
    s.frame < 0 ||
    s.frame >= s.seconds * s.fps ||
    !Array.isArray(s.layers) ||
    !s.layers.length ||
    s.layers.length > 16
  )
    throw Error('Choose a Foley Lab project with 1–16 layers and 2–30 seconds of audio.')
  const ids = new Set()
  for (const l of s.layers) {
    if (
      !l ||
      ids.has(l.id) ||
      typeof l.label !== 'string' ||
      !/^layer\d+$/.test(l.id) ||
      !Array.isArray(l.env) ||
      l.env.length !== 9 ||
      !l.env.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
      !Number.isInteger(l.count) ||
      l.count < 1 ||
      l.count > 32 ||
      ![l.start, l.span, l.duration, l.gain, l.pan, l.pitch, l.send, l.curve, l.jitter, l.sweep].every(
        Number.isFinite,
      ) ||
      l.start < 0 ||
      l.duration < 0.02 ||
      l.span < 0 ||
      end(l) > s.seconds + 0.00001 ||
      !Number.isFinite(end(l)) ||
      !(Object.hasOwn(patches, l.type) || Object.hasOwn(foleyModels, l.type) || l.type === 'sample')
    )
      throw Error('Check the source, timing and envelope for ' + l.label)
    ids.add(l.id)
    if (
      l.fixedSeed !== undefined &&
      (!Number.isInteger(l.fixedSeed) || l.fixedSeed < 0 || l.fixedSeed > 4294967295)
    )
      throw Error('Invalid take number')
    if (
      l.map &&
      (!Array.isArray(l.map) ||
        l.map.length !== l.count ||
        !l.map.every(
          (a) => Array.isArray(a) && a.length === 2 && a.every((v) => Number.isFinite(v) && v >= 0 && v <= 1),
        ))
    )
      throw Error('Invalid motion map')
    if (
      l.type === 'sample' &&
      (!l.pcm || l.count !== 1 || !Number.isFinite(l.rawLength) || l.rawLength < 0.02 || l.rawLength > 12)
    )
      throw Error('Use one event per recording layer.')
  }
  return s
}
export function hits(l, seed) {
  const take = l.lock ? (l.fixedSeed ?? 0) : seed,
    r = random(hash(l.id, take))
  return Array.from({ length: l.count }, (_, i) => {
    const f = i / Math.max(1, l.count - 1),
      u = clamp(f + (i && i < l.count - 1 ? (r() * l.jitter * 0.74) / l.count : 0))
    const t =
      l.start + (l.count === 1 ? 0 : l.span * (l.map?.[i]?.[0] ?? Math.pow(u, Math.pow(2, l.curve * 1.9))))
    return {
      time: t,
      pitch: l.pitch + r() * l.jitter * 5,
      velocity: 0.9 * (l.map?.[i]?.[1] ?? 1) * (1 + r() * l.jitter * 0.86),
      id: 'hit' + i + 'v' + take,
    }
  })
}
function buildTrack(l, seed) {
  const c = hits(l, seed).map(({ time, pitch, velocity, id }) => {
    const props = { pitch, velocity }
    if (Object.hasOwn(patches, l.type)) {
      const layers = structuredClone(patches[l.type])
      for (const x of layers) {
        if (l.sweep) x.pan = [-l.sweep, l.sweep]
        if (l.color) {
          const adjust = (n) => clamp(n * 2 ** (l.color / 12), 25, 20000)
          if (x.source === 'noise' || x.cutoff)
            x.cutoff = Array.isArray(x.cutoff) ? x.cutoff.map(adjust) : adjust(x.cutoff ?? 12000)
        }
        if (l.tail) x.release = l.duration * l.tail
      }
      return cue(id, 'patch', time, l.duration, { ...props, layers })
    }
    props.space = l.space ?? 'dry'
    props.reflections = l.reflections ?? 0.5
    props.distance = l.distance ?? 0
    if (l.sweep) {
      const d = Math.min(9, l.duration * 76) * l.sweep
      props.path = [
        [-d, 0, 0.6 + props.distance],
        [0, 0, 0.6 + props.distance],
        [d, 0, 0.6 + props.distance],
      ]
    }
    if (l.type === 'sample' && props.space === 'dry' && !props.path && !props.distance) delete props.space
    if (l.type === 'sample')
      return cue(id, 'sample', time, l.duration, {
        ...props,
        pcm: l.pcm,
        pcmRight: l.pcmRight,
        trim: l.trim ?? 0,
      })
    const { material, hardness, roughness, density, loss, modes, sizeFactor } = l
    return cue(id, 'foley', time, l.duration, {
      ...props,
      foley: l.type,
      material,
      hardness,
      roughness,
      density,
      loss,
      modes,
      sizeFactor,
    })
  })
  const auto = l.env.map((v, i) => [
    l.start + ((end(l) - l.start) * i) / 8,
    Math.max(-80, 20 * Math.log10(Math.max(0.0001, v))),
  ])
  return track(l.id, l.label, c, {
    gain: l.gain,
    send: l.send,
    pan: l.pan,
    comp: 0.09,
    mute: !!l.mute,
    solo: !!l.solo,
    automation: auto,
  })
}
export function session(s) {
  check(s)
  const project = {
    version: 1,
    name: s.title + ' · ' + s.description,
    nodes: [],
    materials: { Porcelain: { color: '#e3e6ee', roughness: 0.32 } },
    clips: [{ name: 'Cue', fps: s.fps, end: Math.round(s.fps * s.seconds), keys: {} }],
  }
  project.production = {
    mode: 'orbit',
    clip: 'Cue',
    seconds: s.seconds,
    bpm: 120,
    seed: 35490,
    room: 0.43,
    master: s.master,
    ceiling: -1.5,
    truePeak: true,
    saturation: 0.04,
    loop: false,
    tracks: s.layers.map((l) => buildTrack(l, s.seed)),
    effects: [],
    graphics: [],
    library: [],
  }
  return project
}
export function render(s, cache) {
  const doc = session(s),
    plan = compile(doc)
  return { doc, issues: plan.issues, ...mix(plan, { stems: true, cache }) }
}
export function asset(s) {
  const { tracks } = session(s).production
  return {
    format: 'OpenWeld.Library',
    version: 1,
    items: tracks.map((t) => ({
      id: 'fx' + s.seed + t.id,
      kind: 'track',
      name: s.title + ' / ' + t.name,
      data: t,
    })),
  }
}
export function pack(s, variants = 0) {
  const entries = {}
  for (let i = 0; i <= variants; i++) {
    const take = { ...s, seed: (s.seed + i) >>> 0 }
    const { audio, doc, layers } = render(take)
    const name = variants ? 'Take ' + String(i + 1).padStart(2, '0') + '/' : ''
    entries[name + 'Mix.wav'] = wav(audio)
    entries[name + 'Session.openweld.json'] = strToU8(JSON.stringify(doc))
    entries[name + 'Project.foley.json'] = strToU8(JSON.stringify(take))
    if (!variants) {
      for (const [j, l] of layers.entries()) {
        const label = s.layers
          .find((a) => a.id === l.id)
          .label.replace(/[^a-z0-9 -]/gi, '')
          .slice(0, 48)
        entries['Stems/' + String(j + 1).padStart(2, '0') + ' ' + label + '.wav'] = wav(l.audio)
      }
      entries['Layers.library.json'] = strToU8(JSON.stringify(asset(take)))
    }
  }
  return zipSync(entries, { level: 2 })
}
