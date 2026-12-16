// VCSL tenor. The spot feed is mono, then panned into the session.
// Notes here use concert pitch and time in seconds like band/player.js.
import { library } from '../library.js'
import { decodeIMA } from '../wave.js'

const cache = new WeakMap()
const tau = 2 * Math.PI
const cap = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
const unit = (v) => cap(v, 0, 1)
const smooth = (t) => t * t * (3 - 2 * t)
const isSlurred = (a, b) =>
  a &&
  b &&
  a.key !== b.key &&
  (b.art === 'slur' ? b.at - a.at - a.duration < 0.085 : !b.art && b.at - a.at - a.duration < 0.035)

function select(key, velocity, art) {
  let best,
    cost = Infinity
  for (const sample of library.solo) {
    if (sample.art !== art) continue
    const err = Math.abs(key - sample.key) + Math.abs(velocity - sample.velocity) * 1.4
    if (err < cost) {
      best = sample
      cost = err
    }
  }
  if (!best) throw Error('Missing tenor ' + art + ' bank')
  if (!cache.has(best)) cache.set(best, decodeIMA(best.data))
  return [best, cache.get(best)]
}

function read(x, p) {
  const i = Math.floor(p),
    t = p - i
  const a = x[i - 1],
    b = x[i],
    c = x[i + 1],
    d = x[i + 2]
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

// A freer phase at the splice makes the reed disappear halfway through
// a crossfade. Find the same part of a cycle in the recorded release.
function align(x, pos, release, period, level) {
  let min = Infinity,
    best = release
  const i = Math.floor(pos)
  const span = Math.min(Math.round(period * 2), 480)
  for (let j = release - period; j <= release + period; j += 2) {
    let cost = 0
    for (let k = 0; k < span; k += 3) cost += (x[i + k] - level * x[j + k]) ** 2
    if (cost < min) {
      min = cost
      best = j
    }
  }
  return best
}

// Short, band-limited inhalation during a phrase rest and a much quieter
// damped pad noise on finger changes. Use a separate RNG from take choice.
function air(audio, rate, at, duration, level, pan, seed, pad = false) {
  const first = Math.max(0, Math.round(at * rate))
  const count = Math.min((audio.length >> 1) - first, Math.round(duration * rate))
  const l = level * Math.cos(((1 + pan) * Math.PI) / 4),
    r = level * Math.sin(((1 + pan) * Math.PI) / 4)
  let a = 0,
    b = 0,
    c = 0
  const coeff = (f) => 1 - Math.exp((-tau * f) / rate)
  const hi = coeff(pad ? 1160 : 2850),
    lo = coeff(pad ? 106 : 470),
    top = coeff(pad ? 3800 : 6300)
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const u = i / count
    const noise = seed / 4294967296 - 0.5
    a += hi * (noise - a)
    b += lo * (noise - b)
    c += top * (noise - c)
    const filter = a - b + (pad ? 0.085 : 0.06 + 0.22 * u) * (c - a)
    const gain = pad
      ? Math.min(1, u * 40) * Math.exp(-6.8 * u) * (1 - u)
      : Math.sin(Math.PI * u) ** 1.75 * (1 - 0.16 * Math.cos(tau * u * 1.7))
    const y = (filter + (pad ? 0.09 * Math.sin(tau * u * 5.3) : 0)) * gain
    const j = (first + i) * 2
    audio[j] += y * l
    audio[j + 1] += y * r
  }
}

export function renderSolo(audio, events, rate, seed = 1, texture = 1, loop = false) {
  if (!events.length || !audio.length) return
  const frames = audio.length >> 1
  const notes = events
    .filter((e) => e.duration > 0 && e.velocity > 0 && e.key > 0 && e.at < frames / rate)
    .sort((a, b) => a.at - b.at)
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
  let budget = rate * Math.max(540, (frames / rate) * 18)
  for (let n = 0; n < notes.length; n++) {
    const e = notes[n],
      previous = notes[n - 1],
      next = notes[n + 1]
    const slur = isSlurred(previous, e),
      connect = isSlurred(e, next)
    const { key, at, velocity, art } = e
    const hold = connect ? next.at - at : Math.min(e.duration, next ? next.at - at : Infinity)
    if (hold < 0.001) continue
    const accent = art === 'accent',
      fall = art === 'fall',
      ghost = art === 'ghost'
    const power = unit(velocity + (accent ? 0.16 : ghost ? -0.3 : 0) + rand() * 0.05 * texture)
    const short = hold < 0.145 && !slur && !connect && !fall
    const vibrato = hold >= 0.58 && power < 0.81 && !accent && key <= 86
    const [s, wav] = select(key, power, short ? 'short' : vibrato ? 'vibrato' : 'hold')
    const data = wav.left
    const period = Math.round(wav.rate / (440 * 2 ** ((s.key - 69) / 12)))
    const begin = Math.round(at * rate)
    const pan = cap(e.pan ?? 0, -1, 1)
    // A soft passing note keeps some of the support of the previous
    // breath, even when it is fingered lightly.
    const support = slur ? Math.min(0.095, Math.max(0, previous.velocity - velocity) * 0.33) : 0
    const level = (velocity + support) * (e.gain ?? 1) * (ghost ? 0.63 : accent ? 1.07 : 1)
    const gain = s.gain * level * (1 + rand() * 0.04 * texture)
    const left = gain * Math.cos(((1 + pan) * Math.PI) / 4),
      right = gain * Math.sin(((1 + pan) * Math.PI) / 4)
    const jitter = rand() * 5 * texture
    const pitch = cap((e.pitch ?? 0) + key - s.key + ((e.cents ?? 0) + jitter) / 100, -24, 24)
    const speed = (wav.rate / rate) * 2 ** (pitch / 12)
    const airGap = previous ? at - previous.at - previous.duration : at
    if (texture && airGap > 0.3 && !slur) {
      const length = Math.min(airGap - 0.06, 0.215 + rand() * 0.1)
      air(audio, rate, at - length - 0.044, length, 0.011 * texture * level * (1 + rand() * 0.46), pan, seed)
    }
    if (texture && previous && key !== previous.key)
      air(audio, rate, at - 0.006, 0.029, 0.038 * texture * level, pan, seed, true)
    const shift = e.bend ?? texture * (slur ? cap((previous.key - key) * 8, -48, 42) : -8 + rand() * 9)
    const glide = Math.max(0.0001, e.glide ?? Math.min(hold * 0.53, slur ? 0.052 : 0.087))
    const tone = unit(0.29 + 0.7 * power)
    const open = 1 - Math.exp((-tau * (800 + 10800 * tone * tone)) / rate)
    const vibratoRate = 5.1 + rand() * 0.91
    const phase = rand() * tau
    const depth = (vibrato ? 1.15 : 5.8 + rand() * 4) * texture
    const release = !short && !connect && !fall && hold > 0.16
    const tail = connect ? 0.023 : fall ? 0.048 : short ? 0.21 : release ? 0.26 : 0.096
    const count = Math.min(loop ? Infinity : frames - begin, Math.ceil(rate * (hold + tail)))
    budget -= count
    if (budget < 0) throw Error('Reduce the number of tenor notes or shorten the pattern.')
    let pos = slur ? wav.rate * (0.136 + rand() * 0.067) : 1,
      off = 0,
      filter = 0
    const cut = hold - 0.046
    const rise = 0.03 + rand() * 0.012
    for (let i = 0; i < count; i++) {
      const t = i / rate,
        elapsed = t - hold
      const lean = shift * unit(1 - t / glide) ** 2
      const wobble = tau * vibratoRate * t + 0.21 * Math.sin(phase + t * 9.7) + phase
      const tremolo = depth * Math.sin(wobble) * smooth(unit((t - 0.18) * 3.9))
      const endBend = fall ? -295 * unit((elapsed + 0.19) / 0.235) ** 2 : 0
      const advance = speed * 2 ** ((lean + tremolo + endBend) / 1200)
      if (short && pos >= s.frames - 3) break
      // Crossfade into the matched loop only on holds longer than the take.
      if (!short && pos >= s.edge + s.blend - 3) pos -= s.edge - s.loop
      let x = read(data, pos)
      if (!short && pos > s.edge) {
        const u = smooth(unit((pos - s.edge) / (s.blend - 3)))
        x += u * (read(data, s.loop + pos - s.edge) - x)
      }
      if (release && t >= cut) {
        if (!off) off = align(data, pos, s.release + Math.round(wav.rate * 0.058), period, s.decay)
        if (off >= s.frames - 3) break
        const amount = smooth(unit((t - cut) / 0.04))
        x += amount * (read(data, off) * s.decay - x)
        off += advance
      }
      const attack = slur ? Math.sin(Math.PI * 0.5 * unit(t / 0.023)) : unit(t / 0.0018)
      let env = attack
      if (connect) env *= Math.cos(Math.PI * 0.5 * unit(elapsed / tail))
      else if (short) env *= unit((s.frames - 3 - pos) / (wav.rate * 0.03)) * unit((tail - elapsed) / 0.073)
      else if (release)
        env *= unit((tail - elapsed) / 0.056) * (off ? unit((s.frames - 3 - off) / (wav.rate * 0.044)) : 1)
      else env *= unit(1 - elapsed / tail) ** 1.55
      if (fall) env *= 1 - 0.69 * smooth(unit((elapsed + 0.175) / 0.216))
      const swell =
        (0.91 + 0.09 * smooth(unit(t / Math.max(0.15, 0.51 * hold)))) *
        (1 - 0.08 * smooth(unit(1 + elapsed / 0.107)))
      const pressure =
        swell * (1 + 0.003 * tremolo + 0.025 * texture * Math.sin(phase + t * 7.4)) +
        (accent ? 0.24 * Math.exp(-t / 0.082) : 0)
      const valve = open * (1 - (ghost ? 0.4 : 0) - 0.11 * (1 - unit(t / rise)))
      filter += valve * (x - filter)
      const v = env * filter * pressure
      const frame = loop ? (begin + i) % frames : begin + i
      if (frame >= 0) {
        audio[frame * 2] += left * v
        audio[frame * 2 + 1] += right * v
      }
      pos += advance
    }
  }
}
