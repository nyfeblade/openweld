// Sample a region on the reference timeline. Remove shared exposure changes
// and discount whole-frame motion so camera cuts do not fire a contact.
const clamp = (x) => Math.min(1, Math.max(0, x))
export function analyze(frames, rect, width, height) {
  const motion = [0]
  const [x0, y0, x1, y1] = rect
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i]
    let inside = 0,
      outside = 0,
      ni = 0,
      no = 0,
      flash = 0
    for (let j = 0; j < a.length; j++) flash += b[j] - a[j]
    flash /= a.length
    let big = 0
    for (let k = 0; k < a.length; k++) {
      const x = k % width,
        y = Math.floor(k / width),
        v = Math.abs(b[k] - a[k] - flash)
      const energy = Math.min(95, Math.max(0, v - 2.5))
      if (v > 34) big++
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        inside += energy
        ni++
      } else {
        outside += energy
        no++
      }
    }
    const local = inside / Math.max(1, ni),
      field = outside / Math.max(1, no)
    motion.push(big / a.length > 0.42 ? 0 : Math.max(0, local - 0.65 * field))
  }
  const top = Math.max(...motion)
  if (top < 0.08) throw Error('Very little motion detected. Try a smaller region around a moving edge.')
  const energy = motion.map(
    (a, k) => (a * 0.56 + (motion[k - 1] ?? 0) * 0.22 + (motion[k + 1] ?? 0) * 0.22) / top,
  )
  const max = Math.max(...energy)
  const peaks = []
  for (let i = 1; i < energy.length; i++) {
    const y = energy[i]
    if (y > max * 0.21 && y >= energy[i - 1] && y > (energy[i + 1] ?? 0)) peaks.push({ i, y })
  }
  const strong = []
  for (const p of peaks.sort((a, b) => b.y - a.y)) {
    if (strong.every((q) => Math.abs(q.i - p.i) > 2)) strong.push(p)
    if (strong.length === 16) break
  }
  const times = strong
    .sort((a, b) => a.i - b.i)
    .map((p) => ({ u: p.i / frames.length, v: Math.sqrt(p.y / max) }))
  const envelope = Array.from({ length: 9 }, (_, i) => {
    let acc = 0,
      n = 0
    for (let j = 0; j < energy.length; j++) {
      const w = clamp(1 - Math.abs(i - (j * 8) / (energy.length - 1)))
      acc += energy[j] * w
      n += w
    }
    return acc / Math.max(0.0001, n)
  })
  const peak = Math.max(...envelope)
  return {
    env: envelope.map((v) => 0.055 + 0.945 * clamp(v / peak) ** 0.68),
    energy: energy.map((v) => v / max),
    times,
  }
}
export async function scan(v, offset, s, rect, notify, signal) {
  const c = document.createElement('canvas'),
    w = (c.width = 128),
    h = (c.height = 72)
  const g = c.getContext('2d', { willReadFrequently: true }),
    frames = []
  const num = Math.round(s.seconds * s.fps)
  const n = Math.min(360, num)
  for (let i = 0; i < n; i++) {
    if (signal.aborted) throw Error('Canceled')
    const t = offset + Math.floor((i * num) / n) / s.fps + 0.003
    if (typeof v === 'function') {
      g.drawImage(v(t), 0, 0, w, h)
      if (i % 3 === 0) await new Promise((resolve) => requestAnimationFrame(resolve))
    } else {
      await new Promise((resolve, reject) => {
        const fail = () => {
          clear()
          reject(Error('Could not read the reference video.'))
        }
        const ok = () => {
          clear()
          resolve()
        }
        const clear = () => {
          clearTimeout(timer)
          v.onseeked = v.onerror = null
          signal.removeEventListener('abort', fail)
        }
        const timer = setTimeout(fail, 4000)
        signal.addEventListener('abort', fail, { once: true })
        v.onseeked = ok
        v.onerror = fail
        v.currentTime = t
      })
      g.drawImage(v, 0, 0, w, h)
    }
    const rgba = g.getImageData(0, 0, w, h).data,
      luma = new Uint8Array(w * h)
    for (let j = 0; j < luma.length; j++)
      luma[j] = (rgba[j * 4] * 54 + rgba[j * 4 + 1] * 183 + rgba[j * 4 + 2] * 19) >> 8
    frames.push(luma)
    if (i % 4 === 0) notify(i + 1, n)
  }
  return analyze(
    frames,
    rect.map((p, j) => Math.round(p * (j % 2 ? h : w))),
    w,
    h,
  )
}
