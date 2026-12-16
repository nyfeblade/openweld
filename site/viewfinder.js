import * as T from 'three'
import { build } from '../src/engine.js'
import { stageLight } from '../src/filmLight.js'

// Only the display transforms change. Opening Vanta in the studio loads the original film.
export async function viewfinder(figure) {
  const canvas = figure.querySelector('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!context) return
  const response = await fetch('./vanta/vanta.openweld.json')
  if (!response.ok) throw Error('Camera project unavailable')
  const loader = new T.TextureLoader()
  const textures = []
  const model = build(await response.json(), (url) => {
    let texture
    textures.push(
      new Promise((resolve, reject) => {
        texture = loader.load(url, resolve, undefined, reject)
      }),
    )
    return texture
  })
  await Promise.all(textures)
  const r = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true })
  r.toneMapping = T.ACESFilmicToneMapping
  r.toneMappingExposure = 0.96
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(24, 1, 0.1, 80)
  const pivot = new T.Group()
  scene.add(pivot)
  pivot.add(model.root)
  const light = stageLight(r, scene, model, { ambient: 0.82, key: 1.58, edge: 1.05 })
  light.update(0.07, new T.Vector3(), 6)
  scene.environmentRotation.x = 0.16
  scene.environmentRotation.y = 1.41
  for (const child of scene.children)
    if (child.isDirectionalLight) child.color.lerp(new T.Color(0xfffbef), 0.63)
  // A bounding box for each mesh keeps the view tight even when the lens is pulled apart.
  const bounds = []
  const extent = new T.Box3()
  model.root.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.computeBoundingBox()
    bounds.push(o)
  })
  const { Prime, Rangefinder } = model.objects
  const sections = []
  function slide(part, y, z) {
    sections.push({ part, home: part.position.clone(), offset: new T.Vector3(0, y, z) })
  }
  // Keep the markings, grip and glass with the corresponding lens rings.
  slide(Prime, 0, 0.65)
  for (const part of Prime.children) {
    let z = part.position.z
    if (part.name === 'Focus_ring') z = 0.53
    slide(part, 0, z < 0.2 ? 0 : z < 0.4 ? 0.34 : z < 0.7 ? 0.72 : z < 0.95 ? 1.12 : z < 1.07 ? 1.56 : 1.93)
  }
  for (const part of Rangefinder.children) {
    if (/^(Dial|Trigger$)/.test(part.name)) slide(part, 0.47, 0)
  }
  const wire = new T.MeshBasicMaterial({ color: 0x292925, wireframe: true })
  const clay = new T.MeshBasicMaterial({
    color: 0xf8f7f2,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  const rest = { yaw: 0.54, pitch: 0.31, roll: 0.105, spread: 0 }
  const parts = { yaw: 1.05, pitch: 0.21, roll: -0.06, spread: 1 }
  const target = { ...rest }
  const view = { ...rest }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const buttons = [...figure.querySelectorAll('[data-view]')]
  const angle = figure.querySelector('output')
  const reset = figure.querySelector('.reset')
  let frame = 0,
    last = 0,
    drag,
    mode = 'solid',
    ready = false
  function request() {
    if (!frame && ready) frame = requestAnimationFrame(draw)
  }
  function draw(now) {
    frame = 0
    const k = reduced.matches ? 1 : 1 - Math.exp(-Math.min(60, now - last) / (drag ? 35 : 115))
    last = now
    for (const key of Object.keys(view)) {
      const d = target[key] - view[key]
      if (Math.abs(d) > 0.0004 && k < 1) {
        view[key] += d * k
        request()
      } else view[key] = target[key]
    }
    const { yaw, pitch, roll, spread } = view
    pivot.rotation.set(pitch, yaw, roll, 'ZXY')
    model.root.position.set(0.205 - 0.4 * spread, 0.015 - 0.26 * spread, -0.22 - 0.96 * spread)
    for (const { part, home, offset } of sections) part.position.copy(home).addScaledVector(offset, spread)
    const height = Math.max(4.51, 6.13 / camera.aspect) + 0.7 * spread
    const tangent = Math.tan((camera.fov * Math.PI) / 360)
    let distance = height / (2 * tangent)
    pivot.updateMatrixWorld()
    for (const o of bounds) {
      extent.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)
      const { min, max } = extent
      const radius = Math.max(Math.max(-min.x, max.x) / camera.aspect, -min.y, max.y)
      distance = Math.max(distance, max.z + radius / (tangent * 0.974))
    }
    camera.position.z = distance
    const degrees = Math.round(((yaw % (2 * Math.PI)) * 180) / Math.PI)
    angle.textContent = String((degrees + 360) % 360).padStart(3, '0') + '°'
    if (mode === 'mesh') {
      r.autoClear = false
      r.clear()
      scene.overrideMaterial = clay
      r.render(scene, camera)
      scene.overrideMaterial = wire
      r.render(scene, camera)
      scene.overrideMaterial = null
      r.autoClear = true
    } else r.render(scene, camera)
  }
  function orient(name) {
    mode = name
    Object.assign(target, name === 'parts' ? parts : rest)
    view.yaw = target.yaw + Math.atan2(Math.sin(view.yaw - target.yaw), Math.cos(view.yaw - target.yaw))
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(name === b.dataset.view)))
    figure.dataset.style = name
    request()
  }
  for (const button of buttons) button.onclick = () => orient(button.dataset.view)
  reset.onclick = () => orient('solid')
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch }
    figure.classList.add('turning')
  }
  canvas.onpointermove = (e) => {
    if (!e.isPrimary) return
    if (!drag) {
      if (
        e.pointerType === 'mouse' &&
        !reduced.matches &&
        mode === 'solid' &&
        Math.abs(target.yaw - rest.yaw) < 0.14 &&
        Math.abs(target.pitch - rest.pitch) < 0.08
      ) {
        target.yaw = rest.yaw + (e.offsetX / canvas.clientWidth - 0.5) * 0.21
        target.pitch = rest.pitch + (e.offsetY / canvas.clientHeight - 0.5) * 0.12
        request()
      }
      return
    }
    const speed = 5.5 / canvas.clientWidth
    target.yaw = drag.yaw + (e.clientX - drag.x) * speed
    target.pitch = T.MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * speed, -1.45, 1.45)
    request()
  }
  canvas.onlostpointercapture = () => {
    drag = null
    figure.classList.remove('turning')
  }
  canvas.ondblclick = () => orient(mode)
  canvas.onkeydown = (e) => {
    if (e.key === 'Home') orient(mode)
    else if (e.key === 'ArrowLeft') target.yaw -= 0.22
    else if (e.key === 'ArrowRight') target.yaw += 0.22
    else if (e.key === 'ArrowUp') target.pitch = Math.max(-1.45, target.pitch - 0.16)
    else if (e.key === 'ArrowDown') target.pitch = Math.min(1.45, target.pitch + 0.16)
    else return
    e.preventDefault()
    request()
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const scale = Math.min(2, 1920 / w, devicePixelRatio * 1.55)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    r.setSize(Math.round(w * scale), Math.round(h * scale), false)
    draw(performance.now())
    figure.classList.add('live')
  }
  const observer = new ResizeObserver(resize)
  function poster() {
    ready = false
    observer.disconnect()
    cancelAnimationFrame(frame)
    figure.classList.remove('live')
    canvas.hidden = true
  }
  canvas.addEventListener('webglcontextlost', poster)
  canvas.hidden = false
  ready = true
  resize()
  observer.observe(canvas)
}
