import { strings } from './band/resonance.js'
import { renderSolo } from './band/solo/player.js'
import { renderPlayers } from './band/player.js'
import { printTape } from './band/recording.js'
import { liveRoom } from './liveRoom.js'
import { stepAt } from './sequence.js'
import { fromPCM } from './pcm.js'
export { fromPCM, toPCM } from './pcm.js'
import { foleySource, diffuseModels } from './foley.js'
import { propagate, roomTail } from './space.js'
import { takeGain } from './dialogue.js'
import { runRack } from './inserts.js'
import { playPatch } from './patch.js'
import { perform } from './perform.js'
import { clamp, assert, melodic, performers, sampleVoices } from './plan.js'
import { playModel } from './producer/voices.js'
export const rate = 48000
const tau = Math.PI * 2,
  sin = Math.sin,
  exp = Math.exp
export const gain = (db) => 10 ** (db / 20)
export function random(seed) {
  let x = seed >>> 0
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0
    // Map the unsigned 32-bit state to [-0.5, 0.5). A nonzero noise mean
    // accumulates in low-pass filters, especially in a feedback reverb.
    return x / 4294967296 - 0.5
  }
}
export function hash(id, seed) {
  for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
  return seed >>> 0
}
// Fundamental, decay and modal frequency ratios. Shorter decays and a
// warmer contact transient approximate soft and lossy materials.
const modes = {
  steel: [814, 0.192, 1, 1.88, 2.71, 4.62, 6.13],
  brass: [537, 0.28, 1, 2.01, 2.67, 4.09, 6.84],
  glass: [1238, 0.47, 1, 1.58, 2.14, 3.53, 5.39],
  wood: [257, 0.07, 1, 1.54, 2.36, 3.36, 4.73],
  stone: [447, 0.093, 1, 1.47, 2.87, 3.27, 4.24],
  plastic: [664, 0.047, 1, 1.29, 1.79, 2.53, 3.19],
  rubber: [143, 0.036, 1, 1.7, 2.37, 2.6, 3.1],
  cloth: [127, 0.018, 1, 1.52, 1.89, 2.1, 2.42],
  water: [371, 0.08, 1, 1.5, 2.02, 2.9, 4.3],
}
export function renderTrack(plan, track, variant = 0) {
  const len = Math.round(rate * plan.seconds),
    sum = new Float32Array(len * 2)
  const players = []
  const bank = track.zones?.map((z) => ({
    ...z,
    left: fromPCM(z.pcm),
    right: z.pcmRight ? fromPCM(z.pcmRight) : null,
  }))
  let budget = rate * Math.max(540, 9 * plan.seconds)
  for (const cue of track.cues) {
    const { kind, velocity = 0.8, pan = 0, pitch = 0, material = 'steel', distance = 0, occlusion = 0 } = cue
    if (cue.mute || velocity === 0) continue
    const rand = random(hash(track.id + '/' + cue.id, (plan.seed ?? 1) + variant * 983))
    const tune = 2 ** (pitch / 12),
      vol = (velocity / (1 + 0.31 * distance)) * (1 - 0.68 * occlusion)
    let stepGain = 1
    const def = modes[material] ?? modes.steel
    const pcm = kind === 'sample' ? fromPCM(cue.pcm) : null
    const rightPCM = kind === 'sample' && cue.pcmRight ? fromPCM(cue.pcmRight) : null
    function voice(
      at,
      dur,
      level,
      offset,
      osc,
      attack = 0.001,
      release = 0.018,
      travel = null,
      channel = -1,
    ) {
      const begin = Math.round(at * rate),
        n = Math.round(dur * rate)
      if (n <= 0 || begin >= len || begin + n < 0) return
      budget -= n
      assert(budget >= 0, 'Too many overlapping voices on ' + track.id + '. Shorten repeating cues.')
      const side = clamp(pan + offset, -1, 1),
        p = ((1 + side) * Math.PI) / 4
      const l = channel === 1 ? 0 : Math.cos(p) * level * vol * stepGain,
        r = channel === 0 ? 0 : Math.sin(p) * level * vol * stepGain
      const delay = channel !== -1 ? 0 : Math.round(side * rate * 0.00057),
        dl = Math.max(0, delay),
        dr = Math.max(0, -delay)
      const factor = clamp(0.995 - occlusion * 0.94 - 0.02 * distance, 0.036, 1)
      let low = 0
      const a = 1 / Math.max(1, (cue.attack ?? attack) * rate),
        b = 1 / Math.max(1, (cue.fade ?? release) * rate)
      const end = plan.loop ? n : Math.min(n, len - begin)
      for (let i = 0; i < end; i++) {
        const v = osc(i / rate, i / n, i) * Math.min(1, i * a, (n - i) * b)
        low += factor * (v - low)
        let left = l,
          right = r
        if (travel) {
          const angle = ((1 + clamp(pan + travel(i / n), -1, 1)) * Math.PI) / 4
          left = Math.cos(angle) * level * vol
          right = Math.sin(angle) * level * vol
        }
        const j = i + begin
        if (plan.loop) {
          sum[2 * ((j + dl + len) % len)] += low * left
          sum[2 * ((j + dr + len) % len) + 1] += low * right
        } else if (j >= 0) {
          if (j + dl < len) sum[2 * (j + dl)] += low * left
          if (j + dr < len) sum[2 * (j + dr) + 1] += low * right
        }
      }
    }
    function resonator(at, dur, level, pitch, side = 0, decay = 1) {
      const w = tau * def[0] * tune * pitch * (1 + rand() * 0.036)
      const tau0 = def[1] * decay
      const amps = [0.56, 0.37, 0.23, 0.15, 0.12]
      const modes = def.slice(2).map((r, i) => {
        const a = (w * r) / rate,
          z = exp(-(1 + 0.48 * i) / (tau0 * rate))
        return { x: 0, y: (-sin(a) * amps[i]) / z, k: 2 * Math.cos(a) * z, f: z * z }
      })
      let prev = 0
      voice(
        at,
        dur,
        level,
        side,
        (t) => {
          let y = 0
          for (const m of modes) {
            const z = m.k * m.x - m.f * m.y
            m.y = m.x
            m.x = z
            y += z
          }
          const x = rand(),
            noise = x - prev
          prev = x
          return 0.77 * y + 1.24 * noise * exp(-t * 540) + 0.5 * sin(0.218 * w * t) * exp(-t * 55)
        },
        0.00014,
        0.011,
      )
    }
    function air(at, dur, level, side, filter) {
      let low = 0,
        base = 0
      voice(
        at,
        dur,
        level,
        side,
        (t, u) => {
          const [freq, amp] = filter(t, u)
          low += (rand() * 2 - low) * clamp(freq * tune, 0.001, 0.95)
          base += (low - base) * 0.014
          return (low - base) * amp
        },
        0.003,
        0.013,
      )
    }
    function spatial(at, dur) {
      const n = Math.round(dur * rate),
        begin = Math.round(at * rate)
      // Ambient beds represent two independent sound fields. A moving point
      // source and a recorded mono emitter remain coherent.
      const spread = !pcm && diffuseModels.includes(cue.foley) ? (cue.width ?? 0.75) : 0
      const voices = spread > 0 ? 2 : 1
      budget -= Math.ceil((dur + roomTail(cue)) * rate) * voices
      assert(budget >= 0, 'Too many overlapping spatial sounds on ' + track.id)
      for (let j = 0; j < voices; j++) {
        const signal = pcm ? new Float32Array(n) : foleySource(cue, dur, rand)
        if (pcm) {
          const trim = Math.round((cue.trim || 0) * rate)
          const match =
            plan.levelVoice && track.role === 'dialogue'
              ? takeGain(pcm, rightPCM, trim, trim + Math.round(dur * rate * tune), rate)
              : 1
          const mono = (i) => (rightPCM ? ((pcm[i] || 0) + (rightPCM[i] || 0)) * 0.5 : pcm[i] || 0)
          for (let i = 0; i < n; i++) {
            const x = i * tune + trim,
              k = Math.floor(x)
            signal[i] = match * ((1 - x + k) * mono(k) + (x - k) * mono(k + 1))
          }
        }
        const attack = Math.max(1, (cue.attack ?? 0.00023) * rate),
          release = Math.max(1, (cue.fade ?? 0.018) * rate)
        for (let i = 0; i < n; i++) signal[i] *= velocity * Math.min(1, i / attack, (n - i - 1) / release)
        const field = propagate(
          signal,
          spread ? { ...cue, pan: clamp(pan + (j ? 1 : -1) * spread, -1, 1) } : cue,
          plan.soundstage,
          cue.stageTime ?? at,
        )
        const level = 1 / Math.sqrt(voices)
        for (let j = 0; j < field.length / 2; j++) {
          const frame = begin + j,
            k = plan.loop ? ((frame % len) + len) % len : frame
          if (k < 0 || k >= len) continue
          sum[k * 2] += field[j * 2] * level
          sum[k * 2 + 1] += field[j * 2 + 1] * level
        }
      }
    }
    function play(at, dur, j) {
      if (kind === 'foley' || (kind === 'sample' && (cue.space || cue.path))) return spatial(at, dur)
      const jitter = 1 + rand() * 0.11
      switch (kind) {
        case 'patch':
          playPatch(cue.layers, at, dur, tune, rand, voice, rate)
          break
        case 'impact':
          resonator(at, dur, 0.45 * jitter, 1)
          voice(
            at,
            Math.min(dur, 0.34),
            0.38,
            0,
            (t) => sin(tau * tune * (83 * t - 0.61 * exp(-t * 63))) * exp(-t * 22),
            0.00024,
          )
          break
        case 'latch':
          resonator(at, Math.min(0.09, dur), 0.32, 1.53, 0.06, 0.33)
          if (dur > 0.024) resonator(at + 0.024, dur - 0.024, 0.46 * jitter, 0.78, -0.05, 0.54)
          if (dur > 0.049) resonator(at + 0.049, Math.min(0.04, dur - 0.049), 0.13, 1.21, 0, 0.25)
          break
        case 'tick':
          resonator(at, Math.min(dur, 0.096), 0.49 * jitter, j % 2 ? 2.39 : 1.86, j % 2 ? 0.14 : -0.14, 0.057)
          if (dur > 0.008) resonator(at + 0.008, Math.min(0.04, dur - 0.008), 0.2, 0.64, 0, 0.05)
          break
        case 'gear':
          for (let i = 0; i < dur; i += 0.052 / tune)
            resonator(at + i, Math.min(0.05, dur - i), 0.25 + rand() * 0.13, 0.96 + rand() * 0.28, 0, 0.09)
          break
        case 'step':
          resonator(at, dur, 0.31, 0.66, j % 2 ? 0.16 : -0.16, 0.21)
          voice(at, dur, 0.62, 0, (t) => exp(-t * 24) * sin(tau * (62 * t - 0.4 * exp(-t * 49)) * tune))
          air(at, dur, 0.77, 0, (t) => [0.19, 0.89 * exp(-t * 34) + 0.73 * exp(-Math.abs(t - 0.126) * 25)])
          break
        case 'swish':
          for (let sign of [-1, 1])
            air(at, dur, 0.9, sign * 0.56, (t, u) => [
              0.018 + 0.28 * u * u,
              sin(Math.PI * u) ** 2 * (1 + sign * (u - 0.5)),
            ])
          break
        case 'fabric':
          air(at, dur, 0.7, 0, (t, u) => [
            0.16 + 0.13 * sin(t * 36),
            sin(Math.PI * u) ** 1.3 * (0.4 + 0.28 * sin(39 * t) + 0.25 * sin(77 * t)),
          ])
          break
        case 'wind':
          for (let sign of [-1, 1])
            air(at, dur, 1.64, sign * 0.89, (t, u) => [
              0.014 + 0.01 * sin(3 * t + sign),
              (0.63 + 0.24 * sin(4 * t + sign) + 0.14 * sin(t * 8)) * Math.min(1, u * 9, (1 - u) * 6),
            ])
          break
        case 'rain':
          for (let sign of [-1, 1]) air(at, dur, 0.27, sign * 0.8, (t) => [0.56, 0.58 + 0.12 * sin(2 * t)])
          for (let i = 0; i < dur; i += 0.012 + 0.019 * rand()) {
            const f = 4000 + rand() * 5000
            voice(
              at + i,
              Math.min(0.06, dur - i),
              0.065,
              rand() * 2,
              (t) => sin(f * t * (1 + 6 * t)) * exp(-t * 97),
            )
          }
          break
        case 'drip':
          voice(at, dur, 0.47, 0, (t) => sin(2200 * tune * t * (1 + 4 * t)) * exp(-t * 16))
          if (dur > 0.049)
            voice(
              at + 0.049,
              dur - 0.049,
              0.18,
              0.24,
              (t) => sin(4200 * tune * t * (1 + 10 * t)) * exp(-t * 25),
            )
          break
        case 'motor':
          voice(
            at,
            dur,
            0.21,
            0,
            (t, u) => {
              const a = tau * tune * 93 * (t - 0.2 * (1 - exp(-5 * t))) + 0.22 * sin(9 * t)
              return (
                (0.56 * sin(a) + 0.25 * sin(3 * a) + 0.17 * sin(7 * a) + 0.1 * rand()) *
                Math.min(1, (1 - u) * 5)
              )
            },
            0.02,
          )
          break
        case 'pulse':
          voice(
            at,
            dur,
            0.67,
            0,
            (t) => sin(tau * tune * (48 * t - 0.45 * exp(-t * 137))) * exp(-t * 7),
            0.00036,
          )
          break
        case 'chime':
          resonator(at, dur, 0.34, 0.81, 0, 2.4)
          break
        case 'sample': {
          const trim = Math.round((cue.trim || 0) * rate)
          const match =
            plan.levelVoice && track.role === 'dialogue'
              ? takeGain(pcm, rightPCM, trim, trim + Math.round(dur * rate * tune), rate)
              : 1
          const playChannel = (samples, ch) =>
            voice(
              at,
              dur,
              match * (ch === -1 ? 1 : Math.SQRT2),
              0,
              (t, u, i) => {
                const x = i * tune + trim,
                  k = Math.floor(x)
                return (samples[k] || 0) * (1 - x + k) + (samples[k + 1] || 0) * (x - k)
              },
              0.001,
              0.005,
              null,
              ch,
            )
          playChannel(pcm, rightPCM ? 0 : -1)
          if (rightPCM) playChannel(rightPCM, 1)
          break
        }
      }
    }
    if (melodic.includes(kind)) {
      const step = (60 / plan.bpm) * (cue.beats ?? (kind === 'pad' ? 4 : 1))
      const notes =
        cue.notes ?? (kind === 'pad' || kind === 'bass' ? [38, 34, 41, 36] : [62, 69, 65, 69, 60, 65, 64, 57])
      const end = Math.min(cue.time + cue.duration, plan.seconds)
      let previous
      for (let j = 0; cue.time + j * step < end - 0.000051 && (cue.repeat || j < notes.length); j++) {
        const key = notes[j % notes.length]
        if (!key) continue
        const art = stepAt(cue.locks, j, step, previous)
        stepGain = art.velocity
        const at = Math.max(0, cue.time + (j + art.timing) * step)
        if (!stepGain || at >= end) continue
        previous = key
        const w = tau * 440 * tune * 2 ** ((key - 69) / 12),
          accent = j % 4 ? 0.81 : 1
        const dur = Math.min(end - at, step * (art.gate ?? 1.4))
        const held = Math.min(end - at, step * (art.gate ?? 1))
        if (bank?.length) {
          const distance = (z) =>
            Math.abs(z.root - key) * 2 + Math.abs((z.strength ?? 0.8) - velocity * stepGain)
          const zone = bank.reduce((a, b) => (distance(a) <= distance(b) ? a : b))
          const ratio = tune * 2 ** ((key - zone.root) / 12),
            offset = (zone.trim || 0) * rate
          for (let ch = 0; ch < (zone.right ? 2 : 1); ch++) {
            const data = ch ? zone.right : zone.left
            voice(
              at,
              Math.min(held, (data.length - offset) / (rate * ratio)),
              zone.right ? Math.SQRT2 : 1,
              0,
              (_t, _u, i) => {
                const p = offset + i * ratio,
                  j = Math.floor(p)
                return (data[j] || 0) * (1 - (p - j)) + (data[j + 1] || 0) * (p - j)
              },
              0.001,
              0.012,
              null,
              zone.right ? ch : -1,
            )
          }
        } else if (kind === 'wire' || kind === 'vocal') {
          playModel(kind,key,at,held,w,velocity*stepGain,cue,rand,voice,rate)
        } else if (sampleVoices.includes(kind)) {
          assert(players.length < 16000, 'Reduce the number of sampled notes')
          const strike = velocity * stepGain
          players.push({
            kind,
            key,
            at,
            velocity: strike,
            duration: held,
            pan,
            pitch,
            gain: (1 - 0.68 * occlusion) / (1 + 0.31 * distance),
            pedal: cue.pedal,
            pedalDown: cue.pedalDown && j === 0,
            pedalUp: cue.pedalUp && j === 0,
            art: cue.art,
            cents: cue.cents,
            bend: cue.bend,
            glide: cue.glide,
            gated: art.gate !== undefined,
          })
        } else if (performers.includes(kind)) {
          const length =
            kind === 'breakkit' && art.gate === undefined
              ? Math.min(
                  key === 42 || key === 44 || key === 70 || key === 37
                    ? 0.24
                    : key === 49 || key === 51 || key === 52
                      ? 1.12
                      : 0.53,
                  plan.loop ? 1.12 : plan.seconds - at,
                )
              : held
          perform(kind, key, at, length, w, tune, velocity * stepGain, voice, rand, art)
        } else if (kind === 'pad') {
          const intervals =
            cue.chord === 'minor' ? [0, 7, 15, 22] : cue.chord === 'major' ? [0, 7, 16, 23] : [0, 7, 14, 19]
          for (let k of intervals)
            for (let sign of [-1, 1]) {
              const pitch = w * 2 ** ((k + 12) / 12) * (1 + sign * 0.0023)
              voice(
                at,
                dur,
                0.075,
                sign * 0.66,
                (t, u) => {
                  const a = pitch * t + 0.31 * sin(2.1 * t + k)
                  return (sin(a) + 0.15 * sin(2 * a)) * (0.94 + 0.06 * sin(6 * t + k))
                },
                Math.min(0.56, step * 0.26),
                Math.min(1.25, step * 0.44),
              )
            }
        } else if (kind === 'bass')
          voice(
            at,
            dur,
            0.42 * accent,
            0,
            (t, u) => (sin(w * t) + 0.21 * sin(w * 2 * t) + 0.09 * sin(w * 3 * t)) * exp(-u * 2),
            0.022,
            0.13,
          )
        else if (kind === 'drums') {
          if (key < 50)
            voice(
              at,
              dur,
              0.59,
              0,
              (t) => sin(tau * tune * (52 * t - 0.6 * exp(-t * 98))) * exp(-t * 9),
              0.00052,
            )
          else
            air(at, Math.min(0.25, dur), 0.65, rand() * 0.6, (t) => [
              key > 70 ? 0.77 : 0.36,
              exp(-t * (key > 70 ? 47 : 17)),
            ])
        } else {
          const pluck = kind === 'pluck'
          voice(
            at,
            Math.min(end - at, Math.max(0.42, step * 2.6)),
            0.285 * accent,
            rand() * 0.51,
            (t) => {
              const e = exp(-t * (pluck ? 6 : 1.97)),
                a = w * t
              return (
                e *
                (sin(a + e * (pluck ? 0.64 : 0.16) * sin(2 * a)) +
                  0.28 * e * sin(2.006 * a) +
                  0.13 * e * e * sin(4.012 * a))
              )
            },
            pluck ? 0.001 : 0.006,
            0.082,
          )
        }
      }
    } else {
      for (let j = 0, at = cue.time; at < plan.seconds; at += cue.interval || cue.duration, j++) {
        play(at, cue.duration, j)
        if (!cue.repeat) break
      }
    }
  }
  const solo = players.filter((e) => e.kind === 'solo')
  if (solo.length)
    renderSolo(sum, solo, rate, hash(track.id, (plan.seed ?? 1) + variant * 983), track.texture, plan.loop)
  renderPlayers(
    sum,
    solo.length ? players.filter((e) => e.kind !== 'solo') : players,
    rate,
    hash(track.id, (plan.seed ?? 1) + variant * 983),
    plan.loop,
    track.texture,
  )
  strings(sum, players, rate, track.resonance)
  runRack(sum, track.inserts, rate, plan.bpm)
  processTrack(sum, track, plan)
  if (track.mic?.send) liveRoom(sum, rate, { ...plan.liveRoom, ...track.mic })
  if (track.tape) printTape(sum, rate, track.tape, plan.seed)
  return sum
}
// Two shelving filters, linked stereo compression, equal power balance,
// point automation and a damped four-line stereo room.
function processTrack(sum, t, p) {
  const low = gain(t.low || 0) - 1,
    high = gain(t.high || 0) - 1
  const lvl = gain(t.gain || 0),
    comp = t.comp ?? 0.22,
    send = t.send ?? 0.15,
    pan = t.pan || 0
  const pl = Math.cos(((pan + 1) * Math.PI) / 4) * 1.41421356,
    pr = Math.sin(((pan + 1) * Math.PI) / 4) * 1.41421356
  const aut = t.automation ?? [],
    fb = 0.26 + 0.59 * (p.room ?? 0.42) + 0.099 * clamp(((p.room ?? 0.42) - 0.6) * 3)
  const delay = [1423, 1789, 2081, 2477].map(
    (n) => new Float32Array(Math.round(n * (0.64 + (p.room ?? 0.42)))),
  )
  const echo = t.echo || 0,
    tape = echo ? new Float32Array(2 * Math.round((((t.delayBeats ?? 0.75) * 60) / p.bpm) * rate)) : null
  let tapeL = 0,
    tapeR = 0
  let loL = 0,
    loR = 0,
    hiL = 0,
    hiR = 0,
    env = 0,
    k = 0,
    r0 = 0,
    r1 = 0,
    r2 = 0,
    r3 = 0
  for (let i = 0; i < sum.length; i += 2) {
    let l = sum[i],
      r = sum[i + 1]
    loL += (l - loL) * 0.028
    loR += (r - loR) * 0.028
    hiL += (l - hiL) * 0.423
    hiR += (r - hiR) * 0.423
    l += low * loL + high * (l - hiL)
    r += low * loR + high * (r - hiR)
    const x = Math.max(Math.abs(l), Math.abs(r))
    env += (x - env) * (x > env ? 0.012 : 0.00024)
    const c = env > 0.18 ? (0.18 / env) ** (comp * 0.84) : 1
    const j = i / 2
    let f = lvl * c
    if (aut.length) {
      const sec = j / rate
      while (k < aut.length - 1 && sec > aut[k + 1][0]) k++
      const a = aut[k],
        b = aut[k + 1]
      f *=
        b && sec <= a[0] && a[1] === 0
          ? 1
          : gain(!b ? a[1] : a[1] + (b[1] - a[1]) * clamp((sec - a[0]) / (b[0] - a[0])))
    }
    l *= pl * f
    r *= pr * f
    if (tape) {
      const pos = i % tape.length
      tapeL += 0.26 * (tape[pos] - tapeL)
      tapeR += 0.26 * (tape[pos + 1] - tapeR)
      tape[pos] = r + 0.39 * tapeR
      tape[pos + 1] = l + 0.39 * tapeL
      l += echo * tapeL
      r += echo * tapeR
    }
    if (send) {
      const [a, b, c, d] = delay,
        i0 = j % a.length,
        i1 = j % b.length,
        i2 = j % c.length,
        i3 = j % d.length
      r0 += 0.49 * (a[i0] - r0)
      r1 += 0.46 * (b[i1] - r1)
      r2 += 0.42 * (c[i2] - r2)
      r3 += 0.39 * (d[i3] - r3)
      a[i0] = l + fb * (r0 + r1 + r2 + r3) * 0.5
      b[i1] = r + fb * (r0 - r1 + r2 - r3) * 0.5
      c[i2] = 0.64 * l + fb * (r0 + r1 - r2 - r3) * 0.5
      d[i3] = 0.64 * r + fb * (r0 - r1 - r2 + r3) * 0.5
      l += send * (r0 + r3) * 0.63
      r += send * (r1 + r2) * 0.63
    }
    if (t.duck) {
      const phase = ((j * p.bpm) / (60 * rate)) % 1
      const shape = 1 - t.duck * (exp(-phase * 7) + Math.max(0, (phase - 0.98) * 50))
      l *= shape
      r *= shape
    }
    sum[i] = l
    sum[i + 1] = r
  }
  const fade = Math.min(Math.floor(sum.length / 5), p.loop ? 2400 : 816)
  const edge = [0, 1].map((side) => (sum[side] + sum[sum.length - 2 + side]) * 0.5)
  for (let j = 0; j < fade; j++)
    for (let side = 0; side < 2; side++) {
      const i = 2 * j + side,
        k = sum.length - 2 * fade + i,
        u = j / fade
      if (p.loop) {
        // Blend both sides to the same value and slope at the wrap.
        const mid = edge[side]
        sum[i] = mid + (sum[i] - mid) * Math.sin((Math.PI * u) / 2) ** 2
        sum[k] = mid + (sum[k] - mid) * Math.cos((Math.PI * (j + 1)) / fade / 2) ** 2
      } else {
        sum[i] *= Math.min(1, j / 56)
        sum[k] *= 1 - u
      }
    }
}
