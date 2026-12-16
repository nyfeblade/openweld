// Fixed 48 kHz stereo. K-weighting, gated programme loudness and polyphase
// interpolation follow ITU-R BS.1770-5, Annexes 1 and 2 (Tables 1, 2 and 7).
// https://www.itu.int/rec/R-REC-BS.1770
const rate = 48000
const db = (v) => 20 * Math.log10(Math.max(1e-8, v))
const lu = (e) => -0.691 + 10 * Math.log10(e)
const round = (n) => Math.round(n * 100) / 100
const amp = (db) => 10 ** (db / 20)
const first = [
  0.001708984375, 0.010986328125, -0.0196533203125, 0.033203125, -0.0594482421875, 0.1373291015625,
  0.97216796875, -0.102294921875, 0.047607421875, -0.026611328125, 0.014892578125, -0.00830078125,
]
const second = [
  -0.0291748046875, 0.029296875, -0.0517578125, 0.089111328125, -0.16650390625, 0.465087890625, 0.77978515625,
  -0.2003173828125, 0.1015625, -0.0582275390625, 0.0330810546875, -0.0189208984375,
]

// Include original samples as well as the 4x interpolated peaks, and pad
// both ends so the last transient gets the same protection as the first.
function peaks(a) {
  const banks = [first, second, second.slice().reverse(), first.slice().reverse()]
  const blocks = new Float32Array(Math.ceil(a.length / 96))
  const x = new Float32Array(a.length + 24)
  x.set(a, 10)
  let max = 0
  for (let i = 0; i < a.length; i += 96) {
    const end = Math.min(a.length, i + 96)
    let p = 0
    for (let j = i; j < end; j++) p = Math.max(p, Math.abs(a[j]))
    for (const c of banks) {
      const [a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11] = c
      for (let j = i; j < end; j++) {
        const v =
          a0 * x[j] +
          a1 * x[j + 2] +
          a2 * x[j + 4] +
          a3 * x[j + 6] +
          a4 * x[j + 8] +
          a5 * x[j + 10] +
          a6 * x[j + 12] +
          a7 * x[j + 14] +
          a8 * x[j + 16] +
          a9 * x[j + 18] +
          a10 * x[j + 20] +
          a11 * x[j + 22]
        p = Math.max(p, Math.abs(v))
      }
    }
    blocks[i / 96] = p
    max = Math.max(max, p)
  }
  return { blocks, max }
}

function integrated(a) {
  // Sum stereo energy in 100 ms hops, form 400 ms windows with 75% overlap.
  const step = rate / 5
  const energy = new Float64Array(Math.max(4, Math.floor(a.length / step)))
  for (let ch = 0; ch < 2; ch++) {
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0,
      z1 = 0,
      z2 = 0
    for (let b = 0; b < energy.length; b++) {
      let sum = 0
      const stop = Math.min((b + 1) * step, a.length)
      for (let i = b * step + ch; i < stop; i += 2) {
        const x = a[i]
        const y =
          1.53512485958697 * x -
          2.69169618940638 * x1 +
          1.19839281085285 * x2 +
          1.69065929318241 * y1 -
          0.73248077421585 * y2
        const z = y - 2 * y1 + y2 + 1.99004745483398 * z1 - 0.99007225036621 * z2
        x2 = x1
        x1 = x
        y2 = y1
        y1 = y
        z2 = z1
        z1 = z
        sum += z * z
      }
      energy[b] += sum / (step / 2)
    }
  }
  const gate = (threshold) => {
    let sum = 0,
      count = 0
    for (let i = 3; i < energy.length; i++) {
      const e = (energy[i] + energy[i - 1] + energy[i - 2] + energy[i - 3]) * 0.25
      if (lu(e) > threshold) {
        sum += e
        count++
      }
    }
    return count ? lu(sum / count) : null
  }
  const absolute = gate(-70)
  return absolute === null ? null : gate(Math.max(-70, absolute - 10))
}

export function masterSettings(settings = {}) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings))
    throw Error('Choose master settings')
  const { target = -16, ceiling = -1.5, enabled = true } = settings
  if (
    typeof enabled !== 'boolean' ||
    !Number.isFinite(target) ||
    target < -36 ||
    target > -9 ||
    !Number.isFinite(ceiling) ||
    ceiling < -12 ||
    ceiling > 0
  )
    throw Error('Use −36 to −9 LUFS and a true peak ceiling of −12 to 0 dBTP')
  return { target, ceiling, enabled }
}

export function masterStereo(audio, settings) {
  if (!(audio instanceof Float32Array) || !audio.length || audio.length % 2)
    throw Error('Expected 48 kHz stereo PCM')
  const { target, ceiling, enabled } = masterSettings(settings)
  const before = integrated(audio),
    { blocks, max } = peaks(audio)
  if (!Number.isFinite(max)) throw Error('Non-finite master input')
  const gain = enabled && before !== null ? Math.min(18, target - before) : 0
  // Leave room for the reconstruction peaks of a lossy AAC encoder.
  const reserveDb = enabled ? 0.4 : 0
  const boost = amp(gain),
    limit = amp(ceiling - reserveDb)
  const output = audio.slice()
  let reduction = 0,
    trim = 0
  if (enabled) {
    // Stereo-linked six millisecond lookahead. A smooth attack reaches the
    // required reduction before the peak. Relax over the following 100 ms.
    let prev = 0
    for (let b = 0; b < blocks.length; b++) {
      let need = 0
      for (let j = 0; j <= 6 && b + j < blocks.length; j++) {
        const over = db((blocks[b + j] * boost) / limit)
        need = Math.max(need, over * (j <= 1 ? 1 : 0.5 + 0.5 * Math.cos(((j - 1) * Math.PI) / 6)))
      }
      const next = Math.max(need, prev * 0.99005)
      reduction = Math.max(reduction, next)
      const start = amp(gain - prev),
        stop = amp(gain - next)
      for (let j = 0, k = b * 96; j < 48 && k < audio.length; j++, k += 2) {
        const g = start + ((stop - start) * j) / 48
        output[k] *= g
        output[k + 1] *= g
      }
      prev = next
    }
  }
  const outPeak = enabled ? peaks(output).max : max
  if (enabled && outPeak > limit) {
    trim = db(outPeak / limit) + 0.001
    const scale = amp(-trim)
    for (let i = 0; i < output.length; i++) output[i] *= scale
  }
  const after = enabled ? integrated(output) : before
  const meter = (loud, p) => ({ lufs: loud === null ? null : round(loud), truePeak: p ? round(db(p)) : null })
  const report = {
    enabled,
    target,
    ceiling,
    reserveDb,
    input: meter(before, max),
    output: meter(after, outPeak * amp(-trim)),
    gainDb: round(gain - trim),
    maxReductionDb: round(reduction),
    notes: [],
  }
  if (before === null) report.notes.push('Below the loudness gate. No loudness boost applied.')
  if (enabled && after !== null && Math.abs(after - target) > 0.5)
    report.notes.push('Outside the target by more than 0.5 LU. Check source levels and dynamics.')
  if (reduction > 5) report.notes.push('Heavy limiting. Listen for flattened transients.')
  return { audio: output, report }
}
