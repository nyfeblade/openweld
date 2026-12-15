// The field is painted once per size change, never in the robot's render loop.
export function field(canvas, cover = false) {
  const { width: w, height: h } = canvas.getBoundingClientRect()
  const scale = Math.min(2, devicePixelRatio * 1.35)
  canvas.width = Math.ceil(w * scale)
  canvas.height = Math.ceil(h * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  let s = 555
  const random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
  const slim = w <= 740 || cover
  if (cover) {
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#08092d')
    bg.addColorStop(0.55, '#232374')
    bg.addColorStop(1, '#080417')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)
  }
  const fade = (x) => (slim ? 1 : Math.min(1, Math.max(0, (x - 0.29) * 3.5)) ** 1.8)
  const wave = (x, y) => {
    const a = (slim ? x * 0.64 + 0.39 : x) - 0.72
    return (
      h *
      (0.54 -
        0.68 * a +
        0.116 * Math.sin(16.4 * a + 1.75 + 1.43 * y) +
        0.074 * Math.cos(23 * a + 1.41 - y * 1.37) +
        y * (0.042 + 0.067 * Math.sin(13.5 * a + 0.2)) +
        0.032 * Math.sin(7.8 * a + 1.9 - y * 0.27))
    )
  }
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < (cover ? 3500 : 1550); i++) {
    const x = random(),
      y = random()
    const d = random() ** 4,
      r = 0.18 + d * 0.88
    const near = 0.13 + 0.79 * Math.exp(-(((wave(x, 0) - y * h) / (0.28 * h)) ** 2))
    ctx.fillStyle = `rgba(${90 + 95 * d},167,255,${(slim ? 0.8 : 0.9) * fade(x) * near * (0.1 + d * 0.85)})`
    ctx.beginPath()
    ctx.arc(x * w, y * h, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const shades = ['#3255ff', '#367bff', '#317dff', '#7eafff', '#394bff']
  const trails = cover ? 140 : 90
  const grad = ctx.createLinearGradient(0, 0, w, 0)
  for (const [x, opacity] of [
    [0, 0.36],
    [0.21, 0.36],
    [0.48, 0.4],
    [0.58, 0.87],
    [0.75, 0.56],
    [0.9, 0.85],
    [1, 0.99],
  ]) {
    const rgb = cover && x > 0.6 ? '170,104,255' : '37,95,255'
    grad.addColorStop(x, `rgba(${rgb},${fade(x) * opacity})`)
  }
  for (let i = 0; i < trails; i++) {
    const y = (i / (trails - 1)) * 2 - 1
    const hot = Math.exp(-((y * 3) ** 2))
    ctx.beginPath()
    for (let x = 0; x <= w + 3; x += 3) ctx.lineTo(x, wave(x / w, y))
    ctx.strokeStyle = grad
    ctx.globalAlpha = 0.2 + 0.22 * hot + (i % 7 === 0 ? 0.3 : 0)
    ctx.lineWidth = 0.52 + 0.28 * hot
    ctx.stroke()
    ctx.globalAlpha = 1
    for (let n = 0; n < w * 0.091; n++) {
      const x = random()
      if (!fade(x)) continue
      const a = random() ** 4
      ctx.globalAlpha = fade(x) * (0.05 + a * 0.55)
      ctx.fillStyle = shades[Math.floor(random() * 5)]
      ctx.beginPath()
      ctx.arc(x * w, wave(x, y) + (random() - 0.5) * random() ** 4 * h * 0.36, 0.1 + a * 0.91, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  if (!cover) {
    ctx.globalAlpha = 0.5
    ctx.strokeStyle = '#7695ca'
    ctx.lineWidth = 1
    const anchors = slim
      ? [
          [0.14, 0.22],
          [0.92, 0.66],
          [0.17, 0.71],
        ]
      : [
          [0.52, 0.22],
          [0.47, 0.78],
          [0.923, 0.68],
          [0.852, 0.11],
          [0.62, 0.57],
        ]
    for (let [x, y] of anchors) {
      ctx.beginPath()
      ctx.moveTo(w * x - 4, h * y)
      ctx.lineTo(w * x + 4, h * y)
      ctx.moveTo(w * x, h * y - 4)
      ctx.lineTo(w * x, h * y + 4)
      ctx.stroke()
    }
  }
}
