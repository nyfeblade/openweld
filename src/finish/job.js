import fs from 'node:fs'
import path from 'node:path'
import { validate } from '../engine.js'
import { wav } from '../studio/audio.js'
import { timeline, mixTimeline, summary } from './timeline.js'
import { captionFile } from './captions.js'

// The CLI roots references at the edit file. MCP roots them at the active
// workspace. Only explicitly named, regular media files below that root.
export function loadEdit(folder, request, current) {
  const root = fs.realpathSync(folder),
    inputs = new Set()
  function resolve(name, pattern, maxMB) {
    if (
      typeof name !== 'string' ||
      !pattern.test(name) ||
      path.isAbsolute(name) ||
      name.split(/[\\/]/).some((s) => !s || s.startsWith('.'))
    )
      throw Error('Choose a relative media path inside the project')
    const file = fs.realpathSync(path.join(root, name))
    const relative = path.relative(root, file)
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw Error('Keep sources inside the project')
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size > maxMB * 1024 * 1024)
      throw Error('Check source or reduce file size for ' + name)
    inputs.add(file)
    return file
  }
  const read = (file) => fs.readFileSync(file, 'utf8')
  const spec =
    typeof request === 'string' ? JSON.parse(read(resolve(request, /\.finish\.json$/i, 5))) : { ...request }
  if (!Array.isArray(spec?.reels) || !spec.reels.length || spec.reels.length > 64)
    throw Error('Provide 1–64 reels in the finishing edit')
  if (spec.captionFile) {
    if (spec.captions !== undefined) throw Error('Choose a caption file or inline captions')
    spec.captions = read(resolve(spec.captionFile, /\.(srt|vtt)$/i, 2))
  }
  const pictures = [],
    docs = [],
    loaded = new Map()
  let size = 0,
    media = 0
  for (const r of spec.reels) {
    if (!r || typeof r !== 'object') throw Error('Expected a reel object')
    if (r.picture) {
      const file = resolve(r.picture, /\.mp4$/i, 400)
      media += fs.statSync(file).size
      if (media > 1450 * 1024 * 1024) throw Error('Reduce the total picture size below 1,450 MB')
      pictures.push(file)
    }
    let doc = current
    if (r.scene !== undefined && r.scene !== '@current') {
      const file = resolve(r.scene, /\.json$/i, 160)
      if (!loaded.has(file)) {
        size += fs.statSync(file).size
        if (size > 512 * 1024 * 1024) throw Error('Reduce source projects to 512 MB total')
        const scene = JSON.parse(read(file))
        validate(scene)
        loaded.set(file, scene)
      }
      doc = loaded.get(file)
    }
    if (!doc) throw Error('Each reel needs a scene filename')
    docs.push(doc)
  }
  return { inputs, pictures, docs, cut: timeline(spec, docs) }
}

export async function finishJob(job, fmt, render, sidecars = false) {
  const { docs, pictures, cut } = job
  if (!['mp4', 'srt', 'vtt', 'wav', 'json'].includes(fmt)) throw Error('Finish to MP4, WAV, SRT, VTT or JSON')
  if (fmt === 'srt' || fmt === 'vtt')
    return { data: Buffer.from(captionFile(cut.captions, fmt)), report: summary(cut) }
  const { audio, report: meters } = mixTimeline(cut, docs)
  const report = summary(cut, meters)
  const json = Buffer.from(JSON.stringify(report, null, 2))
  if (fmt === 'json') return { data: json, report }
  if (fmt === 'wav') return { data: Buffer.from(wav(audio)), report }
  const data = await render(null, { finish: cut }, null, { docs, pictures, audio })
  const extra = sidecars
    ? {
        'master.json': json,
        wav: Buffer.from(wav(audio)),
        ...(cut.captions.length
          ? { srt: captionFile(cut.captions), vtt: captionFile(cut.captions, 'vtt') }
          : {}),
      }
    : null
  return { data, report, extra }
}
