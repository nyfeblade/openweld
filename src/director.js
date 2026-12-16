// Shots live in seconds on the same clock as cues. Angles stay unwrapped to allow full turns.
export const emotions = ['listen', 'concern', 'surprise', 'resolve', 'relief', 'doubt', 'still']
export const framing = ['wide', 'pair', 'medium', 'close', 'insert']
export const bindings = ['head', 'eyes', 'mouth', 'jaw']
export const roles = ['normal', 'dialogue', 'music', 'effects']
export const lensRange = {
  yaw: [-3600, 3600],
  tilt: [-89.9, 89.9],
  roll: [-3600, 3600],
  field: [0.001, 100000],
  fov: [2, 130],
  focus: [0.05, 8],
  blur: [0, 0.8],
  exposure: [0.01, 16],
}
export const defaultShot = (field = 4, aim = [0, 0, 0]) => ({
  time: 0,
  aim,
  field,
  yaw: 0,
  tilt: 8,
  roll: 0,
  fov: 32,
  focus: 1,
  blur: 0.015,
  exposure: 1,
  ease: 'smooth',
})
export const defaultGrade = {
  zenith: '#263852',
  horizon: '#172331',
  nadir: '#06080e',
  mist: '#30445c',
  density: 0,
  bloom: 1,
  ambient: 0.9,
  key: 1.79,
  edge: 1.34,
}
export function validateDirection({ shots = [], grade = {} }) {
  if (!Array.isArray(shots) || shots.length > 512) throw Error('Use up to 512 camera keys')
  function ranges(data, list) {
    for (const [k, [a, b]] of Object.entries(list)) {
      const x = data[k]
      if (x !== undefined && (!Number.isFinite(x) || x < a || x > b))
        throw Error('Invalid camera or lighting value for ' + k)
    }
  }
  let prev = -1
  for (const shot of shots) {
    if (!Number.isFinite(shot?.time) || shot.time < 0 || shot.time > 180 || shot.time <= prev)
      throw Error('Use ascending, distinct camera times between 0 and 180 seconds')
    prev = shot.time
    if (
      !Array.isArray(shot.aim) ||
      shot.aim.length !== 3 ||
      !shot.aim.every(Number.isFinite) ||
      !Number.isFinite(shot.field)
    )
      throw Error('Camera keys require an aim point [x,y,z] and visible field height')
    if (!['linear', 'smooth', 'hold'].includes(shot.ease ?? 'smooth'))
      throw Error('Choose linear, smooth or hold')
    if (shot.cut !== undefined && typeof shot.cut !== 'boolean') throw Error('Set cut to true or false')
    if (shot.follow !== undefined && typeof shot.follow !== 'string') throw Error('Follow a scene object ID')
    if (shot.focusOn !== undefined && typeof shot.focusOn !== 'string') throw Error('Choose a focus target')
    ranges(shot, lensRange)
  }
  if (!grade || typeof grade !== 'object' || Array.isArray(grade)) throw Error('Set grade to an object')
  for (const key of ['cinema', 'shadows', 'tabletop'])
    if (grade[key] !== undefined && typeof grade[key] !== 'boolean')
      throw Error('Use true or false for ' + key)
  if (grade.samples !== undefined && !Number.isInteger(grade.samples))
    throw Error('Use an integer shutter sample count')
  ranges(grade, {
    split: [0, 1],
    temperature: [-1, 1],
    contrast: [0.5, 1.8],
    saturation: [0, 2],
    contact: [0, 3],
    streaks: [0, 2],
    grain: [0, 0.1],
    vignette: [0, 2],
    azimuth: [-360, 360],
    shutter: [0, 360],
    samples: [1, 8],
    shafts: [0, 4],
    caustics: [0, 4],
    drift: [0, 1],
    density: [0, 10],
    bloom: [0, 20],
    ambient: [0, 8],
    key: [0, 20],
    edge: [0, 20],
  })
  for (const key of ['zenith', 'horizon', 'nadir', 'mist', 'keyTint', 'rimTint'])
    if (grade[key] !== undefined && !/^#[a-f0-9]{6}$/i.test(grade[key]))
      throw Error('Use hex colors in the lighting panel')
}
export function cameraAt(keys, time, fallback, resolve = () => null) {
  const i = keys?.findIndex((k) => k.time > time)
  if (!keys?.length) return fallback
  const point = (k) => {
    const shift = k.follow && resolve(k.follow)
    const { pull, ...key } = k
    return { ...defaultShot(), ...key, aim: shift ? k.aim.map((v, j) => v + shift[j]) : k.aim.slice() }
  }
  const a = point(keys[i < 0 ? keys.length - 1 : Math.max(0, i - 1)])
  if (i <= 0 || a.ease === 'hold' || keys[i].cut) return a
  const b = point(keys[i]),
    t = (time - a.time) / (b.time - a.time),
    u = a.ease === 'smooth' ? t * t * (3 - 2 * t) : t
  const mix = (x, y) => x + (y - x) * u
  const out = { time, aim: a.aim.map((x, j) => mix(x, b.aim[j])), ease: a.ease }
  for (const k in lensRange) out[k] = mix(a[k], b[k])
  // Keep tracking the actual animated targets while pulling focus.
  if (a.focusOn || b.focusOn)
    Object.defineProperty(out, 'pull', { value: [a.focusOn, a.focus, b.focusOn, b.focus, u] })
  if (a.focusOn === b.focusOn && a.focusOn) out.focusOn = a.focusOn
  return out
}
export function focusDistance(k, distance, resolve) {
  const depth = (id, ratio) => {
    const d = id ? resolve(id) : null
    return (d > 0 ? d : distance) * ratio
  }
  if (!k.pull) return depth(k.focusOn, k.focus)
  const [a, x, b, y, t] = k.pull
  return (1 - t) * depth(a, x) + t * depth(b, y)
}

// Each preset resolves to ordinary, editable values. Keep location-specific
// sky, fog, water and particle choices when changing the lighting rig.
export const filmLooks = {
  daylight: {
    keyTint: '#ffebce',
    rimTint: '#b6ddfc',
    key: 1.65,
    edge: 1.92,
    ambient: 0.6,
    azimuth: -41,
    contrast: 1.08,
    split: 0.24,
    saturation: 1.02,
    temperature: 0.06,
    bloom: 1.9,
    vignette: 0.35,
    streaks: 0.14,
  },
  dusk: {
    keyTint: '#ffd199',
    rimTint: '#8bcfff',
    key: 1.09,
    edge: 2.57,
    ambient: 0.32,
    azimuth: -58,
    contrast: 1.12,
    split: 0.58,
    saturation: 0.94,
    temperature: 0.12,
    bloom: 3.4,
    vignette: 0.61,
    streaks: 0.55,
  },
  moonlight: {
    keyTint: '#97cdff',
    rimTint: '#60defe',
    key: 0.69,
    edge: 2.17,
    ambient: 0.23,
    azimuth: 47,
    contrast: 1.12,
    split: 0.52,
    saturation: 0.89,
    temperature: -0.2,
    bloom: 3.9,
    vignette: 0.7,
    streaks: 0.76,
  },
  portrait: {
    keyTint: '#ffdec7',
    rimTint: '#fff0d8',
    key: 1.34,
    edge: 1.68,
    ambient: 0.49,
    azimuth: -31,
    contrast: 1.045,
    split: 0.19,
    saturation: 0.92,
    temperature: 0.04,
    bloom: 1.38,
    vignette: 0.59,
    streaks: 0,
  },
}
export function applyLook(base, name) {
  if (!Object.hasOwn(filmLooks, name)) throw Error('Choose daylight, dusk, moonlight or portrait')
  return {
    ...defaultGrade,
    ...base,
    cinema: true,
    shadows: true,
    grain: 0.012,
    contact: 1,
    shutter: 168,
    samples: 3,
    ...filmLooks[name],
  }
}
