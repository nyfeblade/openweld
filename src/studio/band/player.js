import { library } from './library.js'
import { decodeIMA } from './wave.js'
const cache = new WeakMap()
const constrain = (v, a, b) => Math.min(b, Math.max(a, v))
const rnd = (seed) => () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5
// Root and velocity nearest neighbours, with cyclic alternate takes.
// Use the same microphone pair for both channels on every stroke.
function choose(kind, art, key, velocity, turns, seed) {
  let min = Infinity,
    take
  const matches = []
  for (const s of library[kind]) {
    const label = s.art ?? (kind === 'upright' ? 'pluck' : 'note')
    if (label !== art) continue
    const distance = 10 * Math.abs(s.key - key) + Math.abs(velocity - s.velocity)
    if (distance < min) {
      min = distance
      matches.length = 0
    }
    if (distance === min) matches.push(s)
  }
  if (!matches.length) throw Error('Missing articulation ' + kind + '/' + art)
  const register = matches[0]
  const turn = turns.get(register) ?? (seed >>> 0) % 11
  turns.set(register, turn + 1)
  take = matches[turn % matches.length]
  let decoded = cache.get(take)
  if (!decoded) {
    decoded = decodeIMA(take.data)
    cache.set(take, decoded)
  }
  return [take, decoded]
}
// Four-point interpolation keeps transposition and continuously varying
// intonation independent of the original sample rate.
function cubic(x, i, t) {
  const a = x[i - 1],
    b = x[i],
    c = x[i + 1],
    d = x[i + 2]
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}
const hats = new Set([23, 42, 44, 46])
export function renderPlayers(audio, events, rate, seed, loop, texture = 1) {
  if (!events.length) return
  const random = rnd(seed),
    turns = new Map(),
    last = new Map()
  const frames = audio.length >> 1
  let work = rate * Math.max(540, (frames / rate) * 18)
  events.sort((a, b) => a.at - b.at)
  // A restruck string and a closing hat damp the previous vibration.
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i],
      drum = e.kind === 'studioKit'
    if (drum && !hats.has(e.key)) continue
    if (e.art && e.art !== 'pluck' && e.art !== 'note' && e.art !== 'mute') continue
    const group = drum ? 'hat' : e.kind === 'upright' ? 'finger' : 'key' + e.key
    const next = last.get(group)
    if (next) e.choke = next.at - e.at
    last.set(group, e)
  }
  function fire(e, art, at, level, hold, release) {
    const { kind, key, velocity } = e
    const [s, wav] = choose(kind, art, key, velocity, turns, seed)
    const raw = kind === 'studioKit' || art === 'up' || art === 'down' || art === 'noise' || art === 'release'
    const tuning =
      (raw ? 0 : key - s.key) +
      (e.pitch ?? 0) +
      ((s.cents ?? 0) +
        (e.cents ?? 0) +
        random() * (kind === 'grand' ? 0.6 : kind === 'studioKit' ? 8 : 2) * texture) /
        100
    const speed = (wav.rate / rate) * 2 ** (constrain(tuning, -36, 36) / 12)
    const bend = 2 ** ((e.bend ?? 0) / 1200) - 1,
      glide = Math.max(1, (e.glide ?? 0.047) * rate)
    const pan = constrain((e.pan || 0) + (s.pan || 0), -1, 1)
    const gain = (s.gain ?? 1) * level * (1 + random() * 0.027 * texture)
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4),
      r = gain * Math.sin(((pan + 1) * Math.PI) / 4)
    const begin = Math.round(at * rate)
    const damp = hold * rate,
      tail = Math.max(1, release * rate)
    const count = Math.ceil(
      Math.min(
        loop ? Infinity : frames - begin,
        damp + tail,
        (wav.left.length - 3) / speed + Math.abs(bend) * glide,
      ),
    )
    work -= count
    if (work < 0) throw Error('Too many simultaneous sampled voices. Shorten the pattern.')
    for (let i = 0, p = 1; i < count; i++) {
      const j = p | 0
      if (j + 2 >= wav.left.length) break
      const off = begin + i
      if (off >= 0 || loop) {
        let envelope = Math.min(1, i / 20, (wav.left.length - 3 - p) / (wav.rate * 0.045))
        if (i > damp) {
          const t = (i - damp) / tail
          envelope *= (1 - t) ** 2
        }
        const frame = (loop ? ((off % frames) + frames) % frames : off) * 2
        const t = p - j
        const a = cubic(wav.left, j, t)
        audio[frame] += l * a * envelope
        audio[frame + 1] += r * (wav.left === wav.right ? a : cubic(wav.right, j, t)) * envelope
      }
      p += speed * (i < glide ? 1 + bend * (1 - i / glide) ** 2 : 1)
    }
  }
  for (const e of events) {
    const { kind, key, at, velocity, duration } = e
    const choke = e.choke ?? Infinity
    const level = velocity * (e.gain ?? 1)
    if (kind === 'grand') {
      const pedal = e.pedal ?? 0
      const length = Math.min(choke, duration + pedal)
      fire(e, e.art ?? 'note', at, level, length, Math.min(0.64, 0.18 + 0.004 * (101 - key)))
      if (!e.art && texture && key < 92) {
        fire(e, 'release', at + duration, level * texture * 0.55, Infinity, 0)
        if (e.pedalDown) fire(e, 'down', Math.max(0, at - 0.012), texture * 0.23, Infinity, 0)
        if (e.pedalUp) fire(e, 'up', at + duration + pedal, texture * 0.24, Infinity, 0)
      }
    } else if (kind === 'studioKit') {
      fire(e, 'note', at, level, Math.min(choke, e.gated ? duration : Infinity), 0.028)
    } else {
      const art = e.art ?? 'pluck'
      const incidental = art === 'noise' || art === 'release'
      fire(
        e,
        art,
        at,
        level * (incidental ? texture : 1),
        incidental ? Infinity : Math.min(choke, duration),
        0.075,
      )
    }
  }
}
