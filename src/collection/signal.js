import { ensemble } from './music.js'
export function score(p) {
  const { lane, sound } = ensemble(p, 0.71, 3.4)
  const echo = { echo: 0.27, delayBeats: 0.75 }
  const bass = lane('bass', 'Abyss', 'sub', -6, 0.18)
  const bed = lane('strings', 'Violas', 'bow', -7, 0.47, { inserts: [{ type: 'chorus', mix: 0.21 }] })
  const horn = lane('call', 'Breath', 'reed', -8, 0.53, echo)
  const glass = lane('signal', 'Ice', 'grains', -5, 0.63, {
    inserts: [{ type: 'chamber', width: 13, length: 32, height: 12, mix: 0.43 }],
  })
  const pizz = lane('pizz', 'Resonant wires', 'string', -5, 0.3, echo)
  const cel = lane('felt', 'Piano', 'felt', -6, 0.44, { pan: -0.19 })
  const air = lane('veil', 'Aurora', 'morph', -10, 0.53, { pan: 0.22 })
  const bell = lane('keys', 'Electric bells', 'tines', -6, 0.38, echo)
  const kit = lane('percussion', 'Drums', 'kit', -4, 0.16)
  const foley = sound('foley', 'Hull and sea', -5, 0.5)
  const chords = [
    [38, 53, 57, 64, 69],
    [34, 53, 57, 62, 65],
    [41, 53, 57, 60, 64],
    [36, 52, 55, 62, 67],
    [43, 53, 58, 62, 69],
    [33, 52, 57, 61, 67],
    [31, 50, 55, 58, 65],
    [38, 54, 57, 62, 69],
  ]
  const pattern = [
    0, 1, 2, 3, 0, 4, 1, 5, 0, 1, 6, 1, 2, 3, 4, 0, 1, 5, 0, 3, 1, 2, 3, 4, 1, 0, 6, 5, 0, 5, 0, 6, 1, 3, 0,
    4, 1, 5, 5, 0, 1, 2, 4, 3, 0, 1, 2, 3, 4, 0, 6, 1, 3, 5, 0, 1, 2, 3, 4, 7,
  ]
  const motif = [
    [0, 2, 1.33],
    [1.52, 3, 0.46],
    [2, 4, 1.94],
    [4.5, 3, 0.47],
    [5, 2, 1],
    [6, 1, 1.7],
  ]
  pattern.forEach((k, b) => {
    const c = chords[k],
      beat = b * 4,
      intensity = b < 8 ? 0.42 : b < 19 ? 0.64 : b < 32 ? 0.77 : b < 39 ? 0.44 : b < 53 ? 0.98 : 0.59
    if (b !== 38) {
      bass(beat, c[0], b === 59 ? 3 : 3.93, intensity)
      for (let j = 1; j <= 2; j++)
        bed(beat + 0.04 * j, c[j] - (b < 18 ? 12 : 0), 3.8, intensity, j === 1 ? -0.37 : 0.37)
      if (b >= 10 && b < 56) air(beat + 0.17, c[3], 3.67, intensity)
    }
    if (b % 2 === 0 && b !== 38) {
      for (const [i, [t, j, d]] of motif.entries()) {
        const ch = chords[pattern[b + (t >= 4 ? 1 : 0)]]
        if (b < 6 && i > 2) continue
        const note = ch[j] + (b < 18 || b >= 40 ? 12 : 0)
        const player = b < 10 ? bell : b < 22 ? horn : b < 38 ? cel : b < 52 ? horn : bell
        player(beat + t, note, d, 0.43 + 0.39 * intensity, 0.12)
        if (b >= 38 && b < 52) bell(beat + t + 0.03, note, d, 0.45)
      }
    }
    if (b % 4 === 0 || b === 39) glass(beat + 0.06, c[3] + 12, 3.66, 0.79, 0.24)
    if (b >= 6 && b < 58 && !(b >= 34 && b < 40)) {
      const seq = b < 18 ? [1, 3, 2, 4] : [1, 2, 3, 2, 4, 3, 1, 2]
      seq.forEach((j, i) =>
        pizz(
          beat + (i * 4) / seq.length + (i % 2 ? 0.026 : 0),
          c[j],
          0.79,
          intensity * (i % 2 ? 0.53 : 0.77),
          0.33 * Math.sin(i),
        ),
      )
    }
    if ((b >= 18 && b < 31) || (b >= 39 && b < 54)) {
      kit(beat, 36, 0.84, 0.82)
      kit(beat + 2.54, 43, 0.73, 0.59)
      if (b >= 39) {
        kit(beat + 1.49, 41, 0.55, 0.52)
        kit(beat + 3.53, 46, 0.38, 0.34)
      }
    }
    if (b >= 40 && b < 58) for (const j of [1, 2, 3]) cel(beat + 0.04 * j, c[j], 2.4, 0.63)
  })
  for (let i = 0; i < 12; i++) foley(i * 15, 'wind', 0.25, 0, -16, 14.98)
  for (const t of [8.85, 22, 37, 60, 84, 92, 100, 109, 114, 122, 132, 142, 149, 157, 164]) {
    foley(t, 'pulse', 0.6, 0, -8, 0.81)
    foley(t + 0.14, 'swish', 0.53, -0.3, -12, 1.7)
  }
  for (let i = 0; i < 28; i++)
    foley(
      115.2 + Math.sqrt(i) * 1.62,
      'gear',
      0.68 * Math.exp(-i * 0.05),
      0.5 * Math.sin(i),
      -15 + i * 0.41,
      0.53,
    )
  foley(116.5, 'impact', 1.5, 0, -29, 2)
  foley(156, 'chime', 0.62, 0, 4, 2)
}
