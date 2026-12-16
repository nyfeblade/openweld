import { pronunciations } from './pronunciations.js'
import { rate } from '../synth.js'
import { assert, clamp } from '../plan.js'
import { sin, saw, noise, signal, band, high, filter, rms, envelope, hz, tau } from './dsp.js'

// American English. Vowel targets are F1–F3 in Hz. Glides interpolate
// inside a segment; the edges are coarticulated with adjacent segments.
const vowel = {
  AA: [740, 1140, 2540],
  AE: [690, 1820, 2640],
  AH: [680, 1300, 2450],
  AO: [550, 860, 2410],
  EH: [580, 1800, 2510],
  ER: [465, 1310, 1690],
  IH: [410, 1990, 2550],
  IY: [290, 2330, 3090],
  UH: [440, 1020, 2240],
  UW: [310, 840, 2240],
  AX: [490, 1460, 2470],
}
const glides = { AW: ['AA', 'UH'], AY: ['AA', 'IH'], EY: ['EH', 'IY'], OW: ['AO', 'UW'], OY: ['AO', 'IH'] }
const sonorant = {
  R: [360, 1250, 1570],
  L: [390, 1120, 2700],
  M: [250, 1050, 2130],
  N: [285, 1640, 2550],
  NG: [265, 1930, 2290],
  W: vowel.UW,
  Y: vowel.IY,
}
const noiseBands = {
  S: [5100, 11200],
  Z: [4600, 10600],
  SH: [2100, 7300],
  ZH: [1900, 6800],
  F: [2300, 8600],
  V: [1650, 6200],
  TH: [3500, 8000],
  DH: [1450, 5700],
  HH: [850, 3900],
  T: [3900, 11000],
  D: [3300, 8500],
  K: [1350, 4800],
  G: [1400, 4600],
  P: [480, 3450],
  B: [350, 3000],
}
const digits = 'zero one two three four five six seven eight nine'.split(' ')
const letters =
  'ay bee see dee e eff gee aitch eye jay kay el em en oh pee cue are ess tee you vee doubleyou ex why zee'.split(
    ' ',
  )
function lookup(w) {
  if (w === 'openweld') return 'OW1 P AH0 N W EH1 L D'
  const dictionary = pronunciations()
  return Object.hasOwn(dictionary, w) ? dictionary[w] : undefined
}
export function phones(text) {
  assert(
    typeof text === 'string' && text.length <= 160 && /[a-z0-9]/i.test(text),
    'Enter a short English phrase',
  )
  const words = text
    .toLowerCase()
    .replace(/[0-9]/g, (d) => ' ' + digits[+d] + ' ')
    .match(/[a-z]+(?:'[a-z]+)?|[,.!?]/g)
  const result = []
  for (const word of words) {
    if (/^[,.!?]/.test(word)) {
      result.push('_')
      continue
    }
    const pron =
      lookup(word) ??
      Array.from(
        word,
        (w) => lookup(letters[w.charCodeAt(0) - 97]) ?? (w === 'w' ? 'D AH1 B AH0 L Y UW0' : ''),
      ).join(' ')
    result.push(...pron.split(/ +/).filter(Boolean), '|')
  }
  while (['|', '_'].includes(result.at(-1))) result.pop()
  return result
}
function segments(text) {
  const out = []
  const push = (name, ms, gain, first, last = first) => out.push({ name, ms, gain, first, last })
  for (const code of phones(text)) {
    const c = code.replace(/[012]/g, ''),
      weak = code.endsWith('0'),
      v = weak && c === 'AH' ? 'AX' : c
    if (vowel[v]) push(c, weak ? 71 : code.endsWith('1') ? 132 : 106, weak ? 0.59 : 1, vowel[v])
    else if (glides[c]) push(c, weak ? 116 : 180, weak ? 0.68 : 1, ...glides[c].map((k) => vowel[k]))
    else if (sonorant[c])
      push(c, c === 'R' ? 71 : 66, ['N', 'M', 'NG'].includes(c) ? 0.47 : 0.69, sonorant[c])
    else if (c === '|' || c === '_') push(c, c === '|' ? 26 : 124, 0)
    else {
      const affricate = c === 'CH' || c === 'JH'
      if (['P', 'B', 'K', 'G', 'T', 'D'].includes(c) || affricate) push('gap', 34, 0)
      const ph = affricate ? (c === 'CH' ? 'SH' : 'ZH') : c
      const voiced = ['D', 'G', 'B', 'Z', 'V', 'DH', 'ZH'].includes(ph)
      push(
        ph,
        ['P', 'B', 'K', 'G', 'T', 'D'].includes(ph) ? 46 : 82,
        voiced ? 0.25 : 0,
        voiced ? vowel.AX : undefined,
      )
    }
  }
  return out
}
export function speak(text, { speed = 1, pitch = 41, seed = 751 } = {}) {
  const seq = segments(text),
    seconds = seq.reduce((a, b) => a + b.ms, 0) / 1000 / speed
  assert(seconds <= 8 && seconds > 0.01, 'Keep speech within eight seconds')
  const out = new Float32Array(Math.ceil(seconds * rate)),
    rnd = noise(seed)
  const y = new Float64Array(4),
    z = y.slice(),
    d = [82, 108, 158, 265].map((w) => Math.exp((-Math.PI * w) / rate))
  let offset = 0,
    phase = 0
  for (const [j, part] of seq.entries()) {
    const { name, first, last, gain } = part,
      prev = seq[j - 1]?.last,
      next = seq[j + 1]?.first
    const n = Math.floor((rate * part.ms) / 1000 / speed)
    const burst = ['P', 'B', 'K', 'G', 'T', 'D'].includes(name)
    const h = noiseBands[name]
    const air = h ? band(signal(n / rate, rnd), ...h) : null
    const vel = air ? ((0.092 + (burst ? 0.18 : 0.021)) / Math.max(0.01, rms(air))) * (gain ? 0.72 : 1) : 0
    for (let i = 0; i < n; i++) {
      const u = i / n,
        position = (offset + i) / out.length
      const f0 =
        hz(pitch) *
        (1.12 - 0.25 * position + 0.069 * sin(0.72 * position) + 0.012 * sin(((offset + i) * 5) / rate))
      const dp = f0 / rate
      phase += dp
      const pulse = phase >= 1 ? 1 : 0
      phase %= 1
      let value = 0
      if (first) {
        const ramp = clamp(u * 1.6 - 0.15)
        for (let k = 0; k < 4; k++) {
          let fc = k === 3 ? 3450 : first[k] * (1 - ramp) + last[k] * ramp
          if (k < 3) {
            if (prev) fc += (prev[k] - fc) * 0.46 * clamp(1 - u * 4)
            if (next) fc += (next[k] - fc) * 0.46 * clamp(4 * u - 3)
          }
          const angle = (tau * fc) / rate
          const t =
            2 * d[k] * Math.cos(angle) * y[k] -
            d[k] * d[k] * z[k] +
            (pulse - dp + 0.003 * rnd()) * Math.sin(angle)
          z[k] = y[k]
          y[k] = t
          value += t * [0.68, 0.39, 0.18, 0.072][k]
        }
        value *= gain
      } else if (i === 0) {
        y.fill(0)
        z.fill(0)
      }
      if (air) value += air[i] * vel * (burst ? Math.exp(-3.8 * u) : Math.sin(u * Math.PI) ** 0.46)
      out[offset + i] = value * Math.min(1, i / (burst ? 15 : 170), (n - i) / 185)
    }
    offset += n
  }
  return high(out, 85)
}
// The modulator can also be an imported voice or a stem. Normalize each
// carrier band independently so high consonants survive on a low note.
export function vocode(x, { pitch = 41, wet = 0.72, seed = 751 } = {}) {
  const rnd = noise(seed),
    f = hz(pitch),
    out = [new Float32Array(x.length), new Float32Array(x.length)]
  const carriers = out.map((_, c) =>
    signal(x.length / rate, (t) => {
      const q = f * t * (c ? 0.994 : 1.006) + 0.012 * sin(t * 6)
      return saw(q) + 0.55 * saw(2.002 * q) + 0.38 * saw(3.003 * q) + 0.19 * rnd()
    }),
  )
  for (let b = 0; b < 25; b++) {
    const fc = 110 * (10400 / 110) ** (b / 24),
      env = envelope(filter(x, fc, 'band', 3.9), 137)
    for (const [j, y] of out.entries()) {
      const carrier = filter(carriers[j], fc, 'band', 3.9),
        k = (fc / 750) ** 0.25 / Math.max(0.0001, rms(carrier))
      for (let i = 0; i < x.length; i++) y[i] += carrier[i] * env[i] * k
    }
  }
  const air = high(x, 3800),
    level = 0.16 / Math.max(0.002, rms(x))
  return out.map((y) =>
    band(
      y.map((v, i) => Math.tanh(level * 2.1 * ((1 - wet) * x[i] + wet * (0.75 * v + 0.17 * air[i])))),
      125,
      10300,
    ),
  )
}
