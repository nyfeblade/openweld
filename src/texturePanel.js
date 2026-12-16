import { surfaceMaps } from './realism/surface.js'
import { pngURI } from './realism/transfer.js'
import { bakedMaps } from './realism/weather.js'
function generatedMaps(m, size, g) {
  if (!m.surface) return bake(m.finish, m.amount)
  const maps = bakedMaps(g) || surfaceMaps({ ...m.surface, ...(size ? { size } : {}) })
  const image = (key) => {
    if (!size || maps.size === size) return pngURI(maps[key], maps.size, m.flipY !== false)
    const scale = maps.size / size, thumb = new Uint8ClampedArray(size * size * 4)
    for (let i = 0; i < size * size; i++) {
      const k = (Math.floor(i / size) * maps.size + i % size) * scale * 4
      thumb.set(maps[key].subarray(k, k + 4), i * 4)
    }
    return pngURI(thumb, size, m.flipY !== false)
  }
  const orm = image('orm')
  return { map: image('base'), normalMap: image('normal'), aoMap: orm, roughnessMap: orm, metalnessMap: orm }
}
import { bake, finishes } from './finish.js'
import { geometry } from './engine.js'
export const channels = {
  map: 'Base color',
  normalMap: 'Normal',
  roughnessMap: 'Roughness',
  metalnessMap: 'Metallic',
  aoMap: 'Occlusion',
  emissiveMap: 'Emission',
  bumpMap: 'Height',
}
const slots = Object.keys(channels)
const check = (y, s) => (y ? ' ' + s : '')
function picker(k, options, value) {
  return (
    '<select data-tex-field="' +
    k +
    '">' +
    options.map((s) => '<option' + check(s === value, 'selected') + '>' + s + '</option>').join('') +
    '</select>'
  )
}
const number = (field, v, step = 0.1) =>
  '<input type="number" step="' + step + '" data-tex-field="' + field + '" value="' + (Number(v) || 0) + '">'
function pair(name, field, v) {
  return (
    '<div class="line"><label>' +
    name +
    '</label>' +
    number(field + 0, v[0]) +
    number(field + 1, v[1]) +
    '</div>'
  )
}
export function texturePanel(m, n, shared, g) {
  const tile = m.surface
    ? generatedMaps(m, 128, g)
    : m.finish && m.finish !== 'Plain'
      ? bake(m.finish, m.amount)
      : {}
  let html =
    '<button class="border" data-do="surface">Layered surface…</button>' +
    (n?.geo ? '<button class="border" data-do="atlas">UV atlas &amp; weathering…</button>' : '') +
    (g?.userData.atlas
      ? '<small>' + g.userData.atlas.charts + ' charts · ' + (100 * g.userData.atlas.coverage).toFixed(1) +
        '% UV coverage</small><button class="border" data-do="removeAtlas">Remove atlas</button>'
      : '') +
    (n?.geo ? '<button class="border" data-do="detailBake">Bake mesh detail…</button>' : '') +
    (m.detailBake
      ? '<p>Projected ' +
        Number(m.detailBake.hits) +
        ' texels · ' +
        Number(m.detailBake.misses) +
        ' missed</p>'
      : '') +
    (m.surface ? '<button class="border" data-do="removeSurface">Remove surface</button>' : '') +
    '<button class="border" data-do="loadset">Apply texture set…</button><div class="line"><label>Finish</label>' +
    picker('finish', finishes, m.finish || 'Plain') +
    '</div>'
  if (n?.geo && shared > 1)
    html += '<button class="border" data-do="unique">Make unique · ' + shared + ' users</button>'
  html +=
    '<div class="texgrid">' +
    slots
      .map((k) => {
        let url = m[k] || tile[k]
        return (
          '<div class="texcell" data-slot="' +
          k +
          '"><button class="texpick" title="Click or drop a PNG, JPEG or WebP" data-do="texture:' +
          k +
          '">' +
          (url ? '<img alt="" src="' + url + '">' : '<i>+</i>') +
          '<span>' +
          channels[k] +
          '</span></button>' +
          (m[k]
            ? '<button class="texdel" data-do="cleartex:' + k + '" title="Remove texture">×</button>'
            : tile[k]
              ? '<small>ƒ</small>'
              : '') +
          '</div>'
        )
      })
      .join('') +
    '</div><small>Drop maps above or click a slot. ƒ indicates a generated texture.</small>'
  if (n?.geo) {
    html +=
      '<div class="line"><label>' + (n.geo.atlas ? 'Source UVs' : 'UVs') + '</label>' +
      picker(
        'project',
        ['Original', 'xy', 'xz', 'yz', 'spherical', 'cylindrical'],
        n.geo.project || 'Original',
      ) +
      '</div>'
  }
  return (
    html +
    (n?.geo?.atlas?.weather ? '' :
    pair('Repeat', 'repeat', m.repeat || [1, 1]) +
    pair('Offset', 'offset', m.offset || [0, 0]) +
    '<div class="line"><label>Angle °</label>' +
    number('rotation', m.rotation || 0, 1) +
    '</div><div class="line"><label>Flip V</label><input type="checkbox" data-tex-field="flipY"' +
    check(m.flipY !== false, 'checked') +
    '></div>') +
    '<div class="line"><label>Normal gain</label>' +
    number('normalGain', m.normalGain ?? 1, 0.05) + '</div>' +
    (n?.geo
      ? '<button data-do="uvguide" class="border">Export UV layout</button><button data-do="maps" class="border">Export texture maps</button>'
      : '')
  )
}
export async function readMap(f) {
  if (!f || !/^image\/(png|jpeg|webp)$/.test(f.type)) throw Error('Choose a PNG, JPEG or WebP image')
  const url = await new Promise((ok, no) => {
    let r = new FileReader()
    r.onload = () => ok(r.result)
    r.onerror = no
    r.readAsDataURL(f)
  })
  const im = new Image()
  im.src = url
  await im.decode()
  if (im.width > 8192 || im.height > 8192) throw Error('Maximum map size is 8192 × 8192')
  return url
}
export function uvLayout(n) {
  let g = geometry(n.geo),
    uv = g.attributes.uv
  if (!uv) throw Error('Choose a projection first')
  const cv = document.createElement('canvas'),
    ctx = cv.getContext('2d')
  cv.width = cv.height = 2048
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1
  ctx.globalAlpha = 0.75
  ctx.beginPath()
  for (let i = 0; i < (g.index || uv).count; i += 3) {
    for (let j = 0; j < 3; j++) {
      let k = g.index ? g.index.getX(i + j) : i + j
      ctx[j ? 'lineTo' : 'moveTo'](uv.getX(k) * 2048, (1 - uv.getY(k)) * 2048)
    }
    ctx.closePath()
    if (i % 3000 === 0) {
      ctx.stroke()
      ctx.beginPath()
    }
  }
  ctx.stroke()
  g.dispose()
  return cv.toDataURL()
}

export async function readHeight(url) {
  if (!/^data:image\/(png|jpeg|webp);base64,/i.test(url)) throw Error('Apply a height texture first')
  const img = new Image()
  img.src = url
  await img.decode()
  const cv = document.createElement('canvas'),
    width = (cv.width = img.width),
    height = (cv.height = img.height)
  const ctx = cv.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const pixels = ctx.getImageData(0, 0, width, height).data
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4]
  return { width, height, data }
}

// Keep the original image bytes for uploads. Procedural slots are already
// baked to PNG by the same code that drives the viewport.
export function materialFiles(id, m, g) {
  const generated = generatedMaps(m, undefined, g)
  const files = {},
    recipe = { ...m }
  for (const key of slots) {
    const url = m[key] || generated[key]
    if (!url) continue
    if (m.surface && !m[key]) continue
    const ext = url.split(';')[0].split('/')[1]
    if (!['png', 'jpeg', 'webp'].includes(ext)) throw Error('Expected an embedded texture')
    const name = id + '-' + key + '.' + ext
    files[name] = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))
    recipe[key] = name
  }
  if (m.surface) {
    for (const [key, suffix] of [
      ['map', 'base'],
      ['normalMap', 'normal'],
      ['aoMap', 'orm'],
    ])
      files[id + '-' + suffix + '.png'] = Uint8Array.from(atob(generated[key].split(',')[1]), (c) =>
        c.charCodeAt(0),
      )
  }
  if (bakedMaps(g)) {
    recipe.atlas = bakedMaps(g).report
    recipe.roughness ??= m.roughnessMap ? .42 : 1
    recipe.metalness ??= m.metalnessMap ? .06 : 1
    recipe.map ??= id + '-base.png'
    recipe.normalMap ??= id + '-normal.png'
    for (const slot of ['roughnessMap', 'metalnessMap', 'aoMap']) recipe[slot] ??= id + '-orm.png'
  }
  if (!Object.keys(files).length) throw Error('Choose a finish or add a map first')
  files[id + '-material.json'] = new TextEncoder().encode(JSON.stringify(recipe, null, 2))
  return files
}

import { unzipSync, strFromU8 } from 'fflate'
export async function readSet(file) {
  let total = 0
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (!/^[a-z0-9_-]+\.(png|jpeg|webp|json)$/i.test(f.name)) return false
      if ((total += f.originalSize) > 192 * 1024 * 1024) throw Error('Map set exceeds 192 MB')
      return true
    },
  })
  const names = Object.keys(files).filter((k) => k.endsWith('-material.json'))
  if (names.length !== 1) throw Error('Select a single material ZIP exported by OpenWeld')
  const recipe = JSON.parse(strFromU8(files[names[0]]))
  const mat = { color: '#ffffff', finish: 'Plain' }
  for (let k of [
    'color',
    'surface',
    'roughness',
    'metalness',
    'clearcoat',
    'clearcoatRoughness',
    'transmission',
    'thickness',
    'ior',
    'opacity',
    'sheen',
    'double',
    'emissive',
    'glow',
    'normalGain',
    'repeat',
    'offset',
    'rotation',
    'flipY',
    'bumpScale',
  ]) {
    if (recipe[k] != null) mat[k] = recipe[k]
  }
  for (let k of slots)
    if (recipe[k]) {
      const name = recipe[k]
      if (!Object.hasOwn(files, name)) throw Error('Missing image for ' + k)
      const type = 'image/' + name.split('.').pop().toLowerCase()
      mat[k] = await readMap(new File([files[name]], name, { type }))
    }
  return mat
}
