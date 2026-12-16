import * as T from 'three'
import { applyPortrait, fitPortrait, matchedCamera, withPortraitPose } from './portrait.js'
import { captureCoat } from './capture.js'

function download(name, body) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }))
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function source(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(reader.result)
    reader.readAsDataURL(file)
  })
}
async function image(src) {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw Error('Choose a PNG, JPEG or WebP photo')
  const im = new Image()
  im.src = src
  await im.decode()
  return im
}
const degrees = 180 / Math.PI
const fmt = (x) => (x == null ? '–' : x.toFixed(1))
function initial(model, view, id) {
  const o = model.objects[id]
  const keys = Object.keys(o?.morphTargetDictionary || {}).slice(0, 24)
  return {
    unit: view.size / 10,
    center: view.center.toArray(),
    rotation: view.camera.quaternion.toArray(),
    outline: o?.isMesh ? [id] : [],
    points: {},
    controls: keys.map((k) => [k]),
    views: [],
  }
}
function seed(spec, cam, width, height) {
  const delta = cam.position
    .clone()
    .sub(new T.Vector3(...spec.center))
    .divideScalar(spec.unit)
  delta.applyQuaternion(cam.quaternion.clone().invert())
  const q = new T.Quaternion(...spec.rotation).invert().multiply(cam.quaternion)
  const a = new T.Euler().setFromQuaternion(q, 'YXZ')
  const d = Math.max(3, delta.z)
  return [
    a.y * degrees,
    -a.x * degrees,
    a.z * degrees,
    delta.x,
    delta.y,
    (d * 2 * Math.tan(cam.fov / (2 * degrees)) * width) / height,
    d,
  ]
}
function arrow(ctx, from, to, r) {
  const d = Math.hypot(from[0] - to[0], from[1] - to[1])
  ctx.strokeStyle = d < r * 1.3 ? '#60e6b5' : d < r * 3 ? '#ffc765' : '#ff755e'
  ctx.lineWidth = 0.6 * r
  ctx.beginPath()
  ctx.moveTo(...from)
  ctx.lineTo(...to)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(...to, r * 0.72, 0, 2 * Math.PI)
  ctx.fillStyle = ctx.strokeStyle
  ctx.fill()
}
export function portraitPanel({ state, view, modal, commit, selected, warn }) {
  const model = view.model
  const spec = structuredClone(state.portrait || initial(model, view, selected))
  let index = 0,
    result = spec.result,
    revision = 0,
    photo,
    rendered,
    renderCam,
    renderedWeights,
    colour
  delete spec.result
  const dialog = document.querySelector('#dialog')
  const current = () => spec.views[index]
  modal(
    'Photo fit',
    `
  <div id="owfit">
   <div class="fitbar">
     <button type="button" class="border" data-do="reconstruct">Build feline head</button>
     <select id="fitViews" aria-label="Reference"></select>
     <button id="fitAdd" type="button" class="border">Add photo</button>
     <input type="file" hidden id="fitFile" accept="image/jpeg,image/png,image/webp">
     <button type="button" id="fitRemove">Remove</button>
     <label><input type="checkbox" id="fitCheck"> Check only</label>
     <span class="grow"></span>
     <button type="button" class="primary" id="fitSolve">Fit cameras &amp; shape</button>
   </div>
   <div class="fitbar fitnumbers" id="fitNumbers" aria-live="polite"></div>
   <div class="fitpair">
     <figure><figcaption>Photograph</figcaption><canvas id="fitPhoto"></canvas></figure>
     <figure><figcaption id="fitLabel">Matched camera</figcaption><canvas id="fitModel"></canvas></figure>
   </div>
   <div class="fitbar">
     <label><input type="checkbox" id="fitPins" checked> Errors</label>
     <label><input type="checkbox" id="fitBefore"> Before fit</label>
     <label><input type="checkbox" id="fitLight" checked> Photo light</label>
     <label class="fitOpacity">Overlay <input type="range" min="0" max="100" value="0" id="fitAlpha"></label>
     <span class="grow"></span>
     <button type="button" id="fitReport" class="border">Export measurements</button>
   </div>
   <div id="fitMessage" aria-live="polite"></div>
   <details id="fitEdit"><summary>Landmarks and contours</summary>
    <p>Click the model to add a pin, then click its location on the photo. Choose the same pin in each view. Use six or more well-spaced pins per view. Skip hidden features. For contours, click an outer edge and select the outward direction.</p>
    <div class="fitbar">
      <select id="fitPoint" aria-label="Pin or contour"></select>
      <button type="button" id="fitClear">Clear point</button>
      <button type="button" id="fitSeed">Use viewport angle</button>
      <label>Yaw <input id="fitYaw" type="number" step="5"></label>
      <label>Pitch <input id="fitPitch" type="number" step="5"></label>
      <label>Roll <input id="fitRoll" type="number" step="5"></label>
    </div>
    <div class="fitbar">
     <select id="fitMesh" aria-label="Contour and texture mesh"></select>
     <button type="button" id="fitPigment" class="border">Sample colour &amp; light</button>
    </div>
   </details>
   <details><summary>Individual errors in pixels</summary><div id="fitTable"></div></details>
  </div>`,
    () => {
      if (!spec.views.length) {
        if (!state.portrait) throw Error('Add a reference first')
        const next = { ...state }
        delete next.portrait
        commit(next, 'Removed reference photos')
        return
      }
      const next = result ? applyPortrait(state, spec, result) : { ...state, portrait: spec }
      if (colour)
        next.nodes = next.nodes.map((n) =>
          n.id === colour.id ? { ...n, geo: { ...n.geo, colors: colour.colors } } : n,
        )
      commit(next, result ? 'Applied photographic fit' : 'Saved reference pins')
    },
    'Save to project',
    true,
  )
  dialog.style.width = 'min(1040px,96vw)'
  const el = (id) => dialog.querySelector('#fit' + id)
  const message = (s) => (el('Message').textContent = s)
  const vsel = el('Views'),
    pick = el('Point'),
    mesh = el('Mesh')
  for (const n of state.nodes) if (n.kind === 'mesh' && !n.skin) mesh.add(new Option(n.label || n.id, n.id))
  if (spec.outline.length) mesh.value = spec.outline[0]
  else if (mesh.value) spec.outline = [mesh.value]
  const selectShapes = () => {
    if (state.portrait) return
    const o = model.objects[mesh.value]
    spec.controls = Object.keys(o?.morphTargetDictionary || {})
      .slice(0, 24)
      .map((k) => [k])
  }
  selectShapes()
  function options() {
    const old = pick.value
    for (const id of ['Remove', 'Check', 'Solve', 'Clear', 'Seed']) el(id).disabled = !current()
    vsel.replaceChildren(
      ...spec.views.map((v, i) => new Option(v.name + (v.check ? ' · check' : ''), String(i))),
    )
    vsel.value = String(index)
    pick.replaceChildren(new Option('New model pin', 'new'))
    for (const k of Object.keys(spec.points))
      pick.add(new Option((current()?.pixels[k] ? '● ' : '○ ') + k, 'p:' + k))
    for (const [j] of (current()?.edges || []).entries()) pick.add(new Option('Contour ' + (j + 1), 'c:' + j))
    for (const [d, k] of [
      'Right',
      'Bottom',
      'Left',
      'Top',
      'Upper right',
      'Lower right',
      'Lower left',
      'Upper left',
    ].entries())
      pick.add(new Option('Add edge · ' + k, 'e:' + d))
    if ([...pick.options].some((op) => op.value === old)) pick.value = old
    el('Check').checked = !!current()?.check
    for (const [i, id] of ['Yaw', 'Pitch', 'Roll'].entries()) el(id).value = fmt(current()?.seed[i] ?? 0)
  }
  function draw() {
    const v = current(),
      r = result?.views[index]
    if (!v || !photo) return
    const before = el('Before').checked
    const report = before ? r?.before : r?.after
    for (const [key, img] of [
      ['Photo', photo],
      ['Model', rendered],
    ]) {
      const canvas = el(key)
      canvas.width = v.width
      canvas.height = v.height
      const ctx = canvas.getContext('2d')
      if (img) ctx.drawImage(img, 0, 0, v.width, v.height)
      if (key === 'Model') {
        ctx.globalAlpha = +el('Alpha').value / 100
        ctx.drawImage(photo, 0, 0, v.width, v.height)
        ctx.globalAlpha = 1
      }
      if (!el('Pins').checked) continue
      const size = Math.max(v.width, v.height) / 115
      ctx.shadowColor = '#000'
      ctx.shadowBlur = size * 0.55
      if (report && key === 'Model') for (const row of report.rows) arrow(ctx, row.target, row.pixel, size)
      for (const [id, p] of [
        ...Object.entries(v.pixels).map(([k, p]) => ['p:' + k, p]),
        ...(v.edges || []).map((p, j) => ['c:' + j, p]),
      ]) {
        ctx.lineWidth = size * 0.46
        ctx.strokeStyle = id === pick.value ? '#ffdb73' : '#ecffff'
        ctx.beginPath()
        if (id.startsWith('c:')) {
          ctx.moveTo(p[0] - p[3] * size * 3, p[1] + p[2] * size * 3)
          ctx.lineTo(p[0] + p[3] * size * 3, p[1] - p[2] * size * 3)
        } else ctx.arc(p[0], p[1], size * (id === pick.value ? 1.8 : 1), 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }
  function invalidate() {
    result = null
    delete spec.lights
    colour = null
    el('Before').checked = false
    message('Pins changed. Fit again to update the measurements.')
  }
  function numbers() {
    const r = result?.views[index]
    const stats = el('Numbers')
    stats.replaceChildren()
    el('Report').disabled = !r
    el('Pigment').disabled = !r
    el('Light').disabled = !spec.lights?.[index]
    el('Before').disabled = !r
    el('Table').replaceChildren()
    if (!r) {
      stats.textContent =
        spec.views.length + ' views · ' + Object.keys(current()?.pixels || {}).length + ' pins in this view'
      return
    }
    const line = (label, value) => {
      const b = document.createElement('b')
      b.textContent = value
      stats.append(label + ' ', b)
    }
    for (const [key, title] of [
      ['focus', spec.focus?.name || 'Focus'],
      ['pins', 'Face'],
      ['contour', 'Outline'],
      ['mobile', 'Moving features'],
    ]) {
      if (r.after[key] != null) line(title, fmt(r.before[key]) + ' → ' + fmt(r.after[key]) + ' px')
    }
    line('3D points', result.cloud.length)
    const table = document.createElement('table')
    const row = (cells) => {
      const t = table.insertRow()
      for (const val of cells) t.insertCell().textContent = val
    }
    row(['Feature', 'Before', 'After', 'Horizontal', 'Vertical'])
    r.after.rows.forEach((a, i) =>
      row([a.name, fmt(r.before.rows[i].error), fmt(a.error), fmt(a.dx), fmt(a.dy)]),
    )
    el('Table').append(table)
  }
  async function show() {
    const v = current(),
      ticket = ++revision
    const r = result?.views[index]
    rendered = null
    photo = null
    options()
    numbers()
    dialog.querySelector('.fitpair').hidden = !v
    if (!v) {
      el('Edit').open = true
      message('Frame the subject in the viewport, then add a photo. Each photo stays in this project.')
      return
    }
    const before = el('Before').checked
    const camera = (before ? r?.baseline : r?.camera) || v.seed
    const cam = matchedCamera(spec, v, camera)
    const w = r
      ? before
        ? { ...Object.fromEntries(Object.keys(result.values).map((k) => [k, 0])), ...v.pose }
        : { ...result.values, ...r.pose }
      : v.pose
    el('Label').textContent = 'Rendering…'
    const ref = await image(v.image)
    if (ticket !== revision || !dialog.open || !vsel.isConnected) return
    photo = ref
    draw()
    const scale = Math.min(1, 1000 / Math.max(v.width, v.height))
    const url = await view.render({
      width: Math.max(1, Math.round(scale * v.width)),
      height: Math.max(1, Math.round(scale * v.height)),
      registered: cam,
      weights: w,
      lightMatch: el('Light').checked ? spec.lights?.[index] : null,
      balanced: false,
    })
    const pic = await image(url)
    if (ticket !== revision || !dialog.open || !vsel.isConnected) return
    rendered = pic
    renderCam = cam
    renderedWeights = w
    el('Label').textContent =
      (before ? 'Before fit' : r ? 'Fitted model' : 'Starting camera') + ' · ' + fmt(camera[0]) + '° yaw'
    if (r)
      message(
        (v.check ? 'Check view. The shared shape and colour fit excludes this photo. ' : '') +
          'RMS error in source pixels. White marks show targets. Longer lines indicate larger misses.',
      )
    draw()
  }
  const safe = (fn) => async (e) => {
    try {
      await fn(e)
    } catch (err) {
      warn(err)
    }
  }
  vsel.onchange = safe(() => {
    index = +vsel.value
    return show()
  })
  el('Check').onchange = safe(() => {
    if (current()) {
      current().check = el('Check').checked
      invalidate()
      return show()
    }
  })
  el('Before').onchange = el('Light').onchange = safe(show)
  el('Alpha').oninput = (e) => {
    e.target.style.setProperty('--fill', e.target.value + '%')
    draw()
  }
  el('Pins').onchange = pick.onchange = draw
  el('Add').onclick = () => el('File').click()
  el('File').onchange = safe(async (e) => {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    if (spec.views.length >= 12 || file.size > 14000000) throw Error('Use up to 12 photos under 14 MB each')
    const data = await source(file),
      img = await image(data),
      width = img.naturalWidth,
      height = img.naturalHeight
    if (width * height > 12000000) throw Error('Use a photo up to 12 megapixels')
    index = spec.views.length
    spec.views.push({
      name: file.name,
      image: data,
      width,
      height,
      pixels: {},
      edges: [],
      pose: {},
      seed: seed(spec, view.camera, width, height),
    })
    invalidate()
    el('Edit').open = true
    await show()
  })
  el('Remove').onclick = safe(() => {
    spec.views.splice(index, 1)
    index = Math.max(0, index - 1)
    invalidate()
    return show()
  })
  el('Seed').onclick = safe(() => {
    const v = current()
    if (v) {
      v.seed = seed(spec, view.camera, v.width, v.height)
      invalidate()
      return show()
    }
  })
  for (const [i, id] of ['Yaw', 'Pitch', 'Roll'].entries())
    el(id).onchange = safe((e) => {
      if (current()) {
        current().seed[i] = +e.target.value
        invalidate()
        return show()
      }
    })
  mesh.onchange = safe(() => {
    spec.outline = [mesh.value]
    selectShapes()
    invalidate()
    return show()
  })
  const coords = (e) => {
    const rect = e.target.getBoundingClientRect()
    return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height]
  }
  el('Model').onclick = safe((e) => {
    if (!rendered || !el('Edit').open || pick.value !== 'new') return
    if (Object.keys(spec.points).length >= 160) throw Error('Use up to 160 pins')
    const [u, v] = coords(e),
      ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(u * 2 - 1, 1 - v * 2), renderCam)
    const anchor = withPortraitPose(model.root, renderedWeights, () => {
      const visible = []
      model.root.traverseVisible((o) => {
        if (o.isMesh && !o.isSkinnedMesh) visible.push(o)
      })
      const [hit] = ray.intersectObjects(visible, false)
      if (!hit) throw Error('Click a visible mesh')
      let best = Infinity,
        vertex
      for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
        const p = hit.object.getVertexPosition(i, new T.Vector3()).applyMatrix4(hit.object.matrixWorld)
        const d = p.distanceToSquared(hit.point)
        if (d < best) {
          best = d
          vertex = i
        }
      }
      return [hit.object.name, vertex]
    })
    let i = Object.keys(spec.points).length + 1
    while (Object.hasOwn(spec.points, 'Pin ' + i)) i++
    const k = 'Pin ' + i
    spec.points[k] = anchor
    options()
    pick.value = 'p:' + k
    message(k + ' selected. Click its position in the photo.')
  })
  el('Photo').onclick = safe((e) => {
    const v = current()
    if (!v || !photo || !rendered || !el('Edit').open) return
    const [u, t] = coords(e),
      x = Math.round(u * v.width),
      y = Math.round(t * v.height)
    const [type, k] = pick.value.split(':')
    if (type === 'p') v.pixels[k] = [x, y, v.pixels[k]?.[2] ?? 1]
    else if (type === 'c') v.edges[+k].splice(0, 2, x, y)
    else if (type === 'e') {
      if (!spec.outline.length) spec.outline = [mesh.value]
      const angle = [0, 90, 180, 270, -45, 45, 135, -135][+k] / degrees
      ;(v.edges ??= []).push([x, y, Math.cos(angle), Math.sin(angle), 0.5])
    } else throw Error('Pick a pin or click the model first')
    invalidate()
    options()
    numbers()
    draw()
    if (type === 'p') pick.value = 'new'
    el('Label').textContent = 'Last projection · refit to refresh'
  })
  el('Clear').onclick = () => {
    if (!current()) return
    const [type, k] = pick.value.split(':')
    if (type === 'c') current().edges.splice(+k, 1)
    else if (type === 'p') delete current().pixels[k]
    invalidate()
    options()
    numbers()
    draw()
  }
  el('Solve').onclick = safe(async () => {
    message('Fitting all views…')
    await new Promise((ok) => setTimeout(ok, 30))
    result = fitPortrait(model, spec)
    await show()
  })
  el('Pigment').onclick = safe(async () => {
    const id = mesh.value
    message('Sampling visible texels…')
    const ticket = revision
    const data = await captureCoat(model, spec, result, id)
    if (ticket !== revision || !dialog.open || !vsel.isConnected) return
    colour = { id, colors: data.colors }
    spec.lights = data.lights
    numbers()
    message(data.covered + ' vertices sampled. Save to apply the new colours and lighting estimates.')
  })
  el('Report').onclick = () => download('Photo-fit.json', JSON.stringify(result, null, 2))
  safe(show)()
}
