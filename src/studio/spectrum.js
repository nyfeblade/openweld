// Read the final float mix so seeking, pausing and non-realtime export
// have exactly the same analysis. Hann window, stereo power, log bands.
const n = 4096,
  tau = 2 * Math.PI
const table = (f) => Float64Array.from({ length: n }, (_, i) => f((tau * i) / n))
const cos = table(Math.cos),
  sin = table(Math.sin),
  win = table((t) => 0.5 - 0.5 * Math.cos(t))
const order = Uint16Array.from({ length: n }, (_, i) => {
  let k = 0
  for (let b = 1; b < n; b *= 2) {
    k = k * 2 + (i & 1)
    i >>= 1
  }
  return k
})
export function spectrum() {
  const re = new Float64Array(n),
    im = re.slice(),
    power = re.slice()
  return (data, first) => {
    power.fill(0)
    for (let c = 0; c < 2; c++) {
      im.fill(0)
      for (let i = 0; i < n; i++) re[order[i]] = (data[(first + i) * 2 + c] || 0) * win[i]
      for (let size = 2; size <= n; size *= 2) {
        for (let i = 0; i < n; i += size)
          for (let j = 0; j < size / 2; j++) {
            const a = i + j,
              b = a + size / 2,
              p = (j * n) / size
            const x = re[b] * cos[p] + im[b] * sin[p]
            const y = im[b] * cos[p] - re[b] * sin[p]
            re[b] = re[a] - x
            im[b] = im[a] - y
            re[a] += x
            im[a] += y
          }
      }
      for (let i = 0; i < n / 2; i++) power[i] += ((re[i] ** 2 + im[i] ** 2) * 8) / n ** 2
    }
    return power
  }
}
export function analyzer() {
  const bins = spectrum()
  return (g, data, first, rate, bpm, sec) => {
    const power = bins(data, first)
    const x = (f) => 48 + (868 * Math.log10(f / 20)) / 3
    g.font = '17px Mono'
    g.fillStyle = '#b1bfda'
    g.fillText('MASTER    /    SPECTRUM', 42, 40)
    const beat = Math.floor((sec * bpm) / 60)
    g.fillText('BAR ' + String(1 + (beat >> 2)).padStart(2, '0') + '    /    ' + ((beat % 4) + 1), 706, 40)
    for (const hz of [30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 16000]) {
      g.fillStyle = '#263342'
      g.fillRect(x(hz), 74, 1, 226)
      g.fillStyle = '#95a8c3'
      g.fillText(hz >= 1000 ? hz / 1000 + 'k' : hz, x(hz) - 12, 329)
    }
    for (let db = 0; db >= -72; db -= 18) {
      g.fillStyle = '#243043'
      g.fillRect(48, 74 - db * 3.14, 868, 1)
      g.fillStyle = '#8095ad'
      g.fillText(db, 10, 80 - db * 3.14)
    }
    const fill = g.createLinearGradient(0, 74, 0, 300)
    fill.addColorStop(0, '#f4cd88')
    fill.addColorStop(0.24, '#68e8d0')
    fill.addColorStop(1, '#416eaf')
    g.fillStyle = fill
    for (let i = 0; i < 96; i++) {
      const f = 20 * 10 ** ((3 * i) / 96),
        end = 20 * 10 ** ((3 * (i + 1)) / 96)
      const a = Math.round((n * f) / rate),
        b = Math.max(a + 1, Math.round((n * end) / rate))
      let peak = 1e-8
      for (let j = a; j < b; j++) peak = Math.max(power[j], peak)
      const height = Math.max(1, Math.min(226, (72 + 10 * Math.log10(peak)) * 3.14))
      g.fillRect(x(f), 300 - height, 7, height)
    }
  }
}
