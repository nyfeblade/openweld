import * as T from 'three'
import { validate } from '../engine.js'
import { defaultShot } from '../director.js'
import { openFilm } from '../film.js'
import { flight } from './game.js'
const doc = validate(JSON.parse(document.getElementById('project').textContent)),
  g = doc.game
document.body.innerHTML = `<style>
*{box-sizing:border-box}body{font:16px system-ui;overflow:hidden;user-select:none;touch-action:none}
#world,canvas,#overlay{position:fixed;inset:0;width:100%;height:100%;object-fit:contain}
#overlay{display:grid;place-content:center;text-align:center;background:linear-gradient(#00111c35,#000e19bb);backdrop-filter:blur(5px)}
#overlay[hidden]{display:none}
h1{font-weight:450;font-size:clamp(34px,7vw,120px);letter-spacing:.2em;margin:.1em 0 .2em;padding-left:.2em}
p{margin:0 20px 1.4em;line-height:1.6;color:#d6ebef}
header,footer{display:flex;position:fixed;left:4%;right:4%;justify-content:space-between;align-items:center;text-shadow:0 1px 4px #001923}
header{top:4%}footer{bottom:4%}button{border:1px solid #b6eaf98a;padding:.85em 1.4em;border-radius:2em;background:#001725a6;color:white;cursor:pointer;font:inherit}
#start{color:#132027;background:#dcfbff;font-weight:650;border:none;justify-self:center}
small,header,footer{font:600 clamp(11px,1.2vw,16px) ui-monospace,monospace;letter-spacing:.11em;color:#cffafd}
#target{color:#ffc462}progress{position:fixed;bottom:0;left:0;accent-color:#8ff;width:100%;height:4px}
</style>
<main id="world"></main><header><b id="life"></b><b id="score"></b><button id="pause">Pause</button></header>
<footer><span id="target"></span><span id="elapsed"></span></footer><progress value="0" max="1"></progress>
<section id="overlay"><small>OPENWELD &nbsp; / &nbsp; EXPEDITION</small><h1></h1><p id="message">Preparing the dive…</p><button id="start" disabled>Loading</button></section>`
const $ = (s) => document.querySelector(s)
document.title = $('h1').textContent = doc.name.toUpperCase()
async function run() {
  const f = await openFilm(doc, { mode: 'director', width: 1280, height: 720, sound: 'off' })
  $('#world').append(f.canvas)
  let session = flight(g),
    audio
  const hiddenByRules = (g.rules || [])
    .filter((r) => r.node)
    .map((r) => doc.nodes.find((n) => n.id === r.node))
  const keys = new Set()
  const colors = { gate: 0xffb038, hazard: 0xf91b51, boost: 0x31f6ea }
  const objects = g.entities.map((e) => {
    const obj = new T.Group()
    obj.position.fromArray(e.p)
    const mat = new T.MeshBasicMaterial({ color: new T.Color(colors[e.kind]).multiplyScalar(4), fog: false })
    obj.add(new T.Mesh(new T.TorusGeometry(e.radius, 0.046, 8, 48), mat))
    if (e.kind !== 'gate')
      obj.add(
        new T.Mesh(
          new T.IcosahedronGeometry(e.radius * 0.73, 0),
          new T.MeshBasicMaterial({ color: colors[e.kind], wireframe: true }),
        ),
      )
    for (let i = 0; i < 8; i++) {
      const coin = new T.Mesh(new T.OctahedronGeometry(0.1), mat)
      coin.position.set(Math.sin(i * 0.7854) * e.radius, Math.cos(i * 0.7854) * e.radius, 0)
      obj.add(coin)
    }
    f.scene.add(obj)
    return obj
  })
  function ping(hz, length = 0.24) {
    if (!audio) return
    const gain = audio.createGain(),
      osc = audio.createOscillator(),
      t = audio.currentTime
    gain.gain.setValueAtTime(0.001, t)
    gain.gain.exponentialRampToValueAtTime(0.11, t + 0.007)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.frequency.value = hz
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + length)
  }
  function overlay(phase) {
    const s = session.state
    s.phase = phase
    $('#overlay').hidden = phase === 'playing'
    $('h1').textContent =
      { won: 'CONNECTED', lost: 'SIGNAL LOST', paused: 'PAUSED' }[phase] || doc.name.toUpperCase()
    $('#message').textContent =
      phase === 'ready'
        ? 'Fly through ' +
          g.required +
          ' gold rings. Avoid red and collect blue to repair. Use arrows, WASD, a controller or drag.'
        : s.score + ' rings collected  /  ' + g.required + ' required'
    $('#start').disabled = false
    $('#start').textContent =
      phase === 'ready' ? 'Begin expedition' : phase === 'paused' ? 'Resume' : 'Dive again'
  }
  function toggle() {
    const phase = session.state.phase
    if (phase === 'playing') return overlay('paused')
    if (phase !== 'paused') session = flight(g)
    if (globalThis.AudioContext) {
      audio ??= new AudioContext()
      audio.resume()
      ping(293.66)
    }
    overlay('playing')
  }
  $('#pause').onclick = $('#start').onclick = toggle
  let drag = null
  addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Escape') {
      e.preventDefault()
      if (!e.repeat) toggle()
    } else keys.add(e.code)
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  addEventListener('blur', () => {
    keys.clear()
    drag = null
    if (session.state.phase === 'playing') overlay('paused')
  })
  f.canvas.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, ...session.state.p]
    f.canvas.setPointerCapture(e.pointerId)
  }
  let move = [0, 0]
  f.canvas.onpointermove = (e) => {
    if (drag) move = [((e.clientX - drag[0]) * 9) / innerWidth, ((drag[1] - e.clientY) * 6) / innerHeight]
  }
  f.canvas.onpointerup = f.canvas.onpointercancel = () => {
    drag = null
    move = [0, 0]
  }
  const pressed = (a, b) => Number(keys.has(a) || keys.has(b))
  let last = performance.now(),
    button = false,
    beat = -1
  function tick(now) {
    const dt = (now - last) / 1000
    last = now
    const pad = navigator.getGamepads?.()?.[0],
      held = pad?.buttons[0]?.pressed
    if (held && !button) toggle()
    button = held
    if (session.state.phase === 'playing') {
      const input = [
        pressed('ArrowRight', 'KeyD') - pressed('ArrowLeft', 'KeyA'),
        pressed('ArrowUp', 'KeyW') - pressed('ArrowDown', 'KeyS'),
      ]
      for (let i = 0; i < 2; i++) {
        if (drag) input[i] = 2 * (drag[2 + i] + move[i] - session.state.p[i])
        else if (Math.abs(pad?.axes[i]) > 0.17) input[i] = pad.axes[i] * (i ? -1 : 1)
      }
      const s = session.state
      for (const event of session.advance(dt, input))
        ping(
          typeof event === 'number'
            ? event
            : { gate: 587 * 2 ** ((s.combo % 5) / 12), hazard: 82, miss: 146, boost: 880 }[event],
        )
      const b = Math.floor(s.elapsed * 1.5)
      if (beat !== b) {
        beat = b
        ping([110, 146.83, 220, 164.81, 87.31, 130.81, 196, 220][b % 8], 0.72)
      }
      draw()
      if (s.phase !== 'playing') overlay(s.phase)
    }
    requestAnimationFrame(tick)
  }
  function draw() {
    const s = session.state,
      [x, y, z] = s.p,
      u = s.elapsed / g.seconds
    const target = session.list.find((e) => !e.done && e.kind === 'gate')
    for (const e of session.list) {
      objects[e.i].visible = !e.done && z - e.p[2] < 16
      objects[e.i].rotation.z = s.elapsed * (e.kind === 'gate' ? 0.59 : -1.4)
    }
    const camera = { ...defaultShot(5.8, [x * 0.4, y * 0.52 + 1.36, z - 1.2]), tilt: 5, fov: 49, blur: 0 }
    f.draw(u, {
      camera,
      pose(model) {
        for (const node of hiddenByRules)
          model.objects[node.id].visible = s.visibility.get(node.id) ?? node.visible !== false
        const o = model.objects[g.player]
        o.position.set(x, y, z)
        o.rotation.set(-s.v[1] * 0.062, Math.PI - s.v[0] * 0.075, s.v[0] * 0.083)
        model.root.updateMatrixWorld(true)
      },
    })
    $('#world').style.filter = s.flash ? 'sepia(.9) saturate(6) hue-rotate(-42deg)' : ''
    $('#score').textContent = s.score + ' / ' + g.required + ' RINGS'
    $('#life').textContent = 'HULL  ' + '◆'.repeat(Math.max(0, s.health))
    $('#elapsed').textContent = Math.ceil(g.seconds - s.elapsed) + ' s'
    $('progress').value = u
    $('#target').textContent =
      s.elapsed < s.until
        ? s.message
        : target
          ? 'GATE  ' +
            (target.p[0] > x + 0.55 ? '→' : target.p[0] < x - 0.55 ? '←' : '') +
            (target.p[1] > y + 0.55 ? '↑' : target.p[1] < y - 0.55 ? '↓' : '') +
            '  ' +
            (z - target.p[2]).toFixed(1) +
            ' m'
          : 'RETURN'
  }
  overlay('ready')
  draw()
  requestAnimationFrame(tick)
}
run().catch((e) => ($('#message').textContent = e.message))
