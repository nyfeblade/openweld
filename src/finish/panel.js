import { validate } from '../engine.js'
import { production } from '../studio/plan.js'
import { wav } from '../studio/audio.js'
import { timeline, summary } from './timeline.js'
import { captionFile, parseCaptions, timecode } from './captions.js'
import { compositor, finishMovie } from './movie.js'
import { packEdit, openEdit } from './bundle.js'

export function finishPanel({ doc, esc, saveFile }) {
  const root = document.createElement('dialog')
  root.id = 'owFinish'
  root.setAttribute('aria-label', 'Finish film')
  const $ = (s) => root.querySelector(s)
  const button = (id, label, extra = '') =>
    `<button type="button" data-act="${id}" ${extra}>${label}</button>`
  const opt = (v, label, current) =>
    `<option value="${v}" ${v === current ? 'selected' : ''}>${label}</option>`
  const label = (text, content) => `<label>${text}${content}</label>`
  const number = (key, name, v, step = 0.1) =>
    label(name, `<input type="number" step="${step}" data-prop="${key}" value="${esc(v)}">`)
  const name = doc.name.replace(/[^A-Za-z0-9_-]+/g, '-')
  const row = (d) => ({
    title: d.name,
    in: 0,
    out: d.production.seconds,
    dissolve: 0,
    gain: 0,
    fadeIn: 0.008,
    fadeOut: 0.018,
  })
  const current = doc.production ? doc : { ...doc, production: production(doc, { tracks: [] }) }
  let docs = [current],
    pictures = [null],
    spec = {
      fps: 24,
      width: 1920,
      height: 1080,
      reels: [row(current)],
      captionMode: 'track',
      language: 'eng',
      captions: '',
      master: { target: -16, ceiling: -1.5, enabled: true },
    }
  let index = 0,
    tab = 'Assembly',
    frame = 0,
    cut,
    stage,
    rendering = false,
    refresh = false,
    busy = false,
    cancel = false,
    worker,
    abortMix,
    print,
    ctx,
    source,
    dirty = false
  root.innerHTML = `<header><b>Finish film</b><span class="owTag">OPENWELD</span><span class="owSpace"></span>${button('open', 'Open edit')}${button('save', 'Save edit')}${button('close', '×', 'aria-label="Close"')}</header>
 <div class="owGrid">
 <section class="owMonitor">
 <div class="owRow"><strong id="owChapter"></strong><div class="owSpace"></div><span id="owDetails"></span></div>
 <div id="owScreen"></div>
 <div id="owChapters"></div>
 <input id="owSeek" type="range" min="0" step="1" value="0" aria-label="Playhead">
 <div class="owRow">${button('play', 'Play')}${button('back', '‹', 'title="Previous frame"')}${button('next', '›', 'title="Next frame"')}<span class="owSpace"></span><output id="owClock"></output></div>
 <div class="owRow"><b>Delivery</b><span class="owSpace"></span><select aria-label="Resolution" id="owSize">${[640, 1280, 1920, 3840].map((n) => opt(n, (n * 9) / 16 + 'p', 1920)).join('')}</select><select aria-label="Frame rate" id="owFps">${[24, 25, 30, 48, 50, 60].map((n) => opt(n, n + ' fps', 24)).join('')}</select></div>
 <div id="owNotes"></div>
 </section>
 <section class="owEdit">
 <nav>${['Assembly', 'Captions', 'Master'].map((t) => button(t, t)).join('')}</nav>
 <div id="owTools"></div>
 </section></div>
 <footer><div id="owStatus" role="status"></div><span class="owSpace"></span>${button('cancel', 'Cancel', 'hidden')}
 <select id="owFormat" aria-label="Export format"><option value="mp4">MP4 · Video</option><option value="wav">WAV · Stereo 24-bit</option><option value="srt">SRT · Captions</option><option value="vtt">WebVTT · Captions</option><option value="json">Master report</option></select>${button('export', 'Export', 'class="owPrimary"')}</footer>`
  document.body.append(root)
  root.showModal()
  function status(msg, err = false) {
    $('#owStatus').textContent = msg
    $('#owStatus').classList.toggle('owError', err)
  }
  function showError(e) {
    status(e.name === 'AbortError' ? 'Cancelled' : e.message, e.name !== 'AbortError')
  }
  function body() {
    const r = spec.reels[index],
      m = spec.master
    for (const el of root.querySelectorAll('nav button'))
      el.setAttribute('aria-pressed', el.dataset.act === tab)
    if (tab === 'Assembly') {
      $('#owTools').innerHTML =
        `<div class="owRow"><b>${docs.length} ${docs.length === 1 ? 'reel' : 'reels'}</b><span class="owSpace"></span>${button('import', '+ Add projects')}</div>
    <div class="owReels">${spec.reels.map((x, i) => button('reel-' + i, `<span>${String(i + 1).padStart(2, '0')}</span><strong>${esc(x.title)}</strong><small>${(x.out - x.in).toFixed(2)} s</small>`, `aria-pressed="${i === index}"`)).join('')}</div>
    <div class="owRow">${button('up', '↑', 'aria-label="Move earlier"')}${button('down', '↓', 'aria-label="Move later"')}${button('dup', 'Duplicate')}<div class="owSpace"></div>${button('remove', 'Remove', docs.length === 1 ? 'disabled' : '')}</div>
    <div class="owFields"><label class="owWide">Chapter title<input data-prop="title" value="${esc(r.title)}"></label>
    ${number('in', 'In · s', r.in, 0.01)}${number('out', 'Out · s', r.out, 0.01)}
    ${index ? number('dissolve', 'Dissolve in · s', r.dissolve, 0.01) : '<span>First reel · straight in</span>'}
    ${number('gain', 'Gain · dB', r.gain)}${number('fadeIn', 'Audio fade in · s', r.fadeIn, 0.001)}${number('fadeOut', 'Audio fade out · s', r.fadeOut, 0.001)}
    </div><p>Source · ${esc(docs[index].name)} / ${docs[index].production.seconds} s</p>
    <div class="owRow">${button('picture', pictures[index] ? 'Replace MP4' : 'Reuse rendered MP4')}${pictures.some(Boolean) ? button('clear', 'Clear all') : ''}</div><p>${pictures[index] ? esc(pictures[index].name) + ' · ' : ''}Optional for full reels at matching size and rate. Edits save the source projects. Preview uses the source scene.</p>`
      const picked = $('.owReels [aria-pressed=true]')
      picked.parentNode.scrollTop = Math.max(0, picked.offsetTop - picked.parentNode.offsetTop - 36)
    } else if (tab === 'Captions') {
      $('#owTools').innerHTML = `<div class="owFields"><label>On video<select data-prop="captionMode">${[
        ['track', 'Selectable'],
        ['burn', 'Burn in'],
        ['off', 'Off'],
      ]
        .map(([v, t]) => opt(v, t, spec.captionMode))
        .join('')}</select></label>
    <label>Language<input data-prop="language" maxlength="3" value="${esc(spec.language)}"></label>
    <label class="owWide">Reel captions<select data-prop="source">${opt('project', 'From project', r.captions === undefined ? 'project' : '')}${opt('dialogue', 'From dialogue cue text', r.captions)}${opt('none', 'Off', Array.isArray(r.captions) ? 'none' : '')}</select></label></div>
    <p>Reel ${index + 1} · ${esc(r.title)}. Reel captions follow trims and reordering. Use the assembly list to select another reel.</p>
    <div class="owRow"><b>Whole film</b><span class="owSpace"></span>${button('subs', 'Import SRT / VTT')}</div>
    <textarea id="owText" aria-label="Whole film captions" placeholder="00:00:01,000 --> 00:00:03,000&#10;Caption text" spellcheck="false">${esc(spec.captions)}</textarea>
    <div class="owRow">${button('add', '+ At playhead')}${button('apply', 'Check timing')}</div><p>Whole film times stay fixed. Leave a blank line between cues.</p>`
    } else {
      const meter = print?.report
      const level = (x) => (x == null ? '—' : x.toFixed(1))
      $('#owTools').innerHTML =
        `<div class="owRow"><b>Stereo master</b><div class="owSpace"></div><span>48 kHz</span></div>
    <label class="owSwitch"><input type="checkbox" data-prop="enabled" ${m.enabled ? 'checked' : ''}> Normalize and limit</label>
    <div class="owFields">${number('target', 'Target · LUFS', m.target)}${number('ceiling', 'Ceiling · dBTP', m.ceiling)}</div>
    <p>Measure the complete cut, including crossfades. Limiting reserves 0.4 dB for AAC encoding.</p>
    ${button('meter', 'Measure mix', 'class="owPrimary"')}
    <div class="owMeters"><span></span><span>Input</span><span>Output</span>${[
      ['LUFS', 'lufs'],
      ['dBTP', 'truePeak'],
    ]
      .map(
        ([label, key]) =>
          `<span>${label}</span><b>${level(meter?.input[key])}</b><b>${level(meter?.output[key])}</b>`,
      )
      .join('')}</div>
    ${meter ? `<p>Gain ${meter.gainDb} dB · Peak reduction ${meter.maxReductionDb} dB</p><p>${esc(meter.notes.join(' '))}</p>` : '<p>Play or measure to see the loudness and true peak before encoding.</p>'}`
    }
  }

  function pause() {
    if (source) {
      source.onended = null
      source.stop()
      source.disconnect()
      source = null
    }
    $('[data-act=play]').textContent = 'Play'
  }
  async function preview() {
    refresh = true
    if (rendering) return
    rendering = true
    try {
      while (refresh && root.open && cut) {
        refresh = false
        if (!stage) {
          stage = compositor(cut, (i) => docs[i], 640)
          $('#owScreen').replaceChildren(stage.canvas)
        }
        const old = stage
        try {
          await old.frameAt(frame, true)
        } finally {
          if (old !== stage || !root.open) old.close()
        }
      }
    } catch (e) {
      showError(e)
    } finally {
      rendering = false
    }
  }
  function seek(f) {
    if (!cut) return
    frame = Math.min(cut.frames - 1, Math.max(0, f))
    const t = frame / cut.fps
    $('#owSeek').value = frame
    $('#owSeek').style.setProperty('--fill', (100 * frame) / Math.max(1, cut.frames - 1) + '%')
    $('#owChapter').textContent = cut.chapters.findLast((x) => x.time <= t).title
    $('#owClock').textContent = timecode(t, true) + ' / ' + timecode(cut.seconds, true)
    preview()
  }
  function recut(changed = true, jump = false) {
    pause()
    if (changed) dirty = true
    print = null
    if (!rendering) stage?.close()
    stage = null
    cut = null
    $('#owDetails').textContent = ''
    $('#owNotes').textContent = ''
    $('#owChapters').replaceChildren()
    $('#owScreen').replaceChildren()
    try {
      cut = timeline(spec, docs)
      $('#owFps').value = cut.fps
      $('#owSize').value = cut.width
      $('#owSeek').max = cut.frames - 1
      $('#owChapters').innerHTML = cut.chapters
        .map((c, i) => {
          const duration = (cut.chapters[i + 1]?.time ?? cut.seconds) - c.time
          return button('chapter-' + i, esc(c.title), `style="flex:${duration} 1 0" title="${esc(c.title)}"`)
        })
        .join('')
      $('#owDetails').textContent =
        `${cut.frames} frames  ·  ${cut.captions.length} caption${cut.captions.length === 1 ? '' : 's'}`
      $('#owNotes').textContent = cut.warnings.join('  ')
      status(cut.copy ? 'Using cached video for export' : 'Ready')
      seek(jump ? Math.ceil(cut.chapters[index].time * cut.fps) : frame)
    } catch (e) {
      showError(e)
    }
  }
  function measure() {
    if (print) return print
    const url = URL.createObjectURL(new Blob([document.getElementById('openweld-recordings')?.textContent??'',__AUDIO_SOURCE__], { type: 'text/javascript' }))
    return new Promise((resolve, reject) => {
      worker = new Worker(url)
      abortMix = () => reject(new DOMException('Cancelled', 'AbortError'))
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error))
        else if (data.total)
          status(
            data.progress === data.total
              ? 'Measuring master…'
              : `Mixing reel ${data.progress + 1} of ${data.total}…`,
          )
        else {
          print = data
          resolve(print)
        }
      }
      worker.onerror = () => reject(Error('Could not mix the reels. Try a shorter cut.'))
      worker.postMessage({ finish: { cut, docs } })
    }).finally(() => {
      worker?.terminate()
      worker = null
      abortMix = null
      URL.revokeObjectURL(url)
    })
  }
  async function run(task) {
    busy = true
    cancel = false
    pause()
    $('#owFormat').disabled = true
    $('header').inert = $('.owGrid').inert = true
    $('[data-act=export]').hidden = true
    $('[data-act=cancel]').hidden = false
    try {
      await task()
    } finally {
      busy = false
      $('#owFormat').disabled = false
      $('header').inert = $('.owGrid').inert = false
      $('[data-act=export]').hidden = false
      $('[data-act=cancel]').hidden = true
      if (tab === 'Master') body()
    }
  }
  async function play() {
    ctx ??= new AudioContext({ sampleRate: 48000 })
    await ctx.resume()
    const { audio } = await measure()
    if (cancel) return
    if (frame === cut.frames - 1) seek(0)
    const buffer = ctx.createBuffer(2, audio.length / 2, 48000)
    for (let i = 0; i < 2; i++) {
      const channel = buffer.getChannelData(i)
      for (let j = 0; j < channel.length; j++) channel[j] = audio[j * 2 + i]
    }
    const node = (source = ctx.createBufferSource())
    node.buffer = buffer
    node.connect(ctx.destination)
    const start = ctx.currentTime,
      offset = frame / cut.fps
    node.onended = () => {
      if (source === node) {
        pause()
        seek(cut.frames - 1)
      }
    }
    node.start(start, offset)
    $('[data-act=play]').textContent = 'Pause'
    status('Preview · 360p')
    function tick() {
      if (source !== node) return
      const f = Math.floor((ctx.currentTime - start + offset) * cut.fps)
      if (f !== frame) seek(f)
      requestAnimationFrame(tick)
    }
    tick()
  }
  async function output() {
    const fmt = $('#owFormat').value
    const file = name + '-master.' + fmt
    if (fmt === 'srt' || fmt === 'vtt') {
      if (!cut.captions.length) throw Error('Add captions first')
      saveFile(file, captionFile(cut.captions, fmt), 'text/plain;charset=utf-8')
    } else {
      const { audio, report } = await measure()
      if (cancel) return
      if (fmt === 'json') saveFile(file, JSON.stringify(summary(cut, report), null, 2), 'application/json')
      else if (fmt === 'wav') saveFile(file, wav(audio), 'audio/wav')
      else {
        status(cut.copy ? 'Joining reels…' : 'Preparing frames…')
        if (!rendering) stage?.close()
        stage = null
        try {
          const movie = await finishMovie(
            cut,
            audio,
            (i) => docs[i],
            (i) => pictures[i],
            {
              cancelled: () => cancel,
              progress: (n, total) =>
                status(`Rendering ${n} / ${total}  ·  ${Math.round((100 * n) / total)}%`),
            },
          )
          if (cancel) return
          saveFile(file, movie, 'video/mp4')
        } finally {
          preview()
        }
      }
    }
    status('Saved ' + file)
  }
  function choose(accept, receive, multiple = false) {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.onchange = async () => {
      try {
        if (input.files.length) await receive([...input.files])
      } catch (e) {
        showError(e)
      }
    }
    input.click()
  }
  function discard() {
    return !dirty || confirm('Discard unsaved changes to this edit? The source projects stay unchanged.')
  }
  function select(i) {
    index = i
    pause()
    if (cut) seek(Math.ceil(cut.chapters[i].time * cut.fps))
    body()
  }
  async function act(a) {
    if (a === 'cancel') {
      cancel = true
      abortMix?.()
      status('Cancelling…')
      return
    }
    if (busy) return
    if (a === 'close') {
      if (discard()) root.close()
      return
    }
    if (a === 'open')
      return choose('.zip', async ([file]) => {
        if (!discard()) return
        if (file.size > 512 * 1024 ** 2) throw Error('Choose an edit ZIP under 512 MB')
        const loaded = openEdit(new Uint8Array(await file.arrayBuffer()))
        spec = loaded.spec
        docs = loaded.docs
        pictures = docs.map(() => null)
        index = 0
        dirty = false
        tab = 'Assembly'
        body()
        recut(false, true)
      })
    if (a === 'import')
      return choose(
        '.json',
        async (files) => {
          if (files.length + docs.length > 64) throw Error('Use at most 64 reels')
          const newDocs = []
          for (const file of files) {
            if (file.size > 160 * 1024 ** 2) throw Error('Choose projects under 160 MB')
            const d = JSON.parse(await file.text())
            validate(d)
            if (!d.production) throw Error('Open Sound and save a production for ' + file.name)
            newDocs.push(d)
          }
          index = docs.length
          docs.push(...newDocs)
          pictures.push(...newDocs.map(() => null))
          spec.reels.push(...newDocs.map(row))
          body()
          recut(true, true)
        },
        true,
      )
    if (a === 'picture')
      return choose('.mp4', async ([f]) => {
        pictures[index] = f
        spec.reels[index].picture = f.name
        body()
        recut()
      })
    if (a === 'subs')
      return choose('.srt,.vtt', async ([f]) => {
        if (f.size > 2e6) throw Error('Use a caption file under 2 MB')
        const text = captionFile(parseCaptions(await f.text()))
        if (spec.captions && !confirm('Replace the whole film captions?')) return
        spec.captions = text
        body()
        recut()
      })
    if (a === 'clear') {
      for (const r of spec.reels) delete r.picture
      pictures.fill(null)
      body()
      recut()
      return
    }
    if (['Assembly', 'Captions', 'Master'].includes(a)) {
      tab = a
      body()
      return
    }
    if (a.startsWith('chapter-') || a.startsWith('reel-')) return select(+a.split('-')[1])
    if (['up', 'down', 'remove', 'dup'].includes(a)) {
      const i = index
      if (a === 'dup' && docs.length >= 64) throw Error('Up to 64 reels')
      index = a === 'up' ? i - 1 : a === 'down' || a === 'dup' ? i + 1 : Math.min(i, docs.length - 2)
      if (index < 0 || (index >= docs.length && a !== 'dup')) {
        index = i
        return
      }
      for (const arr of [docs, spec.reels, pictures]) {
        if (a === 'dup') arr.splice(index, 0, arr === spec.reels ? { ...arr[i] } : arr[i])
        else if (a === 'remove') arr.splice(i, 1)
        else [arr[index], arr[i]] = [arr[i], arr[index]]
      }
      spec.reels[0].dissolve = 0
      body()
      recut(true, true)
      return
    }
    if (a === 'apply') {
      recut(false)
      return
    }
    if (!cut) throw Error('Correct the edit settings or caption timing first')
    if (a === 'add') {
      const t = frame / cut.fps
      spec.captions = captionFile([
        ...parseCaptions(spec.captions),
        { start: t, end: Math.min(cut.seconds, t + 2), text: 'New caption' },
      ])
      const field = $('#owText')
      field.value = spec.captions
      field.focus()
      const p = field.value.lastIndexOf('New caption')
      field.setSelectionRange(p, p + 11)
      recut()
    }
    if (a === 'save') {
      saveFile(name + '.edit.zip', packEdit(spec, docs), 'application/zip')
      status('Saved edit with source projects')
      dirty = false
    }
    if (a === 'back' || a === 'next') {
      pause()
      seek(frame + (a === 'back' ? -1 : 1))
    }
    if (a === 'meter')
      await run(async () => {
        await measure()
        status('Measured complete mix')
      })
    if (a === 'play') {
      if (source) pause()
      else await run(play)
    }
    if (a === 'export') await run(output)
  }
  root.onclick = (e) => {
    const id = e.target.closest('[data-act]')?.dataset.act
    if (id) act(id).catch(showError)
  }
  root.oninput = ({ target: t }) => {
    if (t.id === 'owSeek') {
      pause()
      seek(t.valueAsNumber)
    }
    if (t.id === 'owText') {
      spec.captions = t.value
      dirty = true
    }
  }
  root.onchange = ({ target: t }) => {
    const key = t.dataset.prop
    const v = t.type === 'number' ? t.valueAsNumber : t.type === 'checkbox' ? t.checked : t.value
    if (t.id === 'owSize') {
      spec.width = +v
      spec.height = (+v * 9) / 16
    } else if (t.id === 'owFps') spec.fps = +v
    else if (t.id === 'owText') spec.captions = v
    else if (key === 'source') {
      if (v === 'project') delete spec.reels[index].captions
      else spec.reels[index].captions = v === 'none' ? [] : 'dialogue'
    } else if (['language', 'captionMode'].includes(key)) spec[key] = v
    else if (['target', 'ceiling', 'enabled'].includes(key)) spec.master[key] = v
    else if (key) spec.reels[index][key] = v
    else return
    recut()
    if (key === 'title' || key === 'in' || key === 'out') {
      const el = $('.owReels [aria-pressed=true]'),
        r = spec.reels[index]
      el.querySelector('strong').textContent = r.title
      el.querySelector('small').textContent = (r.out - r.in).toFixed(2) + ' s'
    }
    if (tab === 'Master') {
      for (const note of root.querySelectorAll('.owMeters ~ p')) note.remove()
      for (const meter of root.querySelectorAll('.owMeters b')) meter.textContent = '—'
    }
  }
  root.onkeydown = (e) => e.stopPropagation()
  root.oncancel = (e) => {
    e.preventDefault()
    act(busy ? 'cancel' : 'close').catch(showError)
  }
  root.onclose = () => {
    pause()
    stage?.close()
    ctx?.close()
    root.remove()
  }
  body()
  recut(false)
}
