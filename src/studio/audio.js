import {mp3} from './mp3.js'
import { micSpill } from './band/resonance.js'
import { limitTruePeak } from './truePeak.js'
import { detector, duckFrom, saturate } from './pump.js'
import { roomTail } from './space.js'
import { printBank } from './foleyBank.js'
import { glue, ride as performRide } from './dynamics.js'
import { applyRide, envelope, musicRide } from './dialogue.js'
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
    !stems || plan.tracks.length * plan.seconds <= 1080,
    'Reduce the track count or duration for a single stem pack',
  )
  const solo = plan.tracks.some((t) => t.solo)
  if (stem)
    assert(
      plan.tracks.some((t) => t.id === stem),
      'Unknown stem ' + stem,
    )
  const duck =
    plan.duckDb > 0 &&
    plan.tracks.some((t) => t.role === 'dialogue') &&
    plan.tracks.some((t) => t.role === 'music')
  const voices = duck ? new Float32Array(Math.ceil((n * 100) / rate)) : null
  let ride
  const order = duck
    ? plan.tracks.slice().sort((a, b) => Number(b.role === 'dialogue') - Number(a.role === 'dialogue'))
    : plan.tracks
  function raw(t) {
    let layer, key
    if (cache) {
      key = JSON.stringify([
        plan.seconds,
        plan.bpm,
        plan.room,
        plan.liveRoom,
        plan.soundstage,
        plan.seed,
        plan.loop,
        plan.levelVoice,
        variant,
        { ...t, name: null, mute: null, solo: null },
      ])
      if (cache.get(t.id)?.key === key) layer = cache.get(t.id).layer
    }
    if (!layer) {
      layer = renderTrack(plan, t, variant)
      if (cache && plan.seconds * plan.tracks.length <= 1080) cache.set(t.id, { key, layer })
    }
    return layer
  }
  // Taps are independent of track order. Mute disables the key, solo
  // keeps a silent feed, and mutual routings need no feedback loop.
  const feeds = new Map(),
    sources = new Map()
  for (const { keyInput } of order) {
    if (!keyInput || feeds.has(keyInput.track)) continue
    const source = order.find((t) => t.id === keyInput.track)
    if (!source || source.mute) continue
    const layer = raw(source)
    sources.set(source.id, layer)
    feeds.set(source.id, detector(performRide(layer, source.ride, rate), rate))
  }
  for (const t of order) {
    const active = stem ? t.id === stem : !t.mute && (!solo || t.solo)
    if (!active && !cache) continue
    let layer = sources.get(t.id) ?? raw(t)
    if (t.keyInput) layer = duckFrom(layer, feeds.get(t.keyInput.track), t.keyInput, rate)
    if (duck && active && t.role === 'dialogue') {
      const speech = envelope(layer, rate)
      for (let i = 0; i < voices.length; i++) voices[i] = Math.max(voices[i], speech[i])
    }
    if (duck && t.role === 'music') layer = applyRide(layer, (ride ??= musicRide(voices, plan.duckDb)), rate)
    layer = performRide(layer, t.ride, rate)
    if (active && plan.spill) layer = micSpill(layer, t, plan.tracks, rate, plan.spill, plan.liveRoom?.size)
    tracks.push({ id: t.id, active, ...meter(layer, 1320) })
    if (!active) continue
    if (stems) layers.push({ id: t.id, audio: cache ? layer.slice() : layer })
    for (let i = 0; i < audio.length; i++) audio[i] += layer[i]
  }
  if (duck) {
    const indices = new Map(plan.tracks.map((t, i) => [t.id, i]))
    for (const list of [tracks, layers]) list.sort((a, b) => indices.get(a.id) - indices.get(b.id))
  }
  const reductionDB = glue(audio, layers, plan.glue, rate)
  saturate(audio, layers, plan.saturation)
  // One linear master trim for the entire programme and all its stems. No
  // independent normalization of stems, so they reconstruct the master.
  let peak = 0
  for (const v of audio) peak = Math.max(peak, Math.abs(v))
  const master = gain(plan.master ?? 0),
    trim = Math.min(master, gain(plan.ceiling ?? -1.2) / Math.max(0.000001, peak))
  for (let i = 0; i < audio.length; i++) audio[i] *= trim
  if (stems) for (const layer of layers) for (let i = 0; i < audio.length; i++) layer.audio[i] *= trim
  const limiter = plan.truePeak ? limitTruePeak(audio, layers, gain(plan.ceiling ?? -1.2), rate) : 1
  return {
    audio,
    tracks,
    layers,
    report: {
      ...meter(audio, 1320),
      ...stereo(audio),
      trimDB: db(trim / master),
      reductionDB,
      ...(plan.truePeak ? { limiterDB: -db(limiter) } : {}),
      seconds: n / rate,
      rate,
      frames: n,
    },
  }
}
export function wav(audio, { float = false, pcm16 = false, mono = false } = {}) {
  const bytes = float ? 4 : pcm16 ? 2 : 3,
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
  const channels = mono ? 1 : 2
  u16(22, channels)
  u32(24, rate)
  u32(28, rate * channels * bytes)
  u16(32, channels * bytes)
  u16(34, bytes * 8)
  str(36, 'data')
  u32(40, buf.length - 44)
  for (let i = 0, k = 44; i < audio.length; i++, k += bytes) {
    if (float) v.setFloat32(k, audio[i], true)
    else if (pcm16) v.setInt16(k, Math.round(clamp(audio[i], -1, 1) * 32767), true)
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
      ...result.tracks
        .filter((t) => t.active && t.peakDB <= -90)
        .map((t) => t.id + ' has no audible content'),
    ],
  }
}
export function audioFile(plan, fmt, opts = {}) {
  if (opts.foleyBank) {
    assert(fmt === 'zip' && !opts.stem && !opts.cue && !opts.variants, 'Use a ZIP for the whole Foley bank')
    return zipSync(printBank(plan, wav, opts.variant), { level: 0 })
  }
  if (opts.cue) {
    const t = plan.tracks.find((t) => t.id === opts.stem)
    const q = t?.cues.find((q) => q.id === opts.cue)
    assert(q, 'Select a stem and a cue in range')
    plan = {
      ...plan,
      loop: false,
      seconds: Math.min(180, q.duration + 0.45 + (q.space ? roomTail(q) : 0)),
      tracks: [{ ...t, automation: [], mute: false, cues: [{ ...q, time: 0, stageTime: q.time }] }],
    }
  }
  if(fmt==='mp3')return mp3(mix(plan,opts).audio,opts.bitrate)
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
    if (plan.mixScenes?.length)
      files['Live.json'] = strToU8(
        JSON.stringify(
          {
            format: 'openweld-live-v1',
            bpm: plan.bpm,
            rate,
            seconds: plan.seconds,
            frames: res.audio.length / 2,
            loop: !!plan.loop,
            tracks: res.layers.map((t) => ({ id: t.id, file: 'Stems/' + t.id + '.wav' })),
            scenes: plan.mixScenes,
            unit: 'dB relative to printed stems, -60 is off',
          },
          null,
          2,
        ),
      )
    files['Master.wav'] = wav(res.audio)
    files['Mix.json'] = strToU8(JSON.stringify(audioReport(plan, res), null, 2))
    for (const x of res.layers) files['Stems/' + x.id + '.wav'] = wav(x.audio, { float: true })
  }
  return zipSync(files, { level: 0 })
}
