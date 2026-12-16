import songs from './music.json'

const $ = (selector) => document.querySelector(selector)
const score = $('#score')
const seek = $('#seek')
const wave = $('#wave')
const volume = $('#volume')
const run = $('#run')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let duration, peaks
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
  const label = clock(time)
  if ($('#position').textContent !== label) $('#position').textContent = label
  seek.setAttribute('aria-valuetext', label + ' of ' + $('#duration').textContent)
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
  draw?.(reduced.matches ? 0 : (time / 51) % 1, yaw, pitch, reduced.matches ? 0 : level)
  updateWave()
}
function label(button, on, text) {
  button.setAttribute('aria-pressed', String(on))
  button.title = text
  button.setAttribute('aria-label', text)
}
const rows = [...document.querySelectorAll('.playlist a')]
const save = $('#save-track')
const dialog = $('dialog')
let current = 0
function clock(value) {
  const seconds = Math.floor(value)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
function select(i) {
  score.pause()
  current = (i + songs.length) % songs.length
  const song = songs[current]
  time = 0
  duration = song.seconds
  seek.max = duration
  peaks = song.peaks
  $('#duration').textContent = clock(Math.round(duration))
  $('.track-name strong').textContent = song.title
  $('.track-name span').textContent = song.detail
  score.src = rows[current].href
  save.href = rows[current].href
  save.title = 'Download ' + song.title
  save.setAttribute('aria-label', save.title)
  level = 0
  resizeWave()
  sync()
}
function failed() {
  $('.track-name span').textContent = 'Unable to play. Try again.'
  sync()
}
function play() {
  if (dialog.open) return
  $('.track-name span').textContent = songs[current].detail
  if (score.error) score.load()
  score.play().catch((error) => {
    if (error.name !== 'AbortError') failed()
  })
}
function toggle() {
  if (score.paused) play()
  else score.pause()
}
function step(delta) {
  select(current + delta)
  play()
}
rows.forEach((row, i) => {
  row.onclick = (e) => {
    if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (i === current) toggle()
    else {
      select(i)
      play()
    }
  }
})
$('#previous-track').onclick = () => step(-1)
$('#next-track').onclick = () => step(1)
run.onclick = toggle
volume.onclick = () => {
  score.muted = !score.muted
  label(volume, !score.muted, score.muted ? 'Unmute' : 'Mute')
}
score.volume = 0.8
score.onended = () => {
  if (current + 1 < songs.length) step(1)
  else select(0)
}
score.onerror = failed
score.onplay = score.onpause = sync
seek.oninput = () => {
  time = Number(seek.value)
  score.currentTime = time
  paint()
}
function tick(now) {
  if (now - last >= (reduced.matches ? 150 : 32)) {
    last = now
    time = Math.min(duration, score.currentTime)
    paint()
  }
  frame = requestAnimationFrame(tick)
}
function sync() {
  const playing = !score.paused
  cancelAnimationFrame(frame)
  label(run, playing, (playing ? 'Pause ' : 'Play ') + songs[current].title)
  rows.forEach((row, i) => {
    const active = current === i
    row.setAttribute('aria-current', String(active))
    row.classList.toggle('playing', active && playing)
    row.setAttribute('aria-label', (active && playing ? 'Pause ' : 'Play ') + songs[i].title)
  })
  time = Math.min(duration, score.currentTime)
  paint()
  if (visible && playing && !document.hidden) frame = requestAnimationFrame(tick)
}
select(0)
reduced.onchange = sync
document.addEventListener('visibilitychange', sync)
new MutationObserver(() => {
  if (dialog.open) score.pause()
}).observe(dialog, { attributes: true, attributeFilter: ['open'] })

const canvas = $('#kinetic')
async function load() {
  if (loading) return
  loading = true
  function poster() {
    draw = null
    canvas.hidden = true
    $('.still-life').hidden = false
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
  if (score.paused || reduced.matches) paint()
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
