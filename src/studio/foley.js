import { addTexture, validateTexture } from './texture.js'
// Sound sources run at the studio sample rate. Everything except the random
// stream is local to an event so stems, worker previews and headless runs agree.
const R = 48000,
  tau = 2 * Math.PI
const { sin, cos, min, max, pow, exp, abs, sqrt } = Math
const clamp = (x) => max(0, min(1, x))
const frame = (t) => Math.round(R * t)
const line = (curve, u) => {
  const f = clamp(u) * (curve.length - 1),
    i = f | 0
  return curve[i] + ((curve[i + 1] ?? curve[i]) - curve[i]) * (f - i)
}
export const foleyModels = {
  impeller: { name: 'Compressor fan', duration: 4, space: 'yard', activity: [0.23, 0.42, 0.86, 1, 0.93] },
  exhaust: { name: 'Exhaust wash', duration: 4, space: 'yard', activity: [0.24, 0.56, 0.93, 1, 0.84] },
  rolling: {
    name: 'Tire roll',
    duration: 4,
    material: 'rubber',
    space: 'yard',
    activity: [0.27, 0.8, 0.95, 0.75, 0.22],
  },
  chatter: {
    name: 'Loose fittings',
    duration: 3,
    material: 'plastic',
    space: 'cabin',
    activity: [0.72, 0.62, 0.91, 0.31],
  },
  vent: { name: 'Cabin blower', duration: 4, space: 'cabin', activity: [0.77] },

  strike: { name: 'Single strike', duration: 1.2, material: 'brass', space: 'studio' },
  drop: { name: 'Bouncing object', duration: 1.9, material: 'steel', space: 'hall' },
  scrape: {
    name: 'Dragging edge',
    duration: 1.8,
    material: 'wood',
    space: 'studio',
    activity: [0, 0.92, 0.63, 0.24, 1, 0.7, 0],
  },
  walk: { name: 'Boots on grit', duration: 3.2, material: 'stone', space: 'yard' },
  rustle: {
    name: 'Fabric folds',
    duration: 1.7,
    material: 'cloth',
    space: 'studio',
    activity: [0, 0.89, 0.15, 0.4, 0.13, 1, 0],
  },
  fire: { name: 'Hearth', duration: 5, material: 'wood', space: 'studio' },
  wind: { name: 'Coastal wind', duration: 6, space: 'yard', activity: [0.4, 1, 0.64, 0.28, 0.83, 0.67] },
  rain: { name: 'Roof rain', duration: 5, material: 'steel', space: 'yard' },
  splash: { name: 'Water entry', duration: 1.6, material: 'water', space: 'yard' },
  surf: {
    name: 'Breaking surf',
    duration: 7,
    material: 'water',
    space: 'yard',
    activity: [0.3, 0.48, 1, 0.76, 0.55, 0.45, 0.35, 0.29, 0.52],
  },
  turbine: { name: 'Turbine', duration: 5, space: 'yard', activity: [0.19, 0.29, 0.75, 0.92, 0.87, 0.45] },
  actuator: { name: 'Hydraulic lock', duration: 1.1, material: 'steel', space: 'cabin' },
  touchdown: { name: 'Wheel contact', duration: 1.4, material: 'rubber', space: 'yard' },
  plasma: { name: 'Arc pulse', duration: 0.5, space: 'yard' },
}
// Reference resonance, amplitude time constant, and inharmonic modes.
// These are authored profiles, with scatter in both coupling and tuning.
const bodies = {
  steel: [738, 0.157, 1, 1.48, 1.955, 2.731, 3.07, 4.69, 5.29, 7.1, 9.88, 12.1],
  brass: [566, 0.328, 1, 1.012, 1.837, 2.436, 3.18, 3.229, 4.78, 5.48, 7.81, 11.2],
  glass: [1243, 0.451, 1, 1.005, 1.72, 2.54, 2.77, 3.61, 4.2, 5.34, 7.29, 9.73],
  wood: [243, 0.046, 1, 1.48, 2.64, 3.81, 4.63, 6.42, 8.3, 11.9, 16.1, 21.65],
  stone: [438, 0.028, 1, 1.67, 2.26, 3.78, 4.12, 4.9, 7.3, 8.32, 10.78, 14.55],
  plastic: [481, 0.033, 1, 1.29, 1.95, 2.72, 3.03, 4.67, 6.07, 7.82, 9.83, 12.3],
  rubber: [109, 0.038, 1, 1.38, 2.71, 3.56, 4.7, 6.03, 8.73, 12.5, 20.1, 26.3],
  cloth: [186, 0.009, 1, 1.44, 2.38, 3.44, 4.7, 6.7, 9, 12.6, 17.2, 23.3],
  water: [367, 0.042, 1, 1.78, 2.02, 3.47, 4.05, 5.67, 8.16, 10.4, 13.1, 18.7],
}
export const modalModels = [
  'rolling',
  'chatter',
  'strike',
  'drop',
  'walk',
  'scrape',
  'rustle',
  'actuator',
  'touchdown',
  'rain',
]
export const diffuseModels = ['rain', 'wind', 'fire', 'surf']
export function validateFoley(q) {
  if (q.texture !== undefined) validateTexture(q.texture)
  if (q.modes !== undefined) {
    if (!modalModels.includes(q.foley ?? 'strike'))
      throw Error('Choose a contact or rain model for custom modes')
    if (
      !Array.isArray(q.modes) ||
      !q.modes.length ||
      q.modes.length > 24 ||
      !q.modes.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 3 &&
          row.every(Number.isFinite) &&
          row[0] >= 30 &&
          row[0] <= 16000 &&
          row[1] >= 0.002 &&
          row[1] <= 3 &&
          row[2] > 0 &&
          row[2] <= 2,
      )
    )
      throw Error('Use 1–24 modes as [Hz, decay seconds, relative gain]')
  }
  if (q.foley !== undefined && (typeof q.foley !== 'string' || !Object.hasOwn(foleyModels, q.foley)))
    throw Error('Choose a Foley model')
  for (const [k, lo, hi] of [
    ['sizeFactor', 0.2, 5],
    ['hardness', 0, 1],
    ['roughness', 0, 1],
    ['loss', 0, 1],
    ['density', 0, 1],
  ]) {
    if (q[k] !== undefined && (!Number.isFinite(q[k]) || q[k] < lo || q[k] > hi))
      throw Error(k + ' must be between ' + lo + ' and ' + hi)
  }
  if (
    q.activity !== undefined &&
    (!Array.isArray(q.activity) ||
      !q.activity.length ||
      q.activity.length > 32 ||
      !q.activity.every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
  )
    throw Error('Use 1–32 activity values from 0 to 1')
}
// One pole pair, driven by a shared excitation. Inject proportionally to
// sin(theta) so the impulse response has a bounded amplitude at low pitch.
function resonance(out, drive, start, end, hz, seconds, level) {
  if (hz < 20 || hz > 17800) return
  const w = (tau * hz) / R,
    d = exp(-1 / (R * seconds)),
    a = 2 * cos(w) * d,
    b = -d * d,
    g = sin(w) * level
  let y = 0,
    z = 0
  for (let i = start; i < end; i++) {
    const x = drive[i] * g + a * y + b * z
    out[i] += x
    z = y
    y = x
  }
}
function body(out, drive, material, pitch, hardness, loss, random, level, profile) {
  const [base, seconds, ...modes] = bodies[material] ?? bodies.steel
  const color = base * pitch * (1 + 0.025 * random())
  let first = 0,
    last = drive.length
  while (first < last && !drive[first]) first++
  while (last > first && !drive[last - 1]) last--
  if (first === last) return
  if (profile) {
    for (const [freq, decay, weight] of profile) {
      const f = freq * pitch
      const seconds = (decay * (1.9 - 1.8 * loss)) / sqrt(pitch)
      const gain = (level * weight * (1 + 0.09 * random())) / (1 + (f / (880 + 12500 * hardness ** 2)) ** 2)
      resonance(out, drive, first, min(out.length, last + frame(8 * seconds)), f, seconds, gain)
    }
    return
  }
  for (const ratio of modes) {
    const f = ratio * color * (1 + random() * 0.006)
    const decay =
      (seconds * (1.8 - 1.7 * loss) * (1 + 0.23 * random())) / sqrt(max(0.3, pitch)) / pow(ratio, 0.46)
    const weight = (1 + 0.78 * random()) / (pow(ratio, 0.47) * (1 + (f / (690 + 10500 * hardness ** 2)) ** 2))
    resonance(out, drive, first, min(out.length, last + frame(8 * decay)), f, decay, weight * level)
  }
}
function impulse(drive, time, level, hardness) {
  const start = frame(time),
    n = frame(0.00019 + 0.0031 * (1 - hardness) ** 3)
  for (let i = 0; i < n && start + i < drive.length; i++)
    drive[start + i] += ((2 * level) / n) * sin((Math.PI * i) / n) ** 2
}
// Decaying filtered noise for scuffs, cloth grains, and the return of a
// mechanical stop. The attack and high end are independent of the decay.
function grain(out, time, level, seconds, lo, hi, random, rise = 0.00032) {
  const start = frame(time),
    end = min(out.length, start + frame(6 * seconds))
  const a = 1 - exp((-tau * hi) / R),
    b = 1 - exp((-tau * lo) / R),
    k = exp(-1 / (R * seconds)),
    attack = 1 / (R * rise)
  let x = 0,
    y = 0,
    e = 1
  for (let i = start; i < end; i++) {
    x += a * (random() - x)
    y += b * (x - y)
    out[i] += level * (x - y) * e * min(1, (i - start) * attack)
    e *= k
  }
}
function chirp(out, time, level, startHz, endHz, seconds, slide = seconds) {
  const start = frame(time),
    end = min(out.length, start + frame(seconds * 7))
  let phase = 0,
    amp = level,
    bend = 1
  const k = exp(-1 / (R * seconds)),
    g = exp(-1 / (R * slide))
  for (let i = start; i < end; i++) {
    const f = endHz + (startHz - endHz) * bend
    if (f < 18000) out[i] += amp * sin(phase) * min(1, (i - start) / 12)
    phase += (tau * f) / R
    amp *= k
    bend *= g
  }
}
function contacts(out, p, random) {
  const { model, duration, pitch, rough, hard, loss, density, material, activity } = p
  const drive = new Float32Array(out.length)
  const hit = (time, strength, h = hard) => {
    if (time >= duration) return
    impulse(drive, time, strength, h)
    grain(
      out,
      time,
      (0.19 + h * 0.57) * strength,
      0.005 + 0.012 * (1 - h),
      110,
      500 + 13300 * h * h,
      random,
      0.00009,
    )
  }
  let level = 0.235
  if (model === 'strike' || model === 'drop') {
    hit(0, 1)
    // The mallet and supporting surface contribute short, broadband sounds.
    const tap = material === 'glass' || material === 'brass' ? 0.24 : 0.56
    grain(out, 0, 0.97, 0.006, 440, 3700 + 8900 * hard, random, 0.0002)
    grain(out, 0.003, tap, 0.036, 64, 1950 * hard + 270, random)
    if (material === 'stone' || material === 'wood') {
      for (let j = 0; j < 24; j++) {
        const t = 0.003 + 0.088 * (random() + 0.5) ** 2
        grain(out, t, 0.36 * (0.5 + random()) * exp(-33 * t), 0.007, 160, 3400, random)
      }
    }
    if (model === 'strike' && material === 'stone' && rough > 0) {
      // Demote the pitched body for loose ground. Ejected grit and secondary
      // contacts are spread logarithmically around the initial compression.
      level *= 1 - 0.85 * rough
      grain(out, 0, 2.6 * rough, 0.047, 30, 750, random)
      grain(out, 0.005, 1.12 * rough, 0.059, 170, 2700, random, 0.002)
      for (let j = 0; j < 116; j++) {
        const t = 0.003 + 0.245 * (0.5 + random()) ** 2
        const k = rough * (0.5 + random()) ** 2 * (0.22 + 0.78 * exp(-12 * t))
        grain(out, t, 0.91 * k, 0.003 + 0.011 * (0.5 + random()), 440, 5250, random)
      }
    }
    if (model === 'strike' && material === 'steel') {
      grain(out, 0, 1.35, 0.024, 530, 9300, random, 0.00012)
      grain(out, 0.005, 0.81, 0.068, 124, 1770, random)
      impulse(drive, 0.007, 0.31, hard)
      impulse(drive, 0.023, 0.19, hard * 0.7)
    }
    if (model === 'drop') {
      const bounce = 0.55 + 0.29 * (1 - loss)
      let gap = 0.21 + 0.16 * random(),
        t = gap,
        a = bounce
      while (t < duration && a > 0.025 && gap > 0.005) {
        hit(t, a, hard * (0.57 + 0.43 * a))
        grain(out, t + 0.002, a * 0.13, 0.026, 550, 6900, random)
        gap *= bounce * (1 + 0.14 * random())
        t += gap
        a *= bounce
      }
    }
  } else if (model === 'walk') {
    const period = 0.83 - 0.53 * density
    for (let t = 0.012, step = 0; t < duration; t += period * (1 + 0.207 * random()), step++) {
      const strength = (1 + random() * 0.42) * line(activity, t / duration) * (step % 2 ? 0.91 : 1)
      const toe = t + (0.117 + 0.053 * random()) * (1.2 - density * 0.5)
      hit(t, 0.47 * strength, 0.44 * hard)
      hit(toe, 0.39 * strength, 0.77 * hard)
      const heel = (1 + 0.29 * random()) * pitch
      chirp(out, t, 0.26 * strength, 125 * heel, 63 * heel, 0.038, 0.012)
      grain(out, t, 1.8 * strength, 0.061, 28, 385, random, 0.002)
      grain(out, t, 0.56 * strength, 0.02, 380, 3600, random, 0.001)
      grain(out, t + 0.028, 0.68 * strength, 0.023, 670, 4530, random, 0.016)
      grain(out, t, 0.92 * strength, 0.074, 36, 445, random, 0.002)
      grain(out, toe, 0.67 * strength, 0.043, 160, 3100, random, 0.008)
      for (let j = 0; j < Math.floor(20 + 92 * rough); j++) {
        const x = t + (random() + 0.5) * 0.238
        const a = (0.5 + random()) ** 3 * strength * rough * (0.2 + 0.8 * hard)
        grain(out, x, 0.76 * a, 0.002 + (0.5 + random()) * 0.012, 460, 3100 + 5300 * hard, random)
        impulse(drive, x, 0.073 * a, 0.68)
      }
      grain(out, t + 0.36 * period, 0.49 * strength * rough, 0.055, 450, 5500, random, 0.019)
    }
    level = 0.17
  } else if (model === 'actuator') {
    const lock = duration * 0.74
    hit(0, 0.68)
    hit(0.033, 0.29)
    hit(lock, 1)
    hit(lock + 0.039, 0.54)
    hit(lock + 0.079, 0.25)
    chirp(out, lock, 0.43, 199 * pitch, 84 * pitch, 0.071, 0.013)
    grain(out, 0.05, 0.72, 0.17, 405, 3900, random, 0.013)
    let a = 0,
      x = 0,
      y = 0,
      drift = 0
    for (let i = 0; i < frame(lock); i++) {
      const t = i / R,
        u = t / lock
      const speed = min(1, u * 8, (1 - u) * 6) * (1 - 0.1 * u) * line(activity, u)
      drift += 0.001 * (random() - drift)
      a += (tau * pitch * (39 + 99 * speed) * (1 + 1.77 * drift)) / R
      x += 0.34 * (random() - x)
      y += 0.027 * (x - y)
      out[i] += speed * (0.035 * sin(3 * a) + 0.037 * sin(8.013 * a) + 0.011 * sin(12 * a) + 0.54 * (x - y))
      drive[i] += speed * 0.003 * (random() + 0.19 * sin(6 * a))
    }
    grain(out, lock, 0.89, 0.037, 40, 2950, random)
    grain(out, lock + 0.047, 0.42, 0.019, 280, 7500, random)
    grain(out, 0, 0.97, 0.018, 150, 3750, random)
    level = 0.093
  } else if (model === 'touchdown') {
    for (const t of [0, 0.075 + 0.014 * random(), 0.246]) {
      const a = t === 0 ? 1 : 0.52
      hit(t, 0.93 * a, 0.54)
      chirp(out, t, 0.41 * a, 155 * pitch, 46 * pitch, 0.117, 0.014)
      grain(out, t, 1.49 * a, 0.138, 33, 650, random)
    }
    chirp(out, 0.02, 0.028, 1190 * pitch, 890 * pitch, 0.103, 0.065)
    grain(out, 0.008, 0.83, 0.054, 200, 4520, random)
    grain(out, 0.018, 0.63, 0.127, 910, 8100, random, 0.021)
    grain(out, 0.134, 1.21, 0.49, 30, 410, random, 0.075)
    level = 0.21
  } else {
    // A moving contact alternates slip noise with discrete asperities.
    let y = 0,
      x = 0,
      ph = 0,
      force = 0
    for (let i = 0; i < out.length; i++) {
      const v = line(activity, i / out.length)
      const n = random()
      if (random() + 0.5 < (0.001 + 0.085 * density ** 2) * v) {
        force += random() * 0.46 * rough
        if (model === 'rustle' && random() > 0.2)
          grain(out, i / R, 0.099 * v, 0.013, 870, 4230 + 4300 * hard, random, 0.008)
      }
      force *= 0.57
      ph += (tau * pitch * (142 + 86 * v)) / R
      y += (0.05 + 0.54 * v * hard) * (n - y)
      x += 0.039 * (y - x)
      const slip = 0.2 * sin(ph) * sin(ph * 2.37) * max(0, 0.64 - v) * v
      out[i] += (y - x) * v * (model === 'rustle' ? 0.57 : 0.21)
      drive[i] = (n * 0.017 + force * 0.73 + slip * 0.13) * v
    }
    // Broad friction noise continues between isolated stick-slip events.
    if (model === 'scrape') {
      for (let t = 0; t < duration; t += 0.034 + 0.026 * random()) {
        const a = line(activity, t / duration)
        grain(out, t, a * (0.58 + 0.56 * random()), 0.037, 84, 790 + 2450 * hard, random, 0.007)
        if (random() > 0.12) grain(out, t, 0.68 * a, 0.009, 640, 6150, random)
      }
    }
    level = model === 'rustle' ? 0.048 : 0.067
  }
  body(out, drive, material, pitch, hard, loss, random, level, p.profile)
  if (['strike', 'drop', 'actuator', 'touchdown'].includes(model))
    body(out, drive, 'wood', pitch * 0.49, 0.36, 0.61, random, material === 'stone' ? 0.037 : 0.115)
}
// Independent broadband streams and a drifting shaft drive a turbulent
// core, blade tones, and a narrow, noisy intake whistle.
function air(out, p, random) {
  const { model, pitch, activity, rough } = p
  const jet = model === 'turbine'
  let gust = 0,
    flutter = 0,
    hiss = 0,
    bass = 0,
    body = 0,
    low = 0,
    whirl = 0,
    core = 0,
    fan = 0,
    flutter2 = 0
  for (let i = 0; i < out.length; i++) {
    const n = random(),
      a = line(activity, i / out.length)
    gust += 0.00061 * (n - gust)
    flutter += 0.0043 * (random() - flutter)
    flutter2 += 0.012 * (random() - flutter2)
    const speed = max(0, a * (1 + 5.4 * gust + 0.56 * flutter))
    const t = i / R
    const rotor = jet
      ? 1 + 0.004 * sin(10 * t) + 0.085 * gust + 0.07 * flutter
      : 1 + 0.032 * sin(7 * t) + 0.67 * gust
    const hz = jet ? pitch * (46 + 58 * a) : pitch * (31 + 42 * a)
    core += (tau * hz * rotor) / R
    fan += (tau * hz * rotor * (jet ? 7.59 : 5.37)) / R
    bass += 0.018 * (n - bass)
    body += 0.073 * (n - body)
    low += 0.0035 * (bass - low)
    hiss += 0.48 * (random() - hiss)
    whirl += 0.23 * (n - whirl)
    const wash = (bass - low) * 3.62 + (body - bass) * 1.12 + rough * (0.28 * (whirl - body) + 0.11 * hiss)
    const tone = jet
      ? 0.068 * sin(core) +
        0.049 * sin(1.992 * core) +
        0.024 * sin(3 * core) +
        (0.056 + flutter2 * 0.91) * sin(fan) +
        0.032 * sin(1.051 * fan) +
        0.014 * sin(2 * fan) +
        0.011 * sin(3.14 * fan)
      : 0.015 * sin(fan) + 0.011 * sin(fan * 1.212)
    out[i] += speed * (tone + wash * (0.85 + flutter * 4)) * (jet ? 1 : 0.67)
  }
}
function elements(out, p, random) {
  const { model, activity, pitch, density, rough, material, hard, loss } = p
  const fire = model === 'fire',
    rain = model === 'rain',
    splash = model === 'splash'
  const drive = rain ? new Float32Array(out.length) : null
  const events = fire ? 9 : rain ? 430 : splash ? 320 : 116
  if (splash) {
    chirp(out, 0.002, 0.15, 67 * pitch, 124 * pitch, 0.057)
    grain(out, 0, 1.6, 0.095, 24, 612, random, 0.014)
    grain(out, 0.036, 0.64, 0.132, 190, 4050, random, 0.044)
  }
  let hi = 0,
    lo = 0,
    hollow = 0,
    wander = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / R
    const a = line(activity, i / out.length) * (splash ? exp(-3.7 * t) : 1)
    const n = random()
    hi += (fire ? 0.065 : rain ? 0.76 : 0.29) * (n - hi)
    lo += 0.04 * (n - lo)
    hollow += 0.012 * (lo - hollow)
    wander += 0.0014 * (random() - wander)
    out[i] +=
      a *
      (1 + 3.7 * wander) *
      (fire ? hi * 0.44 + hollow * 1.9 : rain ? 0.21 * hi + 0.28 * lo : hi * 0.54 + lo * 0.53 + hollow * 1.2)
    if (random() + 0.5 > (events * (0.16 + 1.67 * density) * a) / R) continue
    const size = 0.5 + random(),
      strength = (0.24 + 0.76 * size ** 2) * (0.25 + 0.75 * a)
    if (fire) {
      grain(out, t, strength * 0.74, 0.003 + 0.009 * size, 240, 10300, random, 0.0001)
      grain(out, t, strength * 0.35, 0.024, 130, 1460, random)
      chirp(out, t, strength * 0.13, pitch * (650 + size * 330), 210 * pitch, 0.012)
    } else if (rain) {
      impulse(drive, t, 0.132 * strength, 0.63 + 0.34 * hard)
      grain(out, t, 0.51 * strength, 0.002 + 0.008 * size, 990, 11400, random)
    } else {
      // Smaller entrained bubbles ring higher and stop sooner.
      const f = pitch * 304 * pow(13, 1 - size)
      chirp(out, t, strength * (splash ? 0.061 : 0.023), f, 1.21 * f, 0.003 + 0.011 * size)
      grain(out, t, strength * 0.79 * rough, 0.011, 710, 11500, random)
    }
  }
  if (rain) body(out, drive, material, pitch, hard, loss, random, 0.033, p.profile)
}
// Independent rotating, turbulent and contact components. These can follow
// a single animated power curve or be exported as separately controlled loops.
function machinery(out, p, random) {
  const { model, pitch, activity, density, rough, hard, material, loss } = p
  const contact = model === 'rolling' || model === 'chatter'
  const drive = contact ? new Float32Array(out.length) : null
  let shaft = 0,
    fan = 0,
    slow = 0,
    turb = 0,
    mid = 0,
    lo = 0,
    hi = 0,
    base = 0,
    speed = activity[0]
  let position = 0,
    velocity = 0,
    distance = 0,
    next = 0.04
  for (let i = 0; i < out.length; i++) {
    const target = line(activity, i / out.length)
    speed += (target - speed) * (contact ? 0.002 : 0.00017)
    const n = random()
    slow += 0.00058 * (n - slow)
    turb += 0.005 * (random() - turb)
    mid += 0.066 * (n - mid)
    hi += 0.38 * (n - hi)
    lo += 0.014 * (n - lo)
    base += 0.0025 * (lo - base)
    const rumble = lo - base
    const jitter = 1 + 0.178 * slow + 0.06 * turb
    const freq = (44 + 78 * speed) * pitch * jitter
    shaft += (tau * freq) / R
    if (contact) {
      // Spring-mounted loose mass. The two end stops excite a separate
      // resonator on impact, giving more contacts under rougher travel.
      velocity += 0.00195 * (-position - 4.4 * velocity) + speed * (n * 0.007 + turb * 0.23)
      position += velocity
      if (abs(position) > 0.44) {
        position = Math.sign(position) * 0.44
        const energy = min(1, abs(velocity) * 45)
        drive[i] += velocity * 2.3
        if (model === 'chatter' && random() > 0.23 && abs(velocity) > 0.006) {
          const t = i / R
          grain(out, t, energy * 0.63, 0.0041, 710, 7100, random, 0.00018)
          grain(out, t + 0.006, energy * 0.39, 0.0026, 430, 3300, random)
        }
        velocity *= -0.52
      }
      distance += (speed * (8 + 28 * density)) / R
      if (distance >= next) {
        next += 0.034 + (0.5 + random()) ** 2 * 0.64
        drive[i] += (random() + 0.5) ** 2 * speed * (0.12 + 0.57 * rough)
        if (random() > 0.24) grain(out, i / R, 0.36 * speed * rough, 0.012, 78, 2100, random)
      }
      if (model === 'rolling') {
        const tread = tau * distance * pitch * 0.44
        const uneven = 1 + 0.19 * sin(tread) + rough * 4.1 * turb
        out[i] +=
          speed *
          uneven *
          (rumble * 3.55 + (mid - lo) * 0.93 + rough * (hi - mid) * 0.21 + 0.025 * sin(tread * 12))
      } else out[i] += speed * 0.18 * (mid - lo)
    } else if (model === 'impeller') {
      // Two imperfectly coupled shafts and adjacent blade sidebands.
      fan += (tau * freq * (11.6 + 2.7 * density + 0.34 * speed)) / R
      const ripple = 0.72 + rough * (0.36 * sin(shaft) + 4 * turb)
      const tone =
        0.104 * sin(fan) +
        0.048 * sin(0.966 * fan + 0.25 * sin(shaft)) +
        0.014 * sin(fan * 1.994) +
        0.026 * sin(shaft * 4)
      out[i] += speed * (tone * ripple + 0.31 * (hi - mid) + 0.094 * n + 0.18 * (mid - lo))
    } else if (model === 'exhaust') {
      const flutter = 1 + rough * (4 * slow + 3.1 * turb + 0.1 * sin(0.35 * shaft))
      const jet = flutter * (rumble * 6.2 + (mid - lo) * 1.46 + (hi - mid) * 0.37) + 0.075 * sin(shaft * 0.62)
      out[i] += speed * (0.69 * Math.tanh(jet * 1.43) + 0.085 * speed * n)
      if (random() + 0.5 < 0.00055 * speed * speed * density)
        grain(out, i / R, 0.53 * speed, 0.018, 60, 2700, random)
    } else {
      const blower = shaft * 0.66
      out[i] +=
        speed *
        (0.45 * mid +
          0.36 * (hi - mid) +
          1.42 * rumble +
          0.042 * sin(blower) +
          0.025 * sin(7 * blower) +
          0.012 * sin(14.05 * blower))
    }
  }
  if (contact)
    body(out, drive, material, pitch, hard, loss, random, model === 'rolling' ? 0.042 : 0.077, p.profile)
}

export function foleySource(cue, duration, random) {
  const model = cue.foley ?? 'strike',
    d = foleyModels[model]
  const p = {
    model,
    duration,
    profile: cue.modes,
    material: cue.material && cue.material !== 'auto' ? cue.material : d.material,
    pitch: pow(2, (cue.pitch || 0) / 12) / (cue.sizeFactor ?? 1),
    hard: cue.hardness ?? 0.7,
    rough: cue.roughness ?? 0.65,
    loss: cue.loss ?? 0.5,
    density: cue.density ?? 0.53,
    activity: cue.activity ?? d.activity ?? [1],
  }
  // Restrict the shift of procedural tone banks at extreme settings.
  p.pitch = max(0.12, min(p.pitch, 3.6))
  const out = new Float32Array(frame(duration))
  if (model === 'turbine' || model === 'wind') air(out, p, random)
  else if (['impeller', 'exhaust', 'rolling', 'chatter', 'vent'].includes(model)) machinery(out, p, random)
  else if (['fire', 'rain', 'surf', 'splash'].includes(model)) elements(out, p, random)
  else if (model === 'plasma') {
    chirp(out, 0, 0.58, 164 * p.pitch, 64 * p.pitch, 0.061, 0.021)
    chirp(out, 0.002, 0.29, 1432 * p.pitch, 256 * p.pitch, 0.033, 0.013)
    chirp(out, 0.012, 0.091, 1724 * p.pitch, 218 * p.pitch, 0.058, 0.022)
    grain(out, 0, 1.24, 0.013, 831, 14100, random)
    grain(out, 0, 0.84, 0.065, 71, 2920, random)
  } else contacts(out, p, random)
  if (cue.texture) addTexture(out, cue.texture, p, random, line)
  // DC removal and soft saturation before propagation. Preserve transients.
  let base = 0
  for (let i = 0; i < out.length; i++) {
    base += 0.0023 * (out[i] - base)
    out[i] = Math.tanh((out[i] - base) * 1.24)
  }
  return out
}
