import { vanta } from '../src/collection/vanta.js'

// Fourteen bars at 168 BPM. Keep the base example intact for existing projects.
export function cameraFilm() {
  const doc = vanta()
  const p = doc.production,
    clip = doc.clips[0]
  const at = (b) => Math.round(((b * 60) / 168) * 24) / 24
  p.seconds = 20
  p.bpm = 168
  clip.end = 480
  p.grade = {
    zenith: '#151619',
    horizon: '#434744',
    nadir: '#0a0909',
    key: 1.69,
    edge: 1.26,
    ambient: 0.77,
    bloom: 0.92,
  }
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
  // Engraving, focus pull, top plate, iris and the quarter-turn of the dial.
  move(0, 4, [[-1.63, 0.94, 0.6], 0.63, -29, 15, -12, 0.02], [[-1.23, 0.94, 0.61], 0.77, -17, 12, -7, 0.014])
  move(
    4,
    8,
    [[0.08, 0.47, 1.47], 1.66, -52, 23, 14, 0.024, 0.95],
    [[0.15, 0.3, 1.6], 2.04, -16, 14, 4, 0.012],
  )
  move(8, 12, [[-1.27, 1.45, 0.06], 1.48, 15, 73, -15, 0.023], [[-0.88, 1.36, 0.1], 1.28, 31, 48, -17, 0.009])
  move(12, 16, [[0.175, -0.092, 1.74], 1.31, 7, 0, 0, 0.006], [[0.175, -0.092, 1.7], 2.62, 0, 0, 0, 0.009])
  move(16, 24, [[0, 0.05, 1.18], 4.65, -32, 17, -8, 0.007], [[0.15, 0.32, 1.72], 5.01, -66, 14, 2, 0.004])
  move(24, 28, [[0.07, 0.35, 1.62], 5.26, 68, 25, -12, 0.004], [[0.04, 0.03, 0.48], 4.38, 36, 9, -6, 0.008])
  move(28, 30, [[-1.16, 1.36, 0.292], 0.72, 6, 32, 3, 0.011], [[-1.15, 1.36, 0.28], 0.69, 1, 21, 0, 0.013])
  move(30, 32, [[0.175, -0.092, 1.7], 1.95, 0, 0, 0, 0.006], [[0.175, -0.092, 1.7], 0.9, 0, 0, 0, 0.006])
  move(32, 48, [[0.175, -0.092, 1.48], 2.55, 0, 0, 0, 0.01], [[0, 0.13, 0.3], 4.53, -32, 17, -7, 0.005])
  move(48, 56, [[0, 0.13, 0.3], 4.53, -32, 17, -7, 0.005], [[0, 0.13, 0.3], 4.64, -35, 18, -8, 0.005])
  function keys(id, prop, events) {
    clip.keys[id] = events.map(([b, value]) => ({ f: Math.round(at(b) * 24), [prop]: value }))
  }
  keys(
    'Trigger',
    'p',
    [
      [0, 1.384],
      [29, 1.384],
      [29.45, 1.33],
      [30, 1.384],
      [56, 1.384],
    ].map(([b, y]) => [b, [-1.164, y, 0.287]]),
  )
  for (let i = 0; i < 9; i++)
    keys(
      'Leaf' + i,
      'r',
      [
        [0, 8],
        [12, 8],
        [13, -28],
        [15, 7],
        [30, 7],
        [31, -30],
        [32, 10],
        [56, 10],
      ].map(([b, x]) => [b, [0, 0, x]]),
    )
  for (const { id, parent, p: position } of doc.nodes) {
    const dial = /^Dial[0-2]$/.test(id)
    if (!dial && id !== 'Prime' && parent !== 'Prime') continue
    const z = id === 'Focus_ring' ? 0.53 : position[2]
    const shift = dial
      ? 0
      : id === 'Prime'
        ? 0.55
        : z < 0.2
          ? 0
          : z < 0.4
            ? 0.31
            : z < 0.7
              ? 0.65
              : z < 0.95
                ? 0.98
                : z < 1.07
                  ? 1.37
                  : 1.73
    if (!dial && !shift) continue
    const events = [
      [0, 0],
      [16, 0],
      [21, 1],
      [24, 1],
      [27.85, 0],
      [56, 0],
    ]
    if (id === 'Focus_ring') events.splice(1, 0, [4, 0], [8, 0])
    if (id === 'Dial1') events.splice(1, 0, [8, 0], [11.5, 0])
    clip.keys[id] = events.map(([b, k]) => {
      const [x, y, z] = position
      const frame = { f: Math.round(at(b) * 24), p: [x, y + (dial ? 0.42 * k : 0), z + shift * k] }
      if (id === 'Focus_ring') frame.r = [0, b <= 4 ? -40 : b < 21 ? 44 : 136, 0]
      if (id === 'Dial1') frame.r = [0, b <= 8 ? 0 : 90, 0]
      return frame
    })
  }
  return doc
}
