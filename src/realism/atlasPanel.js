import { geometry } from '../engine.js'
import { bakedMaps } from './weather.js'

function paint(canvas, g, channel, lines) {
  const c = canvas.getContext('2d'),
    size = canvas.width
  c.clearRect(0, 0, size, size)
  const maps = bakedMaps(g)
  if (channel !== 'Charts' && maps) {
    const im = document.createElement('canvas')
    im.width = im.height = maps.size
    const data = channel === 'Color' ? maps.base : channel === 'Normals' ? maps.normal : maps.orm.slice()
    if (channel !== 'Color' && channel !== 'Normals') {
      const index = ['Occlusion', 'Roughness', 'Metallic'].indexOf(channel)
      for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = data[i + index]
    }
    im.getContext('2d').putImageData(new ImageData(data, maps.size, maps.size), 0, 0)
    c.drawImage(im, 0, 0, size, size)
    if (!lines) return
  }
  const { uv } = g.attributes
  c.beginPath()
  for (let i = 0; i < g.index.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const id = g.index.getX(i + k)
      c[k ? 'lineTo' : 'moveTo'](size * uv.getX(id), size * uv.getY(id))
    }
    c.closePath()
  }
  if (channel === 'Charts') {
    c.fillStyle = '#243c51'
    c.fill()
  }
  c.strokeStyle = channel === 'Charts' ? '#7edbffc9' : '#32d5ff8c'
  c.lineWidth = channel === 'Charts' ? 1.1 : 0.75
  c.stroke()
}
export function atlasPanel({ modal, line, field, opt, node, mesh, apply }) {
  const a = node.geo.atlas ?? {},
    w = a.weather ?? {},
    hasBake = !!bakedMaps(mesh)
  const get = (k) => document.getElementById('atlas-' + k)
  const number = (k, title, value, step = 1) =>
    line(title, field('atlas-' + k, value, 'type="number" step="' + step + '"'))
  const channels = ['Charts', ...(hasBake ? ['Color', 'Normals', 'Occlusion', 'Roughness', 'Metallic'] : [])]
  const options = () => ({
    op: 'atlas',
    id: node.id,
    angle: +get('angle').value,
    gutter: +get('gutter').value,
    ...(get('weather').checked
      ? {
          weather: {
            ...(w.prints ? { prints: w.prints } : {}),
            edges: +get('edges').value,
            grime: +get('grime').value,
            reach: +get('reach').value,
            seed: +get('seed').value,
            samples: +get('samples').value,
            stride: +get('stride').value,
            occluders: get('occluders')
              .value.split(/[\s,]+/)
              .filter(Boolean),
          },
        }
      : {}),
  })
  modal(
    'UV atlas · ' + node.id,
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(284px,100%),1fr));gap:20px">' +
      '<div><canvas id="atlas-view" width="1024" height="1024" style="transform:scaleY(-1)"></canvas>' +
      '<div class="line" style="margin:10px 0"><select id="atlas-channel">' +
      opt(channels, hasBake ? 'Color' : 'Charts') +
      '</select>' +
      '<label><input type="checkbox" id="atlas-wire"> Wireframe</label></div>' +
      '<p id="atlas-info"></p></div>' +
      '<div style="display:grid;gap:8px;align-content:start">' +
      number('angle', 'Cone angle °', a.angle ?? 52) +
      number('gutter', 'Gutter per 512 px', a.gutter ?? 4) +
      '<label><input type="checkbox" id="atlas-weather" ' +
      (a.weather ? 'checked' : '') +
      '> Bake surface weathering</label>' +
      '<div id="atlas-extra" style="display:grid;gap:8px">' +
      number('edges', 'Edge wear', w.edges ?? 0.62, 0.05) +
      number('grime', 'Grime', w.grime ?? 0.45, 0.05) +
      number('seed', 'Variation seed', w.seed ?? 47) +
      number('reach', 'AO reach', w.reach ?? 0.08, 0.01) +
      number('samples', 'Rays per site', w.samples ?? 4) +
      number('stride', 'AO spacing · px', w.stride ?? 2) +
      line(
        'Occluder IDs',
        field('atlas-occluders', (w.occluders ?? []).join(', '), 'placeholder="Mesh IDs, optional"'),
      ) +
      '</div></div></div>' +
      '<p>Adjust the angle and gutter to preview UVs. Weathering preserves layered paint in the original coordinates and bakes contact shadows in the rest pose. Use values from 0 to 1 for wear and grime. Reopen after applying to inspect the maps.</p>',
    () => apply([options()], 'Pack UV atlas'),
    'Apply atlas',
    true,
  )
  function preview() {
    get('extra').style.display = get('weather').checked ? 'grid' : 'none'
    const changed =
      !node.geo.atlas || +get('angle').value !== (a.angle ?? 52) || +get('gutter').value !== (a.gutter ?? 4)
    const channel = get('channel')
    if (changed) channel.value = 'Charts'
    channel.disabled = changed || !hasBake
    let g
    try {
      g = changed
        ? geometry({ ...node.geo, atlas: { angle: +get('angle').value, gutter: +get('gutter').value } })
        : mesh
      const meta = g.userData.atlas,
        maps = bakedMaps(g)
      paint(get('view'), g, channel.value, get('wire').checked)
      get('info').textContent =
        meta.charts +
        ' charts · ' +
        (100 * meta.coverage).toFixed(1) +
        '% UV coverage' +
        (maps
          ? ' · ' +
            maps.size +
            ' px · ' +
            maps.report.occluded.toLocaleString() +
            ' shaded texels · ' +
            maps.report.exposed.toLocaleString() +
            ' worn texels · ' +
            maps.report.subpixelFaces +
            ' triangles without a pixel center'
          : '')
    } catch (err) {
      get('info').textContent = err.message
    } finally {
      if (changed) g?.dispose()
    }
  }
  for (const id of ['angle', 'gutter', 'weather', 'wire', 'channel']) get(id).onchange = preview
  preview()
}
