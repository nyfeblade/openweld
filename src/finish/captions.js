const ms = (t) => Math.round(1000 * t)
const two = (x) => String(x).padStart(2, '0')
export function timecode(t, vtt = false) {
  const n = ms(t)
  return (
    two(Math.floor(n / 3600000)) +
    ':' +
    two(Math.floor(n / 60000) % 60) +
    ':' +
    two(Math.floor(n / 1000) % 60) +
    (vtt ? '.' : ',') +
    String(n % 1000).padStart(3, '0')
  )
}
function seconds(raw) {
  const m = /^(?:(\d+):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(raw)
  if (!m) throw Error('Invalid caption time ' + raw)
  return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000
}
export function parseCaptions(source) {
  if (Array.isArray(source)) return normalize(source)
  if (typeof source !== 'string' || source.length > 2e6) throw Error('Provide timed cues, SRT or WebVTT text')
  const text = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  if (!text) return []
  const groups = text.split(/\n[ \t]*\n+/)
  const cues = []
  for (const group of groups) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(group)) continue
    const lines = group.trim().split('\n')
    if (!lines[0].includes('-->')) lines.shift()
    const m = /^(\S+)\s*-->\s*(\S+)/.exec(lines.shift()?.trim() || '')
    if (!m) throw Error('Check caption timing near ' + group.slice(0, 65))
    cues.push({
      start: seconds(m[1]),
      end: seconds(m[2]),
      text: lines
        .join('\n')
        .replace(/<\/?(?:b|i|u|c|v|lang|ruby|rt)(?:[.\s][^>]*)?>/gi, '')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&'),
    })
  }
  return normalize(cues)
}
function normalize(rows) {
  if (rows.length > 5000) throw Error('Use up to 5000 captions')
  return rows
    .map((c, i) => {
      if (
        !Number.isFinite(c?.start) ||
        !Number.isFinite(c.end) ||
        c.start < 0 ||
        ms(c.end) <= ms(c.start) ||
        c.end > 86400 ||
        typeof c.text !== 'string' ||
        !c.text.trim() ||
        c.text.length > 1500 ||
        c.text.includes('\0')
      )
        throw Error('Check start, end and text of caption ' + (i + 1))
      return {
        start: ms(c.start) / 1000,
        end: ms(c.end) / 1000,
        text: c.text
          .trim()
          .replace(/\r\n?/g, '\n')
          .replace(/\n[ \t]*\n+/g, '\n'),
      }
    })
    .sort((a, b) => a.start - b.start)
}
export function captionFile(cues, format = 'srt') {
  const vtt = format === 'vtt'
  return (
    (vtt ? 'WEBVTT\n\n' : '') +
    normalize(cues)
      .map(
        ({ start, end, text }, i) =>
          (vtt ? '' : i + 1 + '\n') +
          timecode(start, vtt) +
          ' --> ' +
          timecode(end, vtt) +
          '\n' +
          text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
          '\n',
      )
      .join('\n')
  )
}
// Clip local captions to both the source trim and the midpoint of a dissolve.
// Adjacent cues share the same rounded boundary. Overlaps become stacked text.
export function assembleCaptions(global, reels, seconds) {
  const events = new Map()
  const add = (t, action, c) => {
    const k = ms(t)
    if (!events.has(k)) events.set(k, [])
    events.get(k).push([action, c])
  }
  function collect(cues, offset, lo, hi) {
    for (const c of cues) {
      const start = Math.max(c.start + offset, lo),
        end = Math.min(c.end + offset, hi)
      if (ms(end) <= ms(start)) continue
      add(start, true, c)
      add(end, false, c)
    }
  }
  collect(parseCaptions(global ?? []), 0, 0, seconds)
  reels.forEach((r, i) =>
    collect(r.cues, r.start - r.in, r.start + r.dissolve / 2, r.end - (reels[i + 1]?.dissolve ?? 0) / 2),
  )
  const active = new Set(),
    out = []
  let prev = 0
  for (const t of [...events.keys()].sort((a, b) => a - b)) {
    if (active.size > 0) {
      if (active.size > 8) throw Error('More than eight simultaneous captions at ' + timecode(prev / 1000))
      const text = [...new Set([...active].map((c) => c.text))].join('\n')
      if (text.length > 1500) throw Error('Shorten captions at ' + timecode(prev / 1000))
      out.push({ start: prev / 1000, end: t / 1000, text })
    }
    for (const [enter, c] of events.get(t)) enter ? active.add(c) : active.delete(c)
    prev = t
  }
  return normalize(out)
}
export function cueAt(cues, t) {
  let lo = 0,
    hi = cues.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (cues[m].start <= t) lo = m + 1
    else hi = m
  }
  const c = cues[lo - 1]
  return c && t < c.end ? c : null
}

export function burn(ctx, caption) {
  if (!caption) return
  const { width: w, height: h } = ctx.canvas
  ctx.save()
  ctx.font = '600 ' + Math.round(h * 0.046) + 'px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const rows = []
  for (const piece of caption.text.split('\n')) {
    let line = ''
    for (const word of piece.split(/\s+/)) {
      const next = line ? line + ' ' + word : word
      if (line && ctx.measureText(next).width > w * 0.82) {
        rows.push(line)
        line = word
      } else line = next
    }
    rows.push(line)
  }
  const step = Math.min(h * 0.062, (h * 0.84) / rows.length)
  for (const [i, line] of rows.entries()) {
    const y = h * 0.905 - (rows.length - 1 - i) * step
    const span = Math.min(w * 0.86, ctx.measureText(line).width + w * 0.022)
    ctx.fillStyle = 'rgba(0,0,0,.78)'
    ctx.fillRect((w - span) / 2, y - step / 2, span, step)
    ctx.fillStyle = '#fff'
    ctx.fillText(line, w / 2, y, w * 0.84)
  }
  ctx.restore()
}
