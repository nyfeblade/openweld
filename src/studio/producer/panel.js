import { ensembles, leads } from './ensemble.js'
import { learn, wishes, matchGains, axes, excerpt } from './coach.js'
import { fromPCM } from '../pcm.js'
import { rate, wav } from '../audio.js'
import { brief, readReply } from './exchange.js'
import { clamp } from '../plan.js'
const profileKey = 'openweld.producer.profile.v1'
const time = (n) => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
const num = (n) => (n === null ? '—' : n.toFixed(1))
const label = {
  presence: 'Lead',
  lift: 'Hook lift',
  warmth: 'Warmth',
  bass: 'Bass',
  movement: 'Variation',
  space: 'Room',
}
const presets = {
  balanced: 'Balanced',
  expansive: 'Lush, bigger hook, varied, forward',
  gentle: 'Mellow, intimate, sparse, dry',
  bold: 'Punchy, deep, bright, lively',
}
const colors = ['#8fb3ff', '#70e2c3']
export function producerPanel({
  root,
  documentState,
  context,
  pause,
  apply,
  render,
  active,
  icon,
  esc,
  saveFile,
}) {
  const $ = (s) => root.querySelector(s)
  const p = () => documentState().production
  const hasSong = () => p().tracks.some((t) => t.cues.length)
  const redraw = () => {
    if (active()) render()
  }
  const cache = new Map()
  let bridge = false,
    reply = '',
    reason = '',
    bridgeError = '',
    sentAt
  let profile = {},
    pair,
    original,
    dirty = false,
    side = 1,
    seconds = 0,
    epoch = 0,
    sources = [],
    raf,
    worker,
    stage = '',
    error = '',
    voted = '',
    profileNotice = ''
  try {
    profile = JSON.parse(localStorage.getItem(profileKey) ?? '{}')
    wishes({ profile })
  } catch {
    profile = {}
  }
  let settings = {
    source: hasSong() ? 'session' : 'new',
    ensemble: 'acoustic',
    seed: Math.floor(Math.random() * 65536),
    bpm: 94,
    lead: 'solo',
    rounds: 2,
    form: 'verse hook outro',
    direction: '',
    locks: [],
    controls: {},
  }
  const tag = p().producerScore
  if (Object.hasOwn(ensembles, tag?.ensemble)) settings.ensemble = tag.ensemble
  const demo = document.getElementById('producerDemo')
  if (demo) {
    const data = JSON.parse(demo.textContent)
    demo.remove()
    pair = { ...data, a: fromPCM(data.a), b: fromPCM(data.b), after: p() }
    settings = { ...settings, ...data.recipe, form: data.recipe.form.join(' '), source: 'session' }
    original = p()
  }
  function opts() {
    const { source, ensemble, rounds, direction, locks, controls, form, lead, bpm, seed } = settings
    return {
      source,
      ensemble,
      rounds,
      direction,
      controls,
      profile,
      ...(source === 'new' ? { form: form.trim().split(/[, ]+/), lead, bpm, seed } : { locks }),
    }
  }
  function select(key, title, list) {
    return `<label>${title}<select data-prop="${key}">${Object.entries(list)
      .map(
        ([value, name]) =>
          `<option value="${esc(value)}" ${String(settings[key]) === value ? 'selected' : ''}>${esc(name)}</option>`,
      )
      .join('')}</select></label>`
  }
  const buttons = (name, text, cls = '', extra = '') =>
    `<button data-action="producer:${name}" class="${cls}" ${extra}>${text}</button>`
  function controls() {
    const fresh = settings.source === 'new'
    const v = wishes(opts())
    return `<div class="prTop"><strong>Producer</strong><span>OFFLINE</span></div>
    <fieldset ${worker ? 'disabled' : ''}>
    <div class="prPair">
    ${select('source', 'Material', hasSong() ? { session: 'Current mix', new: 'New score' } : { new: 'New score' })}
    ${select('ensemble', fresh ? 'Ensemble' : 'Mix target', Object.fromEntries(Object.entries(ensembles).map(([k, x]) => [k, x.name])))}
    </div>
    ${
      fresh
        ? `<div class="prRow">${select('lead', 'Lead', Object.fromEntries(leads.map((v) => [v, v === 'solo' ? 'Tenor sax' : v === 'wire' ? 'String' : v === 'vocal' ? 'Vocal' : v.charAt(0).toUpperCase() + v.slice(1)])))}
    <label>BPM<input data-prop="bpm" type="number" min="30" max="240" value="${settings.bpm}"></label>
    <label>Seed<input type="number" min="0" data-prop="seed" value="${settings.seed}"></label></div>
    <label>Form · 4 bars each<input data-prop="form" value="${esc(settings.form)}"></label>`
        : `<details><summary>Protect tracks · ${settings.locks.length}</summary><div class="prLocks">${p()
            .tracks.map(
              (t) =>
                `<label><input type="checkbox" data-lock="${esc(t.id)}" ${settings.locks.includes(t.id) ? 'checked' : ''}>${esc(t.name)}</label>`,
            )
            .join('')}</div></details>`
    }
    <label>Direction · keywords<input data-prop="direction" maxlength="500" placeholder="Warm, varied, bigger hook…" value="${esc(settings.direction)}"></label>
    <div class="prChips">${Object.keys(presets)
      .slice(1)
      .map((k) => buttons(k, k, 'border'))
      .join('')}${buttons('reset', 'Reset')}</div>
    <div class="prAxes">${axes.map((k) => `<label>${label[k]}<output>${Math.round(v[k] * 100)}</output><input aria-label="${label[k]}" type="range" data-knob="${k}" min="-100" max="100" value="${Math.round(v[k] * 100)}" style="--fill:${50 + 50 * v[k]}%"></label>`).join('')}</div></fieldset>
    <div class="prRun">${select('rounds', 'Mix passes', { 0: 'Manual', 1: '1 pass', 2: '2 passes', 3: '3 passes', 4: '4 passes' })}${worker ? buttons('cancel', 'Cancel', 'border') : buttons('run', icon('AudioLines') + (fresh ? 'Produce score' : 'Produce mix'), 'primary')}</div>
    <div class="prNotice" role="status">${esc(error || stage || '')}</div>`
  }
  const pane = () => {
    if (!pair)
      return `<div class="prWait">${icon('AudioWaveform')}<h2>${esc(stage || 'Compare two takes')}</h2><p>${worker ? 'Rendering stereo at 48 kHz. Your session stays editable.' : 'Choose a direction and press Produce. Listen to the original and the revision at matched levels, then keep either take.'}</p>${worker ? '<progress aria-label="Rendering"></progress>' : ''}</div>`
    const { original: a, revised: b } = pair.summary
    const w = a.windows
    return `<div class="prTop"><strong>Listening room</strong><span>${esc(a.bpm)} BPM &nbsp; / &nbsp; ${time(a.seconds)}</span></div>
    <div class="prSwitch">${['A &nbsp; Original', 'B &nbsp; Revision'].map((name, i) => buttons(String(i), name, '', 'aria-pressed="' + (i === side) + '"')).join('')}</div>
    <div class="prWaves"><canvas width="1600" height="286" aria-label="Original and revised waveforms"></canvas><i></i><input aria-label="Seek the comparison" type="range" min="0" max="10000" value="${Math.floor((seconds / a.seconds) * 10000)}"></div>
    <div class="prMarkers">${w.map((x, i) => buttons('mark:' + i, esc(x.name), '', 'title="Jump to bar ' + x.bar + '" style="flex:' + (x.end - x.start) / a.seconds + '"')).join('')}</div>
    <div class="prTransport">${buttons('toggle', icon(sources.length ? 'Pause' : 'Play'), 'prListen', 'aria-label="Play comparison"')}<output>${time(seconds)} / ${time(a.seconds)}</output><span>Level matched · RMS</span></div>
    <div class="prReadings">${[
      ['peakDB', 'Peak'],
      ['rmsDB', 'RMS'],
      ['presence', 'Lead'],
      ['lift', 'Hook lift'],
    ]
      .map(([k, t]) => `<div><small>${t} · dB</small><b>${num(a[k])} <em>→</em> ${num(b[k])}</b></div>`)
      .join('')}</div>
    <div class="prKeep">${buttons('keep', 'Use take ' + (side ? 'B' : 'A'), 'primary', worker ? 'disabled' : '')}${buttons('report', icon('Download') + 'Report', 'border')}<span>${dirty ? 'New settings pending' : 'A / B to switch'}</span></div>
    <small>Use take updates the timeline. Save the project to keep your edits.</small>`
  }
  function review() {
    if (!pair)
      return (
        `<div class="prTop"><strong>Review</strong></div><p>Each pass checks the rendered music for level, tone, and contrast. Only automatic mixes that move closer to the targets are kept.</p>
      <p>Try <b>varied</b> to revoice passing notes or <b>sparse</b> to soften the replies.</p>` + prefs()
      )
    const { history, revised, improved } = pair.summary
    return `<div class="prTop"><strong>Session notes</strong><span>${revised.clipped ? 'CLIPPING' : 'NO CLIPS'}</span></div>
    <div class="prLog">${history
      .slice(1)
      .map(
        (h) =>
          `<section><b>${esc(h.stage)}</b><small>${h.accepted ? 'Kept' : 'Skipped'}</small><div>${esc(h.changes.join(' · '))}</div></section>`,
      )
      .join('')}
    ${!improved ? '<p>The original remains closest to the targets.</p>' : ''}
    ${revised.findings.map((x) => `<p>${esc(x)}</p>`).join('')}</div>
    ${prefs()}`
  }
  function prefs() {
    return `<div class="prPrefs"><b>Listening preferences</b><p>Votes tune future directions in this browser.</p>
    <div>${pair ? buttons('vote:0', 'Prefer A', 'border', voted ? 'disabled' : '') + buttons('vote:1', 'Prefer B', 'border', voted ? 'disabled' : '') : ''}${buttons('forget', 'Forget')}</div>
    <small>${esc(profileNotice)}</small></div>`
  }
  function exchange() {
    if (!bridge) return ''
    return `<div class="prBridge"><div class="prTop"><strong>Model exchange</strong><span>LOCAL FILES</span></div>
    <p>Give your model the brief${pair ? ' and the optional A/B audio from the playhead' : ''}. Paste its JSON reply below. Nothing is sent automatically.</p>
    <div class="prChips">${buttons('brief', 'Brief', 'border')}${pair ? buttons('wav', 'A/B WAV', 'border') : ''}</div>
    <label>Model reply<textarea rows="6" maxlength="64000" id="prReply" placeholder='{"${pair ? 'choice":"B"' : 'ensemble":"acoustic"'}}'>${esc(reply)}</textarea></label>
    <div class="prChips">${buttons('reply', 'Preview reply', 'primary', worker ? 'disabled' : '')}${buttons('close', 'Back')}</div>
    <p role="alert">${esc(bridgeError)}</p></div>`
  }
  function view() {
    return `<div class="prLayout"><div class="prControls">${controls()}</div><div class="prMain">${pane()}</div><div class="prReview">${bridge ? exchange() : buttons('bridge', icon('AudioLines') + ' Model exchange', 'border prOpen') + (reason ? '<p>' + esc(reason) + '</p>' : '') + review()}</div></div>`
  }

  function showPosition() {
    if (!pair || !active()) return
    const mark = $('.prWaves i')
    if (!mark) return
    const duration = pair.summary.original.seconds
    mark.style.left = clamp(seconds / duration) * 100 + '%'
    $('.prTransport output').textContent = time(seconds) + ' / ' + time(duration)
    $('.prWaves input').value = Math.round(clamp(seconds / duration) * 10000)
  }
  function mount() {
    if ($('#prReply')) $('#prReply').oninput = (e) => (reply = e.target.value)
    if (!pair) return
    const canvas = $('.prWaves canvas')
    if (!canvas) return
    const { width, height } = canvas,
      ctx = canvas.getContext('2d')
    const gains = matchGains(pair.summary)
    const peak = Math.max(
      ...[pair.summary.original, pair.summary.revised].map((r, i) => 10 ** (r.peakDB / 20) * gains[i]),
    )
    for (const [i, samples] of [pair.a, pair.b].entries()) {
      let wave = cache.get(samples)
      if (!wave) {
        wave = new Float32Array(width / 4)
        for (let x = 0; x < samples.length; x += 2) {
          const k = Math.floor((x / samples.length) * wave.length)
          wave[k] = Math.max(wave[k], Math.abs(samples[x]), Math.abs(samples[x + 1]))
        }
        cache.set(samples, wave)
      }
      const y = ((i + 0.5) * height) / 2
      ctx.fillStyle = colors[i]
      ctx.globalAlpha = i === side ? 0.99 : 0.43
      for (let k = 0; k < wave.length; k++) {
        const h = Math.max(
          2,
          Math.min(1, (wave[k] * gains[i]) / Math.max(peak, 0.01)) ** 0.68 * height * 0.22,
        )
        ctx.fillRect(k * 4, y - h, 2.8, h * 2)
      }
    }
    showPosition()
    $('.prWaves input').oninput = (e) =>
      seek((e.target.valueAsNumber * pair.summary.original.seconds) / 10000)
  }
  function stop() {
    if (sources.length) seconds = Math.max(0, context().currentTime - epoch)
    cancelAnimationFrame(raf)
    for (const [src, gain] of sources) {
      src.stop()
      src.disconnect()
      gain.disconnect()
    }
    sources = []
    const el = $('.prListen')
    if (el) el.innerHTML = icon('Play')
  }
  let buffers = []
  function selectSide(i) {
    side = i
    if (sources.length) {
      const now = context().currentTime
      for (const [k, [, g]] of sources.entries())
        g.gain.setTargetAtTime(side === k ? matchGains(pair.summary)[k] : 0, now, 0.008)
    }
    redraw()
  }
  function start() {
    if (!pair) return
    pause()
    if (seconds >= pair.summary.original.seconds - 0.001) seconds = 0
    const ctx = context(),
      gains = matchGains(pair.summary)
    if (!buffers.length)
      buffers = [pair.a, pair.b].map((data) => {
        const buffer = ctx.createBuffer(2, data.length / 2, rate)
        for (let c = 0; c < 2; c++) {
          const xs = buffer.getChannelData(c)
          for (let i = 0; i < xs.length; i++) xs[i] = data[2 * i + c]
        }
        return buffer
      })
    const at = ctx.currentTime + 0.028
    epoch = at - seconds
    sources = buffers.map((buffer, i) => {
      const src = ctx.createBufferSource(),
        g = ctx.createGain()
      src.buffer = buffer
      g.gain.value = side === i ? gains[i] : 0
      src.connect(g)
      g.connect(ctx.destination)
      src.start(at, seconds)
      return [src, g]
    })
    $('.prListen').innerHTML = icon('Pause')
    const tick = () => {
      seconds = Math.max(0, ctx.currentTime - epoch)
      if (seconds >= pair.summary.original.seconds) {
        stop()
        seconds = 0
      } else raf = requestAnimationFrame(tick)
      showPosition()
    }
    tick()
  }
  function seek(time) {
    const playing = sources.length
    stop()
    seconds = time
    if (playing) start()
    else showPosition()
  }
  function cancel() {
    worker?.terminate()
    worker = null
    stage = ''
  }
  function invalidate() {
    cancel()
    stop()
    pair = null
    cache.clear()
    buffers = []
    seconds = 0
    bridge = false
    reason = reply = ''
    sentAt = undefined
    original = null
    if (!hasSong()) settings.source = 'new'
    settings.locks = settings.locks.filter((id) => p().tracks.some((t) => t.id === id))
    error = ''
  }
  function changed() {
    if (original && original !== p()) invalidate()
    if (!hasSong()) settings.source = 'new'
    if (!active()) stop()
  }
  function run(custom, base, explanation = '') {
    pause()
    stop()
    cancel()
    error = ''
    const recipe = custom ?? opts()
    const replacesSong = !!base && pair?.summary.source === 'new'
    original = p()
    const uri = URL.createObjectURL(
      new Blob([document.getElementById('openweld-recordings')?.textContent ?? '', __AUDIO_SOURCE__], {
        type: 'text/javascript',
      }),
    )
    worker = new Worker(uri)
    URL.revokeObjectURL(uri)
    stage = 'Preparing comparison'
    const task = worker
    const fail = (message) => {
      if (worker === task) {
        cancel()
        error = message
        if (bridge) bridgeError = message
        redraw()
      }
    }
    worker.onerror = () => fail('Audio worker stopped. Try a shorter score.')
    worker.onmessage = ({ data }) => {
      if (worker !== task) return
      if (data.error) return fail(data.error)
      if (data.progress) {
        stage = data.progress
        redraw()
        return
      }
      cancel()
      if (original !== p()) return
      stop()
      cache.clear()
      buffers = []
      pair = data.pair
      if (replacesSong) pair.summary.source = 'new'
      if (custom) {
        if (recipe.source === 'new') {
          const { form, bpm, seed, lead } = pair.after.producerScore
          Object.assign(settings, { source: 'new', form: form.join(' '), bpm, seed, lead })
        }
        settings.direction = ''
        settings.controls = { ...pair.summary.control }
        settings.ensemble = pair.summary.ensemble
      }
      bridge = false
      reply = ''
      sentAt = undefined
      reason = explanation
      seconds = 0
      side = 1
      dirty = false
      voted = ''
      profileNotice = ''
      redraw()
    }
    const { nodes, clips, production, materials } = documentState()
    try {
      worker.postMessage({
        id: 1,
        fmt: 'producer',
        opts: { doc: { nodes, clips, production: base ?? production, materials }, recipe },
      })
    } catch (e) {
      fail(e.message)
    }
    redraw()
  }
  function saveProfile(next) {
    profile = next
    try {
      if (Object.keys(next).length) localStorage.setItem(profileKey, JSON.stringify(next))
      else localStorage.removeItem(profileKey)
      profileNotice = voted ? 'Saved preference for ' + voted : 'Preferences cleared'
    } catch {
      profileNotice = 'Preferences are available for this session only.'
    }
    redraw()
  }
  function action(what, value) {
    error = ''
    if (what === 'bridge' || what === 'close') {
      bridge = what === 'bridge'
      if (bridge) {
        stop()
        sentAt = pair ? clamp(seconds, 0, Math.max(0, pair.summary.original.seconds - 8)) : 0
      }
      bridgeError = ''
      return redraw()
    }
    if (what === 'brief') return saveFile('OpenWeld-brief.txt', brief(pair, sentAt), 'text/plain')
    if (what === 'wav' && pair)
      return saveFile('OpenWeld-AB.wav', wav(excerpt(pair, sentAt, 8).audio, { pcm16: true }), 'audio/wav')
    if (what === 'reply') {
      try {
        const input = readReply(reply, pair)
        if (!input.recipe) {
          bridge = false
          reason = input.reason
          reply = ''
          return selectSide(input.choice === 'B' ? 1 : 0)
        }
        const recipe = { ensemble: pair?.summary.ensemble ?? 'acoustic', profile, ...input.recipe }
        if (pair) {
          if (recipe.locks !== undefined && !Array.isArray(recipe.locks))
            throw Error('Choose protected track IDs as a list')
          recipe.locks = [...new Set([...settings.locks, ...(recipe.locks ?? [])])]
        }
        return run(recipe, pair ? (input.choice === 'A' ? pair.before : pair.after) : null, input.reason)
      } catch (e) {
        bridgeError = e.message
        return redraw()
      }
    }
    if (what === 'run') return run()
    if (what === 'cancel') {
      cancel()
      return redraw()
    }
    if (what === 'forget') {
      voted = ''
      saveProfile({})
      return
    }
    if (Object.hasOwn(presets, what) || what === 'reset') {
      settings.direction = presets[what] ?? ''
      settings.controls = {}
      dirty = true
      return redraw()
    }
    if (!pair) return
    if (what === 'toggle') return sources.length ? stop() : start()
    if (what === '0' || what === '1') return selectSide(+what)
    if (what === 'mark') return seek(pair.summary.original.windows[+value].start)
    if (what === 'report')
      return saveFile(
        'Producer-review.json',
        new TextEncoder().encode(JSON.stringify(pair.summary, null, 2)),
        'application/json',
      )
    if (what === 'vote' && !voted) {
      voted = value === '0' ? 'A' : 'B'
      saveProfile(learn(profile, pair.summary.control, voted))
      return
    }
    if (what === 'keep') {
      if (original !== p()) {
        invalidate()
        return redraw()
      }
      if (
        pair.summary.source === 'new' &&
        hasSong() &&
        !window.confirm('Replace the current audio with this take? You can undo this change.')
      )
        return
      const chosen = side ? pair.after : pair.before
      settings.source = 'session'
      settings.direction = ''
      settings.controls = {}
      invalidate()
      apply(chosen)
    }
  }
  function change(el) {
    const { prop, knob, lock } = el.dataset
    if (prop) {
      settings[prop] = el.type === 'number' || prop === 'rounds' ? Number(el.value) : el.value
      if (prop === 'ensemble') {
        const { bpm, lead } = ensembles[el.value]
        Object.assign(settings, { bpm, lead })
      }
      if (prop === 'direction') settings.controls = {}
    } else if (knob) settings.controls[knob] = el.valueAsNumber / 100
    else if (lock)
      settings.locks = el.checked ? [...settings.locks, lock] : settings.locks.filter((k) => k !== lock)
    else return
    dirty = true
    if (lock) {
      el.closest('details').querySelector('summary').textContent = 'Protect tracks · ' + settings.locks.length
      return
    }
    if (['form', 'seed', 'bpm'].includes(prop) || knob) return
    if (prop === 'direction') {
      const v = wishes(opts())
      for (const slider of root.querySelectorAll('[data-knob]')) {
        const value = v[slider.dataset.knob]
        slider.value = Math.round(value * 100)
        slider.style.setProperty('--fill', 50 + 50 * value + '%')
        slider.closest('label').querySelector('output').textContent = slider.value
      }
      return
    }
    redraw()
  }
  function key(e) {
    if (!pair || e.ctrlKey || e.metaKey || e.altKey) return false
    if (e.code === 'Space') action('toggle')
    else if (['KeyA', 'KeyB'].includes(e.code)) selectSide(e.code === 'KeyA' ? 0 : 1)
    else return false
    return true
  }
  return { view, mount, action, change, stop, changed, key, close: invalidate, ready: () => !!pair }
}
