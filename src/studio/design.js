import { clamp, assert, round } from './plan.js'
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
function shape(a) {
  const z = a.size ?? 48
  switch (a.kind) {
    case 'title':
      return { text: a.text, font: 'Georgia', weight: 400 }
    case 'label':
      return { text: a.text, font: 'Arial', weight: 600 }
    case 'ring':
      return { d: 'M 0 -50 A 50 50 0 1 1 0 50 A 50 50 0 1 1 0 -50 Z', stroke: 3 }
    case 'rule':
      return { d: 'M-50 0 H50', stroke: 2 }
    case 'panel':
      return {
        d: 'M-122 -47 H122 Q136 -47 136 -33 V33 Q136 47 122 47 H-122 Q-136 47 -136 33 V-33 Q-136 -47 -122 -47Z',
      }
    case 'diamond':
      return { d: 'M0 -50 L43 0 L0 50 L-43 0 Z M0 -30 L-26 0 L0 30 L26 0 Z' }
    case 'play':
      return { d: 'M-32 -46 L45 0 L-32 46Z' }
    case 'check':
      return { d: 'M-43 1 L-10 31 L46 -32', stroke: 9 }
    case 'wave':
      return {
        d: [16, 37, 22, 49, 32, 19, 39, 25, 9]
          .map((v, i) => 'M' + (i * 12 - 48) + ' ' + -v + ' v' + v * 2)
          .join(' '),
        stroke: 5,
      }
  }
}
function objects(plan, seconds) {
  return plan.graphics
    .filter((a) => !a.mute && seconds >= a.time && seconds < a.time + a.duration)
    .map((a) => {
      const k = (seconds - a.time) / a.duration,
        t = a.static ? 1 : clamp(Math.min(k, 1 - k) * 8)
      return {
        s: shape(a),
        color: a.color ?? '#fff4e0',
        alpha: round(t * t * (3 - 2 * t) * (a.opacity ?? 1)),
        x: round(1920 * (a.x ?? 0.5)),
        y: round(1080 * (a.y ?? 0.5) + 16 * (1 - t)),
        size: a.size ?? 48,
      }
    })
}
export function drawGraphics(ctx, plan, seconds) {
  for (const { s, color, alpha, x, y, size } of objects(plan, seconds)) {
    ctx.save()
    ctx.translate(x, y)
    ctx.globalAlpha *= alpha
    ctx.fillStyle = ctx.strokeStyle = color
    if (s.text != null) {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = s.weight + ' ' + size + 'px ' + s.font
      ctx.fillText(s.text, 0, 0)
    } else {
      ctx.scale(size / 100, size / 100)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const path = new Path2D(s.d)
      if (s.stroke) {
        ctx.lineWidth = s.stroke
        ctx.stroke(path)
      } else ctx.fill(path)
    }
    ctx.restore()
  }
}
export function vectorFrame(plan, seconds) {
  const time = seconds ?? (plan.graphics[0]?.time ?? 0) + (plan.graphics[0]?.duration ?? 0) * 0.5
  assert(Number.isFinite(time), 'Set a time in seconds')
  const elements = objects(plan, time).map(({ s, color, alpha, x, y, size }) => {
    const tr = 'opacity="' + alpha + '" transform="translate(' + x + ' ' + y + ')"'
    const c = xml(color)
    return s.text != null
      ? '<text ' +
          tr +
          ' text-anchor="middle" dominant-baseline="central" font-family="' +
          s.font +
          '" font-size="' +
          size +
          '" font-weight="' +
          s.weight +
          '" fill="' +
          c +
          '">' +
          xml(s.text) +
          '</text>'
      : '<g ' +
          tr +
          '><path transform="scale(' +
          size / 100 +
          ')" d="' +
          s.d +
          '" ' +
          (s.stroke
            ? 'stroke="' +
              c +
              '" stroke-width="' +
              s.stroke +
              '" fill="none" stroke-linejoin="round" stroke-linecap="round"'
            : 'fill="' + c + '"') +
          '/></g>'
  })
  assert(elements.length, 'Choose a frame with a visible graphic')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">' +
    elements.join('') +
    '</svg>'
  )
}
