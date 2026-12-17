const one = (s) => document.querySelector(s),
  v = one('video'),
  run = one('#run'),
  scrub = one('#scrub'),
  screenBtn = one('#screen'),
  hint = one('#hint')
const ctx = new AudioContext()
let nodes = [],
  anchor,
  solo = -1,
  loaded = false,
  wait = false
const time = (t) => '00:' + String(Math.floor(t)).padStart(2, '0')
const channels = [
  'Keys & type bars',
  'Paper & carriage',
  'Margin bell',
  'Internal mechanism',
  'Rain & thunder',
].map((title, i) => {
  const o = document.createElement('div')
  o.className = 'channel'
  o.innerHTML = `<div class="row"><button class=toggle aria-pressed=true>${title}</button><button class=solo aria-label="Solo ${title}" aria-pressed=false>Solo</button></div><canvas width=640 height=65></canvas>`
  one('#mixer').append(o)
  const toggle = o.querySelector('.toggle'),
    single = o.querySelector('.solo'),
    gain = ctx.createGain()
  gain.connect(ctx.destination)
  const ch = { gain, o, toggle, single, enabled: true, canvas: o.querySelector('canvas') }
  toggle.onclick = () => {
    if (solo !== -1) {
      channels.forEach((c, i) => (c.enabled = i === solo))
      solo = -1
    }
    ch.enabled = !ch.enabled
    update()
  }
  single.onclick = () => {
    solo = solo === i ? -1 : i
    update()
  }
  return ch
})
one('#reset').onclick = () => {
  solo = -1
  channels.forEach((c) => (c.enabled = true))
  update()
}
function update() {
  channels.forEach((c, i) => {
    let live = solo === -1 ? c.enabled : solo === i
    c.o.classList.toggle('off', !live)
    c.toggle.setAttribute('aria-pressed', live)
    c.single.setAttribute('aria-pressed', solo === i)
    c.gain.gain.setTargetAtTime(live ? 1 : 0, ctx.currentTime, 0.009)
  })
}
function stop() {
  for (let n of nodes) n.stop()
  nodes = []
}
function sync() {
  stop()
  if (!loaded || wait || v.paused || v.seeking || v.ended || v.currentTime >= 24) return
  anchor = ctx.currentTime - v.currentTime
  nodes = channels.map((c) => {
    const n = ctx.createBufferSource()
    n.buffer = c.buf
    n.connect(c.gain)
    n.start(ctx.currentTime, v.currentTime)
    return n
  })
}
v.onwaiting = () => {
  wait = true
  stop()
}
v.onplaying = () => {
  wait = false
  sync()
}
v.onpause = v.onseeking = stop
v.onseeked = () => {
  wait = false
  sync()
}
async function play(at) {
  ctx.resume().catch(fallback)
  if (at !== undefined) v.currentTime = at
  try {
    await v.play()
  } catch (err) {
    if (err.name !== 'AbortError') fallback()
  }
}
function change() {
  if (v.paused) play()
  else v.pause()
}
run.onclick = screenBtn.onclick = change
one('#full').onclick = () => {
  let m = one('.movie')
  if (document.fullscreenElement) document.exitFullscreen()
  else if (m.requestFullscreen) m.requestFullscreen().catch(() => {})
  else v.webkitEnterFullscreen?.()
}
document.onkeydown = (e) => {
  if (e.code === 'Space' && !e.repeat && !e.target.matches('input,button')) {
    e.preventDefault()
    change()
  }
}
scrub.oninput = () => (v.currentTime = Number(scrub.value))
const chapters = [
  [0, 'Load'],
  [2.91, 'Type'],
  [7.99, 'Bell'],
  [10.01, 'Return'],
  [15.98, 'Full stop'],
  [20.37, 'Rain'],
].map(([t, title]) => {
  const b = document.createElement('button')
  b.innerHTML = `<time>${time(t + 0.12)}</time>${title}`
  b.onclick = () => play(t)
  one('#cues').append(b)
  return { t, b }
})
function draw() {
  if (!loaded) return
  cancelAnimationFrame(frame)
  let t = v.currentTime
  if (nodes.length && Math.abs(ctx.currentTime - anchor - t) > 0.077) sync()
  if (!run.children.length || screenBtn.classList.contains('running') === v.paused) {
    screenBtn.classList.toggle('running', !v.paused)
    run.setAttribute('aria-label', v.paused ? 'Play' : 'Pause')
    run.innerHTML =
      '<svg viewBox="0 0 24 24" height="19" width="19" fill="currentColor"><path d="' +
      (v.paused ? 'M5 2 22 12 5 22Z' : 'M4 2H10V22H4ZM14 2H20V22H14Z') +
      '"/></svg>'
  }
  scrub.value = t
  scrub.style.setProperty('--t', (100 * t) / 24 + '%')
  one('#current').textContent = time(t)
  for (let i = 0; i < chapters.length; i++)
    chapters[i].b.classList.toggle('active', t >= chapters[i].t && t < (chapters[i + 1]?.t ?? 25))
  for (let c of channels) {
    if (!c.bars) continue
    let x = c.canvas.getContext('2d')
    x.clearRect(0, 0, 640, 65)
    for (let j = 0; j < 160; j++) {
      x.fillStyle = (j * 24) / 160 < t ? '#ebc288' : '#888a82'
      let h = c.bars[j]
      x.fillRect(j * 4, 32 - h, 2, h * 2 + 1)
    }
    x.fillStyle = '#faf3e8'
    x.fillRect((t / 24) * 638, 1, 2, 63)
  }
  if (!v.paused && !v.ended) frame = requestAnimationFrame(draw)
}

// The MP4 has the complete mix. Keep its native controls until all five
// lossless stems are decoded, including when a visitor starts playback early.
let frame
function fallback() {
  loaded = false
  stop()
  document.body.classList.remove('ready')
  v.muted = false
  v.controls = true
  hint.textContent = 'Playing the original mix. Reload to try the interactive sound controls again.'
}
function activate() {
  v.controls = false
  v.muted = true
  loaded = true
  document.body.classList.add('ready')
  hint.textContent =
    'Click a layer to mute it. Solo isolates one group. Use the time marks to replay a detail.'
  update()
  draw()
}
for (const event of ['play', 'pause', 'seeked', 'ended']) v.addEventListener(event, draw)
window.addEventListener('pagehide', () => {
  v.pause()
  stop()
})
Promise.all(
  channels.map(async (c, i) => {
    const response = await fetch('../media/carbon/' + i + '.flac')
    if (!response.ok) throw Error('Missing sound group')
    const buf = await ctx.decodeAudioData(await response.arrayBuffer())
    if (buf.numberOfChannels !== 2 || Math.abs(buf.duration - 24) > 0.01) throw Error('Invalid sound group')
    const l = buf.getChannelData(0),
      r = buf.getChannelData(1),
      bars = []
    for (let j = 0; j < 160; j++) {
      let p = 0
      for (let k = Math.floor((j * buf.length) / 160); k < Math.floor(((j + 1) * buf.length) / 160); k++)
        p = Math.max(p, Math.abs(l[k]), Math.abs(r[k]))
      bars.push(0.65 + 29 * Math.pow(p, 0.36))
    }
    Object.assign(c, { buf, bars })
  }),
)
  .then(() => {
    if (v.paused) activate()
    else {
      hint.textContent = 'Sound groups ready. Pause the film to switch to the interactive mix.'
      v.addEventListener('pause', activate, { once: true })
    }
  })
  .catch(fallback)
