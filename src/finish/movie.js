import { openFilm } from '../film.js'
import { encodeFilm, printMovie } from '../mp4.js'
import { joinPictures } from './picture.js'
import { burn, cueAt } from './captions.js'

// At most two WebGL stages are alive, including across a dissolve.
export function compositor(cut, getDoc, width = cut.width) {
  const { fps, reels } = cut,
    height = (width * 9) / 16
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  const live = new Map()
  function close() {
    for (const film of live.values()) film.close()
    live.clear()
  }
  async function frameAt(index, preview = false) {
    const active = reels.filter((r) => index >= r.startFrame && index < r.startFrame + r.count)
    if (!active.length) throw Error('Frame outside the cut')
    for (const [r, f] of live)
      if (!active.includes(r)) {
        f.close()
        live.delete(r)
      }
    for (const [i, r] of active.entries()) {
      if (!live.has(r)) {
        const doc = await getDoc(reels.indexOf(r))
        live.set(r, await openFilm(doc, { width, height, fps, sound: 'off' }))
      }
      const f = live.get(r)
      const sourceTime = (r.first + index - r.startFrame) / (fps * f.options.seconds)
      ctx.globalAlpha = i ? (index - r.startFrame + 0.5) / r.overlap : 1
      ctx.drawImage(preview ? f.draw(sourceTime) : f.frame(sourceTime), 0, 0)
    }
    ctx.globalAlpha = 1
    if (cut.captionMode === 'burn' || (preview && cut.captionMode === 'track'))
      burn(ctx, cueAt(cut.captions, index / fps))
    return canvas
  }
  return { canvas, frameAt, close }
}
export async function finishMovie(cut, pcm, getDoc, getPicture, hooks = {}) {
  const options = { ...cut, pcm }
  function check() {
    if (hooks.cancelled?.()) throw new DOMException('Cancelled', 'AbortError')
  }
  check()
  if (pcm.length !== cut.frames * (48000 / cut.fps) * 2)
    throw Error('The mix and the picture have different lengths')
  if (cut.copy) {
    const picture = await joinPictures(cut, getPicture, check)
    return printMovie(options, picture, check)
  }
  const stage = compositor(cut, getDoc)
  try {
    return await encodeFilm({ options, frameAt: stage.frameAt }, hooks)
  } finally {
    stage.close()
  }
}
