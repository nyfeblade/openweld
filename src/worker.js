import { matchedCamera } from './realism/portrait.js'
import { gamePack } from './gamePack.js'
import { finishMovie } from './finish/movie.js'
import { spriteBytes, spriteSheet } from './sprites.js'
import { match } from './lab/match.js'
import { stage } from './realism/stage.js'
import { proofSheet } from './realism/proof.js'
import { openFilm } from './film.js'
import { encodeFilm } from './mp4.js'
import { prepareProfile } from '../human/portrait.js'
import { View } from './view.js'
import { pose, exportAsset, stats } from './engine.js'
import { readAsset } from './imports.js'
const send = async (data, type) =>
  fetch('/result' + location.search, { method: 'POST', body: data, headers: { 'Content-Type': type } })
async function run() {
  const { doc, opts } = await (await fetch('/job' + location.search)).json()
  if (opts.finish) {
    const media = async (path) => {
      const response = await fetch(path + location.search)
      if (!response.ok) throw Error('Finishing source unavailable')
      return response
    }
    const pcm = new Float32Array(await (await media('/pcm')).arrayBuffer())
    const video = await finishMovie(
      opts.finish,
      pcm,
      async (i) => (await media('/scene/' + i)).json(),
      async (i) => (await media('/picture/' + i)).blob(),
    )
    return send(video, 'video/mp4')
  }
  if (opts.study) return send(JSON.stringify(await match(doc, opts.study)), 'application/json')
  if (opts.filmTime != null && !opts.movie && !opts.export && !opts.import) {
    const film = await openFilm(doc, {
      mode: 'director',
      clip: opts.clip,
      width: opts.width ?? 1280,
      height: opts.height ?? 720,
    })
    try {
      if (!Number.isFinite(opts.filmTime) || opts.filmTime < 0 || opts.filmTime > film.options.seconds)
        throw Error('Choose a time in the film')
      const canvas = film.frame(opts.filmTime / film.options.seconds)
      return await send(await new Promise((ok) => canvas.toBlob(ok, 'image/png')), 'image/png')
    } finally {
      film.close()
    }
  }
  if (opts.movie) {
    const film = opts.movie.stage ? await stage(doc, opts.movie) : await openFilm(doc, opts.movie)
    try {
      const video = await encodeFilm(film)
      return await send(video, 'video/mp4')
    } finally {
      film.close()
    }
  }
  if (!opts.sprites && opts.stage && !opts.import && !opts.export && !opts.proof) {
    const setup = await stage(doc, opts)
    try {
      const clip = opts.clip ? doc.clips.find((c) => c.name === opts.clip) : doc.clips[0]
      const frame = opts.frame ?? 0
      if (!Number.isFinite(frame) || frame < 0 || frame > clip.end) throw Error('Invalid frame')
      const canvas = setup.draw(frame / clip.end, { yaw: opts.yaw, pitch: opts.pitch })
      return await send(await new Promise((ok) => canvas.toBlob(ok, 'image/png')), 'image/png')
    } finally {
      setup.close()
    }
  }
  const v = new View(document.querySelector('main'), { prepare: prepareProfile })
  if (opts.import) {
    const blob = await (await fetch('/asset' + location.search)).blob()
    const d = await readAsset(new File([blob], opts.import))
    return send(JSON.stringify(d), 'application/json')
  }
  v.load(doc, true)
  await Promise.all(v.pending)
  if (opts.photoIndex != null) {
    const i = opts.photoIndex, spec = doc.portrait
    const ref = spec?.views?.[i], fit = spec?.result?.views?.[i]
    if (!ref || !fit) throw Error('No camera fit for this reference')
    const scale = Math.min(1, 1536 / Math.max(ref.width, ref.height))
    const png = await v.render({
      registered: matchedCamera(spec, ref, fit.camera),
      weights: { ...spec.result.values, ...fit.pose }, lightMatch: spec.lights?.[i],
      width: Math.max(1, Math.round(ref.width * scale)), height: Math.max(1, Math.round(ref.height * scale)),
      photo: 6, balanced: false,
    })
    return send(await (await fetch(png)).blob(), 'image/png')
  }
  if (opts.gamePack) return send((await gamePack(v, opts)).bytes, 'application/zip')
  if (opts.sprites) {
    const sheet = await spriteSheet(v, opts)
    return send(await spriteBytes(sheet, opts.pack === true), opts.pack ? 'application/zip' : 'image/png')
  }
  if (opts.proof) return send(JSON.stringify(await proofSheet(v, opts.proof)), 'application/json')
  const c = opts.clip ? doc.clips.find((c) => c.name === opts.clip) : doc.clips[0]
  if (!c) throw Error('Unknown clip ' + opts.clip)
  pose(v.model, c, opts.frame || 0)
  if (opts.export) return send(await exportAsset(v.model, 'glb'), 'application/octet-stream')
  const dirs = {
    front: [0, 0, 1],
    top: [0, 1, 0.00001],
    side: [1, 0, 0],
    left: [-1, 0, 0],
    back: [0, 0, -1],
    iso: [0.64, 0.34, 1],
    bottom: [0, -1, 0.00001],
  }
  const width = opts.width || 960,
    height = opts.height || 840,
    frames = opts.frames || [opts.frame || 0],
    views = opts.views || [opts.view || 'iso']
  if (views.length * frames.length > 24) throw Error('Use at most 24 tiles per job')
  const cols = Math.ceil(Math.sqrt(views.length * frames.length)),
    rows = Math.ceil((views.length * frames.length) / cols),
    board = document.createElement('canvas')
  if (width * cols > 16384 || height * rows > 16384 || width * cols * height * rows > 8192 * 8192)
    throw Error('Reduce the number of views or the size per view.')
  if (views.length * frames.length > 1) {
    board.width = width * cols
    board.height = height * rows
  }
  let ctx = board.getContext('2d'),
    i = 0
  for (let frame of frames)
    for (let view of views) {
      if (frame < 0 || frame > c.end) throw Error('Frame out of bounds')
      pose(v.model, c, frame)
      v.frame = frame
      const tracked = doc.follow && v.model.objects[doc.follow]
      if (tracked) v.center.z = tracked.matrixWorld.elements[14]
      let dir = dirs[view]
      if (!dir) throw Error('Unknown view ' + view)
      const data = await v.render({ ...opts, dir, width, height })
      if (views.length * frames.length === 1) {
        const response = await fetch(data)
        return send(await response.blob(), 'image/png')
      }
      const im = new Image()
      im.src = data
      await im.decode()
      const x = (i % cols) * width,
        y = Math.floor(i / cols) * height
      ctx.drawImage(im, x, y)
      if (rows * cols > 1 && opts.labels !== false) {
        ctx.fillStyle = '#0e101590'
        ctx.fillRect(x, y, 155, 29)
        ctx.fillStyle = '#f1f3f6'
        ctx.font = '13px monospace'
        ctx.fillText(view + '  f' + frame, x + 11, y + 19)
      }
      i++
    }
  return send(await new Promise((ok) => board.toBlob(ok, 'image/png')), 'image/png')
}
run().catch((e) => send(e.message + '\n' + e.stack, 'text/plain'))
