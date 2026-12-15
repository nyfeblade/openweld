import { cue, melodic, round, clamp } from './plan.js'
import { single, phrase } from './phrase.js'
import { renderTrack, rate } from './synth.js'

const label = (k) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][k % 12] + (Math.floor(k / 12) - 1)
const row = 16
export function notePanel({
  button,
  track,
  edit,
  project,
  esc,
  index,
  setIndex,
  options,
  context,
  idFor,
  paint,
  time,
  pause,
}) {
  let step = 0.25,
    voice = 'felt',
    left = 0,
    top = 0,
    center = true,
    last
  const selected = () => track()?.cues[index()]
  function active() {
    const q = selected()
    return q && single(q) ? q : null
  }
  const unit = () => 60 / project().bpm
  function enter() {
    voice = active()?.kind ?? track()?.cues.find(single)?.kind ?? 'felt'
    center = true
  }
  function page() {
    const p = project(),
      t = track(),
      q = active()
    const beats = p.seconds / unit(),
      w = Math.max(600, beats * 44)
    const note = (item, i) => {
      if (!single(item) || item.time >= p.seconds) return ''
      const k = item.notes[0]
      return `<button data-note="${i}" title="${label(k)} · ${item.time} s" class="${q === item ? 'current' : ''}" style="left:${(100 * item.time) / p.seconds}%;width:${(100 * Math.min(p.seconds - item.time, item.duration)) / p.seconds}%;top:${(120 - k) * row}px;opacity:${q === item ? 1 : 0.42 + Math.min(1, item.velocity ?? 0.8) * 0.49}">${label(k)}<i></i></button>`
    }
    return `<div class="psHead owControl">${button('tab:Sound', 'ChevronLeft', '', '', 'Back to sound')}<strong>${esc(t.name)}${t.zones?.length ? ' · Sampler' : ''}</strong><select aria-label="Track instrument" data-field="roll.voice">${options(melodic, voice)}</select>
   <select aria-label="Note grid" data-field="roll.step">${options(
     [
       [1, '1/4'],
       [0.5, '1/8'],
       [0.25, '1/16'],
       [0.125, '1/32'],
     ],
     step,
   )}</select>
   ${button('roll:quantize', 'Magnet', '', 'border', 'Snap track notes to grid')}${button('roll:down', '', '−1', 'border', 'Transpose track down a semitone')}${button('roll:up', '', '+1', 'border', 'Transpose track up a semitone')}
   <span class="grow"></span>${button('roll:delete', 'Trash2', '', 'border', 'Delete selected note')}</div>
   <div id="owRoll"><div class="owMatrix" style="width:calc(${w}px + 44px);--step:${(w / beats) * step}px;--beat:${w / beats}px">
    <div class="owBars">${Array.from({ length: Math.ceil(beats / 4) }, (_, i) => `<span style="left:${(100 * 4 * i) / beats}%">${i + 1}</span>`).join('')}</div>
    <div class="owKeys">${Array.from({ length: 120 }, (_, i) => `<button class="${label(120 - i).includes('♯') ? 'sharp' : ''}" data-action="roll:listen:${120 - i}">${label(120 - i)}</button>`).join('')}</div>
    <div id="owGrid">${t.cues.map(note).join('')}<i id="owTime"></i></div></div></div>
    <div class="psHead owNote">${q ? `<b>${label(q.notes[0])}</b><label>Velocity <input aria-label="Note velocity" data-field="roll.velocity" type="range" min=".01" max="1.4" step=".01" value="${q.velocity ?? 0.8}"></label> <label>Gate <input aria-label="Note length in beats" type="number" min=".125" step=".125" max="32" data-field="roll.gate" value="${round(q.duration / unit())}"> beats</label>` : ''}<span class="grow"></span><small>Draw · Drag to move · Pull edge to resize · Right-click to erase</small></div>`
  }
  function listen(k) {
    const ctx = context(),
      a = renderTrack(
        { seconds: 0.43, bpm: project().bpm, room: 0.12 },
        {
          id: 'tap',
          zones: track()?.zones,
          cues: [cue('note', voice, 0, 0.38, { notes: [k], beats: 2, velocity: 0.54 })],
          send: 0,
        },
      )
    const b = ctx.createBuffer(2, a.length / 2, rate)
    for (let ch = 0; ch < 2; ch++) {
      const samples = b.getChannelData(ch)
      for (let i = 0; i < samples.length; i++) samples[i] = a[i * 2 + ch]
    }
    const s = ctx.createBufferSource()
    s.buffer = b
    s.connect(ctx.destination)
    last?.stop()
    s.start()
    last = s
  }
  function length(q, beats) {
    q.beats = round(clamp(beats, 0.125, 32))
    q.duration = round(Math.min(60, q.beats * unit()))
  }
  function action(op, n) {
    if (op === 'listen') {
      listen(n)
      return
    }
    if (op === 'delete') {
      if (active()) edit(() => track().cues.splice(index(), 1))
      return
    }
    edit(() =>
      phrase(project(), {
        track: track().id,
        grid: op === 'quantize' ? step : 0,
        transpose: op === 'up' ? 1 : op === 'down' ? -1 : 0,
      }),
    )
  }
  function change(prop, value) {
    if (prop === 'step') {
      step = +value
      paint()
      return
    }
    edit(() => {
      if (prop === 'voice') {
        voice = value
        for (const x of track().cues) if (single(x)) x.kind = value
      }
      if (prop === 'velocity') active().velocity = value
      if (prop === 'gate') length(active(), value)
    })
  }
  function tick() {
    const line = document.querySelector('#owTime')
    if (line) line.style.left = (100 * time()) / project().seconds + '%'
  }
  function mount() {
    const sc = document.querySelector('#owRoll'),
      g = document.querySelector('#owGrid')
    const q = active(),
      k = q?.notes[0] ?? 60,
      sec = q?.time ?? time()
    if (center) {
      left = Math.max(0, (g.offsetWidth * sec) / project().seconds - 0.32 * sc.clientWidth)
      top = Math.max(0, (120 - k) * row - 0.4 * sc.clientHeight)
      center = false
    }
    sc.scrollTop = top
    sc.scrollLeft = left
    sc.onscroll = () => {
      if (sc.isConnected) {
        top = sc.scrollTop
        left = sc.scrollLeft
      }
    }
    tick()
    g.oncontextmenu = (e) => e.preventDefault()
    g.onpointerdown = (e) => {
      if (e.button !== 0 && e.button !== 2) return
      e.preventDefault()
      pause()
      const target = e.target.closest('[data-note]'),
        resize = e.target.tagName === 'I' && target
      const rect = g.getBoundingClientRect(),
        duration = project().seconds
      const quant = (t) => round(Math.round(t / unit() / step) * unit() * step)
      const at = (x) => clamp(quant(((x - rect.left) * duration) / rect.width), 0, duration - 0.01)
      const pitch = (y) => clamp(120 - Math.floor((y - rect.top) / row), 1, 120)
      if (!target) {
        if (e.button === 2) return
        const k = pitch(e.clientY),
          start = at(e.clientX)
        edit(() => {
          const cues = track().cues
          const next = cue(idFor(cues, 'note'), voice, start, 0.25, { notes: [k], velocity: 0.78 })
          length(next, step)
          setIndex(cues.length)
          cues.push(next)
        })
        listen(k)
        return
      }
      const i = +target.dataset.note
      setIndex(i)
      if (e.button === 2) {
        action('delete')
        return
      }
      const src = active()
      let next = { time: src.time, pitch: src.notes[0], beats: src.duration / unit() },
        moved = false
      target.setPointerCapture(e.pointerId)
      target.onpointermove = (ev) => {
        const dx = ((ev.clientX - e.clientX) * duration) / rect.width
        if (Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) < 3 && !moved) return
        moved = true
        if (resize) {
          next.beats = clamp(Math.round((src.duration + dx) / unit() / step) * step, step, 32)
          target.style.width = (100 * next.beats * unit()) / duration + '%'
        } else {
          next.time = clamp(quant(src.time + dx), 0, duration - 0.01)
          next.pitch = clamp(src.notes[0] + Math.round((e.clientY - ev.clientY) / row), 1, 120)
          target.style.left = (100 * next.time) / duration + '%'
          target.style.top = (120 - next.pitch) * row + 'px'
        }
      }
      target.onpointercancel = paint
      target.onpointerup = () => {
        if (moved)
          edit(() => {
            const x = track().cues[i]
            if (resize) length(x, next.beats)
            else {
              x.time = round(next.time)
              x.notes = [next.pitch]
            }
          })
        else paint()
        listen(next.pitch)
      }
    }
  }
  return { enter, page, change, action, mount, tick }
}
