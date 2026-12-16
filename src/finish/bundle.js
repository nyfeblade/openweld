import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate'
import { validate } from '../engine.js'
import { captionFile } from './captions.js'
import { timeline } from './timeline.js'

// A portable edit contains all scene data. Render caches are disposable,
// and are deliberately left out of an editable project.
export function packEdit(spec, docs) {
  const files = {},
    saved = new Map()
  let size = 0
  const reels = spec.reels.map(({ picture, ...r }, i) => {
    const d = docs[i]
    if (!saved.has(d)) {
      const path = 'Reels/' + (i + 1) + '.openweld.json'
      saved.set(d, path)
      files[path] = strToU8(JSON.stringify(d))
      size += files[path].length
      if (files[path].length > 160 * 1024 ** 2) throw Error('Use projects under 160 MB each')
    }
    return { ...r, scene: saved.get(d) }
  })
  files['Edit.finish.json'] = strToU8(JSON.stringify({ ...spec, reels }, null, 2))
  size += files['Edit.finish.json'].length
  if (files['Edit.finish.json'].length > 5 * 1024 ** 2 || size > 512 * 1024 ** 2)
    throw Error('Use an edit up to 5 MB and at most 512 MB including project files')
  return zipSync(files, { level: 1 })
}

export function openEdit(data) {
  let size = 0
  const files = unzipSync(data, {
    filter: (f) => {
      if (!/^(Edit\.finish|Reels\/\d+\.openweld)\.json$/.test(f.name)) return false
      size += f.originalSize
      if (size > 512 * 1024 ** 2 || f.originalSize > (f.name === 'Edit.finish.json' ? 5 : 160) * 1024 ** 2)
        throw Error('Edit archive is too large')
      return true
    },
  })
  if (!files['Edit.finish.json']) throw Error('Select an OpenWeld edit ZIP')
  const spec = JSON.parse(strFromU8(files['Edit.finish.json']))
  if (!Array.isArray(spec?.reels) || !spec.reels.length || spec.reels.length > 64)
    throw Error('Check the reel list')
  const seen = new Map()
  const docs = spec.reels.map((r) => {
    if (
      typeof r?.scene !== 'string' ||
      !/^Reels\/\d+\.openweld\.json$/.test(r.scene) ||
      !files[r.scene] ||
      r.picture
    )
      throw Error('Missing reel')
    if (!seen.has(r.scene)) {
      const d = JSON.parse(strFromU8(files[r.scene]))
      validate(d)
      seen.set(r.scene, d)
    }
    return seen.get(r.scene)
  })
  const cut = timeline(spec, docs)
  const reels = cut.reels.map(({ title, gain, fadeIn, fadeOut, dissolve }, i) => ({
    ...spec.reels[i],
    title,
    gain,
    fadeIn,
    fadeOut,
    dissolve,
    in: spec.reels[i].in ?? 0,
    out: spec.reels[i].out ?? docs[i].production.seconds,
  }))
  const { width, height, fps, captionMode, language, master } = cut
  return {
    spec: {
      width,
      height,
      fps,
      captionMode,
      language,
      master,
      reels,
      captions: Array.isArray(spec.captions) ? captionFile(spec.captions) : (spec.captions ?? ''),
    },
    docs,
  }
}
