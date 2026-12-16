import { arrive, listenerAt, reflections } from './acousticField.js'
// Cache path coefficients at a bounded control rate. Choose persistent
// reflection faces over the entire cue, avoiding swaps between delay lines.
export function soundstage(path, stage, time, duration, wet) {
  const xyz = (u) => {
    const t = u * (path.length - 1),
      i = Math.floor(t),
      a = path[i],
      b = path[i + 1] ?? a
    return a.map((n, j) => n + (b[j] - n) * (t - i))
  }
  const scores = new Map()
  if (wet && stage.boxes.length)
    for (let i = 0; i <= 24; i++) {
      const u = i / 24
      const ears = listenerAt(stage.listener, time + u * duration)
      for (const p of reflections(xyz(u), ears, stage.boxes, 154).slice(0, 5))
        scores.set(p.face, (scores.get(p.face) ?? 0) + p.gain / (1 + p.distance))
    }
  const faces = [
    -1,
    ...Array.from(scores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map((x) => x[0]),
  ]
  const count = Math.max(4, Math.min(7200, Math.ceil(duration * 120)))
  let far = 0
  const paths = faces.map((face) => {
    const frames = []
    for (let j = 0; j <= count; j++) {
      const a = arrive(xyz(j / count), stage, time + (duration * j) / count, face)
      far = Math.max(far, a.distance)
      frames.push(a)
    }
    return frames
  })
  return { paths, seconds: far / 343 }
}
