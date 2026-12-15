// Shots live in seconds on the same clock as cues. Angles stay unwrapped to allow full turns.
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
    ranges(shot, lensRange)
  }
  if (!grade || typeof grade !== 'object' || Array.isArray(grade)) throw Error('Set grade to an object')
  ranges(grade, {
    shafts: [0, 4],
    caustics: [0, 4],
    drift: [0, 1],
    density: [0, 10],
    bloom: [0, 20],
    ambient: [0, 8],
    key: [0, 20],
    edge: [0, 20],
  })
  for (const key of ['zenith', 'horizon', 'nadir', 'mist'])
    if (grade[key] !== undefined && !/^#[a-f0-9]{6}$/i.test(grade[key]))
      throw Error('Use hex colors in the lighting panel')
}
export function cameraAt(keys, time, fallback, resolve = () => null) {
  const i = keys?.findIndex((k) => k.time > time)
  if (!keys?.length) return fallback
  const point = (k) => {
    const shift = k.follow && resolve(k.follow)
    return { ...defaultShot(), ...k, aim: shift ? k.aim.map((v, j) => v + shift[j]) : k.aim.slice() }
  }
  const a = point(keys[i < 0 ? keys.length - 1 : Math.max(0, i - 1)])
  if (i <= 0 || a.ease === 'hold' || keys[i].cut) return a
  const b = point(keys[i]),
    t = (time - a.time) / (b.time - a.time),
    u = a.ease === 'smooth' ? t * t * (3 - 2 * t) : t
  const mix = (x, y) => x + (y - x) * u
  const out = { time, aim: a.aim.map((x, j) => mix(x, b.aim[j])), ease: a.ease }
  for (const k in lensRange) out[k] = mix(a[k], b[k])
  return out
}
