// Object-space transfer sheets. A stroke deposits pigment, abrades a surface,
// stains paint or presses a groove. The atlas receives ordinary PBR texels.
// No canvas fonts, project code, external images or driver-specific rasterizer.
const { floor, ceil, min, max, hypot, abs } = Math
const sat = (x) => min(1, max(0, x))
const vec = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite)
const sheets = { xz: 'y', xy: 'z', yz: 'x' }
const channels = ['groove', 'paint', 'stain', 'alloy']
export function checkPrints(layers) {
  if (!Array.isArray(layers) || layers.length > 6) throw Error('Use up to six surface prints')
  let total = 0,
    pixels = 0
  for (const layer of layers) {
    const { plane, box, side = 0, resolution = 1024, marks, color = '#ded8be', opacity = 1 } = layer ?? {}
    if (
      !Object.hasOwn(sheets, plane) ||
      !vec(box, 4) ||
      box.some((x) => abs(x) > 1e6) ||
      box[2] - box[0] < 1e-5 ||
      box[3] - box[1] < 1e-5 ||
      ![-1, 0, 1].includes(side)
    )
      throw Error('Use an xy, xz or yz print, [left,bottom,right,top] and side -1, 0 or 1')
    if (![128, 256, 512, 1024, 2048].includes(resolution) || (pixels += resolution ** 2) > 8388608)
      throw Error('Use power-of-two print resolution from 128 to 2048 within eight megapixels')
    if (
      !Array.isArray(marks) ||
      (total += marks.length) > 12000 ||
      typeof color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(color) ||
      !Number.isFinite(opacity) ||
      opacity < 0 ||
      opacity > 1
    )
      throw Error('Choose a print color, opacity 0–1 and up to 12,000 marks')
    for (const row of marks) {
      if (
        !Array.isArray(row) ||
        row.length < 7 ||
        row.length > 8 ||
        !channels.includes(row[0]) ||
        !row.slice(1).every((v) => Number.isFinite(v) && abs(v) <= 1e6) ||
        row[5] <= 0 ||
        row[6] < 0 ||
        row[6] > 1 ||
        (row[7] !== undefined && (row[7] < 0 || row[7] > 1))
      )
        throw Error('Use [groove|paint|stain|alloy, u0,v0,u1,v1,width,opacity,endOpacity?] marks')
    }
  }
}
function sheet(layer, budget) {
  const {
    plane,
    box: [u, v, right, top],
    resolution: n = 1024,
    side = 0,
    marks,
    color = '#ded8be',
    opacity = 1,
  } = layer
  const scale = n / max(right - u, top - v)
  const w = ceil((right - u) * scale),
    h = ceil((top - v) * scale)
  const ink = new Uint8ClampedArray(w * h * 4)
  for (const [name, x0, y0, x1, y1, width, a, b = a] of marks) {
    const j = channels.indexOf(name)
    const x = (x0 - u) * scale - 0.5,
      y = (y0 - v) * scale - 0.5,
      dx = (x1 - x0) * scale,
      dy = (y1 - y0) * scale
    const r = width * scale * 0.5,
      len2 = dx * dx + dy * dy
    const xmin = max(0, floor(x + min(0, dx) - r - 1)),
      xmax = min(w - 1, ceil(x + max(0, dx) + r + 1))
    const ymin = max(0, floor(y + min(0, dy) - r - 1)),
      ymax = min(h - 1, ceil(y + max(0, dy) + r + 1))
    if (xmax < xmin || ymax < ymin) continue
    if ((budget.left -= (xmax - xmin + 1) * (ymax - ymin + 1)) < 0)
      throw Error('Surface print exceeded raster budget. Split large diagonal marks.')
    for (let cy = ymin; cy <= ymax; cy++)
      for (let cx = xmin; cx <= xmax; cx++) {
        const t = len2 ? sat(((cx - x) * dx + (cy - y) * dy) / len2) : 0
        const offset = hypot(cx - x - t * dx, cy - y - t * dy)
        const coverage = min(2 * r, sat(r + 0.5 - offset)) * (a + (b - a) * t)
        const index = (cy * w + cx) * 4 + j
        ink[index] += (255 - ink[index]) * coverage
      }
  }
  const axis = sheets[plane],
    A = plane[0],
    B = plane[1],
    rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  return (p, N, maps, k, scuff) => {
    const face = side ? N[axis] * side : abs(N[axis])
    if (face <= 0.32) return 0
    const x = (p[A] - u) * scale - 0.5,
      y = (p[B] - v) * scale - 0.5
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0
    const ix = floor(x),
      iy = floor(y),
      i = (iy * w + ix) * 4
    const x2 = ix === w - 1 ? 0 : 4,
      y2 = iy === h - 1 ? 0 : w * 4
    const tx = x - ix,
      ty = y - iy
    const gain = (sat((face - 0.32) / 0.53) * opacity) / 255
    function at(c) {
      const j = i + c
      return (
        gain *
        ((1 - ty) * ((1 - tx) * ink[j] + tx * ink[j + x2]) +
          ty * ((1 - tx) * ink[j + y2] + tx * ink[j + y2 + x2]))
      )
    }
    const seam = at(0),
      paint = at(1),
      stain = at(2),
      metal = at(3) * sat((scuff - 0.32) * 3.2)
    if (!(seam + paint + stain + metal)) return 0
    const { base, orm } = maps
    for (let c = 0; c < 3; c++) {
      let value = base[k + c] * (1 - 0.73 * seam) * (1 - (0.54 + c * 0.04) * stain)
      value += (rgb[c] - value) * paint
      base[k + c] = value + (225 - value) * metal
    }
    orm[k] *= 1 - 0.35 * seam
    orm[k + 1] += 73 * stain + 44 * seam + 13 * paint - 96 * metal
    orm[k + 2] = orm[k + 2] * (1 - 0.7 * stain) * (1 - 0.59 * paint) * (1 - metal) + 245 * metal
    return -seam + 0.28 * paint - 0.16 * metal
  }
}
export function projectPrints(layers) {
  checkPrints(layers)
  const budget = { left: 48e6 }
  const sheets = layers.map((l) => sheet(l, budget))
  return (p, N, maps, k, scuff) => {
    let depth = 0
    for (const draw of sheets) depth += draw(p, N, maps, k, scuff)
    return depth
  }
}
