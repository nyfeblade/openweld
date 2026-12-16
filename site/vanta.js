import { vanta, vantaGrade } from '../src/collection/vanta.js'

// Fourteen bars at 168 BPM. Keep the base example intact for existing projects.
export function cameraFilm() {
  const doc = vanta()
  const p = doc.production,
    clip = doc.clips[0]
  p.seconds = 20
  p.bpm = 168
  clip.end = p.seconds * clip.fps
  // Key the cut at the earlier of the two floating-point representations.
  // Director samples (frame / end) * seconds, the timeline uses frame / fps.
  const at = (beat) => {
    const frame = Math.round((beat * 60 * clip.fps) / p.bpm)
    return Math.min(frame / clip.fps, (frame / clip.end) * p.seconds)
  }
  p.grade = { ...vantaGrade }
  clip.keys = {}
  p.shots = []
  function move(from, to, a, b) {
    for (const [start, [aim, field, yaw, tilt, roll, blur = 0.012, focus = 1, fov = 27]] of [
      [true, a],
      [false, b],
    ]) {
      const time = start ? at(from) : at(to) - (to === 56 ? 0 : 1 / 24)
      p.shots.push({
        time,
        aim,
        field,
        yaw,
        tilt,
        roll,
        blur,
        focus,
        fov,
        cut: start && from > 0,
        ease: 'linear',
      })
    }
  }
  move(
    0,
    4,
    [[-1.33, 0.951, 0.612], 0.678, -27, 14, -8, 0.022],
    [[-1.25, 0.924, 0.61], 0.8, -16, 10, -5, 0.022],
  )
  move(
    4,
    8,
    [[0.17, 0.41, 1.55], 1.85, -56, 30, 8, 0.024, 0.97],
    [[0.17, 0.16, 1.62], 2.19, -29, 18, 1, 0.02, 0.97],
  )
  move(
    8,
    12,
    [[-0.93, 1.42, -0.09], 1.37, 17, 71, -15, 0.022],
    [[-0.82, 1.39, -0.13], 1.27, 32, 49, -9, 0.019],
  )
  move(12, 16, [[0.175, -0.094, 1.64], 1.42, 5, 3, 0, 0.008], [[0.175, -0.094, 1.64], 2.44, 0, 0, 0, 0.008])
  move(
    16,
    26,
    [[0, 0.07, 0.36], 4.29, 42, 19, 3, 0.013, 0.965],
    [[0.07, 0.13, 0.42], 3.93, 25, 12, 0, 0.011, 0.944],
  )
  move(
    26,
    28,
    [[0.02, 0.45, 1.35], 1.72, -29, 54, 8, 0.016, 0.95],
    [[0.1, 0.34, 1.47], 1.68, -43, 39, 4, 0.016, 0.945],
  )
  move(
    28,
    30,
    [[-1.304, 1.37, 0.28], 0.721, 15, 39, 4, 0.021],
    [[-1.307, 1.37, 0.28], 0.691, 10, 29, 0, 0.014],
  )
  move(30, 32, [[0.175, -0.094, 1.52], 1.39, 0, 0, 0, 0.004], [[0.175, -0.094, 1.52], 0.81, 0, 0, 0, 0.004])
  move(
    32,
    48,
    [[0.175, -0.094, 1.58], 2.09, 0, 0, 0, 0.012],
    [[0.045, 0.107, 0.41], 4.27, -32, 16, -4, 0.009, 0.967],
  )
  move(
    48,
    56,
    [[0.045, 0.107, 0.41], 4.27, -32, 16, -4, 0.009, 0.967],
    [[0.045, 0.115, 0.41], 4.45, -35, 17, -4, 0.009, 0.967],
  )
  function animate(id, prop, events) {
    clip.keys[id] = events.map(([b, value]) => ({ f: Math.round(at(b) * 24), [prop]: value }))
  }
  animate(
    'Trigger',
    'p',
    [
      [0, 0.13],
      [29, 0.13],
      [29.45, 0.078],
      [30, 0.13],
      [56, 0.13],
    ].map(([b, y]) => [b, [0, y, 0]]),
  )
  for (let i = 0; i < 9; i++)
    animate(
      'Leaf' + i,
      'r',
      [
        [0, 32],
        [12, 32],
        [13, 8],
        [15, 28],
        [30, 28],
        [31, 0],
        [32, 32],
        [56, 32],
      ].map(([b, x]) => [b, [0, 0, x]]),
    )
  animate(
    'Focus_ring',
    'r',
    [
      [0, -34],
      [4, -34],
      [8, 19],
      [16, 19],
      [24, -12],
      [28, -12],
      [38, 14],
      [56, 14],
    ].map(([b, x]) => [b, [0, 0, x]]),
  )
  animate(
    'Aperture_ring',
    'r',
    [
      [0, 0],
      [12, 0],
      [13, 32],
      [15, 0],
      [24, 0],
      [27.85, -16],
      [56, -16],
    ].map(([b, x]) => [b, [0, 0, x]]),
  )
  animate(
    'Dial1',
    'r',
    [
      [0, 0],
      [8, 0],
      [11.5, 90],
      [56, 90],
    ].map(([b, y]) => [b, [0, y, 0]]),
  )
  return doc
}
