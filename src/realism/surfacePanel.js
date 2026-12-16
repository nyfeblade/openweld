import { finishes, surfaceMaps } from './surface.js'
export function surfacePanel({ modal, line, field, opt, matEdit, m }) {
  const el = (name) => document.getElementById('surf-' + name)
  const s = m.surface || {}
  const inputs = [
    ['seed', 'Seed', 17, 1],
    ['wear', 'Wear', 0.3, 0.05],
    ['grain', 'Microtexture', 0.5, 0.05],
    ['relief', 'Relief', 1, 0.1],
  ]
  function recipe(size = +el('size').value) {
    return {
      size,
      style: el('style').value,
      ...Object.fromEntries(inputs.map(([k]) => [k, el(k).valueAsNumber])),
      layers: JSON.parse(el('layers').value),
    }
  }
  modal(
    'Layered surface',
    '<div style="display:grid;grid-template-columns:1fr 1fr;column-gap:24px">' +
      line('Substrate', '<select id="surf-style">' + opt(finishes, s.style || 'Alloy') + '</select>') +
      line(
        'Resolution',
        '<select id="surf-size">' +
          opt(['128', '256', '512', '1024', '2048'], String(s.size || 1024)) +
          '</select>',
      ) +
      inputs
        .map(([k, title, val, step]) =>
          line(title, field('surf-' + k, s[k] ?? val, 'type="number" step="' + step + '"')),
        )
        .join('') +
      '</div>' +
      '<div style="display:flex;gap:8px;margin:14px 0">' +
      ['Base color', 'Tangent normal', 'Occlusion · roughness · metal']
        .map(
          (t, i) =>
            '<div style="flex:1;min-width:0"><canvas id="surf-' +
            i +
            '" width="256" height="256" style="width:100%;transform:scaleY(-1)"></canvas>' +
            t +
            '</div>',
        )
        .join('') +
      '</div>' +
      '<p>Drag on a map to add a stroke. Shift locks an axis. Negative height engraves. Imported maps override individual channels.</p>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);column-gap:16px">' +
      line(
        'Brush',
        '<select id="surf-mode"><option>Line</option><option>Row</option></select><input id="surf-pigment" type="color" value="#3b4047">',
      ) +
      [
        ['width', 'Width', 0.014, 0.002],
        ['height', 'Height', -1.5, 0.1],
        ['count', 'Count', 10, 1],
        ['rough', 'Roughness', 0.36, 0.01],
        ['metal', 'Metallic', 0.84, 0.01],
      ]
        .map(([k, title, v, step]) =>
          line(title, field('surf-' + k, v, 'type="number" step="' + step + '" style="width:74px"')),
        )
        .join('') +
      '</div><button class="border" id="surf-undo">Remove last stroke</button>' +
      '<button class="border" id="surf-stamp">Add rivet row</button><textarea rows="2" spellcheck="false" id="surf-layers"></textarea><span id="surf-status"></span>',
    () =>
      matEdit({
        surface: recipe(),
        ...(!m.surface
          ? { roughness: m.roughnessMap ? m.roughness : 1, metalness: m.metalnessMap ? m.metalness : 1 }
          : {}),
      }),
    'Apply surface',
    true,
  )
  el('layers').value = JSON.stringify(s.layers || [])
  function preview() {
    try {
      const a = surfaceMaps(recipe(256))
      ;[a.base, a.normal, a.orm].forEach((buf, i) =>
        el(i)
          .getContext('2d')
          .putImageData(new ImageData(buf, 256, 256), 0, 0),
      )
      el('status').textContent = 'Preview · 256 px'
    } catch (err) {
      el('status').textContent = err.message
    }
  }
  const brush = () => {
    const mode = el('mode').value
    return {
      color: el('pigment').value,
      width: el('width').valueAsNumber,
      height: el('height').valueAsNumber,
      roughness: el('rough').valueAsNumber,
      metalness: el('metal').valueAsNumber,
      count: mode === 'Row' ? el('count').valueAsNumber : 1,
    }
  }
  function locationOf(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const snap = (v) => Math.round(10000 * Math.max(0, Math.min(1, v))) / 10000
    return [snap((e.clientX - rect.left) / rect.width), snap(1 - (e.clientY - rect.top) / rect.height)]
  }
  for (let i = 0; i < 3; i++) {
    const canvas = el(i)
    canvas.style.cursor = 'crosshair'
    canvas.style.touchAction = 'none'
    let stroke = null
    canvas.onpointerdown = (e) => {
      if (stroke || e.button !== 0) return
      try {
        const layers = recipe().layers
        const from = locationOf(e)
        stroke = { layers, from, id: e.pointerId, original: el('layers').value }
        canvas.setPointerCapture(e.pointerId)
        draw(e)
      } catch (err) {
        stroke = null
        el('status').textContent = err.message
      }
    }
    const draw = (e) => {
      if (!stroke || stroke.id !== e.pointerId) return
      const { layers, from } = stroke,
        to = locationOf(e)
      if (e.shiftKey) {
        const k = Math.abs(from[0] - to[0]) > Math.abs(from[1] - to[1]) ? 1 : 0
        to[k] = from[k]
      }
      const layer = { from, to, ...brush() }
      if (from[0] === to[0] && from[1] === to[1]) layer.count = 1
      el('layers').value = JSON.stringify([...layers, layer])
      preview()
    }
    canvas.onpointermove = draw
    canvas.onpointerup = (e) => {
      draw(e)
      stroke = null
    }
    canvas.onpointercancel = () => {
      if (stroke) el('layers').value = stroke.original
      stroke = null
      preview()
    }
  }
  el('undo').onclick = () => {
    try {
      el('layers').value = JSON.stringify(recipe().layers.slice(0, -1))
      preview()
    } catch (err) {
      el('status').textContent = err.message
    }
  }
  el('stamp').onclick = () => {
    try {
      const a = recipe().layers
      a.push({
        from: [0.1, 0.72],
        to: [0.9, 0.72],
        width: 0.018,
        count: 14,
        height: -2,
        color: '#595c5e',
        roughness: 0.32,
        metalness: 0.92,
      })
      el('layers').value = JSON.stringify(a)
      preview()
    } catch (err) {
      el('status').textContent = err.message
    }
  }
  for (const k of ['layers', 'style', 'size', ...inputs.map((x) => x[0])]) el(k).oninput = preview
  preview()
}
