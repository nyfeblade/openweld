import { controls, fixed, mobile, neutral, clamp } from './cranium.js'
import { raster, trackPins, compareRender } from './landmarks.js'
import { refinePortrait } from './refinePortrait.js'
import { reconstruct } from './reconstruct.js'
import { renderPortrait } from './portraitRender.js'

async function decode(uri) {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(uri)) throw Error('Use JPEG, PNG or WebP photos')
  const img = new Image()
  img.src = uri
  await img.decode()
  return raster(img)
}
function read(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}
const directions = [
  'Right',
  'Lower right',
  'Bottom',
  'Lower left',
  'Left',
  'Upper left',
  'Top',
  'Upper right',
]
const features = [...fixed, ...mobile]
const curves = ['Left upper', 'Left lower', 'Right upper', 'Right lower']
const settings = [
  ...controls.map((name, i) => [name, -1, 1, 0]),
  ['Pupil radius', 0.15, 0.86, 0.55],
  ['Hair length', 0, 2, 1],
  ['Hair density', 0, 2, 1],
  ['Gravity', 0, 1, 0.14],
]
const keys = ['pupil', 'growth', 'density', 'gravity']
function startCamera(v) {
  const a = v.pixels['Left outer'],
    b = v.pixels['Right outer']
  if (!a || !b) return
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (d < 5) return
  const k = 6.3 / d
  v.seed[2] = (180 * Math.atan2(b[1] - a[1], b[0] - a[0])) / Math.PI
  v.seed[3] = ((v.width - a[0] - b[0]) * k) / 2 - 4 * Math.sin((v.seed[0] * Math.PI) / 180)
  v.seed[4] = ((a[1] + b[1] - v.height) * k) / 2 - 4 * Math.sin((v.seed[1] * Math.PI) / 180)
  v.seed[5] = k * v.width
  v.seed[6] = Math.max(48, v.seed[5] * 2.5)
}
export function reconstructionPanel({ state, modal, commit }) {
  const source = state.reconstruction
  const views = source
    ? source.annotations.map((a, i) => ({ ...structuredClone(a), image: state.portrait.views[i].image }))
    : []
  const images = [],
    cfg = { offset: neutral(), ...structuredClone(source?.settings || {}) }
  let i = 0,
    doc = source ? state : null,
    busy = false,
    render,
    metric,
    dirty = false
  modal(
    'Feline reconstruction',
    `
    <div id="owfit" class="headfit">
      <div class="fitbar"><button id="headAdd" class="border">Add photos</button><input id="headFiles" hidden type=file multiple accept="image/jpeg,image/png,image/webp">
        <select id="headView" aria-label="Reference photo"></select><button id="headRemove">Remove</button>
        <label><input type=checkbox id="headCheck">Check only</label><span class="grow"></span>
        <label><input type="checkbox" id="headAuto" checked>Refine colour</label><button class="primary" id="headBuild">Reconstruct</button>
      </div>
      <div class="fitbar fitnumbers" id="headStats" aria-live="polite">Add two or more face photos from different angles.</div>
      <div class="fitpair">
        <figure><figcaption>Photograph</figcaption><canvas id="headPhoto"></canvas></figure>
        <figure><figcaption id="headLabel">3D preview</figcaption><canvas id="headModel"></canvas></figure>
      </div>
      <div class="fitbar"><label>Mark<select id="headPin"></select></label><button id="headClear">Undo mark</button>
        <button id="headTrack" class="border">Track from previous</button>
        <span class="grow"></span><label>Yaw<input id="headYaw" type=number step=5></label><label>Pitch<input id="headPitch" type=number step=5></label>
      </div>
      <div class="fitbar">
        <label><input id="headPins" type=checkbox checked>Points</label>
        <label><input id="headHeat" type=checkbox>Edge differences</label>
        <label><input id="headClay" type=checkbox>Clay</label>
        <label>Orbit<select id="headOrbit"><option value="0">Matched</option><option value="-30">−30°</option><option value="30">+30°</option><option value="60">+60°</option></select></label>
        <span class="grow"></span><button class="border" id="headReport">Export comparison data</button>
      </div>
      <details id="headSculpt"><summary>Shape, eyes and fur</summary><div id="headFields"></div></details>
      <details id="headHelp"><summary>Marking guide</summary>
        <p>Left and right refer to the picture as you see it. Mark both eye corners on each side, the bottom of the nose and both nostrils. Add the chin, mouth, whisker pads, pupil centres, lid edges and ear tips where visible. Ear inside and outside mark the rim where the ear meets the head. To trace the eyelids, choose a lid under Trace and click along it from the inner corner toward the outer corner, excluding the corners themselves. Choose an outline direction to mark the fur boundary. Skip hidden points.</p>
        <p>Positive yaw places the camera on the right of the picture-facing head. Positive pitch looks down. Use tracking only between nearby frames. Check amber suggestions before fitting. Check views estimate their own camera and use the first pose. A lower pixel error measures agreement with the marks. Edge and tone correlations range from −1 to 1 and depend on light and focus.</p>
      </details>
      <p>Opening the result replaces the active scene in this tab and can be undone. Save a copy to keep it. Project files include all reference photos.</p>
    </div>`,
    () => {
      if (!doc || dirty || busy) throw Error('Reconstruct first')
      if (doc !== state) commit(doc, 'Reconstructed head', true)
    },
    'Open result',
    true,
  )
  const dialog = document.querySelector('#dialog')
  dialog.style.width = 'min(1080px,96vw)'
  const panel = dialog.querySelector('#owfit')
  const el = (id) => panel.querySelector('#head' + id),
    pin = el('Pin')
  const status = (s) => (el('Stats').textContent = s)
  const active = () => views[i]
  function controlsState() {
    const have = !!active()
    for (const key of ['View', 'Remove', 'Check', 'Clear', 'Pin', 'Yaw', 'Pitch'])
      el(key).disabled = !have || busy
    el('Build').disabled = busy || views.filter((v) => !v.check).length < 2
    el('Track').disabled = busy || !i
    el('Add').disabled = el('Auto').disabled = busy
    el('Report').disabled = !doc || dirty || busy
    if (!panel.isConnected) return
    dialog.querySelector('[data-do=confirm]').disabled = !doc || dirty || busy
    for (const e of dialog.querySelectorAll('#headFields input,#headOrbit,#headClay')) e.disabled = busy
  }
  function safe(fn) {
    return async (e) => {
      if (busy) return
      busy = true
      controlsState()
      try {
        await fn(e)
      } catch (err) {
        if (panel.isConnected) dialog.querySelector('#modalerr').textContent = err.message
        status('Check the photos and marks.')
      } finally {
        busy = false
        controlsState()
      }
    }
  }
  function update() {
    const v = active(),
      k = pin.value
    el('View').replaceChildren(
      ...views.map((a, j) => new Option(j + 1 + ' · ' + a.name + (a.check ? ' · check' : ''), j)),
    )
    el('View').value = String(i)
    el('Yaw').value = v?.seed[0] ?? 0
    el('Pitch').value = v?.seed[1] ?? 0
    el('Check').checked = !!v?.check
    pin.replaceChildren(
      ...features.map((name) => new Option((v?.pixels[name] ? '● ' : '○ ') + name, name)),
      ...curves.map((name, j) => new Option('Trace · ' + name + ' lid', '@' + j)),
      ...directions.map((n, j) => new Option('Outline · ' + n, '#' + j)),
    )
    if (k) pin.value = k
    controlsState()
  }
  function draw() {
    const v = active(),
      image = images[i]
    if (!v || !image) {
      for (const key of ['Photo', 'Model']) el(key).width = 300
      if (!v) status('Add two or more face photos from different angles.')
      return
    }
    const a = el('Photo'),
      b = el('Model')
    for (const canvas of [a, b]) {
      canvas.width = v.width
      canvas.height = v.height
    }
    const ctx = a.getContext('2d'),
      other = b.getContext('2d')
    ctx.putImageData(image, 0, 0)
    if (render) other.drawImage(render, 0, 0)
    if (metric && el('Heat').checked) {
      const c = document.createElement('canvas')
      c.width = v.width
      c.height = v.height
      c.getContext('2d').putImageData(new ImageData(metric.heat, v.width, v.height), 0, 0)
      other.drawImage(c, 0, 0)
    }
    const report = doc?.reconstruction.fit.views[i]
    const count = Object.keys(v.pixels).length
    el('Label').textContent = !render ? 'Waiting for fit' : el('Clay').checked ? 'Clay geometry' : '3D render'
    if (report && render) {
      const fmt = (x) => (x == null ? '–' : x.toFixed(1))
      const score = metric
        ? '   ·   Tone ' + metric.luma.toFixed(2) + '   ·   Edges ' + metric.gradient.toFixed(2)
        : ''
      status(
        (v.check ? 'Check only' : 'Fit') +
          '   ·   Pins ' +
          fmt(report.before.pins) +
          ' → ' +
          fmt(report.after.pins) +
          ' px   ·   Muzzle ' +
          fmt(report.after.focus) +
          ' px   ·   Outline ' +
          fmt(report.after.contour) +
          ' px' +
          score,
      )
    } else
      status(
        count +
          ' marks   ·   ' +
          v.edges.length +
          ' outline points   ·   Click the photograph to mark ' +
          pin.selectedOptions[0]?.textContent,
      )
    if (!el('Pins').checked) return
    const r = Math.max(v.width, v.height) / 125
    function dot(g, x, y, col) {
      g.lineWidth = r * 0.52
      g.strokeStyle = col
      g.shadowColor = '#000'
      g.shadowBlur = r * 0.5
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.stroke()
    }
    for (const [key, p] of Object.entries(v.pixels))
      dot(ctx, p[0], p[1], key === pin.value ? '#70f7bd' : p[2] < 0.6 ? '#ffd370' : 'white')
    for (const curve of v.aperture || [])
      for (const line of Object.values(curve || {})) for (const [x, y] of line) dot(ctx, x, y, '#ffa88a')
    for (const [x, y] of v.edges) dot(ctx, x, y, '#b4d6ff')
    if (render && !+el('Orbit').value)
      for (const p of report.after.rows) {
        dot(other, ...p.pixel, p.error > r ? '#ff8d71' : '#75e2c0')
        other.beginPath()
        other.moveTo(...p.pixel)
        other.lineTo(...p.target)
        other.stroke()
      }
  }
  function invalidate() {
    dirty = true
    render = metric = null
    dialog.querySelector('#modalerr').textContent = ''
    update()
    draw()
  }
  function show() {
    render = metric = null
    if (doc && !dirty && active()) {
      const yaw = +el('Orbit').value,
        clay = el('Clay').checked
      render = renderPortrait(doc, i, { yaw, clay })
      if (!yaw) metric = compareRender(images[i], raster(render))
    }
    update()
    draw()
  }
  const history = []
  const remember = () =>
    history.push([
      active(),
      structuredClone(active().pixels),
      structuredClone(active().edges),
      structuredClone(active().aperture),
    ])
  el('Add').onclick = () => el('Files').click()
  el('Files').onchange = safe(async (e) => {
    const files = [...e.target.files]
    e.target.value = ''
    if (!files.length) return
    if (files.length + views.length > 8 || files.some((f) => f.size > 14000000))
      throw Error('Choose up to eight images under 14 MB each')
    const pending = []
    for (const f of files) {
      const uri = await read(f),
        im = await decode(uri)
      pending.push([
        {
          image: uri,
          name: f.name,
          width: im.width,
          height: im.height,
          pixels: {},
          edges: [],
          seed: [views.length + pending.length ? 25 : -25, 18, 0, 0, 0, 17, 63],
        },
        im,
      ])
    }
    i = views.length
    for (const [v, img] of pending) {
      views.push(v)
      images.push(img)
    }
    pin.value = features[0]
    invalidate()
  })
  el('Remove').onclick = () => {
    views.splice(i, 1)
    images.splice(i, 1)
    i = Math.max(0, i - 1)
    history.length = 0
    invalidate()
  }
  el('View').onchange = safe((e) => {
    i = +e.target.value
    show()
  })
  el('Photo').onclick = (e) => {
    if (busy || !active()) return
    const v = active(),
      rect = e.target.getBoundingClientRect()
    const x = (v.width * (e.clientX - rect.left)) / rect.width,
      y = (v.height * (e.clientY - rect.top)) / rect.height
    remember()
    if (pin.value.startsWith('@')) {
      const k = +pin.value.slice(1)
      const curve = (v.aperture ??= [{}, {}])[k >> 1]
      const line = (curve[k % 2 ? 'lower' : 'upper'] ??= [])
      if (line.length < 30) line.push([x, y])
    } else if (pin.value.startsWith('#')) {
      const t = (+pin.value.slice(1) * Math.PI) / 4
      v.edges.push([x, y, Math.cos(t), Math.sin(t)])
    } else {
      v.pixels[pin.value] = [x, y]
      const k = features.indexOf(pin.value)
      if (k + 1 < features.length) pin.value = features[k + 1]
    }
    invalidate()
  }
  el('Clear').onclick = () => {
    const k = history.findLastIndex((a) => a[0] === active())
    if (k < 0) {
      if (pin.value.startsWith('#')) active().edges.pop()
      else if (pin.value.startsWith('@')) {
        const j = +pin.value.slice(1)
        active().aperture?.[j >> 1]?.[j % 2 ? 'lower' : 'upper']?.pop()
      } else delete active().pixels[pin.value]
    } else {
      const [[v, pixels, edges, aperture]] = history.splice(k, 1)
      v.pixels = pixels
      v.edges = edges
      v.aperture = aperture
    }
    invalidate()
  }
  el('Track').onclick = safe(() => {
    const m = trackPins(images[i - 1], images[i], views[i - 1].pixels)
    remember()
    const prior = Object.keys(active().pixels).length
    active().pixels = { ...m, ...active().pixels }
    invalidate()
    status(Object.keys(active().pixels).length - prior + ' suggestions · Check amber marks before fitting.')
  })
  for (const [k, key] of ['Yaw', 'Pitch'].entries())
    el(key).onchange = (e) => {
      active().seed[k] = clamp(+e.target.value, -85, 85)
      invalidate()
    }
  el('Check').onchange = (e) => {
    active().check = e.target.checked
    invalidate()
  }
  el('Heat').onchange = el('Pins').onchange = pin.onchange = draw
  el('Clay').onchange = el('Orbit').onchange = safe(show)
  el('Build').onclick = safe(async () => {
    status('Matching cameras and building the surface…')
    dialog.querySelector('#modalerr').textContent = ''
    await new Promise((resolve) => setTimeout(resolve, 40))
    if (!el('Build')?.isConnected) return
    views.forEach(startCamera)
    const next = reconstruct(views, images, { ...cfg, passes: el('Auto').checked ? 2 : 0 })
    if (next.reconstruction.settings.passes) {
      status('Comparing rendered fur with each fit photo…')
      await new Promise((resolve) => setTimeout(resolve, 25))
      if (!el('Build')?.isConnected) return
      refinePortrait(next, images)
    }
    doc = next
    dirty = false
    el('Orbit').value = 0
    el('Pins').checked = false
    show()
  })
  settings.forEach(([name, min, max, def], j) => {
    const label = document.createElement('label'),
      input = document.createElement('input')
    input.type = 'number'
    input.step = '.05'
    input.min = min
    input.max = max
    const target = j < controls.length ? cfg.offset : cfg,
      key = j < controls.length ? j : keys[j - controls.length]
    input.value = target[key] ?? def
    input.onchange = () => {
      target[key] = clamp(+input.value, min, max)
      input.value = target[key]
      invalidate()
    }
    label.append(name, input)
    el('Fields').append(label)
  })
  el('Report').onclick = () => {
    const a = document.createElement('a')
    const blob = new Blob(
      [
        JSON.stringify(
          {
            fit: doc.reconstruction.fit,
            colourScores: doc.reconstruction.colourScores,
            view: i,
            comparison: metric && { luma: metric.luma, gradient: metric.gradient, samples: metric.n },
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    )
    a.href = URL.createObjectURL(blob)
    a.download = 'Face measurements.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  el('Auto').checked = cfg.passes !== 0
  el('Help').open = !source
  el('Pins').checked = !source
  update()
  safe(async () => {
    for (const v of views) images.push(await decode(v.image))
    show()
  })()
}
