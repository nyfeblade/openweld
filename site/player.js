import peaks from './peaks.json'

const $ = (selector) => document.querySelector(selector)
const score = $('#score')
const seek = $('#seek')
const wave = $('#wave')
const volume = $('#volume')
const run = $('#run')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const duration = Number(seek.max)
const ctx = wave.getContext('2d')
let waveform,
  level = 0
let draw,
  yaw = 0,
  pitch = 0,
  drag
let time = 0,
  last = 0,
  frame = 0,
  visible = false,
  loading = false
let playing = !reduced.matches,
  sound = false,
  suspended = false

// The waveform is measured from the exported mix. Only redraw the progress overlay while playing.
function resizeWave() {
  const w = wave.clientWidth,
    h = wave.clientHeight
  const ratio = Math.min(2, devicePixelRatio)
  wave.width = w * ratio
  wave.height = h * ratio
  waveform = new Path2D()
  const bars = Math.max(1, Math.floor(w / (w < 440 ? 3 : 4)))
  const step = wave.width / bars
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * peaks.length) / bars)
    const peak = Math.max(
      ...peaks.slice(from, Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / bars))),
    )
    const height = Math.min(wave.height * 0.89, Math.max(2 * ratio, (peak / 208) * wave.height))
    waveform.rect(i * step, (wave.height - height) / 2, Math.max(1, step * 0.48), height)
  }
  updateWave()
}
function updateWave() {
  const fraction = time / duration
  seek.value = time
  const label = '0:' + String(Math.floor(time)).padStart(2, '0')
  if ($('#position').textContent !== label) {
    $('#position').textContent = label
    seek.setAttribute('aria-valuetext', label + ' of 0:51')
  }
  if (!waveform) return
  ctx.clearRect(0, 0, wave.width, wave.height)
  ctx.fillStyle = '#525660'
  ctx.fill(waveform)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, fraction * wave.width, wave.height)
  ctx.clip()
  ctx.fillStyle = '#8cb6ff'
  ctx.fill(waveform)
  ctx.restore()
}
new ResizeObserver(resizeWave).observe(wave)
function paint() {
  const t = time / duration
  const energy = peaks[Math.min(peaks.length - 1, Math.floor(t * peaks.length))] / 255
  level += 0.2 * (energy - level)
  draw?.(t, yaw, pitch, reduced.matches ? 0 : level)
  updateWave()
}
function label(button, on, text) {
  button.setAttribute('aria-pressed', String(on))
  button.title = text
  button.setAttribute('aria-label', text)
}
function tick(now) {
  if (now - last >= 32) {
    if (sound && !score.paused) time = Math.min(duration, score.currentTime)
    else if (last) time = (time + (now - last) / 1000) % duration
    paint()
    last = now
  }
  frame = requestAnimationFrame(tick)
}
function sync() {
  const active = playing && !suspended && !document.hidden && visible
  cancelAnimationFrame(frame)
  last = 0
  if (!active || !sound) score.pause()
  else if (score.paused) {
    score.muted = false
    score.currentTime = time
    score.play().catch((error) => {
      if (error.name === 'AbortError') return
      sound = false
      sync()
      label(volume, false, 'Sound unavailable. Try again.')
    })
  }
  if (active) frame = requestAnimationFrame(tick)
  else paint()
  label(run, playing, playing ? 'Pause scene' : 'Play scene')
  label(volume, sound, sound ? 'Mute sound' : 'Enable sound')
}
seek.oninput = () => {
  time = Number(seek.value)
  if (sound) score.currentTime = time
  paint()
}
run.onclick = () => {
  playing = !playing
  sync()
}
volume.onclick = () => {
  sound = !sound
  if (sound) playing = true
  sync()
}
score.volume = 0.64
reduced.onchange = () => {
  playing = !reduced.matches
  sync()
}
document.addEventListener('visibilitychange', sync)
const dialog = $('dialog')
new MutationObserver(() => {
  suspended = dialog.open
  sync()
}).observe(dialog, { attributes: true, attributeFilter: ['open'] })
const canvas = $('#kinetic')
async function load() {
  if (loading) return
  loading = true
  function poster() {
    draw = null
    canvas.hidden = true
    $('.still-life').hidden = false
    $('.track-name span').textContent = 'Audio'
    $('.hint').hidden = true
  }
  try {
    if (!canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' }))
      return poster()
    const { composition } = await import('./kinetic.js')
    const scene = composition(canvas)
    canvas.hidden = false
    draw = scene.draw
    function resize() {
      const side = Math.min(1480, Math.round(canvas.clientWidth * 2))
      if (!side) return
      scene.size(side, side)
      paint()
    }
    resize()
    $('.still-life').hidden = true
    new ResizeObserver(resize).observe(canvas)
    canvas.addEventListener('webglcontextlost', poster)
  } catch {
    poster()
  }
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  if (visible) load()
  sync()
}).observe($('.instrument'))

function rotate(x, y) {
  yaw = x
  pitch = Math.max(-1.55, Math.min(y, 1.55))
  if (!playing) paint()
}
canvas.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, yaw, pitch }
}
canvas.onpointermove = (e) => {
  if (e.isPrimary && drag)
    rotate(drag.yaw + (e.clientX - drag.x) * 0.009, drag.pitch + (e.clientY - drag.y) * 0.009)
}
canvas.onlostpointercapture = () => {
  drag = null
}
canvas.ondblclick = () => rotate(0, 0)
canvas.onkeydown = (e) => {
  const step = {
    ArrowLeft: [-0.18, 0],
    ArrowRight: [0.18, 0],
    ArrowUp: [0, -0.18],
    ArrowDown: [0, 0.18],
    Home: [-yaw, -pitch],
  }[e.key]
  if (step) {
    e.preventDefault()
    rotate(yaw + step[0], pitch + step[1])
  }
}
