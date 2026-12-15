import * as T from 'three'
import { orbit } from '../src/examples.js'
import { build } from '../src/engine.js'
import { stageLight } from '../src/filmLight.js'

const V = (x, y, z) => new T.Vector3(x, y, z)
const rad = T.MathUtils.degToRad

// Overlay the joints from the actual scene hierarchy. The display handles
// use world positions so they follow a pose even across non-bone groups.
function skeleton(model, scene) {
  const overlay = new T.Group()
  scene.add(overlay)
  const material = (color) =>
    new T.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true })
  const blue = material(0x59b3ff),
    dot = material(0xc1f6ff)
  const joint = new T.SphereGeometry(0.031, 14, 10)
  const bone = new T.OctahedronGeometry(1)
  const parts = []
  for (const obj of Object.values(model.objects)) {
    if (!obj.isBone) continue
    const handle = new T.Mesh(joint, dot)
    handle.renderOrder = 4
    overlay.add(handle)
    const parent = obj.parent.isBone ? obj.parent : null
    const edge = new T.Mesh(bone, blue)
    edge.renderOrder = 3
    if (parent) overlay.add(edge)
    parts.push({ obj, handle, edge, parent })
  }
  const crown = new T.Mesh(joint, dot)
  const axis = new T.Mesh(bone, blue)
  crown.renderOrder = 4
  axis.renderOrder = 3
  overlay.add(crown, axis)
  parts.push({ obj: model.objects.Helmet, handle: crown, edge: axis, parent: model.objects.Head })
  const start = V(),
    to = V(),
    up = V(0, 1, 0)
  overlay.visible = false
  return (show) => {
    overlay.visible = show
    if (!show) return
    model.root.updateMatrixWorld()
    for (const { obj, handle, parent, edge } of parts) {
      handle.position.setFromMatrixPosition(obj.matrixWorld)
      if (!parent) continue
      start.setFromMatrixPosition(parent.matrixWorld)
      to.subVectors(handle.position, start)
      edge.position.lerpVectors(start, handle.position, 0.5)
      edge.scale.set(0.036, to.length() * 0.5, 0.036)
      edge.quaternion.setFromUnitVectors(up, to.normalize())
    }
  }
}

// A soft halo around the face lights without a full-frame bloom pass.
function glints(objects) {
  const source = document.createElement('canvas')
  source.width = source.height = 128
  const ctx = source.getContext('2d')
  const ramp = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  ramp.addColorStop(0, '#c3ffff')
  ramp.addColorStop(0.35, '#38c5ff80')
  ramp.addColorStop(1, '#134eff00')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, 128, 128)
  const glow = new T.SpriteMaterial({
    map: new T.CanvasTexture(source),
    blending: T.AdditiveBlending,
    opacity: 0.56,
    depthWrite: false,
    transparent: true,
  })
  return ['L', 'R'].map((side) => {
    const light = new T.Sprite(glow)
    light.position.z = 0.054
    light.scale.set(0.41, 0.61, 1)
    objects['Eye_' + side].add(light)
    return light
  })
}

export function start(stage, context) {
  const canvas = stage.querySelector('#bot')
  const renderer = new T.WebGLRenderer({ context, canvas, antialias: true, alpha: true })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.09
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(27, 1, 0.1, 50)
  const model = build(orbit())
  const { objects, mats } = model
  scene.add(model.root)
  const lights = stageLight(renderer, scene, model)
  const center = V(0, 1.8, 0)
  lights.update(0.04, center, 3.6)
  scene.environmentIntensity = 0.395
  scene.environmentRotation.set(-0.06, 0.84, 0)
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const key = scene.children.find((o) => o.isDirectionalLight && o.castShadow)
  key.color.set(0xf3faff)
  key.intensity = 2.06
  key.position.set(-6.3, 9.8, 3.5)
  key.shadow.mapSize.set(1024, 1024)
  const edge = scene.children.find((o) => o.isDirectionalLight && !o.castShadow)
  edge.color.set(0x477fff)
  edge.position.set(2.7, 3.9, -2.6)
  edge.intensity = 6.7
  const rim = new T.DirectionalLight(0x68ccff, 4.9)
  rim.position.set(-3, 3, -5)
  scene.add(rim)
  const bounce = new T.DirectionalLight(0x4058ff, 1.2)
  bounce.position.set(0, -3, 0.5)
  scene.add(bounce)
  mats.Tangerine.color.set('#1246cd')
  mats.Tangerine.clearcoat = 0.4
  mats.Ceramic.color.set('#cfd8f2')
  mats.Ceramic.roughness = 0.25
  mats.Obsidian.color.set('#010419')
  mats.Obsidian.roughness = 0.26
  mats.Obsidian.envMapIntensity = 0.31
  mats.Ion.color.set('#002359')
  mats.Ion.emissive.set('#00aeff')
  mats.Ion.emissiveIntensity = 1.5
  const optic = new T.MeshBasicMaterial({ color: 0x92faff, toneMapped: false })
  objects.OpticL.material = objects.OpticR.material = optic
  const glow = glints(objects)
  const rig = skeleton(model, scene)
  const ghost = new T.MeshStandardMaterial({ color: 0x182d53, metalness: 0.25, roughness: 0.7 })
  const lines = new T.LineBasicMaterial({ color: 0x79c7ff, opacity: 0.8, transparent: true })
  const meshes = Object.values(objects)
    .filter((o) => o.isMesh)
    .map((mesh) => ({ mesh, original: mesh.material }))
  let mode = 'render',
    dragging = null,
    yaw = 0,
    pitch = 0,
    time = 0
  let visible = true,
    covered = false,
    pending = 0,
    lastTime = 0
  const motion = stage.querySelector('.motion')
  const prefersStill = matchMedia('(prefers-reduced-motion: reduce)')
  let playing = !prefersStill.matches
  function changeMode(next) {
    mode = next
    for (const part of meshes) {
      const { mesh } = part
      if (mode === 'wire' && !part.lines) {
        part.lines = new T.LineSegments(new T.EdgesGeometry(mesh.geometry, 4), lines)
        mesh.add(part.lines)
      }
      if (part.lines) part.lines.visible = mode === 'wire'
      mesh.material = mode === 'render' ? part.original : ghost
    }
    for (const light of glow) light.visible = mode === 'render'
    for (const button of stage.querySelectorAll('[data-mode]'))
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    request()
  }

  // Pose the robot in a weightless stride and make a small periodic wave.
  const turn = (id, x, y, z) => objects[id].rotation.set(rad(x), rad(y), rad(z), 'YXZ')
  function draw() {
    const pulse = Math.sin(time * 1.58)
    const wave = time % 9
    const lift = T.MathUtils.smoothstep(wave, 4.8, 5.65) * (1 - T.MathUtils.smoothstep(wave, 7.1, 8.0))
    const blink = Math.pow(Math.max(0, Math.cos((time - 3) * 1.56)), 200)
    objects.Orbit.position.y = 0.08 + pulse * 0.043
    turn('Orbit', 0, -28 + Math.sin(time * 0.94) * 3, -11 + pulse)
    turn('Head', -1 + 3 * Math.sin(time), 8 + 5 * Math.sin(time * 0.72), 17 + 3 * pulse)
    turn('Spine', 4, -3, 0)
    turn('Arm_L', 9, 0, 34 + 4 * pulse + 53 * lift)
    turn('Elbow_L', -20, -28 * lift, 15 + lift * (56 + 19 * Math.sin(time * 8)))
    turn('Hand_L', 0, -28 - lift * 50, 5)
    turn('Arm_R', -24, 12, -31 + 3 * pulse)
    turn('Elbow_R', -23, -8, -16)
    turn('Thigh_R', -35 + pulse * 4, 2, -12)
    turn('Knee_R', 47, 0, 3)
    turn('Foot_R', -6, -9, 3)
    turn('Thigh_L', 13 + pulse * 4, -3, 11)
    turn('Knee_L', 30, 0, -4)
    turn('Foot_L', -12, 11, -4)
    objects.Eye_L.scale.y = objects.Eye_R.scale.y = 1 - 0.94 * blink
    camera.position.setFromSphericalCoords(8.7, Math.PI / 2 - 0.096 - pitch, yaw).add(center)
    camera.lookAt(center)
    rig(mode === 'rig')
    renderer.render(scene, camera)
  }
  function tick(now) {
    pending = 0
    if (playing) {
      if (lastTime && now - lastTime < 31 && !dragging) return request()
      if (lastTime) time += Math.min((now - lastTime) / 1000, 0.06)
      lastTime = now
    }
    draw()
    if (playing) request()
  }
  function request() {
    if (!pending && visible && !covered && !document.hidden) pending = requestAnimationFrame(tick)
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const dpr = Math.min(devicePixelRatio, 2, 1200 / width)
    renderer.setSize(Math.round(width * dpr), Math.round(height * dpr), false)
    request()
  }
  function updateButton() {
    stage.classList.toggle('still', !playing)
    motion.title = playing ? 'Pause animation' : 'Play animation'
    motion.setAttribute('aria-label', motion.title)
    lastTime = 0
    request()
  }
  function rotate(horizontal, vertical) {
    yaw = horizontal
    pitch = T.MathUtils.clamp(vertical, -0.85, 0.85)
    request()
  }
  motion.onclick = () => {
    playing = !playing
    updateButton()
  }
  prefersStill.onchange = () => {
    playing = !prefersStill.matches
    updateButton()
  }
  canvas.onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    canvas.setPointerCapture(event.pointerId)
    dragging = { x: event.clientX, y: event.clientY, yaw, pitch }
  }
  canvas.onlostpointercapture = () => {
    dragging = null
  }
  canvas.onpointermove = (event) => {
    if (!dragging || !event.isPrimary) return
    rotate(
      dragging.yaw - (event.clientX - dragging.x) * 0.011,
      dragging.pitch + (event.clientY - dragging.y) * 0.006,
    )
  }
  canvas.ondblclick = () => rotate(0, 0)
  canvas.onkeydown = (event) => {
    const step = {
      ArrowLeft: [-0.24, 0],
      ArrowRight: [0.24, 0],
      ArrowUp: [0, 0.17],
      ArrowDown: [0, -0.17],
      Home: [-yaw, -pitch],
    }[event.key]
    if (step) {
      event.preventDefault()
      rotate(yaw + step[0], pitch + step[1])
    }
  }
  for (const button of stage.querySelectorAll('[data-mode]'))
    button.onclick = () => changeMode(button.dataset.mode)
  function visibility() {
    lastTime = 0
    if (!visible || covered || document.hidden) {
      cancelAnimationFrame(pending)
      pending = 0
    } else request()
  }
  document.addEventListener('visibilitychange', visibility)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    visibility()
  }).observe(stage)
  const dialog = document.querySelector('dialog')
  const watchDialog = () => {
    covered = dialog.open
    visibility()
  }
  new MutationObserver(watchDialog).observe(dialog, { attributes: true, attributeFilter: ['open'] })
  watchDialog()
  canvas.addEventListener('webglcontextlost', () => {
    playing = false
  })
  canvas.hidden = false
  resize()
  draw()
  new ResizeObserver(resize).observe(canvas)
  stage.querySelector('.poster').hidden = true
  stage.querySelector('.tools').hidden = false
  updateButton()
}
