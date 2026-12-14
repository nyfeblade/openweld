import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'
import { smooth } from './assembly.js'
let fonts
export async function titleFonts() {
  if (!fonts)
    fonts = (async () => {
      const face = new FontFace('Film', 'url(' + inter + ')', { weight: '100 900' })
      await face.load()
      document.fonts.add(face)
    })()
  return fonts
}
const gold = '#edc88e',
  paper = '#fff6e5',
  mist = '#cfdbda'
const fade = (f, a, b) => smooth((f - a) / (b - a))
const d = (i) => String(i).padStart(2, '0')
export function titles(g, { title, parts, points, slots, shot, index, u, p, t, mode, watch }) {
  const type = (text, x, y, size, opt = {}) => {
    g.font = opt.serif
      ? 'normal ' + size + 'px "Baskerville",Georgia,serif'
      : (opt.weight || 460) + ' ' + size + 'px Film, Arial, sans-serif'
    g.fillStyle = opt.color || paper
    g.textAlign = opt.align || 'left'
    g.letterSpacing = (opt.track || 0) + 'px'
    g.fillText(text, x, y, opt.width || 1800)
    g.letterSpacing = '0px'
  }
  function rule(x, y, X, Y, a = 0.65, c = gold, w = 1.7) {
    g.save()
    g.globalAlpha *= a
    g.strokeStyle = c
    g.lineWidth = w
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(X, Y)
    g.stroke()
    g.restore()
  }
  function dot({ x, y }, r) {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = gold
    g.fill()
    g.beginPath()
    g.arc(x, y, r * 2.35, 0, Math.PI * 2)
    g.strokeStyle = '#f7d9a2b0'
    g.lineWidth = 1.4
    g.stroke()
  }
  function wrapped(text, x, y, width) {
    const lines = []
    g.font = '375 37px Film, Arial, sans-serif'
    let line = ''
    for (const w of text.trim().split(/\s+/)) {
      if (line && g.measureText(line + ' ' + w).width > width) {
        lines.push(line)
        line = w
      } else line = line ? line + ' ' + w : w
    }
    lines.push(line)
    lines.slice(0, 5).forEach((s, i) => type(s, x, y + i * 51, 37, { weight: 375, color: mist, width }))
  }
  g.save()
  if (shot === 'intro' || shot === 'outro') {
    const f = fade(u, 0.015, 0.35)
    g.globalAlpha = f * (shot === 'intro' ? fade(u, 1, 0.86) : 1)
    const x = 157
    g.translate(0, (1 - f) * 21)
    type('VOIDWELD', x + 5, 435, 26, { track: 9, weight: 635, color: gold })
    type(title, x, 585, 135, { serif: true, width: 876, track: -3.2 })
    if (shot === 'intro') {
      rule(x + 5, 667, x + 82, 667)
      type(watch ? 'Anatomy of an automatic watch' : 'Inside the assembly', x + 111, 679, 36, {
        color: mist,
        weight: 365,
      })
    } else rule(x + 5, 669, x + 5 + 245 * fade(u, 0.08, 0.58), 669)
  } else if (shot === 'part') {
    const part = parts[index],
      alpha = fade(u, 0, 0.144) * fade(u, 1, 0.91),
      x = 1028
    g.globalAlpha = alpha
    g.translate((1 - alpha) * 15, 0)
    const n = parts.length
    type(d(index + 1) + '   /   ' + d(n), x + 4, 373, 26, { color: gold, track: 3, weight: 545 })
    rule(x + 180, 363, x + 645, 363, 0.26)
    rule(x + 180, 363, x + 180 + (465 * (index + fade(u, 0, 0.97))) / n, 363, 1, gold, 3)
    type(part.label, x, 533, 112, { serif: true, width: 775, track: -1.8 })
    if (part.caption) wrapped(part.caption, x + 5, 632, 706)
  } else if (shot === 'assembly' && (mode === 'explainer' || mode === 'assembly') && p > 0.27 && p < 0.745) {
    const n = parts.length
    const sorted = points.map((p, i) => ({ ...p, i })).sort((a, b) => a.x - b.x)
    if (n <= 8) {
      sorted.forEach((pt, i) => {
        const a = fade(p, 0.277 + i * 0.004, 0.314 + i * 0.004) * fade(p, 0.714, 0.665)
        if (a < 0.003) return
        const slot = slots.get(pt.i),
          top = slot?.top ?? i % 2 === 1
        const x = slot?.x ?? Math.min(1718, Math.max(202, pt.x)),
          y = slot ? (top ? 110 : 987) : top ? 148 : 932
        const by = top ? y + 38 : y - 66
        g.save()
        g.globalAlpha = a
        g.shadowColor = '#02100f'
        g.shadowBlur = 9
        const part = parts[pt.i]
        rule(pt.x, pt.y, pt.x + (x - pt.x) * a, pt.y + (by - pt.y) * a, 0.89, gold, 1.7)
        dot(pt, 6)
        type(part.label, x, y, 37, { weight: 480, width: 380, align: 'center' })
        g.restore()
      })
    } else {
      type(n + ' PARTS', 89, 99, 25, { color: gold, track: 5, weight: 600 })
    }
  }
  g.restore()
}
