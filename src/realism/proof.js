import * as T from 'three'
import { pose } from '../engine.js'
// Measure the actual rasterized silhouette. Use a transparent canvas so the background
// and contact shadow cannot be mistaken for the subject.
function scan(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h)
  let l = w,
    t = h,
    r = -1,
    b = -1,
    n = 0,
    sum = 0,
    sumSq = 0,
    edges = 0,
    lit = 0,
    dark = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (data[i + 3] < 32) continue
      n++
      l = Math.min(l, x)
      t = Math.min(t, y)
      r = Math.max(r, x)
      b = Math.max(b, y)
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edges++
      const value = (data[i] * 0.21 + data[i + 1] * 0.72 + data[i + 2] * 0.07) / 255
      sum += value
      sumSq += value ** 2
      if (value > 0.981) lit++
      if (value < 0.025) dark++
    }
  const f = (x) => (n ? Math.round((x / n) * 1000) / 1000 : 0)
  return {
    pixels: n,
    coverage: +(n / w / h).toFixed(3),
    edges,
    span: Math.max((r - l + 1) / w, (b - t + 1) / h),
    clippedHighlights: f(lit),
    deepShadows: f(dark),
    contrast: n ? +Math.sqrt(Math.max(0, sumSq / n - (sum / n) ** 2)).toFixed(3) : 0,
  }
}
export async function proofSheet(view, { clip: clipName, motion, focus }) {
  const model = view.model,
    clip = model.doc.clips.find((c) => c.name === clipName) || model.doc.clips[0]
  const time = (t) => (motion ? Math.round(clip.end * t) : 0)
  const w = 464,
    h = 352,
    canvas = document.createElement('canvas'),
    tile = document.createElement('canvas')
  canvas.width = w * 2
  canvas.height = h * 2
  tile.width = w
  tile.height = h
  const ctx = canvas.getContext('2d'),
    scratch = tile.getContext('2d', { willReadFrequently: true })
  const results = []
  const shots = [
    ['Front', [0, 0, 1], 0],
    ['Side', [-1, 0, 0], time(0.25)],
    ['Rear', [0.36, 0.18, -1], time(0.5)],
    ['Detail', [-1, 0.25, 1.24], time(0.75)],
  ]
  const original = view.frame || 0
  try {
    for (const [i, [label, dir, frame]] of shots.entries()) {
      pose(model, clip, frame)
      view.frame = frame
      const subject = i === 3 && model.objects[focus]
      const box = new T.Box3().setFromObject(subject || model.root, true)
      const target = box.isEmpty() ? view.center : box.getCenter(new T.Vector3())
      const side = box.getSize(new T.Vector3()).toArray()
      let zoom = Math.min(5, (1.17 * view.size) / Math.max(0.001, ...side)),
        sample
      const history = []
      for (let pass = 0; pass < 3; pass++) {
        const image = new Image()
        image.src = await view.render({
          dir,
          width: w,
          height: h,
          transparent: true,
          zoom,
          lookAt: target.toArray(),
        })
        await image.decode()
        scratch.clearRect(0, 0, w, h)
        scratch.drawImage(image, 0, 0)
        sample = scan(scratch, w, h)
        history.push({ zoom, coverage: sample.coverage, edges: sample.edges })
        if (!sample.pixels || subject || pass === 2) break
        if (sample.edges > 0) zoom *= 0.77
        else if (sample.span < 0.69) zoom *= Math.min(2.1, 0.82 / sample.span)
        else break
      }
      const warnings = []
      if (!sample.pixels) warnings.push('No visible geometry')
      else {
        if (!subject && sample.edges) warnings.push('Silhouette meets frame edge')
        if (sample.contrast < 0.028) warnings.push('Inspect flat shading')
        if (sample.clippedHighlights > 0.13) warnings.push('Inspect highlights')
        if (sample.deepShadows > 0.66) warnings.push('Inspect black levels')
      }
      const name = subject ? 'Detail · ' + focus : i === 3 ? 'Three-quarter' : label
      results.push({ name, frame, ...sample, history, warnings })
      const x = (i % 2) * w,
        y = Math.floor(i / 2) * h
      ctx.fillStyle = '#101923'
      ctx.fillRect(x, y, w, h)
      ctx.drawImage(tile, x, y)
      ctx.strokeStyle = '#314150'
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
      ctx.font = '13px monospace'
      ctx.fillStyle = '#a9c9d7'
      ctx.fillText(name + '   f' + frame, x + 12, y + 22, w - 24)
    }
    return { metrics: results, png: canvas.toDataURL('image/png') }
  } finally {
    pose(model, clip, original)
    view.frame = original
    view.dirty = true
  }
}
