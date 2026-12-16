import { beatTrack, grooves, lanes } from './groove.js'
import { rate } from './synth.js'
import { round } from './plan.js'

const level = (db) => (db <= -60 ? 0 : 10 ** (db / 20))
const dbText = (db) => (db <= -60 ? 'Off' : db + ' dB')
const channels = ['#6edac6', '#6caef8', '#948afa', '#be93ed', '#ed94bc', '#ffb77c', '#e5d475']
function stereo(ctx, audio) {
  const b = ctx.createBuffer(2, audio.length / 2, rate)
  for (let s = 0; s < 2; s++) {
    const data = b.getChannelData(s)
    for (let i = 0; i < data.length; i++) data[i] = audio[i * 2 + s]
  }
  return b
}
function scenes(p) {
  if (p.mixScenes?.length) return p.mixScenes
  return ['Intro', 'Build', 'Full mix', 'Break'].map((name, i) => ({
    name,
    levels: Object.fromEntries(
      p.tracks.map(({ id }, n) => [id, [n % 2 ? -60 : -7, n % 3 === 2 ? -12 : -2, 0, n % 2 ? -1 : -60][i]]),
    ),
  }))
}
const letters = '12345678'
export function performanceDesk({
  root,
  project,
  request,
  edit,
  update,
  button,
  esc,
  status,
  pause,
  context,
  atCursor,
  idFor,
  select,
  seek,
}) {
  const $ = (sel) => root.querySelector(sel)
  let session = null,
    settings = {},
    chosen = 0,
    signature = '',
    pending = null
  let preset = 'surge',
    rows = grooves.surge.slice(),
    bars = 4,
    swing = 10,
    fill = true
  const db = (id) => settings[id] ?? 0
  function stop() {
    const s = session
    if (!s) return
    session = null
    pending = null
    if (s.mode === 'live') seek(0)
    cancelAnimationFrame(s.frame)
    for (const hit of s.hits || []) hit.stop()
    for (const v of s.voices) {
      v.node.stop()
      v.node.disconnect()
      v.gain.disconnect()
      v.meter.disconnect()
    }
    if ($('.owLive,.owBeat')) update()
  }
  function manager() {
    const p = project(),
      all = scenes(p)
    const sig = JSON.stringify([p.tracks.map((t) => t.id), all])
    if (sig !== signature) {
      chosen = 0
      signature = sig
      settings = { ...all[0].levels }
    }
    const playing = session?.mode === 'live',
      recording = session?.capture
    const btn = (key, ico, name, style = '') => button('live:' + key, ico, name, style)
    const drawing = root.classList.contains('owDrawing')
    const hasTake = p.tracks.some((t) => t.ride?.length)
    return `<div class="owLive">
    <div class="psHead"><b>Live mix</b><span class="owInfo" id="owClock">${playing ? 'Preparing channels…' : 'Scenes switch on the next beat'}</span><span class="grow"></span>
    ${!playing ? btn('draw', 'Pencil', drawing ? 'Done' : 'Draw gain', drawing ? 'primary' : 'border') : ''}
    ${!playing ? btn('demo', 'AudioLines', 'Load Slipstream', 'border') : ''}
    ${hasTake ? btn('clear', 'Eraser', 'Clear take') : ''}
    ${recording ? btn('finish', 'Check', 'Keep take', 'primary') : btn('record', 'Circle', 'Record take', 'owArm')}
    ${btn('jam', playing ? 'Square' : 'Play', recording ? 'Cancel take' : playing ? 'End jam' : 'Jam', 'primary')}</div>
    <div class="owDeck"><div class="owScene"><small>SCENES</small>
    ${all.map((s, i) => btn('scene:' + i, '', '<span>' + letters[i] + '</span>' + esc(s.name), i === chosen ? 'owChosen' : '')).join('')}
    ${all.length < 8 ? btn('store', 'Plus', 'Save scene') : ''}</div>
    <div class="owChannels">${
      p.tracks
        .map((t, i) => {
          const muted = t.mute || (!t.solo && p.tracks.some((t) => t.solo))
          return `<section style="--color:${channels[i % 7]}" class="${muted ? 'owMuted' : ''}">
      <small>CH ${String(i + 1).padStart(2, '0')}${muted ? ' · Muted' : t.ride?.length ? ' · Take' : ''}</small>
      <b title="${esc(t.name)}">${esc(t.name)}</b>
      <div class="owTrack"><input aria-label="${esc(t.name)} level" type="range" min="-60" max="0" step="0.5" data-fader="${i}" value="${db(t.id)}"><i><em id="owPeak${i}"></em></i></div>
      <output id="owGain${i}">${dbText(db(t.id))}</output></section>`
        })
        .join('') || '<p>Add tracks or load Slipstream to begin.</p>'
    }</div></div>
    <div class="owNote">${drawing && !playing ? 'Draw a gain curve on any track below. Shift-click clears one track. Use Play to hear the result.' : recording ? 'Recording one pass from the beginning. Keep take writes the levels to your tracks.' : hasTake ? 'Play or export to hear your take. Jam starts from the original channel mix.' : 'Jam to audition the mix. Record take writes a pass of fader moves and scene changes for playback and export.'}</div></div>`
  }
  function ride(v, db, when) {
    const s = session
    const x = level(db),
      g = v.gain.gain
    const a = Math.max(when, s.start)
    const t = round(a - s.start),
      end = round(t + 0.035)
    const p = v.points
    // Compute the gain along the same linear segment we send to Web Audio.
    while (p.length > 1 && p.at(-2)[0] >= t) p.pop()
    const last = p.at(-1),
      prev = p.at(-2)
    const y = prev && t < last[0] ? prev[1] + ((last[1] - prev[1]) * (t - prev[0])) / (last[0] - prev[0]) : last[1]
    if (last[0] >= t) p.pop()
    g.cancelScheduledValues(a)
    g.linearRampToValueAtTime(y, a)
    g.linearRampToValueAtTime(x, a + 0.035)
    p.push([t, y], [end, x])
    if (!s.capture && p.length > 4) p.splice(0, p.length - 4)
    // A long, continuous gesture can exceed the storage budget. Decimate
    // older points while retaining each endpoint and the most recent ramp.
    if (s.capture && p.length > 4096) {
      const tail = p.splice(-4)
      v.points = p.filter((_, i) => i % 2 === 0).concat(tail)
    }
  }
  function sync() {
    const p = project()
    p.tracks.forEach((t, i) => {
      const f = $('[data-fader="' + i + '"]')
      if (!f) return
      f.value = db(t.id)
      $('#owGain' + i).textContent = dbText(db(t.id))
    })
    root.querySelectorAll('[data-action^="live:scene:"]').forEach((el, i) => {
      el.classList.toggle('owChosen', i === chosen)
      el.classList.toggle('owWaiting', i === pending?.index)
    })
  }
  function switchMix(index, at) {
    chosen = index
    pending = null
    settings = { ...scenes(project())[index].levels }
    for (const v of session?.voices || []) ride(v, db(v.id), Math.max(session.ctx.currentTime + 0.002, at ?? 0))
    sync()
  }
  function input(el) {
    if (el.dataset.fader != null) {
      const id = project().tracks[+el.dataset.fader].id
      settings[id] = +el.value
      chosen = -1
      pending = null
      const voice = session?.voices.find((v) => v.id === id)
      if (voice) ride(voice, +el.value, session.ctx.currentTime + 0.002)
      sync()
    }
    if (el.id === 'owBars') bars = +el.value
    if (el.id === 'owSwing') {
      swing = +el.value
      $('#owSwingLabel').textContent = swing + '%'
    }
    if (el.id === 'owFill') fill = el.checked
  }
  function finish() {
    const s = session
    if (!s?.capture) return
    if (!s.voices.length) {
      status('Wait for the channels to load, or cancel this take.')
      return
    }
    const end = Math.min(project().seconds, Math.max(0, s.ctx.currentTime - s.start) + 0.04)
    stop()
    edit(() => {
      const p = project()
      for (const v of s.voices) {
        const t = p.tracks.find((t) => t.id === v.id)
        t.ride = v.points.filter(([x]) => x <= end && x <= 180)
      }
    })
    seek(0)
  }
  function tick(s) {
    if (s !== session) return
    const p = project()
    const elapsed = Math.max(0, s.ctx.currentTime - s.start)
    if (elapsed >= p.seconds && s.capture) {
      finish()
      return
    }
    const beat = (elapsed * p.bpm) / 60
    // Queue the exact gain ramps ahead of the audio clock, independent of frame rate.
    if (pending && beat + (p.bpm * 0.045) / 60 >= pending.beat)
      switchMix(pending.index, s.start + (pending.beat * 60) / p.bpm)
    const pos = elapsed % p.seconds
    const clk = $('#owClock')
    if (clk)
      clk.textContent =
        (s.capture ? 'REC  ' : 'BAR  ') +
        (1 + Math.floor((pos * p.bpm) / 240)) +
        '  ·  ' +
        ((Math.floor((pos * p.bpm) / 60) % 4) + 1) +
        '    /    ' +
        p.bpm +
        ' BPM'
    $('#psLines').style.setProperty('--pos', pos / p.seconds)
    $('#psTime').textContent = new Date(pos * 1000).toISOString().slice(14, 22)
    for (const v of s.voices) {
      v.meter.getFloatTimeDomainData(v.data)
      let amp = 0
      for (const a of v.data) amp = Math.max(amp, Math.abs(a))
      v.peak = Math.max(amp, v.peak * 0.89)
      const el = $('#owPeak' + v.i)
      if (el) el.style.height = Math.max(0, 100 + 39 * Math.log10(v.peak + 0.0001)) + '%'
    }
    s.frame = requestAnimationFrame(() => tick(s))
  }
  async function jam(capture) {
    pause()
    const p = project()
    if (!p.tracks.some((t) => t.cues.length)) throw Error('Add a part or load Slipstream first.')
    const ctx = context(),
      s = (session = { mode: 'live', capture, ctx, voices: [] })
    update()
    try {
      root.tabIndex = -1
      root.focus({ preventScroll: true })
      const { layers } = await request('live')
      if (s !== session) return
      if (!layers.length) throw Error('Unmute a channel to start.')
      for (const { id, audio } of layers) {
        const node = ctx.createBufferSource(),
          gain = ctx.createGain(),
          meter = ctx.createAnalyser()
        node.buffer = stereo(ctx, audio)
        node.loop = !capture
        gain.gain.value = level(db(id))
        meter.fftSize = 512
        node.connect(gain).connect(meter).connect(ctx.destination)
        s.voices.push({
          id,
          node,
          gain,
          meter,
          points: [[0, gain.gain.value]],
          data: new Float32Array(512),
          peak: 0,
          i: p.tracks.findIndex((t) => t.id === id),
        })
      }
      s.start = ctx.currentTime + 0.05
      for (const v of s.voices) v.node.start(s.start)
      tick(s)
    } catch (e) {
      if (session === s) stop()
      throw e
    }
  }
  function beat() {
    return `<div class="owBeat"><div class="psHead"><b>Beat sequencer</b>
    ${Object.keys(grooves)
      .map((n) => button('beat:preset:' + n, '', n, preset === n ? 'active' : ''))
      .join('')}
    <span class="grow"></span>
    <label>Bars <select id="owBars">${[1, 2, 4, 8, 16].map((n) => '<option ' + (bars === n ? 'selected' : '') + '>' + n + '</option>').join('')}</select></label>
    <label>Swing <input type="range" min="0" max="65" id="owSwing" value="${swing}"><span id="owSwingLabel">${swing}%</span></label>
    <label><input type="checkbox" id="owFill" ${fill ? 'checked' : ''}> Fill</label>
    ${button('beat:clear', 'Eraser', 'Clear')}${button('beat:play', session ? 'Square' : 'Play', session ? 'Stop' : 'Listen', 'border')}${button('beat:add', 'Plus', 'Print track', 'primary')}</div>
    <div class="owGrid"><span></span>${Array.from({ length: 16 }, (_, i) => '<small id="owStep' + i + '">' + (i % 4 === 0 ? i / 4 + 1 : '·') + '</small>').join('')}
    ${lanes.map(([name], n) => `<b>${name}</b>${[...rows[n]].map((v, i) => button('beat:hit:' + n + '-' + i, '', v === '.' ? '' : v, 'owHit ' + (v === '.' ? '' : 'owOn') + (i % 4 === 0 ? ' owDown' : ''), name + ' step ' + (i + 1))).join('')}`).join('')}</div>
    <div class="owNote">Click a step to toggle it. Shift-click cycles soft, medium and accented hits. Print adds editable notes at the playhead.</div></div>`
  }
  async function listen() {
    pause()
    const ctx = context(),
      s = (session = { mode: 'beat', ctx, voices: [] })
    update()
    try {
      root.tabIndex = -1
      root.focus({ preventScroll: true })
      const { layers } = await request('beat')
      if (s !== session) return
      const kit = layers.map(({ audio }) => stereo(ctx, audio))
      s.start = ctx.currentTime + 0.05
      const step = 15 / project().bpm
      let next = 0
      function frame() {
        if (s !== session) return
        const now = ctx.currentTime
        if (now > s.start + next * step + step) next = Math.ceil((now - s.start) / step)
        while (s.start + next * step < now + 0.095) {
          const time = s.start + next * step + (next % 2 ? swing * 0.005 * step : 0)
          for (let i = 0; i < 7; i++) {
            const index = next % (bars * 16),
              col = index % 16,
              bar = Math.floor(index / 16)
            let val = +rows[i][col]
            if (i === 6 && bar % 4) val = 0
            if (fill && bar % 4 === 3 && col >= 12) {
              if (i === 5) val = [0, 5, 7, 9][col - 12]
              if (i === 3 && col % 2) val = 5
            }
            if (!val) continue
            const node = ctx.createBufferSource(),
              gain = ctx.createGain()
            node.buffer = kit[i]
            gain.gain.value = val / 11
            node.connect(gain).connect(ctx.destination)
            s.hits.add(node)
            node.onended = () => s.hits.delete(node)
            node.start(time)
          }
          next++
        }
        const id = Math.floor((now - s.start) / step) % 16
        if (s.step !== id) {
          $('.owLit')?.classList.remove('owLit')
          $('#owStep' + id)?.classList.add('owLit')
          s.step = id
        }
        s.frame = requestAnimationFrame(frame)
      }
      s.hits = new Set()
      frame()
    } catch (e) {
      if (session === s) stop()
      throw e
    }
  }
  async function action(a, b, c, shift) {
    if (a === 'live') {
      if (b === 'jam' || b === 'record') root.classList.remove('owDrawing')
      if (b === 'jam') return session ? stop() : jam(false)
      if (b === 'record') return jam(true)
      if (b === 'finish') return finish()
      if (b === 'clear')
        return edit(() => {
          for (const t of project().tracks) delete t.ride
        })
      if (b === 'store') {
        const all = scenes(project())
        const name = window.prompt('Scene name', 'Scene ' + (all.length + 1))?.trim()
        if (name) {
          const saved = { ...settings }
          edit(
            () => {
              project().mixScenes = [
                ...all,
                { name, levels: Object.fromEntries(project().tracks.map((t) => [t.id, db(t.id)])) },
              ]
            },
            false,
            false,
          )
          if (project().mixScenes?.length === all.length + 1) {
            settings = saved
            chosen = all.length
            sync()
          }
        }
        return
      }
      if (b === 'scene') {
        if (session?.start != null) {
          const now = ((session.ctx.currentTime - session.start) * project().bpm) / 60
          pending = { beat: Math.floor(now) + 1, index: +c }
          sync()
        } else switchMix(+c)
      }
    } else if (a === 'beat') {
      if (b === 'preset') {
        preset = c
        rows = grooves[c].slice()
      }
      if (b === 'clear') {
        rows = rows.map(() => '.'.repeat(16))
        preset = ''
      }
      if (b === 'hit') {
        const [n, i] = c.split('-').map(Number)
        const v = +rows[n][i] || 0
        const next = shift ? (v < 3 ? 3 : v < 6 ? 6 : v < 9 ? 9 : 3) : v ? '.' : 7
        rows[n] = rows[n].slice(0, i) + next + rows[n].slice(i + 1)
        preset = ''
      }
      if (b === 'play') return session ? stop() : listen()
      if (b === 'add') {
        edit(() => {
          const p = project(),
            start = atCursor()
          const t = beatTrack(
            { rows, preset, bars, swing: swing / 100, fill, start },
            idFor(p.tracks, 'beat'),
            p.bpm,
          )
          p.seconds = Math.max(
            p.seconds,
            round(start + (240 * bars) / p.bpm),
            ...t.cues.map((q) => q.time + q.duration),
          )
          p.tracks.push(t)
          select(p.tracks.length - 1)
        }, true)
        return
      }
      update()
    }
  }
  return { manager, beat, stop, action, input, active: () => !!session, recording: () => session?.capture, finish }
}
