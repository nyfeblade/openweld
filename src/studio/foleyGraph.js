// A local preview while dragging. Commit once on pointer-up so undo and
// the offline renderer see one coherent edit, even across large motions.
export function mountGraph(canvas, values, commit) {
  const path = canvas.dataset.foley === 'path'
  let data = structuredClone(values)
  if (!path && data.length === 1) data = Array(5).fill(data[0])
  const g = canvas.getContext('2d')
  const W = canvas.width,
    H = canvas.height,
    margin = 18
  const width = W - 2 * margin,
    height = H - 2 * margin
  const scale = path
    ? Math.max(2, ...data.map(([x, y, z]) => Math.max(Math.abs(x), (Math.abs(z) * width) / height))) * 1.15
    : 1
  const scaleZ = (scale * height) / width
  const point = (v, i) =>
    path
      ? [W / 2 + (width * 0.5 * v[0]) / scale, H / 2 + (height * 0.5 * v[2]) / scaleZ]
      : [margin + (width * i) / (data.length - 1), margin + height * (1 - v)]
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
  function dot(x, y, r, fill) {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
  }
  let picked = -1
  function draw() {
    g.fillStyle = '#101722'
    g.fillRect(0, 0, W, H)
    g.beginPath()
    for (let i = 0; i <= 8; i++) {
      g.moveTo(margin + (i * width) / 8, margin)
      g.lineTo(margin + (i * width) / 8, H - margin)
    }
    for (let i = 0; i <= 4; i++) {
      g.moveTo(margin, margin + (i * height) / 4)
      g.lineTo(W - margin, margin + (i * height) / 4)
    }
    g.strokeStyle = '#273342'
    g.lineWidth = 1.6
    g.stroke()
    if (path) {
      dot(W / 2, H / 2, 13, '#e0ecff39')
      dot(W / 2, H / 2, 6, '#e0ecff')
    }
    g.beginPath()
    data.forEach((v, i) => g.lineTo(...point(v, i)))
    g.strokeStyle = '#67d5c9'
    g.lineWidth = 3
    g.stroke()
    if (!path) {
      g.lineTo(W - margin, H - margin)
      g.lineTo(margin, H - margin)
      g.closePath()
      g.fillStyle = '#3caaa52b'
      g.fill()
    }
    data.forEach((v, i) =>
      dot(...point(v, i), picked === i ? 11 : 7, picked === i ? '#fff' : i === 0 ? '#b8d1ff' : '#67d5c9'),
    )
  }
  draw()
  function position(e) {
    const rect = canvas.getBoundingClientRect()
    return [((e.clientX - rect.left) * W) / rect.width, ((e.clientY - rect.top) * H) / rect.height]
  }
  const round = (n) => Math.round(n * 100) / 100
  function move(e) {
    if (picked < 0) return
    const [x, y] = position(e)
    if (path) {
      data[picked][0] = round(clamp(((x - W / 2) * 2 * scale) / width, -400, 400))
      data[picked][2] = round(clamp(((y - H / 2) * 2 * scaleZ) / height, -400, 400))
    } else {
      picked = clamp(Math.round(((x - margin) * (data.length - 1)) / width), 0, data.length - 1)
      data[picked] = round(clamp(1 - (y - margin) / height, 0, 1))
    }
    draw()
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    const [x, y] = position(e)
    let distance = Infinity
    data.forEach((v, i) => {
      const [a, b] = point(v, i)
      const d = (x - a) ** 2 + (y - b) ** 2
      if (d < distance) {
        distance = d
        picked = i
      }
    })
    canvas.setPointerCapture(e.pointerId)
    move(e)
  }
  canvas.onpointermove = move
  canvas.onpointerup = (e) => {
    if (picked < 0) return
    move(e)
    picked = -1
    commit(data)
  }
  canvas.onlostpointercapture = () => {
    if (picked < 0) return
    picked = -1
    data = structuredClone(values)
    if (!path && data.length === 1) data = Array(5).fill(data[0])
    draw()
  }
}
