import { openFilm } from '../film.js'
// Compare a reference and a camera render at three spatial frequencies.
// This is a framing/color search. It cannot reconstruct objects absent from the scene.
function sample(canvas) {
  const tiny = document.createElement('canvas')
  tiny.width = 64
  tiny.height = 36
  const ctx = tiny.getContext('2d', { willReadFrequently: true })
  const scale = Math.max(64 / canvas.width, 36 / canvas.height)
  ctx.drawImage(
    canvas,
    (64 - canvas.width * scale) / 2,
    (36 - canvas.height * scale) / 2,
    canvas.width * scale,
    canvas.height * scale,
  )
  const rgba = ctx.getImageData(0, 0, 64, 36).data
  const v = [],
    l = []
  for (let i = 0; i < rgba.length; i += 4) {
    const y = (rgba[i] * 0.22 + rgba[i + 1] * 0.71 + rgba[i + 2] * 0.07) / 255
    l.push(y)
    v.push(rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255, y * 2)
  }
  for (const s of [1, 4, 16])
    for (let i = 0; i < l.length; i++) {
      if (i % 64 >= s) v.push((l[i] - l[i - s]) * 1.7)
      if (i >= s * 64) v.push((l[i] - l[i - s * 64]) * 1.7)
    }
  return v
}
export async function match(doc, { reference, time = 0, rounds = 2 }, preview) {
  if (
    typeof reference !== 'string' ||
    reference.length > 12000000 ||
    !/^data:image\/(png|jpeg|webp);base64,/.test(reference)
  )
    throw Error('Supply a PNG, JPEG or WebP reference data URL under 12 MB')
  if (![1, 2, 3, 4].includes(rounds)) throw Error('Choose 1–4 rounds')
  if (doc.production?.mode !== 'director') throw Error('Switch the production to Director mode')
  const keys = doc.production?.shots
  const index = keys?.findIndex((q) => q.time === time) ?? -1
  if (index < 0 || time > doc.production.seconds) throw Error('Choose the time of a Director key')
  const pic = new Image()
  pic.src = reference
  await pic.decode()
  const target = sample(pic)
  const film = await openFilm(doc, { mode: 'director', width: 512, height: 288 })
  const history = []
  let best = structuredClone(keys[index]),
    loss = Infinity,
    attempts = 0
  try {
    const trial = (k) => {
      const shots = keys.slice()
      shots[index] = k
      film.setShots(shots)
      const canvas = film.draw(time / film.options.seconds)
      const scores = sample(canvas)
      attempts++
      const value = scores.reduce((s, x, i) => s + Math.abs(target[i] - x), 0) / scores.length
      if (value < loss) {
        best = k
        loss = value
        history.push(+loss.toFixed(6))
        preview?.(canvas, loss)
      }
    }
    trial(best)
    for (let i = 0; i < rounds; i++) {
      for (const [prop, step, min, max] of [
        ['yaw', 22, -3600, 3600],
        ['tilt', 12, -89, 89],
        ['field', best.field * 0.26, 0.001, 1e5],
        ['exposure', 0.27, 0.01, 16],
      ]) {
        const mid = best
        for (const sign of [-1, 1])
          trial({
            ...mid,
            [prop]: Math.min(
              max,
              Math.max(
                min,
                (mid[prop] ?? (prop === 'exposure' ? 1 : prop === 'tilt' ? 8 : 0)) + (step * sign) / 2 ** i,
              ),
            ),
          })
      }
    }
  } finally {
    film.close()
  }
  return {
    attempts,
    loss: history.at(-1),
    original: history[0],
    history,
    ops: history.length > 1 ? [{ op: 'shot', time, props: best }] : [],
  }
}
