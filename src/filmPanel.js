import { openFilm, formats } from './film.js'
import { player } from './filmAudio.js'
import { encodeFilm, canScore } from './mp4.js'
import { deriveParts } from './assembly.js'
import { applyOps } from './engine.js'

const $ = (s) => document.querySelector(s)
export function assemblyPanel({ s, source, model, modal, field, dropdown, line, esc, install, selected }) {
  let name = 'Exploded view',
    i = 2
  while (s.clips.some((c) => c.name === name)) name = 'Exploded view ' + i++
  const previous = source?.assembly
  const preset = previous?.parts ?? s.product?.parts
  const choices = [...(preset ? ['Designed layout'] : []), 'Radial', 'Stack X', 'Stack Y', 'Stack Z']
  const parents = [
    'Whole model',
    ...s.nodes.filter((n) => n.kind === 'group' && model.objects[n.id].children.length > 1).map((n) => n.id),
  ]
  const selectedParent = parents.includes(selected) && !preset ? selected : 'Whole model'
  modal(
    'Create exploded view',
    '<p>Move each part together with its children. The new clip separates the parts, holds, and puts them back.</p>' +
      '<div class="filmCells">' +
      line('Clip name', field('partName', name)) +
      line(
        'Duration (s)',
        field(
          'partSeconds',
          previous ? +(source.end / source.fps).toFixed(3) : 16,
          'type="number" min="2" max="180"',
        ),
      ) +
      line('Group', dropdown('partParent', parents, selectedParent)) +
      line('Layout', dropdown('partLayout', choices)) +
      line(
        'Separation ×',
        field('partDistance', previous?.distance ?? 1, 'type="number" step=".1" min=".05" max="20"'),
      ) +
      line(
        'Stagger (%)',
        field(
          'partLag',
          previous ? +(100 * previous.stagger).toFixed(2) : 22,
          'type="number" min="0" max="75"',
        ),
      ) +
      '</div>' +
      '<div class="partHead"><span></span><span>Part</span><span>Label and explanation</span><span>X</span><span>Y</span><span>Z</span></div><div id="partCards"></div><small>Offsets use the local X, Y and Z axes. Uncheck a part to leave it in place.</small>',
    () => {
      const parts = [...document.querySelectorAll('#partCards .partRow')]
        .filter((row) => row.querySelector('[type=checkbox]').checked)
        .map((row) => {
          const p = layout[+row.dataset.index]
          return {
            ...p,
            label: row.querySelector('.partLabel').value.trim() || p.id,
            caption: row.querySelector('.partCaption').value.trim(),
            offset: [...row.querySelectorAll('[type=number]')].map((x) => x.valueAsNumber),
          }
        })
      const op = {
        op: 'explode',
        fps: previous ? source.fps : 30,
        motion: previous?.motion,
        name: $('#partName').value.trim(),
        seconds: +$('#partSeconds').value,
        distance: +$('#partDistance').value,
        stagger: +$('#partLag').value / 100,
        parts,
      }
      install(applyOps(s, [op], { reuseGeometry: true }), op.name)
    },
    'Create animation',
    true,
  )
  let layout = []
  const refresh = () => {
    const style = $('#partLayout').value,
      par = $('#partParent')
    par.disabled = style === 'Designed layout'
    try {
      layout =
        style === 'Designed layout'
          ? preset
          : deriveParts(
              model,
              par.selectedIndex ? par.value : null,
              style === 'Radial' ? 'radial' : style.slice(-1).toLowerCase(),
            )
      $('#partCards').innerHTML = layout
        .map(
          ({ id, label, caption, offset }, i) =>
            '<div class="partRow" data-index="' +
            i +
            '">' +
            '<input aria-label="Move ' +
            esc(id) +
            '" type="checkbox" checked><strong title="' +
            esc(id) +
            '">' +
            esc(id) +
            '</strong>' +
            '<input class="partLabel" aria-label="Label" value="' +
            esc(label) +
            '">' +
            offset
              .map(
                (x, j) =>
                  '<input type="number" step="any" aria-label="' +
                  'XYZ'[j] +
                  ' offset" value="' +
                  esc(+x.toPrecision(7)) +
                  '">',
              )
              .join('') +
            '<input placeholder="One line about this part" class="partCaption" aria-label="Explanation" value="' +
            esc(caption || '') +
            '"></div>',
        )
        .join('')
      $('#modalerr').textContent = ''
    } catch (e) {
      $('#partCards').replaceChildren()
      $('#modalerr').textContent = e.message
    }
  }
  $('#partLayout').onchange = $('#partParent').onchange = refresh
  refresh()
}
export function filmPanel({ s, modal, field, dropdown, line, saveFile, current, create }) {
  const dialog = $('#dialog')
  const takes = s.clips.filter((c) => c.assembly)
  const initial = s.production
    ? ['Product spot', 'Explainer', 'Exploded view', 'Turntable', 'Director'][
        formats.indexOf(s.production.mode)
      ]
    : takes.length
      ? 'Explainer'
      : 'Turntable'
  modal(
    'Film preview',
    '<div class="filmTop">' +
      dropdown(
        'filmStyle',
        ['Product spot', 'Explainer', 'Exploded view', 'Turntable', 'Director'],
        initial,
      ) +
      '<select aria-label="Animation" id="filmClip"></select><button class="border" id="makeParts">New exploded view</button></div>' +
      '<div id="filmFrame">Preparing preview…</div>' +
      '<div class="filmTop"><button class="border" id="filmPlay">Play</button><input id="filmScrub" aria-label="Video position" type="range" min="0" max="1000" value="267"><output id="filmTime"></output></div>' +
      '<div class="filmCells">' +
      line('Title', field('filmTitle', s.product?.title ?? s.name)) +
      line(
        'Duration (s)',
        field(
          'filmSeconds',
          s.production?.seconds ?? (takes.length ? 34 : 12),
          'type="number" min="2" max="180"',
        ),
      ) +
      line(
        'Resolution',
        dropdown('filmSize', ['1280 × 720', '1920 × 1080', '2560 × 1440', '3840 × 2160'], '1920 × 1080'),
      ) +
      line(
        'Frame rate',
        dropdown('filmRate', ['24', '30', '48', '60'], s.production?.grade?.cinema ? '24' : '30'),
      ) +
      '</div>' +
      '<div class="filmTop"><label><input id="filmText" type="checkbox" checked> Titles and labels</label><span class="grow"></span><small id="filmStatus">H.264 · MP4</small><select aria-label="Soundtrack" id="filmSound"><option value="off">Silent</option><option value="score">Music + effects</option><option value="effects">Effects only</option></select></div>',
    async () => {
      pause()
      const settings = opts()
      if (encoding) return false
      encoding = true
      const area = $('#filmFrame'),
        status = $('#filmStatus')
      const controls = [...dialog.querySelectorAll('input,select,#filmPlay,#makeParts')]
      const wasDisabled = controls.map((x) => x.disabled)
      controls.forEach((x) => (x.disabled = true))
      let master
      try {
        status.textContent = 'Building full-size frames…'
        master = await openFilm(s, settings)
        if (cancelled) return false
        area.replaceChildren(master.canvas)
        const movie = await encodeFilm(master, {
          cancelled: () => cancelled,
          progress: (n, count) => {
            status.textContent = 'Encoding ' + n + ' of ' + count
            scrub.value = (n / count) * 1000
            scrub.style.setProperty('--fill', (100 * n) / count + '%')
            time.textContent = (n / settings.fps).toFixed(1) + ' / ' + settings.seconds + ' s'
          },
        })
        if (!cancelled)
          saveFile(
            (settings.title || 'OpenWeld').replace(/[^a-zA-Z0-9_-]+/g, '-') + '-' + settings.mode + '.mp4',
            movie,
            'video/mp4',
          )
      } catch (e) {
        if (cancelled) return false
        if (preview) area.replaceChildren(preview.canvas)
        status.textContent = 'Export stopped'
        throw e
      } finally {
        master?.close()
        encoding = false
        controls.forEach((x, i) => (x.disabled = wasDisabled[i]))
      }
    },
    'Save MP4',
    true,
  )
  const audio = player(),
    sound = $('#filmSound')
  const frame = $('#filmFrame'),
    style = $('#filmStyle'),
    clip = $('#filmClip'),
    play = $('#filmPlay'),
    scrub = $('#filmScrub'),
    time = $('#filmTime'),
    seconds = $('#filmSeconds')
  let preview = null,
    cancelled = false,
    playing = false,
    encoding = false,
    request = 0,
    raf = 0
  function pause() {
    playing = false
    audio.stop()
    cancelAnimationFrame(raf)
    play.textContent = 'Play'
  }
  function close() {
    pause()
    audio.close()
    cancelled = true
    preview?.close()
    preview = null
  }
  dialog.addEventListener('close', close, { once: true })
  function opts() {
    const [width, height] = $('#filmSize').value.split(' × ').map(Number)
    return {
      sound: sound.value,
      mode: formats[style.selectedIndex],
      clip: clip.value || undefined,
      seconds: +seconds.value,
      fps: +$('#filmRate').value,
      width,
      height,
      title: $('#filmTitle').value,
      labels: $('#filmText').checked,
    }
  }
  function paint() {
    const t = +scrub.value / 1000
    scrub.style.setProperty('--fill', t * 100 + '%')
    time.textContent = (t * Number(seconds.value)).toFixed(1) + ' / ' + seconds.value + ' s'
    preview?.draw(t)
  }
  async function load() {
    pause()
    const token = ++request
    try {
      $('#modalerr').textContent = ''
      preview?.close()
      preview = null
      frame.textContent = 'Preparing preview…'
      const product = await openFilm(s, { ...opts(), width: 864, height: 486 })
      if (token !== request || cancelled) {
        product.close()
        return
      }
      preview = product
      audio.prepare({ ...preview.options, sound: sound.value })
      frame.replaceChildren(preview.canvas)
      paint()
    } catch (e) {
      if (!cancelled && token === request) {
        frame.textContent = 'Choose a different style or create an exploded view.'
        $('#modalerr').textContent = e.message
      }
    }
  }
  function populate() {
    const orbit = style.selectedIndex === 3
    const directed = style.selectedIndex === 4
    const candidates = directed ? s.clips : orbit ? s.clips.filter((c) => !c.assembly) : takes
    clip.replaceChildren(...candidates.map((c) => new Option(c.name, c.name)))
    if (!candidates.length) clip.append(new Option('Automatic', ''))
    if (candidates.some((a) => a.name === s.production?.clip)) clip.value = s.production.clip
    else if (candidates.includes(current)) clip.value = current.name
    $('#filmText').disabled = orbit || directed
  }
  style.onchange = () => {
    populate()
    seconds.value = [16, 34, 16, 12, s.production?.seconds ?? 12][style.selectedIndex]
    scrub.value = [580, 267, 470, 175, 0][style.selectedIndex]
    load()
  }
  for (const control of [clip, seconds, $('#filmTitle'), $('#filmText')]) control.onchange = load
  scrub.oninput = () => {
    pause()
    paint()
  }
  play.onclick = () => {
    if (playing) {
      pause()
      return
    }
    if (!preview) return
    playing = true
    play.textContent = 'Pause'
    const fraction = +scrub.value >= 999 ? 0 : +scrub.value / 1000
    let start
    const begin = () => {
      if (!playing) return
      play.textContent = 'Pause'
      start = performance.now() - fraction * 1000 * Number(seconds.value)
      raf = requestAnimationFrame(tick)
    }
    const tick = (now) => {
      if (!playing) return
      scrub.value = (now - start) / Number(seconds.value)
      paint()
      if (+scrub.value >= 1000) pause()
      else raf = requestAnimationFrame(tick)
    }
    if (sound.value === 'off') begin()
    else {
      play.textContent = 'Starting…'
      audio.start(fraction, begin)
    }
  }
  sound.onchange = () => {
    pause()
    if (preview) audio.prepare({ ...preview.options, sound: sound.value })
  }
  if (s.production) sound.append(new Option('Studio mix', 'studio'))
  sound.disabled = true
  canScore().then((ok) => {
    if (cancelled || encoding) return
    if (!ok) {
      sound.title = 'This browser does not support AAC export'
      return
    }
    sound.disabled = false
    if (s.product || s.production) {
      sound.value = s.production ? 'studio' : 'score'
      sound.onchange()
    }
  })
  $('#makeParts').onclick = () => {
    close()
    dialog.removeEventListener('close', close)
    create(takes.find((c) => c.name === clip.value))
  }
  populate()
  load()
}
