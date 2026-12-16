import { demo, profile, limits } from './profile.js'

// Allocate the WASM heap only while a solid or exchange operation is running.
export function cadJob(op, doc, options = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([document.getElementById('ow-cad').textContent], { type: 'text/javascript' }),
    )
    const worker = new Worker(url)
    URL.revokeObjectURL(url)
    const done = () => {
      clearTimeout(timeout)
      worker.terminate()
    }
    const timeout = setTimeout(() => {
      done()
      reject(Error('CAD operation timed out'))
    }, 120000)
    worker.onerror = (e) => {
      done()
      reject(Error(e.message || 'Could not load the CAD worker'))
    }
    worker.onmessage = ({ data }) => {
      done()
      if (data.error) reject(Error(data.error))
      else resolve(data.value)
    }
    worker.postMessage({ op, doc, options })
  })
}
const lines = (arr) => arr.map((a) => a.join(', ')).join('\n')
const parseRows = (s) =>
  s.trim()
    ? s
        .trim()
        .split(/[;\n]+/)
        .map((l) =>
          l
            .trim()
            .split(/\s*,\s*|\s+/)
            .map((x) => (x ? Number(x) : NaN)),
        )
    : []
function preview(p, frame, drawing = false) {
  const [x, y, u, v] = frame,
    w = u - x,
    h = v - y
  const [a, b, c, d] = drawing && p.points.length < 3 ? frame : limits(p),
    s = Math.max(w / 11, h / 7, 1),
    fs = s * 0.37
  const fmt = (n) => Number(n.toFixed(3))
  const outline =
    p.shape === 'polygon'
      ? `<${drawing ? 'polyline fill="none"' : 'polygon'} points="${p.points.map((pt) => pt.join(',')).join(' ')}"/>`
      : p.shape === 'circle'
        ? `<circle r="${p.diameter / 2}"/>`
        : `<rect x="${a}" y="${b}" width="${p.width}" height="${p.height}" rx="${p.radius}"/>`
  return `<svg viewBox="${x - 1.6 * s} ${-v - 1.45 * s} ${w + 3.2 * s} ${h + 2.9 * s}" xmlns="http://www.w3.org/2000/svg">
 <g transform="scale(1,-1)" stroke="#75dcc5" stroke-width="${s * 0.034}" fill="#2d585c">${outline}
 ${drawing ? p.points.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${s * 0.074}" fill="white"/>`).join('') : ''}
 ${p.holes.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r / 2}" fill="#10171f"/>`).join('')}
 <path stroke="#99b8c6" fill="none" stroke-width="${s * 0.018}" d="M${a} ${d}v${s * 0.9}m0 ${-s * 0.21}H${c}M${c} ${d}v${s * 0.9}M${c} ${b}h${s * 0.9}m${-s * 0.21} 0V${d}M${c} ${d}h${s * 0.9}"/>
 <path d="M${x - s} 0H${u + s}M0 ${y - s}V${v + s}" stroke-dasharray="${s * 0.12}" opacity=".55" stroke-width="${s * 0.018}"/></g>
 <g fill="#e2f7fc" text-anchor="middle" font-size="${fs}"><text x="${(a + c) / 2}" y="${-d - 0.84 * s}">${fmt(c - a)} mm</text>
 <text transform="translate(${c + 1.17 * s} ${-(d + b) / 2}) rotate(-90)">${fmt(d - b)} mm</text></g></svg>`
}

export function cadPanel({ state, selected, modal, esc, apply, saveFile }) {
  const parts = state.nodes.filter((n) => n.cad?.profile)
  let id = parts.find((n) => n.id === selected)?.id || ''
  modal(
    'CAD  /  Sketch and extrude',
    `<div class="cadToolbar"><label>Part<select id="cadPart"><option value="">New part</option>${parts.map((n) => `<option value="${esc(n.id)}">${esc(n.id)}</option>`).join('')}</select></label>
 <label>Profile<select id="cadShape"><option value="rectangle">Rectangle</option><option value="circle">Circle</option><option value="polygon">Polygon</option></select></label><label>Finish<input id="cadColor" type="color"></label></div>
 <div id="cadWork"><div><div id="cadView"></div><p id="cadHint"></p><div id="cadReadout"></div></div><div id="cadFields"></div></div>
 <div class="cadFoot"><label><input type="checkbox" id="cadDim" checked> Include dimensions</label><button id="cadDxf" class="border">Profile DXF</button><button id="cadStep" class="border">Part STEP</button></div>`,
    async () => {
      const options = read()
      const next = await cadJob('part', state, options)
      if (document.querySelector('#cadView') !== view || !view.closest('dialog[open]')) return false
      apply(next, id || next.nodes.at(-1).id)
    },
    'Build solid',
    true,
  )
  const el = (s) => document.getElementById('cad' + s),
    view = el('View'),
    fields = el('Fields')
  let frame,
    draw = false
  const field = (key, label, v) =>
    `<label>${label}<input type="number" step="any" id="cad${key}" value="${Number(v)}"></label>`
  function read() {
    const shape = el('Shape').value,
      num = (k) => el(k).valueAsNumber
    return {
      id: id || undefined,
      name: el('Name').value,
      position: ['X', 'Y', 'Z'].map(num),
      color: el('Color').value,
      profile: profile({
        shape,
        depth: num('Depth'),
        holes: parseRows(el('Holes').value),
        ...(shape === 'rectangle'
          ? { width: num('Width'), height: num('Height'), radius: num('Radius') }
          : shape === 'circle'
            ? { diameter: num('Diameter') }
            : { points: parseRows(el('Points').value) }),
      }),
    }
  }
  function update() {
    try {
      if (draw) {
        const points = parseRows(el('Points').value)
        if (points.length > 256 || points.some((pt) => pt.length !== 2 || !pt.every(Number.isFinite)))
          throw Error('Enter up to 256 X, Y pairs')
        view.innerHTML = preview({ shape: 'polygon', points, holes: [] }, frame, true)
        el('Readout').textContent =
          points.length < 3 ? 'Place at least three vertices' : points.length + ' vertices'
        if (points.length >= 3) read()
        return
      }
      const p = read().profile
      frame = limits(p)
      view.innerHTML = preview(p, frame)
      el('Readout').textContent =
        'XY plane   /   ' +
        p.depth +
        ' mm deep   /   ' +
        p.holes.length +
        (p.holes.length === 1 ? ' hole' : ' holes')
    } catch (e) {
      el('Readout').textContent = e.message
    }
  }
  function form(reset) {
    const node = parts.find((n) => n.id === id),
      prev = node ? profile(node.cad.profile) : null
    const [x, z, y] = node?.p ?? [0, 0, 0]
    if (reset) {
      el('Shape').value = prev?.shape ?? demo.shape
      el('Color').value = state.materials[node?.mat]?.color ?? '#72acbf'
    }
    const shape = el('Shape').value
    const partName = reset ? id || 'Plate' : el('Name').value
    const p =
      shape === prev?.shape
        ? prev
        : shape === 'circle'
          ? { diameter: 60, depth: 8, holes: [[0, 0, 16]] }
          : shape === 'polygon'
            ? {
                points: [
                  [-45, -25],
                  [45, -25],
                  [45, 7],
                  [25, 27],
                  [-45, 27],
                ],
                depth: 5,
                holes: [],
              }
            : demo
    draw = false
    fields.innerHTML = `<label class="span">Name<input id="cadName" value="${esc(partName)}" ${id ? 'readonly' : ''}></label>${field('Depth', 'Depth', p.depth)}
 ${shape === 'rectangle' ? field('Width', 'Width', p.width) + field('Height', 'Height', p.height) + field('Radius', 'Corner radius', p.radius) : shape === 'circle' ? field('Diameter', 'Diameter', p.diameter) : `<button id="cadDraw" class="border">Draw points</button><label class="span">Vertices · X, Y<textarea id="cadPoints" rows="4">${lines(p.points)}</textarea></label>`}
 <label class="span">Holes · X, Y, diameter<textarea id="cadHoles" rows="4" placeholder="One per line">${lines(p.holes)}</textarea></label>
 <div class="span cadToolbar">${field('X', 'Origin X', x) + field('Y', 'Y', -y) + field('Z', 'Z', z)}</div>`
    el('Hint').textContent =
      'All values in mm. Click the drawing to add a 6 mm hole. Edit its coordinates and diameter on the right.'
    if (el('Draw'))
      el('Draw').onclick = () => {
        draw = !draw
        if (draw) {
          el('Points').value = ''
          el('Holes').value = ''
        }
        el('Draw').textContent = draw ? 'Close profile' : 'Draw points'
        el('Hint').textContent = draw
          ? 'Click vertices around the outline. Points snap to 1 mm. Close the profile when finished.'
          : 'Click to add a 6 mm hole.'
        update()
      }
    update()
  }
  view.onclick = (e) => {
    const svg = view.querySelector('svg')
    if (!svg) return
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
    const field = el(draw ? 'Points' : 'Holes')
    field.value +=
      (field.value ? '\n' : '') + Math.round(pt.x) + ', ' + Math.round(-pt.y) + (draw ? '' : ', 6')
    update()
  }
  fields.oninput = update
  el('Part').value = id
  el('Part').onchange = (e) => {
    id = e.target.value
    form(true)
  }
  el('Shape').onchange = () => form(false)
  for (const fmt of ['Step', 'Dxf'])
    el(fmt).onclick = async (e) => {
      const b = e.currentTarget
      b.disabled = true
      try {
        const a = read(),
          ext = fmt.toLowerCase()
        let doc = state
        if (fmt === 'Step') doc = await cadJob('part', state, a)
        const node = fmt === 'Step' ? id || doc.nodes.at(-1).id : null
        const data =
          fmt === 'Dxf'
            ? await cadJob('profile', null, { profile: a.profile, dimensions: el('Dim').checked })
            : await cadJob('step', doc, { part: node })
        saveFile((a.name || 'Part').replace(/[^a-z0-9_-]/gi, '_') + '.' + ext, data)
      } catch (e) {
        el('Readout').textContent = e.message
      } finally {
        b.disabled = false
      }
    }
  form(true)
}
