import * as T from 'three'
import { dandelion, dandelionGeometry } from '../../src/dandelion.js'
const $ = (id) => document.getElementById(id)
const canvas = $('flower'),
  renderer = new T.WebGLRenderer({
    canvas,
    preserveDrawingBuffer: true,
    antialias: false,
    powerPreference: 'high-performance',
  })
let seed = 843123
function rnd() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
function sky() {
  const c = document.createElement('canvas')
  c.width = 2400
  c.height = 1600
  const g = c.getContext('2d')
  g.scale(0.8, 0.8)
  const back = g.createLinearGradient(0, 0, 0, 2000)
  for (const [h, color] of [
    [0, '#302d34'],
    [0.21, '#7d6053'],
    [0.38, '#d39250'],
    [0.52, '#92542f'],
    [0.68, '#18252a'],
    [1, '#0a1115'],
  ])
    back.addColorStop(h, color)
  g.fillStyle = back
  g.fillRect(0, 0, 3000, 2000)
  function glow(x, y, w, h, color, fall = 0) {
    g.save()
    g.translate(x, y)
    g.scale(w, h)
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    r.addColorStop(0, color)
    r.addColorStop(fall, color)
    r.addColorStop(1, color.slice(0, 7) + '00')
    g.fillStyle = r
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  glow(1460, 907, 1687, 938, '#ffbf6a', 0.13)
  glow(1460, 952, 901, 684, '#ffe694', 0.28)
  glow(1460, 978, 666, 560, '#fff5cc', 0.49)
  glow(1090, 915, 410, 665, '#ffb86280')
  glow(1470, 1170, 845, 295, '#fca04790')
  glow(161, 260, 848, 470, '#1815167a')
  glow(2780, 927, 500, 710, '#e4a7637d')
  g.save()
  g.filter = 'blur(38px)'
  function bush(x, y, w, h, col) {
    g.fillStyle = col
    g.fillRect(x - w * 0.07, y, w * 0.16, h * 1.4)
    for (let i = 0; i < 56; i++) {
      const u = (rnd() - 0.5) * 2,
        dy = (rnd() - 0.5) * 2
      g.beginPath()
      g.ellipse(
        x + u * w * 0.61,
        y + dy * h * 0.65 + u * u * 76,
        w * (0.25 + rnd() * 0.32),
        h * (0.25 + rnd() * 0.36),
        rnd() * 0.6,
        0,
        6.3,
      )
      g.fill()
    }
  }
  bush(-85, 682, 224, 568, '#110e09')
  bush(446, 780, 240, 312, '#151608')
  bush(2480, 665, 159, 316, '#1c140c')
  bush(2286, 897, 180, 215, '#201508')
  bush(260, 1236, 709, 409, '#0a0d07')
  bush(2804, 1415, 704, 341, '#160f0a')
  g.fillStyle = '#12232b'
  g.beginPath()
  g.moveTo(-120, 1176)
  g.bezierCurveTo(504, 931, 767, 1445, 1412, 1323)
  g.bezierCurveTo(2264, 1137, 2535, 995, 3198, 1155)
  g.lineTo(3245, 2186)
  g.lineTo(-114, 2113)
  g.closePath()
  g.fill()
  g.fillStyle = '#11160c'
  g.beginPath()
  g.ellipse(211, 1564, 866, 383, 0.1, 0, 6.3)
  g.fill()
  g.restore()
  glow(1230, 1157, 802, 512, '#ffb059b0')
  glow(1464, 935, 806, 597, '#ffdfa5', 0.41)
  glow(1417, 960, 623, 489, '#fff3c0', 0.47)
  glow(2756, 1952, 1400, 755, '#090c0eed', 0.4)
  glow(240, 1994, 1470, 740, '#0a1014f0', 0.52)
  function disc(x, y, r, co, aspect = 1) {
    g.save()
    g.translate(x, y)
    g.scale(aspect, 1)
    let radial = g.createRadialGradient(0, 0, 0, 0, 0, r)
    radial.addColorStop(0, co + '20')
    radial.addColorStop(0.8, co + '25')
    radial.addColorStop(0.94, co + '41')
    radial.addColorStop(1, co + '00')
    g.fillStyle = radial
    g.fillRect(-r, -r, r * 2, r * 2)
    g.restore()
  }
  for (const [x, y, r] of [
    [749, 703, 121],
    [884, 834, 151],
    [921, 1100, 138],
    [1015, 937, 95],
    [1649, 1387, 117],
    [2023, 715, 78],
    [2660, 1248, 113],
    [644, 429, 81],
    [1994, 1234, 102],
  ])
    disc(x, y, r, '#ffa157', 0.87)
  glow(2655, 1235, 321, 287, '#ef7d3935')
  glow(978, 742, 259, 381, '#ffa33861')
  const t = new T.CanvasTexture(c)
  return t
}
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(24, 1, 0.4, 25),
  plant = new T.Group()
const tex = sky()
const quadVert = 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}'
function mat(uniforms, fragmentShader) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: quadVert,
    fragmentShader: 'varying vec2 st;' + fragmentShader,
    depthWrite: false,
    depthTest: false,
  })
}
const aspect = { value: 1.5 },
  day = { value: 0 }
const grad = mat(
  { tex: { value: tex }, aspect, day },
  `uniform sampler2D tex;uniform float aspect,day;
void main(){vec2 p=st-.5;p.x*=aspect/1.5;vec3 s=texture2D(tex,p+.5).rgb;
s*=1.-.43*dot(p,p);vec3 l=mix(vec3(.046,.058,.074),vec3(.235,.288,.321),exp(-6.*dot(p-vec2(-.06,.10),p-vec2(-.06,.10))));
gl_FragColor=vec4(mix(s,l,day),1.);}`,
)
const plane = new T.PlaneGeometry(2, 2),
  bg = new T.Mesh(plane, grad)
bg.renderOrder = -10
bg.frustumCulled = false
scene.add(bg, plant)
const doc = dandelion()
for (const n of doc.nodes) {
  if (!n.geo) continue
  const base = new T.Color(doc.materials[n.mat].color).convertLinearToSRGB()
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      day,
      col: { value: base },
      silk: { value: n.parent === 'Pappus' ? 1 : 0 },
      stem: { value: n.parent === 'Stalk' ? 1 : 0 },
      beak: { value: n.id === 'Beaks' ? 1 : 0 },
    },
    vertexShader: `
 varying vec3 norm,P;
 void main(){norm=normalize(normalMatrix*normal);P=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 norm,P;uniform vec3 col;uniform float silk,day,stem,beak;
 void main(){
 vec3 n=normalize(norm);
 float k=max(0.,dot(n,normalize(vec3(-.89,.54,.32))));
 float rim=pow(1.-abs(n.z),2.);
 float r=length(P);
 float ao=smoothstep(.11,.72,r);
 float h=fract(sin(dot(P.xyz,vec3(85.3,45.7,12.1)))*231.19);
 float skin=stem*(.6+.38*sin(71.*P.x)+.07*sin(310.*P.x));
 float light=.042+.112*ao+.10*k+.08*rim;
 vec3 dark=vec3(.012,.047,.067)+vec3(.84,.96,1.)*col*light*(.56+.46*ao+.2*skin);
 vec3 dusk=mix(dark,vec3(.085,.105,.125)+col*(.078+.076*ao+.065*k+.16*rim),silk);
 dusk+=vec3(.83,.4,.14)*rim*pow(max(0.,dot(n,normalize(vec3(.42,.77,-.28)))),3.)*.43;
 dusk+=vec3(.18,.106,.059)*ao*beak;
 vec3 lit=col*(.5+.41*k+.22*rim)*(.68+.32*ao)+vec3(.082,.118,.16)*max(0.,n.x);
 lit+=vec3(.24,.19,.12)*max(0.,dot(n,normalize(vec3(-.48,.73,-.49))));
 gl_FragColor=vec4(mix(dusk,lit,day)+.019*(h-.5),1.);
 }`,
  })
  const obj = new T.Mesh(dandelionGeometry(n.geo), material)
  obj.name = n.id
  obj.userData.group = n.parent
  plant.add(obj)
}
const make = () =>
  new T.WebGLRenderTarget(10, 10, {
    type: T.HalfFloatType,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
let now = make(),
  acc = make(),
  tmp = make()
const fs = new T.Scene(),
  fc = new T.Camera(),
  blit = new T.Mesh(plane)
blit.frustumCulled = false
fs.add(blit)
const mix = mat(
  { cur: {}, prev: {}, n: {} },
  'uniform sampler2D cur,prev;uniform float n;void main(){gl_FragColor=mix(texture2D(prev,st),texture2D(cur,st),n);}',
)
const finish = mat(
  { tex: {}, day },
  `uniform sampler2D tex;uniform float day;
float noise(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
void main(){vec3 c=texture2D(tex,st).rgb; c=mix(c,vec3(c.r*1.13,c.g*.98,c.b*.89),smoothstep(.23,.74,c.r)*(1.-day));float n=(noise(gl_FragCoord.xy)+noise(gl_FragCoord.yx+77.2)-1.)*.011;
gl_FragColor=vec4(c+n*(1.-.73*day),1.);}`,
)
let w,
  h,
  yaw = 0,
  pitch = 0,
  zoom = 1,
  focus = 0.61,
  aperture = 0.118,
  drift = false,
  pass = 0,
  active = false,
  autofit = false,
  solo = false
let shift = new T.Vector3(0.056, -0.04, 0)
const vec = (...a) => new T.Vector3(...a)
function sample(i) {
  let a = 2.399963 * i,
    rad = aperture * Math.sqrt((i * 0.7548776662 + 0.17) % 1) * (i === 0 ? 0 : 1)
  let dx = rad * Math.cos(a),
    dy = rad * Math.sin(a)
  const height = (3.47 / zoom) * Math.max(1, 1.1 / aspect.value)
  const dist = height / (2 * Math.tan((cam.fov * Math.PI) / 360))
  const center = shift.clone()
  cam.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(dist)
    .add(center)
  cam.near = dist * 0.04
  cam.far = dist + 10
  cam.lookAt(center)
  cam.position.add(vec(dx, dy, 0).applyQuaternion(cam.quaternion))
  const scale = ((h / height) * dist) / (dist - focus)
  cam.setViewOffset(
    w,
    h,
    -dx * scale + (i === 0 ? 0 : ((i * 0.6823278) % 1) - 0.5),
    +dy * scale + (i === 0 ? 0 : ((i * 0.41421) % 1) - 0.5),
    w,
    h,
  )
  cam.updateProjectionMatrix()
  renderer.setRenderTarget(now)
  renderer.render(scene, cam)
  mix.uniforms.cur.value = now.texture
  mix.uniforms.prev.value = acc.texture
  mix.uniforms.n.value = 1 / (i + 1)
  blit.material = mix
  renderer.setRenderTarget(tmp)
  renderer.render(fs, fc)
  ;[acc, tmp] = [tmp, acc]
}
function show() {
  finish.uniforms.tex.value = acc.texture
  blit.material = finish
  renderer.setRenderTarget(null)
  renderer.render(fs, fc)
}
function draw() {
  active = false
  if (window.freeze) return
  if (drift) yaw += 0.004
  sample(pass)
  show()
  if (drift) pass = 0
  else pass++
  if (pass < 64 || drift) queue()
}
function queue() {
  if (!active) {
    active = true
    requestAnimationFrame(draw)
  }
}
function refresh() {
  pass = 0
  queue()
}
function size(W, H) {
  w = W
  h = H
  renderer.setSize(w, h, false)
  for (const t of [now, tmp, acc]) t.setSize(w, h)
  aspect.value = w / h
  refresh()
}
function resize() {
  let scale = Math.min(devicePixelRatio, 2300 / innerWidth, 1630 / innerHeight)
  size(Math.round(innerWidth * scale), Math.round(innerHeight * scale))
}
window.onresize = resize
function studio(on) {
  day.value = +on
  aperture = on ? 0 : 0.118
  $('light').textContent = on ? 'Sunset' : 'Studio light'
  $('light').classList.toggle('sel', !!on)
  refresh()
}
$('light').onclick = () => studio(!day.value)
$('rotate').onclick = () => {
  drift = !drift
  $('rotate').textContent = drift ? 'Pause' : 'Orbit'
  refresh()
}
$('layer').onclick = () => {
  solo = !solo
  for (const m of plant.children) if (m.userData.group === 'Pappus') m.visible = !solo
  $('layer').textContent = solo ? 'Show filaments' : 'Hide filaments'
  refresh()
}
$('focus').oninput = (e) => {
  focus = +e.target.value
  refresh()
}
$('reset').onclick = () => {
  yaw = pitch = 0
  zoom = 1
  shift.set(0.056, -0.04, 0)
  focus = 0.61
  $('focus').value = focus
  if (solo) $('layer').click()
  if (drift) $('rotate').click()
  studio(false)
}
$('fit').onclick = () => {
  shift.set(-0.24, -0.78, 0)
  zoom = 0.86
  refresh()
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return
  if (e.shiftKey || e.buttons === 2) {
    shift.x -= (e.movementX * 3.47) / zoom / innerHeight
    shift.y += (e.movementY * 3.47) / zoom / innerHeight
  } else {
    yaw -= e.movementX * 0.006
    pitch = T.MathUtils.clamp(pitch + e.movementY * 0.006, -1.45, 1.45)
  }
  refresh()
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onwheel = (e) => {
  e.preventDefault()
  zoom = T.MathUtils.clamp(zoom * Math.exp(-e.deltaY * 0.00145), 0.48, 4.3)
  refresh()
}
resize()
window.renderStill = async (W, H, count, style = 0, angle = 0) => {
  window.freeze = true
  document.body.classList.add('clean')
  if (style) studio(true)
  yaw = angle
  size(W, H)
  for (let i = 0; i < count; i++) {
    sample(i)
    if (i % 8 === 0) await new Promise((ok) => setTimeout(ok, 1))
  }
  pass = count
  show()
  return canvas.toDataURL('image/jpeg', 0.967).split(',')[1]
}
window.ready = true
