import * as T from 'three'
import { build, dispose, pose } from '../../src/engine.js'
import { stageLight } from '../../src/filmLight.js'
import { stages, batches } from './sequence.js'

const $ = (q) => document.querySelector(q)
const steps = [...document.querySelectorAll('[data-step]')]
const versions = stages()
let selected = 3,
  preview
function select(i) {
  selected = i
  const doc = versions[i],
    name = ['Original', 'Repaint', 'Jetpack', 'Liftoff'][i]
  for (const [j, el] of steps.entries()) el.setAttribute('aria-pressed', String(i === j))
  $('#studio').href = './' + i + '/'
  for (const [id, extension] of [
    ['glb', 'glb'],
    ['project', 'openweld.json'],
  ]) {
    $('#' + id).href = './' + i + '/Orbit.' + extension
    $('#' + id).download = 'Orbit-' + name + '.' + extension
  }
  $('#inspect span').textContent = i ? 'View operations' : 'View scene JSON'
  preview?.setModel(doc)
}
for (const [i, el] of steps.entries()) el.onclick = () => select(i)

const modal = $('dialog')
$('#inspect').onclick = () => {
  const ops = batches[selected]
  $('#opsHeading').textContent = selected
    ? 'Step ' + selected + ' · ' + ops.length + ' operations'
    : 'Original Orbit scene'
  $('#explain').textContent = selected
    ? 'These edits apply to the previous step. The full patch combines all three batches for the original Orbit scene.'
    : 'This is the starting project. Download the full patch to replay all three edits in OpenWeld.'
  $('code').textContent = JSON.stringify(selected ? ops : versions[0], null, 2)
  $('#copy span').textContent = 'Copy JSON'
  modal.showModal()
  $('pre').scrollTop = 0
}
$('#close').onclick = () => modal.close()
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('code').textContent)
    $('#copy span').textContent = 'Copied'
  } catch {
    const sel = getSelection()
    sel.selectAllChildren($('code'))
    $('#copy span').textContent = 'Use your copy shortcut'
  }
}
const canvas = $('canvas')
function fallback() {
  canvas.hidden = true
  $('.still').hidden = false
  for (const el of ['.transport', '#hint', '#angles']) $(el).hidden = true
  $('#status').textContent =
    'Showing the flight poster. Enable WebGL 2 for a live preview. Each step still has its own downloads.'
  preview = null
}
function viewer(context) {
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(28, 1, 0.1, 70)
  const center = new T.Vector3(0, 1.815, -0.2)
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let playing = !still.matches,
    visible = true,
    frame = 0,
    last = 0,
    raf = 0,
    drag,
    model,
    clip,
    yaw,
    pitch
  const light = new T.DirectionalLight(0xb5def0, 2.3)
  light.position.set(-3, 3, -4)
  scene.add(light)
  const rim = new T.DirectionalLight(0x84a3c9, 0.95)
  rim.position.set(0, -3, 0)
  scene.add(rim)
  const disk = new T.Group()
  scene.add(disk)
  for (const r of [1.46, 1.5, 1.8]) {
    const ring = new T.Mesh(
      new T.RingGeometry(r, r + 0.009, 128),
      new T.MeshBasicMaterial({
        color: 0xd5dedc,
        transparent: true,
        opacity: r === 1.5 ? 0.48 : 0.17,
        side: T.DoubleSide,
      }),
    )
    ring.rotation.x = -Math.PI / 2
    disk.add(ring)
  }
  const shadow = new T.Mesh(
    new T.PlaneGeometry(8, 8),
    new T.ShadowMaterial({ opacity: 0.11, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.receiveShadow = true
  shadow.position.y = -0.01
  scene.add(shadow)
  // A soft contact patch under the feet and additive light at the two outlets.
  const surface = document.createElement('canvas')
  surface.width = surface.height = 128
  const ctx = surface.getContext('2d')
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'white')
  gradient.addColorStop(0.33, '#ffffffa0')
  gradient.addColorStop(1, '#ffffff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const feather = new T.CanvasTexture(surface)
  const contact = new T.Mesh(
    new T.PlaneGeometry(2.8, 1.55),
    new T.MeshBasicMaterial({ color: 0x01091c, transparent: true, map: feather, depthWrite: false }),
  )
  contact.rotation.x = -Math.PI / 2
  scene.add(contact)
  const plume = new T.SpriteMaterial({
    map: feather,
    color: 0x28afff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const lights = [new T.Sprite(plume), new T.Sprite(plume)]
  scene.add(...lights)
  const scrub = $('#scrub'),
    play = $('#play')
  function draw(now) {
    raf = 0
    if (last && playing) frame = (frame + (Math.min(now - last, 120) * clip.fps) / 1000) % clip.end
    last = now
    pose(model, clip, frame)
    const altitude = model.objects.Orbit.position.y
    contact.material.opacity = 0.82 - 0.72 * altitude
    contact.scale.setScalar(1 + altitude * 0.42)
    for (const [j, light] of lights.entries()) {
      const cone = model.objects[j ? 'Burn_R' : 'Burn_L']
      light.visible = !!cone && cone.scale.y > 0.03
      if (light.visible) {
        cone.localToWorld(light.position.set(0, -0.28, 0))
        light.scale.set(0.72, 1.44, 0.72).multiplyScalar(cone.scale.y)
      }
    }
    camera.position
      .setFromSphericalCoords(Math.max(10.95, 10.24 / camera.aspect), Math.PI / 2 - pitch, yaw)
      .add(center)
    camera.lookAt(center)
    renderer.render(scene, camera)
    const f = Math.round(frame)
    scrub.value = f
    $('output').textContent = String(f).padStart(3, '0') + ' / ' + String(clip.end).padStart(3, '0')
    if (playing) request()
  }
  function request() {
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(draw)
  }
  function setPlaying(on) {
    playing = on
    last = 0
    play.title = playing ? 'Pause' : 'Play'
    play.setAttribute('aria-label', play.title)
    play.classList.toggle('paused', !playing)
    request()
  }
  function orient(angle = -0.47, tilt = 0.155) {
    yaw = angle
    pitch = T.MathUtils.clamp(tilt, -0.82, 1.18)
    $('#back').setAttribute('aria-pressed', String(Math.cos(yaw) < 0))
    request()
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return
    renderer.setPixelRatio(Math.min(2, devicePixelRatio, 1700 / width))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    request()
  }
  function visibility() {
    last = 0
    if (!visible || document.hidden) {
      cancelAnimationFrame(raf)
      raf = 0
    } else request()
  }
  play.onclick = () => setPlaying(!playing)
  still.onchange = () => setPlaying(!still.matches)
  scrub.oninput = () => {
    setPlaying(false)
    frame = +scrub.value
  }
  $('#back').onclick = () => orient(Math.cos(yaw) < 0 ? -0.47 : Math.PI - 0.35)
  $('#reset').onclick = () => orient()
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, yaw, pitch }
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  canvas.onpointermove = (e) => {
    if (drag && e.isPrimary)
      orient(drag.yaw + (drag.x - e.clientX) * 0.012, drag.pitch + (e.clientY - drag.y) * 0.007)
  }
  canvas.onkeydown = (e) => {
    const delta = { ArrowLeft: [-0.24, 0], ArrowRight: [0.24, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[
      e.key
    ]
    if (delta) {
      e.preventDefault()
      orient(yaw + delta[0], pitch + delta[1])
    }
    if (e.key === 'Home') {
      e.preventDefault()
      orient()
    }
  }
  document.addEventListener('visibilitychange', visibility)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    visibility()
  }).observe(canvas)
  new ResizeObserver(resize).observe(canvas)
  canvas.addEventListener('webglcontextlost', () => {
    visible = false
    visibility()
    fallback()
  })
  for (const el of ['.transport', '#hint', '#angles', 'canvas']) $(el).hidden = false
  $('.still').hidden = true
  resize()
  orient()
  function setModel(doc) {
    if (model) {
      scene.remove(model.root)
      dispose(model)
    }
    model = build(doc)
    model.root.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true
    })
    scene.add(model.root)
    if (!scene.environment) {
      const rig = stageLight(renderer, scene, model)
      rig.update(0.038, center, 4.5)
      scene.environmentIntensity = 0.5
      scene.environmentRotation.set(-0.06, 0.84, 0)
      const key = scene.children.find((o) => o.isDirectionalLight && o.castShadow)
      key.shadow.mapSize.set(1024, 1024)
      key.position.set(-4, 7, 4.5)
      key.color.set(0xfff5ef)
      key.intensity = 2.08
    }
    clip = doc.clips[0]
    frame = selected === 3 ? 38 : 0
    $('#clip').textContent = clip.name
    scrub.max = clip.end
    setPlaying(playing)
  }
  return { setModel }
}
try {
  const ctx = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (ctx) preview = viewer(ctx)
  else fallback()
  select(3)
} catch (err) {
  console.error(err)
  fallback()
}
