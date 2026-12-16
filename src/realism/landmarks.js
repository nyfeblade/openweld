// A patch tracker for nearby frames. Different viewpoints can be seeded with
// projected positions. A confidence test and reverse track filter bad matches.
export function raster(image) {
  const c = document.createElement('canvas')
  c.width = image.naturalWidth || image.width
  c.height = image.naturalHeight || image.height
  if (!c.width || !c.height || c.width * c.height > 12e6) throw Error('Use photos up to 12 megapixels')
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0)
  return ctx.getImageData(0, 0, c.width, c.height)
}
export function luminance(im) {
  const values = new Float32Array(im.width * im.height)
  for (let i = 0, j = 0; i < values.length; i++, j += 4)
    values[i] = 0.26 * im.data[j] + 0.65 * im.data[j + 1] + 0.09 * im.data[j + 2]
  return { w: im.width, h: im.height, values }
}
function pyramid(im) {
  const levels = [luminance(im)]
  while (levels.length < 6 && Math.min(levels.at(-1).w, levels.at(-1).h) >= 160) {
    const { w: stride, h: rows, values: p } = levels.at(-1)
    const w = stride >> 1,
      h = rows >> 1,
      values = new Float32Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 2 * (x + y * stride)
        values[x + y * w] = (p[i] + p[i + 1] + p[i + stride] + p[i + stride + 1]) / 4
      }
    levels.push({ w, h, values })
  }
  return levels
}
function search(src, dest, origin, seed, scale) {
  let q = seed
  for (let k = Math.min(src.length, dest.length) - 1; k >= 0; k--) {
    const a = src[k],
      b = dest[k],
      div = 2 ** k,
      r = 5,
      range = k === Math.min(src.length, dest.length) - 1 ? 10 : 3
    const samples = []
    let mean = 0,
      ss = 0
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const x = Math.round(origin[0] / div + i / scale),
          y = Math.round(origin[1] / div + j / scale)
        if (x < 0 || y < 0 || x >= a.w || y >= a.h) return
        const v = a.values[x + y * a.w]
        samples.push(v)
        mean += v
        ss += v * v
      }
    const n = samples.length,
      variance = ss - (mean * mean) / n
    if (variance < 9 * n) return
    let best = -1,
      p
    const cx = Math.round(q[0] / div),
      cy = Math.round(q[1] / div)
    for (let y = Math.max(r, cy - range); y <= Math.min(cy + range, b.h - 1 - r); y++)
      for (let x = Math.max(r, cx - range); x <= Math.min(cx + range, b.w - 1 - r); x++) {
        let sum = 0,
          sum2 = 0,
          dot = 0,
          u = 0
        for (let j = -r; j <= r; j++)
          for (let i = -r; i <= r; i++) {
            const v = b.values[x + i + (y + j) * b.w]
            sum += v
            sum2 += v * v
            dot += samples[u++] * v
          }
        const score = (dot - (mean * sum) / n) / Math.sqrt(variance * Math.max(1, sum2 - (sum * sum) / n))
        if (score > best) {
          best = score
          p = [x * div, y * div, score]
        }
      }
    if (!p) return
    q = p
  }
  return q
}
export function trackPins(first, second, pins, predicted = {}, scale = second.width / first.width) {
  const a = pyramid(first),
    b = pyramid(second),
    out = {}
  for (const [key, p] of Object.entries(pins)) {
    const guess = predicted[key] || [p[0] * scale, (p[1] * second.height) / first.height]
    const hit = search(a, b, p, guess, scale)
    if (!hit || hit[2] < 0.76) continue
    const back = search(b, a, hit, p, 1 / scale)
    if (!back || back[2] < 0.76 || Math.hypot(back[0] - p[0], back[1] - p[1]) > 2.5) continue
    out[key] = [hit[0], hit[1], +0.5 * Math.min(hit[2], back[2])]
  }
  return out
}

// Evaluate luminance and gradient agreement on the opaque *interior* of
// the actual render. Suppress global exposure changes with zero-mean NCC.
export function compareRender(reference, render) {
  if (reference.width !== render.width || reference.height !== render.height)
    throw Error('Match image dimensions')
  const { w, h, values: a } = luminance(reference),
    b = luminance(render).values
  const mask = render.data,
    heat = new Uint8ClampedArray(w * h * 4)
  let n = 0,
    da = 0,
    db = 0,
    aa = 0,
    bb = 0,
    ab = 0,
    grad = 0,
    g1 = 0,
    g2 = 0
  const r = Math.max(2, Math.round(Math.min(w, h) / 115))
  for (let y = r; y < h - r; y++)
    for (let x = r; x < w - r; x++) {
      const i = y * w + x,
        u = i - r,
        v = i + r,
        s = i - r * w,
        t = i + r * w
      if (Math.min(mask[4 * i + 3], mask[4 * u + 3], mask[4 * v + 3], mask[4 * s + 3], mask[4 * t + 3]) < 252)
        continue
      const l = a[i],
        m = b[i],
        ax = a[v] - a[u],
        ay = a[t] - a[s],
        bx = b[v] - b[u],
        by = b[t] - b[s]
      n++
      da += l
      db += m
      aa += l * l
      bb += m * m
      ab += l * m
      grad += ax * bx + ay * by
      g1 += ax * ax + ay * ay
      g2 += bx * bx + by * by
      heat.set([255, 84, 33, Math.min(210, 2.4 * Math.hypot(ax - bx, ay - by))], 4 * i)
    }
  if (n < 25) throw Error('Not enough visible surface for comparison')
  return {
    n,
    luma: (ab - (da * db) / n) / Math.sqrt(Math.max(1, (aa - (da * da) / n) * (bb - (db * db) / n))),
    gradient: grad / Math.sqrt(Math.max(1, g1 * g2)),
    heat,
  }
}
