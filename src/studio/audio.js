import { zipSync, strToU8 } from 'fflate'
import { renderTrack, rate, gain } from './synth.js'
import { assert, round, clamp } from './plan.js'
export { rate }
const db = (x) => Math.max(-120, round(20 * Math.log10(x || 1e-8)))
export function meter(a, bins = 500) {
  let peak = 0,
    sq = 0,
    clipped = 0
  const wave = new Float32Array(bins)
  for (let i = 0; i < a.length; i++) {
    const v = Math.abs(a[i])
    if (!Number.isFinite(v)) throw Error('Non-finite audio sample')
    const k = Math.floor((i * bins) / a.length)
    if (v > wave[k]) wave[k] = v
    if (v > peak) peak = v
    if (v >= 1) clipped++
    sq += v * v
  }
  return { peakDB: db(peak), rmsDB: db(Math.sqrt(sq / a.length)), clipped, wave }
}
// Separate sample-domain measurements from judgements about content.
function stereo(audio) {
  let ll = 0,
    rr = 0,
    lr = 0,
    left = 0,
    right = 0,
    start = -1,
    end = -1
  for (let j = 0; j < audio.length; j += 2) {
    const a = audio[j],
      b = audio[j + 1]
    ll += a * a
    rr += b * b
    lr += a * b
    left += a
    right += b
    if (Math.abs(a) > 0.001 || Math.abs(b) > 0.001) {
      if (start < 0) start = j
      end = j
    }
  }
  const len = audio.length / 2
  return {
    correlation: round(lr / (Math.sqrt(ll * rr) || 1)),
    dcDB: db(Math.max(Math.abs(left), Math.abs(right)) / len),
    balanceDB: round(db(Math.sqrt(rr / len)) - db(Math.sqrt(ll / len))),
    audible: start < 0 ? null : [round(start / 2 / rate), round((end + 2) / 2 / rate)],
  }
}
export function mix(plan, { stems = false, variant = 0, stem, cache } = {}) {
  const n = Math.round(plan.seconds * rate),
    audio = new Float32Array(n * 2),
    tracks = [],
    layers = []
  assert(
    !stems || plan.tracks.length * plan.seconds <= 600,
    'Reduce the track count or duration for a single stem pack',
  )
  const solo = plan.tracks.some((t) => t.solo)
  if (stem)
    assert(
      plan.tracks.some((t) => t.id === stem),
      'Unknown stem ' + stem,
    )
  for (const t of plan.tracks) {
    const active = stem ? t.id === stem : !t.mute && (!solo || t.solo)
    if (!active && !cache) continue
    let layer, key
    if (cache) {
      key = JSON.stringify([
        plan.seconds,
        plan.bpm,
        plan.room,
        plan.seed,
        plan.loop,
        variant,
        { ...t, name: null, mute: null, solo: null },
      ])
      if (cache.get(t.id)?.key === key) layer = cache.get(t.id).layer
    }
    if (!layer) {
      layer = renderTrack(plan, t, variant)
      if (cache && plan.seconds * plan.tracks.length <= 280) cache.set(t.id, { key, layer })
    }
    tracks.push({ id: t.id, active, ...meter(layer, 1320) })
    if (!active) continue
    if (stems) layers.push({ id: t.id, audio: layer })
    for (let i = 0; i < audio.length; i++) audio[i] += layer[i]
  }
  // One linear master trim for the entire programme and all its stems. No
  // independent normalization of stems, so they reconstruct the master.
  let peak = 0
  for (const v of audio) peak = Math.max(peak, Math.abs(v))
  const master = gain(plan.master ?? 0),
    trim = Math.min(master, gain(plan.ceiling ?? -1.2) / Math.max(0.000001, peak))
  for (let i = 0; i < audio.length; i++) audio[i] *= trim
  if (stems) for (const layer of layers) for (let i = 0; i < audio.length; i++) layer.audio[i] *= trim
  return {
    audio,
    tracks,
    layers,
    report: {
      ...meter(audio, 1320),
      ...stereo(audio),
      trimDB: db(trim / master),
      seconds: n / rate,
      rate,
      frames: n,
    },
  }
}
export function wav(audio, { float = false } = {}) {
  const bytes = float ? 4 : 3,
    buf = new Uint8Array(44 + audio.length * bytes),
    v = new DataView(buf.buffer)
  const str = (off, s) => buf.set(strToU8(s), off),
    u16 = (i, x) => v.setUint16(i, x, true),
    u32 = (i, x) => v.setUint32(i, x, true)
  str(0, 'RIFF')
  u32(4, buf.length - 8)
  str(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, float ? 3 : 1)
  u16(22, 2)
  u32(24, rate)
  u32(28, rate * 2 * bytes)
  u16(32, 2 * bytes)
  u16(34, bytes * 8)
  str(36, 'data')
  u32(40, buf.length - 44)
  for (let i = 0, k = 44; i < audio.length; i++, k += bytes) {
    if (float) v.setFloat32(k, audio[i], true)
    else {
      const y = Math.round(clamp(audio[i], -1, 1) * 8388607)
      buf[k] = y
      buf[k + 1] = y >> 8
      buf[k + 2] = y >> 16
    }
  }
  return buf
}
export function audioReport(plan, result) {
  const { wave, ...r } = result.report
  return {
    ...r,
    tracks: result.tracks.map(({ wave, ...x }) => x),
    issues: [
      ...plan.issues,
      ...(r.clipped ? ['Lower the master ceiling below 0 dB'] : []),
      ...(r.correlation < -0.1 ? ['Check mono playback for cancellation'] : []),
      ...(r.dcDB > -40 ? ['Check the input for DC offset'] : []),
      ...(Math.abs(r.balanceDB) > 6 ? ['Check whether the stereo imbalance is intentional'] : []),
      ...(r.peakDB <= -90 ? ['Master is silent'] : []),
      ...(r.trimDB < -6 ? ['Reduce master gain to avoid heavy peak reduction'] : []),
      ...result.tracks.filter((t) => t.active && t.peakDB <= -90).map((t) => t.id + ' has no audible content'),
    ],
  }
}
export function audioFile(plan, fmt, opts = {}) {
  if (opts.cue) {
    const t = plan.tracks.find((t) => t.id === opts.stem)
    const q = t?.cues.find((q) => q.id === opts.cue)
    assert(q, 'Select a stem and a cue in range')
    plan = {
      ...plan,
      loop: false,
      seconds: Math.min(60, q.duration + 0.45),
      tracks: [{ ...t, automation: [], mute: false, cues: [{ ...q, time: 0, repeat: false }] }],
    }
  }
  if (fmt === 'wav') return wav(mix(plan, opts).audio)
  const files = {}
  if (opts.variants) {
    const n = opts.variants
    assert(
      Number.isInteger(n) && n > 0 && n <= 100 && n * plan.seconds <= 300,
      'Choose 1–100 variations with at most 300 seconds in total',
    )
    for (let k = 0; k < n; k++)
      files['take-' + String(k + 1).padStart(3, '0') + '.wav'] = wav(
        mix(plan, { ...opts, variant: k + 1 }).audio,
      )
  } else {
    const res = mix(plan, { ...opts, stems: true })
    files['Master.wav'] = wav(res.audio)
    files['Mix.json'] = strToU8(JSON.stringify(audioReport(plan, res), null, 2))
    for (const x of res.layers) files['Stems/' + x.id + '.wav'] = wav(x.audio, { float: true })
  }
  return zipSync(files, { level: 0 })
}
