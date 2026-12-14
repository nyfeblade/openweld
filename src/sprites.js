import * as T from 'three'
import { zipSync, strToU8 } from 'fflate'
import { pose, staticMeshes } from './engine.js'
const rad = Math.PI / 180
const valid = (ok, message) => {
  if (!ok) throw Error(message)
}
export const shadings = ['studio', 'banded', 'flat']
export function spritePlan(clip, opts = {}) {
  valid(clip, 'Select an animation clip')
  const {
    width = 96,
    height = width,
    directions = 8,
    count = 8,
    step = 360 / directions,
    startAngle = 0,
    elevation = 0,
    shading = 'banded',
    bands = 4,
    projection = 'orthographic',
    padding = 0.08,
    pixel = true,
    outline = false,
    palette = [],
  } = opts
  valid(
    [width, height, directions, count, bands].every(Number.isInteger) &&
      width >= 8 &&
      width <= 2048 &&
      height >= 8 &&
      height <= 2048 &&
      directions >= 1 &&
      directions <= 32 &&
      count >= 1 &&
      count <= 128 &&
      bands >= 2 &&
      bands <= 12,
    'Check cell size (8–2048), directions (1–32), count (1–128) and bands (2–12)',
  )
  valid(
    [step, startAngle, elevation, padding].every(Number.isFinite) &&
      Math.abs(elevation) <= 90 &&
      Math.abs(startAngle) <= 3600 &&
      Math.abs(step) <= 360 &&
      padding >= 0 &&
      padding <= 0.4,
    'Check rotation, elevation and padding',
  )
  valid(
    shadings.includes(shading) && ['orthographic', 'perspective'].includes(projection),
    'Choose a projection and shading mode',
  )
  valid(
    typeof pixel === 'boolean' &&
      typeof outline === 'boolean' &&
      Array.isArray(palette) &&
      palette.length <= 64 &&
      palette.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)),
    'Choose up to 64 hex colors and boolean pixel and outline options',
  )
  const frames = opts.frames ?? Array.from({ length: count }, (_, i) => Math.floor((i * clip.end) / count))
  valid(
    Array.isArray(frames) &&
      frames.length > 0 &&
      frames.length <= 128 &&
      frames.every((n) => Number.isFinite(n) && n >= 0 && n <= clip.end),
    'Choose 1–128 frames within the clip',
  )
  const w = frames.length * width,
    h = height * directions
  valid(
    w <= 8192 && h <= 8192 && w * h <= 16777216 && directions * frames.length <= 512,
    'Reduce sheet dimensions or frame count',
  )
  return {
    clip: clip.name,
    frames,
    fps: clip.fps,
    loopSeconds: clip.end / clip.fps,
    angles: Array.from({ length: directions }, (_, i) => startAngle + i * step),
    width,
    height,
    columns: frames.length,
    rows: directions,
    sheetWidth: w,
    sheetHeight: h,
    shading,
    bands,
    projection,
    elevation,
    padding,
    pixel,
    outline,
    palette,
  }
}
// One material per original. The custom shader quantizes diffuse light in view
// space so moving the subject never rotates the light rig along with it.
export function stylize(group, mode, bands = 4, cache = new Map()) {
  valid(
    shadings.includes(mode) && Number.isInteger(bands) && bands >= 2 && bands <= 12,
    'Use studio, flat or banded shading and 2–12 bands',
  )
  if (mode === 'studio') return cache
  for (const obj of group.children) {
    const m = obj.material
    if (!cache.has(m)) {
      const color = m.color.clone()
      if (m.emissive) color.add(m.emissive.clone().multiplyScalar(Math.min(1, m.emissiveIntensity)))
      const next = new T.MeshBasicMaterial({
        color,
        map: m.map,
        alphaMap: m.alphaMap,
        alphaTest: m.alphaTest,
        side: m.side,
        vertexColors: m.vertexColors,
        transparent: m.transparent,
        opacity: m.opacity,
        depthWrite: m.depthWrite,
        toneMapped: false,
      })
      if (mode === 'banded') {
        next.customProgramCacheKey = () => 'vwBands' + bands
        next.onBeforeCompile = (s) => {
          s.vertexShader =
            'varying vec3 vwN;\n' +
            s.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nvwN = normalMatrix * normal;',
            )
          s.fragmentShader =
            'varying vec3 vwN;\n' +
            s.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
 vec3 N = normalize(vwN) * (gl_FrontFacing ? 1. : -1.);
 float d = dot(N, normalize(vec3(-.54,.81,.58)));
 float band = floor(clamp(d*.68+.32,0.,.9999)*${bands}.0) / ${bands - 1}.0;
 outgoingLight *= mix(vec3(.27,.32,.44),vec3(1.38,1.32,1.27),band);
 outgoingLight += step(.48,d)*step(N.z,.35)*vec3(.085,.13,.17);
 #include <opaque_fragment>`,
            )
        }
      }
      cache.set(m, next)
    }
    obj.material = cache.get(m)
  }
  return cache
}
export function pixels(data, { width, height, pixel, outline, palette }) {
  const cols = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
  const alpha = new Uint8Array(width * height)
  let visible = 0,
    edges = 0
  for (let i = 0; i < alpha.length; i++) {
    const k = i * 4,
      x = i % width
    if (data[k + 3] < (pixel ? 128 : 1)) {
      data.fill(0, k, k + 4)
      continue
    }
    if (pixel) data[k + 3] = 255
    alpha[i] = 1
    visible++
    if (!x || x === width - 1 || i < width || i >= alpha.length - width) edges++
    let score = Infinity,
      best
    for (const rgb of cols) {
      const d = 2 * (rgb[0] - data[k]) ** 2 + 4 * (rgb[1] - data[k + 1]) ** 2 + (rgb[2] - data[k + 2]) ** 2
      if (d < score) {
        score = d
        best = rgb
      }
    }
    if (best) data.set(best, k)
  }
  if (outline) {
    const ink = cols.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])[0] ?? [12, 17, 27]
    for (let i = 0; i < alpha.length; i++)
      if (
        !alpha[i] &&
        ((i % width && alpha[i - 1]) ||
          (i % width < width - 1 && alpha[i + 1]) ||
          alpha[i - width] ||
          alpha[i + width])
      )
        data.set([...ink, 255], 4 * i)
  }
  return { visible, edges }
}
const wait = () => new Promise((ok) => setTimeout(ok, 0))
export async function spriteSheet(view, opts = {}, notify = () => {}, cancel = () => false) {
  await Promise.all(view.pending)
  const model = view.model,
    clip = opts.clip ? model.doc.clips.find((c) => c.name === opts.clip) : model.doc.clips[0]
  const meta = spritePlan(clip, opts)
  const {
    width,
    height,
    angles,
    frames,
    sheetWidth,
    sheetHeight,
    projection,
    padding,
    shading,
    bands,
    elevation,
  } = meta
  const canvas = document.createElement('canvas')
  canvas.width = sheetWidth
  canvas.height = sheetHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const r = new T.WebGLRenderer({ alpha: true, antialias: !meta.pixel, preserveDrawingBuffer: true })
  const cache = new Map(),
    scene = new T.Scene(),
    pivot = new T.Group()
  let group
  function clear() {
    if (!group) return
    pivot.remove(group)
    for (const o of group.children) o.geometry.dispose()
    group = null
  }
  try {
    r.setSize(width, height)
    r.setClearColor(0, 0)
    r.toneMapping = view.renderer.toneMapping
    r.toneMappingExposure = view.renderer.toneMappingExposure
    scene.environment = view.scene.environment
    scene.environmentIntensity = 0.72
    scene.add(pivot)
    for (const l of view.lights) if (l.visible) scene.add(l.clone())
    model.root.traverseVisible((o) => {
      if (o.isLight) {
        const l = o.clone()
        o.getWorldPosition(l.position)
        scene.add(l)
      }
    })
    // Measure the entire animated silhouette once. A fixed center, scale and
    // camera across every column and direction keep the pivot from jittering.
    const bounds = new T.Box3()
    for (const f of frames) {
      if (cancel()) throw Error('Sprite export cancelled')
      pose(model, clip, f)
      bounds.expandByObject(model.root, true)
    }
    valid(!bounds.isEmpty(), 'Add a visible mesh')
    const center = bounds.getCenter(new T.Vector3()),
      half = bounds.getSize(new T.Vector3()).multiplyScalar(0.5)
    const a = elevation * rad,
      aspect = width / height
    let radius = 0.0001
    for (const angle of angles) {
      const s = Math.abs(Math.sin(angle * rad)),
        c = Math.abs(Math.cos(angle * rad))
      radius = Math.max(
        radius,
        (half.x * c + half.z * s) / aspect,
        half.y * Math.abs(Math.cos(a)) + (half.x * s + half.z * c) * Math.abs(Math.sin(a)),
      )
    }
    radius /= 1 - 2 * padding
    const reach = half.length() || 1,
      dist = reach * 3 + radius * 2
    const cam =
      projection === 'orthographic'
        ? new T.OrthographicCamera(
            -radius * aspect,
            radius * aspect,
            radius,
            -radius,
            dist - reach * 1.5,
            dist + reach * 1.5,
          )
        : new T.PerspectiveCamera(
            (2 * Math.atan(radius / (dist - reach))) / rad,
            aspect,
            dist - reach * 1.5,
            dist + reach * 1.5,
          )
    cam.position.set(0, dist * Math.sin(a), dist * Math.cos(a))
    cam.rotation.x = -a
    meta.center = center.toArray()
    meta.cells = []
    for (const [col, frame] of frames.entries()) {
      if (cancel()) throw Error('Sprite export cancelled')
      pose(model, clip, frame)
      group = staticMeshes(model.root)
      group.position.copy(center).negate()
      stylize(group, shading, bands, cache)
      pivot.add(group)
      for (const [row, angle] of angles.entries()) {
        if (cancel()) throw Error('Sprite export cancelled')
        const x = col * width,
          y = row * height
        pivot.rotation.y = angle * rad
        r.render(scene, cam)
        ctx.drawImage(r.domElement, x, y)
        const cell = ctx.getImageData(x, y, width, height)
        const stats = pixels(cell.data, meta)
        ctx.putImageData(cell, x, y)
        meta.cells.push({ row, col, frame, angle, x, y, ...stats })
      }
      clear()
      notify(canvas, col + 1, frames.length)
      await wait()
    }
    meta.cells.sort((a, b) => a.row - b.row || a.col - b.col)
    valid(
      meta.cells.some((cell) => cell.visible),
      'No pixels rendered. Check visibility and materials.',
    )
    return { canvas, meta }
  } finally {
    clear()
    for (const m of cache.values()) m.dispose()
    r.dispose()
    r.forceContextLoss()
  }
}
export async function spriteBytes({ canvas, meta }, zip) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('Failed to encode sprite sheet')
  const png = new Uint8Array(await blob.arrayBuffer())
  return zip
    ? zipSync({ 'sheet.png': png, 'sheet.json': strToU8(JSON.stringify(meta, null, 2)) }, { level: 0 })
    : png
}
