import {
  Undo2,
  Redo2,
  FolderOpen,
  Save,
  Download,
  SkipBack,
  Play,
  Repeat,
  StepBack,
  StepForward,
  Magnet,
  Dices,
  Clapperboard,
  AudioLines,
  ScanLine,
  Plus,
  Lock,
  Copy,
  Trash2,
  CircleQuestionMark,
  Pause,
  ChevronDown,
  X,
  Check,
  SlidersHorizontal,
  Waves,
  FileAudio,
  Layers,
  Package,
  Library,
  Music,
  Video,
  Hammer,
} from 'lucide'
import { layer, scene, scenes, types } from './scenes.js'
import { check, hits, end, session } from './engine.js'
import { foleyModels, modalModels } from '../foley.js'
import { compile, clamp, surfaces } from '../plan.js'
import { toPCM } from '../pcm.js'
const icons = {
  undo: Undo2,
  redo: Redo2,
  open: FolderOpen,
  save: Save,
  export: Download,
  start: SkipBack,
  play: Play,
  loop: Repeat,
  prev: StepBack,
  next: StepForward,
  snap: Magnet,
  vary: Dices,
  film: Clapperboard,
  audio: AudioLines,
  tap: ScanLine,
  add: Plus,
  lock: Lock,
  copy: Copy,
  delete: Trash2,
  help: CircleQuestionMark,
  pause: Pause,
  down: ChevronDown,
  close: X,
  check: Check,
  settings: SlidersHorizontal,
  wave: Waves,
  file: FileAudio,
  layers: Layers,
  package: Package,
  lib: Library,
  music: Music,
  video: Video,
  hammer: Hammer,
}
import { scan } from './motion.js'
import panel from './panel.html'
import style from './panel.css'

export function openFoleyLab(host) {
  if (host.initial) compile(session(host.initial))
  const overlay = document.createElement('dialog')
  overlay.id = 'owFoleyLab'
  overlay.setAttribute('aria-label', 'Foley Lab')
  overlay.style.cssText =
    'padding:0;margin:0;border:0;border-radius:0;width:100vw;max-width:none;height:100dvh;max-height:none;overflow:hidden;background:#101113'
  const shell = document.createElement('div')
  const root = shell.attachShadow({ mode: 'open' })
  root.innerHTML = '<style>' + style + '</style>' + panel
  overlay.append(shell)
  document.body.append(overlay)
  const events = new AbortController()
  let stopped = false,
    raf
  const $ = (id) => root.getElementById(id),
    all = (s) => Array.from(root.querySelectorAll(s))
  const icon = (k) =>
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
    icons[k]
      .map(
        ([tag, attrs]) =>
          '<' +
          tag +
          ' ' +
          Object.entries(attrs)
            .map(([key, value]) => key + '="' + value + '"')
            .join(' ') +
          '/>',
      )
      .join('') +
    '</svg>'
  const esc = (t) =>
    String(t)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const text = (id, t) => ($(id).textContent = t),
    html = (id, h) => ($(id).innerHTML = h),
    on = (id, fn) => ($(id).onclick = fn),
    pressed = (id, v) => $(id).setAttribute('aria-pressed', !!v)
  const pad = (n, k = 2) => String(n).padStart(k, '0'),
    stamp = (t) =>
      pad(Math.floor(t / 60)) +
      ':' +
      pad(Math.floor(t % 60)) +
      '.' +
      pad(Math.floor(t * 1000 + 0.0001) % 1000, 3)
  const colors = ['#ffb17e', '#8fcaff', '#bfabfb', '#78dfc2', '#fed07c', '#ef98ac', '#80cdda', '#c2d993']
  const tint = (i) => colors[i % colors.length],
    names = {
      ...types,
      ...Object.fromEntries(Object.entries(foleyModels).map(([k, v]) => [k, v.name])),
      sample: 'Recording',
    }
  const video = root.querySelector('video'),
    menu = $('menu')
  all('[data-icon]').forEach((b) => {
    b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon))
    if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', b.textContent.trim())
  })
  const workerURL = URL.createObjectURL(new Blob([__FOLEY_WORKER__], { type: 'text/javascript' }))
  const worker = new Worker(workerURL)
  URL.revokeObjectURL(workerURL)
  const pictureURL = host.picture
    ? URL.createObjectURL(
        new Blob([Uint8Array.from(atob(host.picture), (c) => c.charCodeAt(0))], { type: 'video/mp4' }),
      )
    : ''
  const projectFPS = Number.isInteger(host.fps) && host.fps >= 12 && host.fps <= 120 ? host.fps : 24
  let s = structuredClone(host.initial ?? { ...scene(), fps: projectFPS }),
    sel = Math.max(
      0,
      s.layers.findIndex((l) => l.lock),
    ),
    head = 0,
    loop = false,
    snap = false,
    playing = false,
    anchor = 0,
    buffer = null,
    ctx,
    node,
    seq = 0,
    timer,
    latest,
    rendered,
    queued = false,
    rendering = false,
    dirty = false,
    busy = false,
    importedURL = '',
    customOffset = 0
  const history = [],
    future = [],
    cur = () => s.layers[sel],
    ref = () => importedURL || pictureURL || host.movie,
    base = () => (importedURL ? customOffset : position())
  function status(msg, bad = false) {
    text('status', msg)
    $('indicator').style.background = bad ? '#fc9771' : '#80d6b4'
  }
  function badge() {
    pressed('loop', loop)
    pressed('snap', snap)
    pressed('lock', cur().lock)
    $('undo').disabled = !history.length
    $('redo').disabled = !future.length
    $('delete').disabled = s.layers.length === 1
    $('add').disabled = $('duplicate').disabled = s.layers.length >= 16
  }
  function remember() {
    history.push({ s: structuredClone(s), sel })
    if (history.length > 50) history.shift()
    future.length = 0
    dirty = true
    badge()
  }
  function restore(list, target) {
    if (!list.length) return
    pause()
    target.push({ s, sel })
    ;({ s, sel } = list.pop())
    dirty = true
    head = clamp(head, 0, s.seconds)
    show()
    queue(true)
  }
  function modal(title, content) {
    html(
      'inside',
      '<h2>' +
        esc(title) +
        '<button class="flat" id="close" aria-label="Close">' +
        icon('close') +
        '</button></h2>' +
        content,
    )
    on('close', () => menu.close())
    if (!menu.open) menu.showModal()
  }
  menu.onclick = (e) => {
    if (e.target === menu) menu.close()
  }
  function choices(title, items) {
    modal(
      title,
      items
        .map(
          ([ic, a, b]) =>
            '<button class="item">' +
            icon(ic) +
            '<span><b>' +
            esc(a) +
            '</b><small>' +
            esc(b) +
            '</small></span></button>',
        )
        .join(''),
    )
    all('#inside .item').forEach(
      (b, i) =>
        (b.onclick = () => {
          menu.close()
          items[i][3]()
        }),
    )
  }
  function changeScene(next) {
    check(next)
    compile(session(next))
    if (dirty && !confirm('Switch designs and discard unapplied changes?')) return
    pause()
    if (importedURL) URL.revokeObjectURL(importedURL)
    importedURL = ''
    customOffset = 0
    buffer = null
    rendered = null
    head = 0
    s = next
    sel = Math.max(
      0,
      s.layers.findIndex((l) => l.lock),
    )
    dirty = false
    history.length = future.length = 0
    $('trackzone').scrollTop = 0
    loadVideo()
    show()
    queue(true)
  }
  on('project', () =>
    choices(
      'Sound designs',
      scenes.map(([name, sub, id], i) => [
        id ? 'film' : 'wave',
        name,
        sub,
        () => changeScene({ ...scene(i), fps: projectFPS }),
      ]),
    ),
  )
  function position() {
    return Number($('offsetSec').value)
  }
  function projectFrame(time) {
    const canvas = $('picture')
    const source = host.draw(Math.min(host.seconds, position() + time))
    if (source) canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
    return canvas
  }
  function loadVideo() {
    if (ref()) {
      video.src = ref()
      video.load()
    } else {
      video.removeAttribute('src')
      video.load()
    }
    $('motion').disabled = !ref() && !host.draw
    $('picture').hidden = !!ref() || !host.draw
    video.hidden = !ref()
    $('scope').hidden = !!ref() || !!host.draw
    text(
      'tag',
      ref()
        ? importedURL
          ? 'Reference'
          : s.title + '  /  ' + stamp(s.offset)
        : host.draw
          ? 'OpenWeld · Scene'
          : 'Stereo field',
    )
    text('sync', ref() ? 'Muted' : host.draw ? 'Scene' : 'Scope')
  }
  video.onerror = () => {
    if (ref()) status('This browser cannot play the selected clip.', true)
  }
  video.onloadedmetadata = () => {
    if (ref()) video.currentTime = base() + head
  }
  const context = () => (ctx ??= new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }))
  function stopNode() {
    if (node) {
      node.onended = null
      node.stop()
      node.disconnect()
      node = null
    }
  }
  let fullMix = false,
    previewID = 0,
    preview = null
  function stereo(samples) {
    const out = new AudioBuffer({ length: samples.length / 2, numberOfChannels: 2, sampleRate: 48000 })
    for (let k = 0; k < 2; k++) {
      const channel = out.getChannelData(k)
      for (let j = 0; j < channel.length; j++) channel[j] = samples[j * 2 + k]
    }
    return out
  }
  // The host renders a temporary replacement through the project mixer. Never
  // sum the old and new prints, and never commit a preview to undo history.
  async function refreshPreview() {
    const id = ++previewID
    preview = null
    pressed('monitorMix', fullMix)
    if (!fullMix) {
      if (playing) start()
      if (rendered) status('Effects only')
      return
    }
    if (!rendered || queued || rendering) return
    status('Preparing full mix…')
    try {
      const samples = await host.preview(s, rendered.audio, position())
      if (id !== previewID || stopped) return
      preview = stereo(samples)
      if (playing) start()
      status('Full mix · Project mixer')
    } catch (e) {
      if (id !== previewID || stopped) return
      fullMix = false
      pressed('monitorMix', false)
      if (playing) start()
      fail(e)
    }
  }
  on('monitorMix', () => {
    fullMix = !fullMix
    refreshPreview()
  })
  function start() {
    if (!buffer) return
    stopNode()
    const c = context()
    if (head >= s.seconds - 0.001) head = 0
    node = c.createBufferSource()
    node.buffer = preview ?? buffer
    node.connect(c.destination)
    node.loop = loop
    node.onended = () => {
      if (playing) {
        head = 0
        pause()
        sync()
      }
    }
    anchor = c.currentTime - head
    node.start(0, head)
  }
  function play() {
    if (playing) return pause()
    if (!buffer || $('play').disabled) return
    context().resume()
    playing = true
    start()
    if (ref()) {
      video.currentTime = base() + head
      video.play().catch(() => {})
    }
    html('play', icon('pause'))
    $('play').setAttribute('aria-label', 'Pause')
  }
  function pause() {
    stopNode()
    playing = false
    video.pause()
    html('play', icon('play'))
    $('play').setAttribute('aria-label', 'Play')
  }
  function sync() {
    text('clock', stamp(head))
    text(
      'frame',
      'F ' + pad(Math.min(Math.round(s.seconds * s.fps) - 1, Math.floor(head * s.fps + 0.0001)), 3),
    )
    shell.style.setProperty('--playhead', (100 * head) / s.seconds + '%')
    if (!ref()) {
      if (host.draw) projectFrame(head)
      else scope()
      return
    }
    if (!playing || Math.abs(video.currentTime - (base() + head)) > 1.6 / s.fps) {
      if (video.readyState >= 1) video.currentTime = base() + Math.min(head, s.seconds - 1 / s.fps)
      if (playing && video.paused) video.play().catch(() => {})
    }
  }
  function seek(t) {
    head = clamp(t, 0, s.seconds)
    if (playing) start()
    sync()
  }
  function frameBy(d) {
    pause()
    seek(clamp(Math.round(head * s.fps) + d, 0, s.fps * s.seconds - 1) / s.fps)
  }
  function animate() {
    if (stopped) return
    if (playing) {
      head = Math.max(0, ctx.currentTime - anchor) % s.seconds
      sync()
    }
    raf = requestAnimationFrame(animate)
  }
  on('play', play)
  video.onclick = play
  on('restart', () => seek(0))
  on('loop', () => {
    loop = !loop
    if (node) node.loop = loop
    badge()
  })
  on('prev', () => frameBy(-1))
  on('next', () => frameBy(1))
  on('snap', () => {
    snap = !snap
    badge()
  })
  on('undo', () => restore(history, future))
  on('redo', () => restore(future, history))
  function take() {
    if (!s.layers.some((l) => !l.lock)) return fail('Unlock a layer to vary the take.')
    remember()
    s.seed = (s.seed + 1) >>> 0
    show()
    queue(true)
  }
  on('vary', take)
  function scrub(el) {
    const move = (e) => {
      const r = el.getBoundingClientRect()
      let t = ((e.clientX - r.left) * s.seconds) / r.width
      seek(snap ? Math.round(t * s.fps) / s.fps : t)
    }
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId)
      move(e)
    }
    el.onpointermove = (e) => {
      if (el.hasPointerCapture(e.pointerId)) move(e)
    }
  }
  scrub($('waveBox'))
  scrub($('ruler'))
  function queue(now = false) {
    previewID++
    preview = null
    latest = ++seq
    queued = true
    clearTimeout(timer)
    $('play').disabled = !buffer || !playing
    $('export').disabled = true
    $('applyCue').disabled = true
    status('Rendering…')
    if (now) dispatch()
    else timer = setTimeout(dispatch, 72)
  }
  function dispatch() {
    if (rendering || !queued) return
    rendering = true
    queued = false
    worker.postMessage({ seq: latest, s, task: 'render' })
  }
  function fail(e) {
    status(e.message ?? e, true)
  }
  worker.onerror = (e) => fail(e.message)
  worker.onmessage = ({ data: r }) => {
    if (r.task !== 'render') return receive(r)
    rendering = false
    if (r.seq !== latest) return dispatch()
    if (r.error) {
      rendered = null
      buffer = null
      pause()
      fail(r.error)
      return
    }
    rendered = r
    buffer = stereo(r.audio)
    if (fullMix) refreshPreview()
    if (playing) start()
    $('play').disabled = false
    $('export').disabled = busy
    $('applyCue').disabled = false
    text('peak', r.report.peakDB.toFixed(1) + ' dBFS')
    drawWaves()
    if (!ref() && !host.draw) scope()
    const warning = r.issues[0]
    if (warning || r.report.peakDB === -120) status(warning ?? 'Silent mix · Check mute and solo', !!warning)
    if (!fullMix && !warning && r.report.peakDB !== -120)
      status(
        'Ready   /   ' +
          s.layers.length +
          ' layers   ·   ' +
          s.layers.reduce((n, l) => n + l.count, 0) +
          ' events   ·   ' +
          r.report.frames.toLocaleString('en-US') +
          ' frames',
      )
  }
  function draw(canvas, wave, color) {
    const g = canvas.getContext('2d'),
      w = canvas.width,
      h = canvas.height
    g.clearRect(0, 0, w, h)
    g.fillStyle = '#ffffff15'
    g.fillRect(0, h / 2, w, 1)
    if (!wave) return
    const max = Math.max(0.04, ...wave)
    g.fillStyle = color
    for (let i = 0; i < w; i += 3) {
      let v = 0
      for (
        let j = Math.floor((i * wave.length) / w);
        j < Math.ceil(((i + 3) * wave.length) / w) && j < wave.length;
        j++
      )
        v = Math.max(v, wave[j])
      if (v < 0.00001) continue
      const a = Math.pow(v / max, 0.53) * h * 0.86
      g.fillRect(i, (h - a) * 0.5, 2.5, a)
    }
  }
  function drawWaves() {
    if (!rendered) return
    draw($('wave'), rendered.report.wave, '#bcc8d1')
    all('.rail canvas').forEach((c, i) =>
      draw(c, rendered.tracks.find((t) => t.id === s.layers[i].id)?.wave, tint(i)),
    )
  }
  function scope() {
    const c = $('scope'),
      g = c.getContext('2d'),
      a = rendered?.audio
    g.fillStyle = '#121517'
    g.fillRect(0, 0, 900, 480)
    g.lineWidth = 1.5
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = '#263235'
      g.beginPath()
      g.arc(450, 240, 42 * (i + 1), 0, 2 * Math.PI)
      g.stroke()
    }
    if (!a) return
    const step = playing ? 2 : Math.max(2, 2 * Math.floor(a.length / 10000)),
      i0 = playing ? Math.floor(head * 48000) * 2 : 0
    g.strokeStyle = '#88e6cb8c'
    g.beginPath()
    for (let k = i0; k < Math.min(i0 + step * 4500, a.length); k += step)
      g.lineTo(450 + 315 * (a[k] - a[k + 1]), 240 - 184 * (a[k] + a[k + 1]))
    g.stroke()
  }
  function show() {
    html('project', esc(s.title) + ' <span>/ &nbsp; ' + esc(s.description) + '</span>' + icon('down'))
    text('take', 'TAKE ' + pad(s.seed, 4))
    text('num', pad(s.layers.length))
    text('total', ' / ' + s.seconds.toFixed(2) + ' s')
    text('rate', s.fps + ' FPS   ·   ' + Math.round(s.fps * s.seconds) + ' FRAMES')
    html(
      'ruler',
      Array.from(
        { length: 10 },
        (_, i) =>
          '<span style="left:' +
          i * 10 +
          '%">' +
          (i % 2 ? '' : ((s.seconds * i) / 10).toFixed(1) + 's') +
          '</span>',
      ).join(''),
    )
    $('master').value = s.master
    fill($('master'))
    text('db', s.master + ' dB')
    lanes()
    inspect()
    sync()
  }
  function lanes() {
    const solo = s.layers.some((l) => l.solo)
    html(
      'rows',
      s.layers
        .map(
          (
            l,
            i,
          ) => `<div class="lane ${sel === i ? 'selected' : ''} ${l.mute || (solo && !l.solo) ? 'dim' : ''}" style="--color:${tint(i)}">
 <div class="track"><div><b>${esc(l.label)}</b><small>${esc(names[l.type])}${l.count > 1 ? ' ×' + l.count : ''}</small></div>
 ${l.lock ? icon('lock') : ''}
 <button class="laneBtn muted" aria-label="Mute ${esc(l.label)}" title="Mute" aria-pressed="${!!l.mute}">M</button><button class="laneBtn" aria-label="Solo ${esc(l.label)}" title="Solo" aria-pressed="${!!l.solo}">S</button></div>
 <div class="rail"><canvas width="1420" height="103"></canvas><div class="clip" title="Drag to move · ${esc(l.label)}"><div></div></div></div></div>`,
        )
        .join(''),
    )
    const rows = all('#rows .lane')
    rows.forEach((r, i) => {
      const l = s.layers[i],
        rail = r.querySelector('.rail'),
        clip = r.querySelector('.clip')
      function select() {
        sel = i
        rows.forEach((el, j) => el.classList.toggle('selected', i === j))
        inspect()
      }
      r.querySelector('.track').onclick = select
      r.querySelectorAll('button').forEach(
        (b, k) =>
          (b.onclick = (e) => {
            e.stopPropagation()
            const key = k ? 'solo' : 'mute'
            remember()
            l[key] = !l[key]
            if (l[key]) l[k ? 'mute' : 'solo'] = false
            lanes()
            queue(true)
          }),
      )
      rail.onpointerdown = (e) => {
        select()
        if (!clip.contains(e.target)) {
          seek(((e.clientX - rail.getBoundingClientRect().left) * s.seconds) / rail.clientWidth)
          return
        }
        const x = e.clientX,
          t = l.start,
          last = s.seconds - end(l) + t
        let changed = false
        clip.setPointerCapture(e.pointerId)
        clip.onpointermove = (ev) => {
          if (!clip.hasPointerCapture(ev.pointerId)) return
          if (!changed && Math.abs(ev.clientX - x) < 2) return
          if (!changed) {
            remember()
            changed = true
          }
          let time = t + ((ev.clientX - x) * s.seconds) / rail.clientWidth
          if (snap && !ev.altKey) time = Math.round(time * s.fps) / s.fps
          l.start = clamp(time, 0, Math.max(0, last))
          place(i)
          inspect()
          queue()
        }
        clip.onlostpointercapture = () => {
          clip.onpointermove = null
          if (changed) queue(true)
        }
      }
      place(i)
    })
    $('timeline').style.height = $('rows').offsetHeight + $('ruler').offsetHeight + 'px'
    drawWaves()
  }
  function place(i) {
    const l = s.layers[i],
      clip = all('.clip')[i]
    clip.style.left = (100 * l.start) / s.seconds + '%'
    clip.style.width = (100 * (end(l) - l.start)) / s.seconds + '%'
    clip.innerHTML = hits(l, s.seed)
      .map((h) => '<i style="left:' + (100 * (h.time - l.start)) / (end(l) - l.start) + '%"></i>')
      .join('')
  }
  function fill(el) {
    el.style.setProperty('--pct', (100 * (el.value - el.min)) / (el.max - el.min || 1) + '%')
  }
  function options(entries, value) {
    return entries
      .map(
        ([k, v]) =>
          '<option value="' + esc(k) + '" ' + (value === k ? 'selected' : '') + '>' + esc(v) + '</option>',
      )
      .join('')
  }
  function sources(l) {
    return (
      (l.type === 'sample' ? '<option value="sample" selected>Recording</option>' : '') +
      '<optgroup label="Designed sounds">' +
      options(Object.entries(types), l.type) +
      '</optgroup><optgroup label="Physical models">' +
      options(
        Object.entries(foleyModels).map(([k, v]) => [k, v.name]),
        l.type,
      ) +
      '</optgroup>'
    )
  }
  function inspect() {
    const l = cur(),
      phys = foleyModels[l.type],
      record = l.type === 'sample'
    badge()
    shell.style.setProperty('--tint', tint(sel))
    $('layername').value = l.label
    html('source', sources(l))
    const slider = (key, name, min, max, step, fallback = 0, unit = '', mul = 1) => {
      const v = l[key] ?? fallback
      return `<label class="input"><span>${name}</span><input type="range" data-key="${key}" data-unit="${unit}" data-mul="${mul}" min="${min}" max="${max}" value="${v}" step="${step}"><output></output></label>`
    }
    const choice = (key, label, arr, def) =>
      `<label class="input"><span>${label}</span><select data-key="${key}">${options(
        arr.map((v) => [v, v[0].toUpperCase() + v.slice(1)]),
        l[key] ?? def,
      )}</select></label>`
    const cap = (name) => '<div class="caption">' + name + '</div>'
    const timing =
      slider('start', 'Start', 0, s.seconds - 0.02, 0.001, 0, 'ms', 1000) +
      slider('duration', 'Length', 0.02, s.seconds, 0.001, 0, 'ms', 1000)
    html(
      'timing',
      cap('TIMING') +
        timing +
        (record
          ? slider('trim', 'Trim', 0, Math.max(0.001, l.rawLength - 0.02), 0.001, 0, 'ms', 1000)
          : slider('count', 'Events', 1, 32, 1) +
            slider('span', 'Spread', 0, s.seconds - 0.02, 0.001, 0, 'ms', 1000) +
            slider('curve', 'Spacing', -1, 1, 0.01)),
    )
    let tone = slider('pitch', 'Pitch', -24, 24, 0.1, 0, 'st')
    if (phys) {
      const modes = modalModels.includes(l.type)
      tone += modes
        ? l.modes
          ? '<div class="input">' + l.modes.length + ' learned resonances</div>'
          : choice('material', 'Material', surfaces.slice(1), phys.material ?? 'steel')
        : slider('density', 'Density', 0, 1, 0.01, 0.53)
      tone +=
        slider('sizeFactor', 'Scale', 0.2, 5, 0.05, 1, '×') +
        (modes
          ? slider('hardness', 'Hardness', 0, 1, 0.01, 0.7) + slider('loss', 'Damping', 0, 1, 0.01, 0.5)
          : slider('roughness', 'Roughness', 0, 1, 0.01, 0.65) + slider('jitter', 'Variation', 0, 1, 0.01))
    } else if (!record)
      tone +=
        slider('color', 'Filter', -24, 24, 0.5, 0, 'st') +
        slider('tail', 'Release', 0, 1, 0.01, 0, '%', 100) +
        slider('jitter', 'Variation', 0, 1, 0.01)
    if (record || phys)
      tone += choice('space', 'Room', ['dry', 'cabin', 'studio', 'hall', 'yard', 'hangar'], 'dry')
    html(
      'tone',
      cap(l.modes ? 'LEARNED MATERIAL' : phys ? 'PHYSICAL MODEL' : record ? 'RECORDING' : 'SYNTHESIS') + tone,
    )
    html(
      'mixer',
      cap('MIX & MOVEMENT') +
        slider('gain', 'Level', -48, 12, 0.5, 0, 'dB') +
        slider('pan', 'Pan', -1, 1, 0.01) +
        slider('sweep', 'Travel', -1, 1, 0.01) +
        slider('send', 'Reverb', 0, 1, 0.01, 0, '%', 100) +
        (phys || record ? slider('distance', 'Distance', 0, 20, 0.1, 0, 'm') : ''),
    )
    for (const el of all('[data-key]')) {
      const key = el.dataset.key
      if (el.tagName === 'SELECT') {
        el.onchange = () => {
          remember()
          l[key] = el.value
          queue(true)
        }
        continue
      }
      const report = () => {
        fill(el)
        el.nextElementSibling.textContent =
          Number((el.value * el.dataset.mul).toFixed(el.dataset.mul === '1' ? 2 : 0)) + ' ' + el.dataset.unit
      }
      report()
      let changed = false
      const readout = el.nextElementSibling
      readout.title = 'Click to type a value'
      readout.onclick = (e) => {
        e.preventDefault()
        if (el.disabled) return
        const box = document.createElement('input')
        box.type = 'number'
        box.className = 'numeric'
        box.step = 'any'
        box.value = Number((+el.value * el.dataset.mul).toFixed(3))
        box.setAttribute('aria-label', key)
        readout.hidden = true
        readout.after(box)
        box.focus()
        box.select()
        let cancel = false
        box.onkeydown = (ev) => {
          if (ev.key === 'Escape') {
            cancel = true
            box.blur()
          }
          if (ev.key === 'Enter') {
            ev.preventDefault()
            box.blur()
          }
        }
        box.onblur = () => {
          readout.hidden = false
          box.remove()
          if (cancel || box.value === '' || !el.isConnected) return
          const v = +box.value / el.dataset.mul
          if (v === +el.value) return
          el.value = v
          el.oninput()
          el.onchange()
        }
      }
      if ((key === 'span' || key === 'curve') && l.count === 1) el.disabled = true
      el.oninput = () => {
        if (!changed) {
          remember()
          changed = true
        }
        if (key === 'count' || key === 'curve') delete l.map
        l[key] = +el.value
        if (key === 'count' && l.count > 1 && !l.span)
          l.span = Math.min(0.4, Math.max(0, s.seconds - l.start - l.duration))
        if (key === 'start' && snap) l.start = Math.round(l.start * s.fps) / s.fps
        if (key === 'duration' && record) l.duration = Math.min(l.duration, l.rawLength - (l.trim ?? 0))
        if (key === 'trim') l.duration = Math.min(l.duration, l.rawLength - l.trim)
        l.start = clamp(l.start, 0, s.seconds - 0.02)
        if (key === 'start')
          l.start = clamp(l.start, 0, Math.max(0, s.seconds - l.duration - (l.count > 1 ? l.span : 0)))
        l.duration = Math.max(0.02, Math.min(l.duration, s.seconds - l.start))
        if (l.count > 1) l.span = clamp(l.span, 0, Math.max(0, s.seconds - l.start - l.duration))
        el.value = l[key]
        report()
        place(sel)
        env()
        queue()
      }
      el.onchange = () => {
        changed = false
        lanes()
        if (['count', 'span', 'duration', 'start', 'trim'].includes(key)) inspect()
      }
    }
    env()
  }
  function env() {
    const l = cur(),
      c = $('envelope'),
      g = c.getContext('2d'),
      color = tint(sel),
      w = c.width,
      h = c.height
    text('begin', l.start.toFixed(3) + ' s')
    text('end', end(l).toFixed(3) + ' s')
    g.clearRect(0, 0, w, h)
    g.strokeStyle = '#26292c'
    g.lineWidth = 2
    g.beginPath()
    for (let i = 0; i <= 8; i++) {
      g.moveTo((i * w) / 8, 0)
      g.lineTo((i * w) / 8, h)
    }
    for (let i = 0; i <= 4; i++) {
      g.moveTo(0, (i * h) / 4)
      g.lineTo(w, (i * h) / 4)
    }
    g.stroke()
    const pts = l.env.map((v, i) => [12 + (i * (w - 24)) / 8, h - 12 - v * (h - 24)])
    g.beginPath()
    pts.forEach((p) => g.lineTo(...p))
    g.lineWidth = 4
    g.strokeStyle = color
    g.stroke()
    const grad = g.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, color + '48')
    grad.addColorStop(1, color + '06')
    g.lineTo(w - 12, h)
    g.lineTo(12, h)
    g.fillStyle = grad
    g.fill()
    g.fillStyle = color
    for (const p of pts) {
      g.beginPath()
      g.arc(...p, 7, 0, Math.PI * 2)
      g.fill()
    }
  }
  const canvas = $('envelope')
  function paint(e) {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    const r = canvas.getBoundingClientRect(),
      i = Math.round(clamp((e.clientX - r.left) / r.width) * 8)
    cur().env[i] = clamp(1 - (((e.clientY - r.top) / r.height) * 226 - 12) / 202)
    env()
    queue()
  }
  canvas.onpointerdown = (e) => {
    remember()
    canvas.setPointerCapture(e.pointerId)
    paint(e)
  }
  canvas.onpointermove = paint
  on('flat', () => {
    remember()
    cur().env.fill(1)
    env()
    queue(true)
  })
  $('master').onpointerdown = remember
  $('master').onkeydown = (e) => {
    if (e.key.startsWith('Arrow')) remember()
  }
  $('master').oninput = (e) => {
    s.master = +e.target.value
    fill(e.target)
    text('db', s.master + ' dB')
    queue()
  }
  $('layername').onchange = (e) => {
    remember()
    cur().label = e.target.value.trim() || 'Layer'
    lanes()
    inspect()
  }
  $('source').onchange = (e) => {
    const l = cur(),
      type = e.target.value
    remember()
    if (!modalModels.includes(type)) delete l.modes
    if (type !== 'sample') {
      delete l.pcm
      delete l.pcmRight
      delete l.trim
      delete l.rawLength
    }
    if (names[l.type] === l.label) l.label = names[type]
    l.type = type
    show()
    queue(true)
  }
  function append(l) {
    if (s.layers.length >= 16) return fail('Use up to 16 layers per shot.')
    remember()
    do {
      l.id = 'layer' + ++s.serial
    } while (s.layers.some((x) => x.id === l.id))
    sel = s.layers.length
    s.layers.push(l)
    show()
    $('trackzone').scrollTop = $('trackzone').scrollHeight
    queue(true)
  }
  on('add', () => {
    append(layer('Metal detent', 'click', Math.min(head, s.seconds - 0.2), 0.2, -6))
    $('source').focus()
  })
  on('duplicate', () => {
    const l = structuredClone(cur())
    l.label += ' copy'
    l.solo = false
    append(l)
  })
  on('delete', () => {
    if (s.layers.length <= 1) return
    remember()
    s.layers.splice(sel, 1)
    sel = Math.min(sel, s.layers.length - 1)
    show()
    queue(true)
  })
  on('lock', () => {
    remember()
    cur().lock = !cur().lock
    if (cur().lock) cur().fixedSeed = s.seed
    lanes()
    badge()
    queue(true)
  })

  function choose(accept, fn) {
    const f = $('file')
    f.value = ''
    f.accept = accept
    f.onchange = async () => {
      const file = f.files[0]
      if (!file) return
      try {
        pause()
        await fn(file)
      } catch (e) {
        fail(e)
      }
    }
    f.click()
  }
  on('film', () =>
    choose('video/*', async (f) => {
      const url = URL.createObjectURL(f),
        v = document.createElement('video')
      v.muted = true
      await new Promise((resolve, reject) => {
        v.onloadedmetadata = resolve
        v.onerror = () => {
          URL.revokeObjectURL(url)
          reject(new Error('Use an MP4 or another playable video.'))
        }
        v.src = url
      })
      if (v.duration < 2) {
        URL.revokeObjectURL(url)
        throw Error('Choose a clip at least two seconds long.')
      }
      modal(
        'Spot to picture',
        '<p>' +
          esc(f.name) +
          ' · ' +
          v.duration.toFixed(2) +
          ' seconds. Audio stays muted. Reattach local footage when reopening this project.</p><label>Start in film (seconds)<input id="offset" type="number" min="0" step="0.001" value="' +
          (s.film ? 0 : Math.max(0, Math.min(s.offset || 0, v.duration - s.seconds))) +
          '"></label><label>Shot length (2–30 seconds)<input id="length" type="number" min="2" max="30" step=".001" value="' +
          Math.min(v.duration, s.seconds) +
          '"></label><label>Frame rate<input id="fps" type="number" min="12" max="120" value="' +
          s.fps +
          '"></label><p id="hint"></p><button id="attach" class="accent">Use clip</button>',
      )
      menu.addEventListener(
        'close',
        () => {
          if (importedURL !== url) URL.revokeObjectURL(url)
        },
        { once: true },
      )
      on('attach', () => {
        const t = +$('offset').value,
          d = +$('length').value,
          fps = +$('fps').value
        if (
          !Number.isInteger(fps) ||
          fps < 12 ||
          fps > 120 ||
          t < 0 ||
          d < 2 ||
          d > 30 ||
          d + t > v.duration + 0.001 ||
          s.layers.some((l) => end(l) > d + 0.00001)
        )
          return text('hint', 'Check shot bounds and make sure all layers fit inside the clip.')
        if (importedURL) URL.revokeObjectURL(importedURL)
        importedURL = url
        customOffset = t
        history.length = future.length = 0
        dirty = true
        s.film = ''
        s.seconds = d
        s.offset = t
        s.fps = fps
        s.frame = 0
        head = 0
        menu.close()
        loadVideo()
        show()
        queue(true)
      })
    }),
  )
  let learned = '',
    pending = false
  function audioFile(analyze) {
    choose('audio/*', async (f) => {
      if (f.size > 48 * 1024 ** 2) throw Error('Please choose a short recording under 48 MB.')
      const data = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await f.arrayBuffer())
      const left = data.getChannelData(0).subarray(0, 48000 * 12),
        right = data.numberOfChannels > 1 ? data.getChannelData(1).subarray(0, left.length) : null
      if (data.duration < 0.021) throw Error('Use an audio file longer than 20 ms.')
      const label = f.name.replace(/\.[^.]+$/, '').slice(0, 32)
      if (analyze) {
        learned = label
        const x = left.slice(0, 3 * 48000)
        if (right) for (let i = 0; i < x.length; i++) x[i] = (x[i] + right[i]) / 2
        status('Analyzing resonances…')
        worker.postMessage({ task: 'modes', recording: x }, [x.buffer])
      } else {
        const start = clamp(head, 0, s.seconds - 0.025),
          rawLength = left.length / 48000
        append(
          layer(label, 'sample', start, Math.min(s.seconds - start, rawLength), -5, {
            pcm: toPCM(left),
            pcmRight: right ? toPCM(right) : undefined,
            rawLength,
            trim: 0,
            jitter: 0,
          }),
        )
      }
    })
  }
  on('record', () => audioFile(false))
  on('tap', () => {
    modal(
      'Learn a material',
      '<p>Choose an isolated tap on glass, metal, wood or another object. Leave the ringing tail intact. The first three seconds are analyzed locally.</p><p>The new layer stores the resonant frequencies, decay times and relative levels. Change the physical model to drop, roll or scrape the same material.</p><button class="accent" id="analyze">Choose recording</button>',
    )
    on('analyze', () => {
      menu.close()
      audioFile(true)
    })
  })
  function download(data, name, type = 'application/octet-stream') {
    const a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([data], { type }))
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  function filename() {
    return s.title.replace(/[^a-z0-9 _-]/gi, '').trim() + ' - ' + s.seed
  }
  on('save', () => {
    modal(
      'Save project',
      '<label>Project name <input id="name" maxlength="40" value="' +
        esc(s.title) +
        '"></label><p>Stores your layers, material profiles and imported audio. External video stays on your computer.</p><button id="savefile" class="accent">Save .foley.json</button>',
    )
    on('savefile', () => {
      s.title = $('name').value.trim() || s.title
      menu.close()
      download(JSON.stringify(s), filename() + '.foley.json', 'application/json')
      dirty = false
      show()
    })
  })
  on('open', () =>
    choose('.json', async (f) => {
      if (f.size > 36000000) throw Error('Choose a Foley Lab project under 36 MB.')
      changeScene(JSON.parse(await f.text()))
    }),
  )
  function receive(r) {
    if (r.task === 'modes') {
      if (r.error) return fail(r.error)
      append(
        layer(
          learned,
          'strike',
          Math.min(head, s.seconds - 0.6),
          Math.min(1.5, Math.max(0.6, s.seconds - head)),
          -5,
          { modes: r.modes, material: 'steel' },
        ),
      )
      return
    }
    busy = false
    $('export').disabled = rendering || queued
    $('applyCue').disabled = rendering || queued
    if (r.error) return fail(r.error)
    const ext = { session: '.openweld.json', pack: ' - Stems.zip', bank: ' - Takes.zip', wav: '.wav' }[r.task]
    download(
      r.file,
      pending + ext,
      r.task === 'wav' ? 'audio/wav' : r.task === 'session' ? 'application/json' : 'application/zip',
    )
    status('Export ready   /   ' + pending + ext)
  }
  function send(task) {
    if (busy) return
    pending = filename()
    busy = true
    $('export').disabled = true
    $('applyCue').disabled = true
    worker.postMessage({ task, s })
    status('Preparing ' + pending + '…')
  }
  on('export', () =>
    choices('Export', [
      ['wave', 'Stereo mix', '24-bit PCM WAV  ·  48 kHz', () => send('wav')],
      ['audio', 'OpenWeld session', 'Open all layers in OpenWeld Sound', () => send('session')],
      [
        'layers',
        'Mix and stems',
        'WAV files, OpenWeld session, library and editable project',
        () => send('pack'),
      ],

      ['vary', 'Five takes', 'Five seeded variations with their sessions and projects', () => send('bank')],
    ]),
  )
  on('help', () =>
    modal(
      'Foley Lab',
      '<p>Full mix previews through the Sound mixer. Timing changes length and frame rate. Click the project name to try eight designs. Press Space to play, ← or → to step by frame, and L to loop. Click the ruler to seek. Drag a layer to move it. Hold Alt to bypass Snap.</p><p>Click a layer to edit its source. Click a slider value for numeric entry. Set Events above one and use Spread and Spacing to control how tightly impacts bunch together. Draw its volume with the pointer. Travel sweeps across the stereo field.</p><p>M mutes a layer. S solos it. Lock take keeps the same variation while New take changes unlocked layers. Undo with ⌘ Z. Save to keep an editable .foley.json file.</p><p>Learn material extracts resonances from a recorded tap. Imported samples and video stay local. The editor exports audio and sound sessions only. Reattach your own video when reopening a project.</p><p>Apply adds the effect to Sound at the chosen start. Its design stays with the cue. Reopen it in Foley Lab to change individual layers.</p>',
    ),
  )
  root.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (
      menu.open ||
      (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && e.target.type !== 'range')
    )
      return
    if (e.metaKey || e.ctrlKey) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        $(e.shiftKey ? 'redo' : 'undo').click()
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        $('save').click()
      }
      return
    }
    if (e.key === ' ') {
      e.preventDefault()
      if (!$('play').disabled) play()
    }
    if (e.target.type === 'range') return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      frameBy(e.key === 'ArrowRight' ? 1 : -1)
    }
    if (e.key.toLowerCase() === 'l') $('loop').click()
  })
  window.addEventListener(
    'resize',
    () => {
      $('timeline').style.height = $('rows').offsetHeight + $('ruler').offsetHeight + 'px'
    },
    { signal: events.signal },
  )

  on('motion', () => {
    if (ref() ? video.readyState < 2 : !host.draw) return fail('Load a video to map motion.')
    pause()
    const original = head,
      l = cur(),
      controller = new AbortController()
    modal(
      'Follow motion',
      '<p>Draw a box over the movement to follow. The analysis discounts motion outside the box and skips large scene changes.</p><canvas style="cursor:crosshair;touch-action:none" id="region" width="832" height="468"></canvas><p id="analysis">Select a region, then scan the shot.</p><canvas id="energy" width="832" height="110" hidden></canvas><div style="display:flex;gap:10px;margin-top:10px"><button id="scan" class="accent">Scan shot</button><button id="apply" disabled>Shape layer</button><button id="contacts" disabled>Add impacts</button></div>',
    )
    menu.addEventListener(
      'close',
      () => {
        controller.abort()
        if (ref()) video.currentTime = base() + original
        else projectFrame(original)
      },
      { once: true },
    )
    const c = $('region'),
      g = c.getContext('2d')
    let box = [0.25, 0.17, 0.75, 0.85],
      point,
      result
    const coord = (e) => {
      const r = c.getBoundingClientRect()
      return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]
    }
    function drawBox() {
      g.drawImage(ref() ? video : $('picture'), 0, 0, 832, 468)
      g.beginPath()
      g.rect(0, 0, 832, 468)
      g.rect(box[0] * 832, box[1] * 468, (box[2] - box[0]) * 832, (box[3] - box[1]) * 468)
      g.fillStyle = '#0009'
      g.fill('evenodd')
      g.strokeStyle = '#ff9154'
      g.lineWidth = 3
      g.stroke()
    }
    drawBox()
    c.onpointerdown = (e) => {
      if ($('scan').disabled) return
      c.setPointerCapture(e.pointerId)
      point = coord(e)
      $('apply').disabled = $('contacts').disabled = true
      $('energy').hidden = true
    }
    c.onpointermove = (e) => {
      if (!c.hasPointerCapture(e.pointerId)) return
      const [x, y] = coord(e)
      box = [Math.min(x, point[0]), Math.min(y, point[1]), Math.max(x, point[0]), Math.max(y, point[1])]
      drawBox()
    }
    on('scan', async () => {
      if (box[2] - box[0] < 0.024 || box[3] - box[1] < 0.04)
        return text('analysis', 'Select a slightly larger area.')
      try {
        $('apply').disabled = $('contacts').disabled = $('scan').disabled = true
        result = await scan(
          ref() ? video : projectFrame,
          ref() ? base() : 0,
          s,
          box,
          (i, n) => text('analysis', 'Scanning frame ' + i + ' of ' + n),
          controller.signal,
        )
        if (controller.signal.aborted) return
        text(
          'analysis',
          result.times.length +
            ' motion peaks. Shape the volume of ' +
            l.label +
            ' or add a new layer of impacts at the peaks.',
        )
        $('energy').hidden = false
        draw($('energy'), result.energy, '#ff935f')
        $('apply').disabled = false
        $('contacts').disabled = s.layers.length >= 16 || !result.times.length
      } catch (e) {
        if (!controller.signal.aborted) text('analysis', e.message)
      } finally {
        if (!controller.signal.aborted) {
          $('scan').disabled = false
          if (ref()) video.currentTime = base() + original
          else projectFrame(original)
        }
      }
    })
    on('apply', () => {
      remember()
      l.env = l.env.map((_, i) => {
        const k = Math.min(7.99999, (8 * (l.start + ((end(l) - l.start) * i) / 8)) / s.seconds),
          a = Math.floor(k)
        return result.env[a] + (result.env[a + 1] - result.env[a]) * (k - a)
      })
      menu.close()
      env()
      queue(true)
    })
    on('contacts', () => {
      const list = result.times.map(({ u, v }) => ({
        t: Math.min(s.seconds - 0.021, Math.round(u * s.seconds * s.fps) / s.fps),
        v,
      }))
      const t = list[0].t,
        last = list.at(-1).t,
        span = last - t
      const map = list.map((a) => [span ? (a.t - t) / span : 0, a.v])
      menu.close()
      append(
        layer('Motion peaks', 'click', t, Math.min(0.126, s.seconds - last), -5, {
          map,
          count: list.length,
          span,
          lock: true,
        }),
      )
    })
  })

  function close(discard = true) {
    if (stopped) return
    if (discard && dirty && !confirm('Discard unapplied Foley Lab changes?')) return
    stopped = true
    if (menu.open) menu.close()
    pause()
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    worker.terminate()
    ctx?.close()
    if (importedURL) URL.revokeObjectURL(importedURL)
    if (pictureURL) URL.revokeObjectURL(pictureURL)
    events.abort()
    overlay.close()
    overlay.remove()
    host.done()
  }
  $('offsetSec').max = host.seconds
  $('offsetSec').value = host.time
  $('offsetSec').onchange = () => {
    dirty = true
    sync()
    if (fullMix) refreshPreview()
  }
  on('lengthEdit', () => {
    pause()
    modal(
      'Effect timing',
      '<label>Length in seconds<input type="number" id="seconds" min="2" max="30" step=".001" value="' +
        s.seconds +
        '"></label>' +
        '<label>Frames per second<input type="number" min="12" max="120" id="shotFPS" value="' +
        s.fps +
        '"></label>' +
        '<p id="timingError">Changing length leaves layer times in place.</p><button class="accent" id="timingOK">Set timing</button>',
    )
    on('timingOK', () => {
      const d = +$('seconds').value,
        fps = +$('shotFPS').value
      const max = Math.min(30, host.seconds - position(), ref() ? video.duration - base() : Infinity)
      if (
        !Number.isInteger(fps) ||
        fps < 12 ||
        fps > 120 ||
        d < 2 ||
        d > max + 0.00001 ||
        s.layers.some((l) => end(l) > d + 0.00001)
      )
        return text(
          'timingError',
          'Use 12–120 fps and 2–30 seconds. Fit all layers inside the available shot.',
        )
      remember()
      s.seconds = d
      s.fps = fps
      s.frame = Math.min(s.frame, Math.floor(d * fps) - 1)
      head = Math.min(head, d - 1 / fps)
      menu.close()
      show()
      queue(true)
    })
  })
  $('applyCue').textContent = host.initial ? 'Update cue' : 'Add to Sound'
  on('applyCue', () => {
    try {
      if (!rendered || queued || rendering || busy) return
      if (!$('offsetSec').value) throw Error('Enter a start time.')
      host.apply(s, rendered.audio, position())
      close(false)
    } catch (e) {
      fail(e)
    }
  })
  on('return', () => close())
  overlay.oncancel = (e) => {
    e.preventDefault()
    if (!menu.open) close()
  }
  overlay.showModal()
  loadVideo()
  show()
  queue(true)
  animate()
  return () => close(false)
}
