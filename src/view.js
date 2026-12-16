import { reflection } from './water.js'
import { withPortraitPose } from './realism/portrait.js'
import { coatLayer } from './realism/fur.js'
import { checkPhoto, lens, photograph, prepareTraceColors, shadowKey, textureEdge } from './realism/photo.js'
import { rasterTiles } from './tiles.js'
import * as T from 'three'
import { pace } from './pacing.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { WebGLPathTracer } from 'three-gpu-pathtracer'
import { stylize } from './sprites.js'
import { V, stats, pose, staticMeshes, dispose, build, readTransform } from './engine.js'
// Freeze only the render copy in the expression of a particular exposure.
export function snapshot(root,weights) {
  return withPortraitPose(root,weights,()=>staticMeshes(root))
}
export const presets = {
  Studio: ['#3c485b', '#141922', '#ffeed9', '#c7ddff'],
  Daylight: ['#526367', '#19252a', '#fff1df', '#d9e9ff'],
  Dusk: ['#393341', '#191723', '#ffba95', '#946dff'],
  Arctic: ['#304153', '#0f1722', '#deefff', '#6bdfff'],
  Paper: ['#ffffff', '#bfc3cb', '#fff4ed', '#d3e0ff'],
  Carbon: ['#151619', '#070708', '#fff1dd', '#bad0ff'],
}
function environment(a, b, daylight = false) {
  const w = 512,
    h = 256,
    data = new Float32Array(w * h * 4),
    c1 = new T.Color(a),
    c2 = new T.Color(b)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h,
        i = (y * w + x) * 4
      const panel = (xx, yy, ww, hh) => Math.exp(-(((u - xx) / ww) ** 12 + ((v - yy) / hh) ** 12))
      let bright =
        panel(0.31, 0.7, 0.076, 0.099) * 6 +
        panel(0.57, 0.74, 0.064, 0.042) * 4 +
        panel(0.81, 0.78, 0.047, 0.102) * 3.5
      if (daylight) {
        // Bright panes at eye level reflect on glossy surfaces as the view moves.
        bright +=
          84 * panel(0.691, 0.46, 0.01, 0.011) +
          34 * panel(0.717, 0.46, 0.006, 0.009) +
          57 * panel(0.566, 0.46, 0.012, 0.014) +
          20 * panel(0.568, 0.608, 0.009, 0.019) +
          10 * panel(0.883, 0.554, 0.018, 0.06)
      }
      let rim =
        panel(0.114, 0.55, 0.037, 0.27) * 5 +
        panel(0.905, 0.56, 0.013, 0.164) * 3 +
        panel(0.675, 0.614, 0.009, 0.092) * 4
      let base = 0.1 + 0.25 * Math.max(0, (v - 0.49) * 3) + 0.14 * Math.exp(-(((v - 0.27) / 0.19) ** 2))
      data[i] = base + bright * c1.r + rim * c2.r
      data[i + 1] = base + bright * c1.g + rim * c2.g
      data[i + 2] = base * 1.1 + bright * c1.b + rim * c2.b
      data[i + 3] = 1
    }
  const tx = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  tx.mapping = T.EquirectangularReflectionMapping
  tx.needsUpdate = true
  return tx
}
const vert =
  'varying vec3 wp; varying vec2 vUv; void main(){vUv=uv; wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}'
function contact() {
  const rt = new T.WebGLRenderTarget(512, 512),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 10)
  camera.up.set(0, 0, -1)
  const depth = new T.ShaderMaterial({
    uniforms: { y0: { value: 0 }, scale: { value: 1 } },
    vertexShader: `
 #include <common>
 #include <skinning_pars_vertex>
 varying float h;
 void main(){
 #include <skinbase_vertex>
 #include <begin_vertex>
 #include <skinning_vertex>
 vec4 w=modelMatrix*vec4(transformed,1.);
 h=w.y;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:
      'varying float h;uniform float y0,scale; void main(){gl_FragColor=vec4(vec3(exp(-abs(h-y0)*scale)),1.);}',
    side: T.DoubleSide,
  })
  let shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { tex: { value: rt.texture } },
      transparent: true,
      depthWrite: false,
      vertexShader: vert,
      fragmentShader: `
 varying vec2 vUv; uniform sampler2D tex;
 void main(){
 vec2 uv=vec2(vUv.x,1.-vUv.y);
 float a=0.,b=0.;
 for(int i=0;i<40;i++){
 float t=float(i)*2.4;
 vec2 d=vec2(cos(t),sin(t))*sqrt(float(i)/40.);
 a+=texture2D(tex,uv+d*.013).r;
 b+=texture2D(tex,uv+d*.052).r;
 }
 gl_FragColor=vec4(0.004,0.005,0.009,clamp((a*.79+b*.62)/40.,0.,.96));}`,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.renderOrder = 2
  return {
    shadow,
    draw(renderer, root, center, size, y) {
      const d = size * 1.65
      Object.assign(camera, {
        left: -d / 2,
        right: d / 2,
        top: d / 2,
        bottom: -d / 2,
        near: 0.001,
        far: size * 4,
      })
      camera.position.set(center.x, y - size, center.z)
      camera.up.set(0, 0, 1)
      camera.lookAt(center.x, y, center.z)
      camera.updateProjectionMatrix()
      shadow.scale.setScalar(d)
      shadow.position.set(center.x, y + 0.0001, center.z)
      depth.uniforms.y0.value = y
      depth.uniforms.scale.value = 6 / size
      const tempScene = new T.Scene()
      // Root render supports scene override via a separate scene for the depth pass.
      tempScene.overrideMaterial = depth
      tempScene.children = [root]
      renderer.setRenderTarget(rt)
      renderer.render(tempScene, camera)
      renderer.setRenderTarget(null)
    },
  }
}
function gridMesh() {
  const grid = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { scale: { value: 1 }, origin: { value: new T.Vector3() } },
      vertexShader: vert,
      fragmentShader: `
 varying vec3 wp;uniform float scale;uniform vec3 origin;
 void main(){
 vec2 p=wp.xz/scale;
 vec2 w=max(fwidth(p),vec2(.00005));
 vec2 q=abs(fract(p-.5)-.5)/w;
 float minor=1.-min(min(q.x,q.y),1.);
 vec2 m=abs(fract(p/5.-.5)-.5)*5./w;
 float major=1.-min(min(m.x,m.y),1.);
 float fade=exp(-length((wp.xz-origin.xz)/scale)*.066)*clamp(1.5-length(w)*1.6,0.,1.);
 vec2 ax=1.-smoothstep(vec2(.15),vec2(1.),abs(p)/w);
 vec3 col=mix(vec3(.62,.66,.74),vec3(.32,.55,.87),ax.x);
 col=mix(col,vec3(.87,.38,.33),ax.y);
 gl_FragColor=vec4(col,(minor*.13+major*.094+max(ax.x,ax.y)*.31)*fade);
 }`,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  grid.rotation.x = -Math.PI / 2
  grid.renderOrder = 1
  return grid
}
export class View {
  constructor(el, hooks = {}) {
    this.el = el
    this.hooks = hooks
    this.renderer = new T.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    const r = this.renderer,
      canvas = (this.canvas = r.domElement)
    el.prepend(canvas)
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = 1.025
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(33, 1, 0.01, 1000)
    this.camera.position.set(3, 2, 7)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = false
    this.controls.zoomToCursor = false
    this.controls.addEventListener('change', () => (this.dirty = true))
    this.gizmo = new TransformControls(this.camera, canvas)
    this.gizmo.size = 0.78
    this.helper = this.gizmo.getHelper()
    this.gizmo.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !e.value
      this.dragged = true
      if (e.value) hooks.begin?.()
      else hooks.edit?.(readTransform(this.gizmo.object))
    })
    this.gizmo.addEventListener('change', () => (this.dirty = true))
    this.grid = gridMesh()
    this.shadow = contact()
    this.scene.add(this.grid, this.shadow.shadow, this.helper)
    this.lights = [
      new T.HemisphereLight(0xfffafa, 0x9399ab, 0.45),
      new T.DirectionalLight(0xffefe0, 2.1),
      new T.DirectionalLight(0xc9e0ff, 2.95),
      new T.DirectionalLight(0xffddb1, 0.62),
    ]
    this.lights[1].position.set(4, 8, 5)
    this.lights[2].position.set(-3, 4, -4)
    this.lights[3].position.set(2, 1, -3)
    this.scene.add(...this.lights)
    this.clay = new T.MeshStandardMaterial({ color: 0xbfc0c5, roughness: 0.58 })
    this.wire = new T.MeshBasicMaterial({ color: 0xb4dbec, wireframe: true })
    this.outline = new T.BoxHelper(new T.Group(), 0x91baff)
    this.outline.material.transparent = true
    this.outline.material.opacity = 0.58
    this.outline.visible = false
    this.scene.add(this.outline)
    this.theme('Studio')
    new ResizeObserver(() => this.resize()).observe(el)
    this.resize()
    canvas.addEventListener('pointerdown', (e) => {
      this.down = [e.clientX, e.clientY]
      this.dragged = false
    })
    canvas.addEventListener('pointerup', (e) => {
      if (
        this.dragged ||
        !this.down ||
        e.button !== 0 ||
        Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) > 4
      )
        return
      let a = canvas.getBoundingClientRect(),
        rc = new T.Raycaster()
      rc.setFromCamera(
        new T.Vector2(((e.clientX - a.left) / a.width) * 2 - 1, 1 - ((e.clientY - a.top) / a.height) * 2),
        this.camera,
      )
      const list = []
      this.model.root.traverseVisible((o) => {
        if (o.isMesh) list.push(o)
      })
      const result = rc.intersectObjects(list, false)[0],
        obj = result?.object
      this.picked = null
      if (obj && result.face) {
        const { a, b, c } = result.face,
          attrs = obj.geometry.attributes.position
        const point = obj.worldToLocal(result.point.clone())
        const verts = [a, b, c].map((i) => obj.getVertexPosition(i, new T.Vector3()))
        const bc = T.Triangle.getBarycoord(point, ...verts, new T.Vector3())
        if (bc) {
          const local = new T.Vector3()
          ;[a, b, c].forEach((i, j) =>
            local.addScaledVector(new T.Vector3().fromBufferAttribute(attrs, i), bc.getComponent(j)),
          )
          this.picked = { name: obj.name, center: local }
        }
      }
      hooks.pick?.(obj?.name || null)
    })
  }
  resize() {
    let { clientWidth: w, clientHeight: h } = this.el
    if (!h || !w) return
    this.renderer.setSize(w, h, false)
    this.water?.resize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }
  theme(name) {
    const p = presets[name] || presets.Studio
    this.themeName = name
    this.el.style.background = 'radial-gradient(ellipse at 49% 40%, ' + p[0] + ' 0%, ' + p[1] + ' 82%)'
    this.scene.environment?.dispose()
    this.scene.environment = environment(p[2], p[3], name === 'Daylight')
    const natural = name === 'Daylight'
    this.scene.environmentIntensity = natural ? .54 : .68
    this.lights[0].intensity = natural ? .38 : .45
    this.lights[1].intensity = natural ? 2.42 : 2.1
    this.lights[2].intensity = natural ? 1.95 : 2.95
    this.lights[3].intensity = natural ? .35 : .62
    this.lights[1].position.set(4,8,5)
    this.lights[1].target.position.set(0,0,0)
    this.lights[1].target.updateMatrixWorld()
    this.lights[1].color.set(p[2])
    this.lights[2].color.set(p[3])
    this.dirty = true
  }
  load(doc, fit = false) {
    let n = this.compile(doc)
    let coat
    try { coat = coatLayer(n.root, doc.nodes, true) }
    catch (e) { dispose(n); throw e }
    if (this.model) {
      this.water?.dispose()
      this.coat.dispose()
      this.gizmo.detach()
      this.scene.remove(this.model.root)
      dispose(this.model)
    }
    this.model = n
    this.water = reflection(n, this.el.clientWidth || 1, this.el.clientHeight || 1, doc.production?.grade,
      [this.helper, this.grid, this.outline, this.shadow.shadow])
    this.coat = coat
    this.scene.add(coat.layer)
    this.scene.add(n.root)
    this.displayPass = this.hooks?.prepare?.(n, this.camera)
    this.measure = stats(n)
    if ((doc.studio?.theme || 'Studio') !== this.themeName) this.theme(doc.studio?.theme || 'Studio')
    this.renderer.toneMappingExposure = doc.studio?.exposure ?? 1.025
    this.lights.forEach((l) => (l.visible = doc.studio?.lights !== false))
    if (fit || !this.size) {
      const box = new T.Box3().setFromObject(n.root),
        v = box.getSize(new T.Vector3())
      this.size = Math.max(v.x, v.y, v.z) || 3
      this.center = box.getCenter(new T.Vector3())
      this.floor = box.isEmpty() ? 0 : box.min.y
      const unit = Math.pow(10, Math.floor(Math.log10(this.size / 3))) * 0.5
      this.grid.material.uniforms.scale.value = unit
      this.grid.scale.setScalar(this.size * 200)
      this.grid.position.copy(this.center)
      this.grid.position.y = this.floor
      this.grid.material.uniforms.origin.value.copy(this.center)
      this.camera.fov = 33
      this.fit()
      if (doc.studio?.camera && this.model.objects[doc.studio.camera]?.isCamera)
        this.through(doc.studio.camera)
    }
    shadowKey(this.renderer, this.lights[1], this.center, this.size,
      this.themeName === 'Daylight' && this.lights[1].visible)
    this.shade(this.mode || 'material')
    this.dirty = true
  }
  compile(doc) {
    const loader = new T.TextureLoader()
    this.pending = []
    return build(doc, (url) => {
      let ok, fail
      const p = new Promise((yes, no) => {
        ok = yes
        fail = no
      })
      this.pending.push(p)
      return loader.load(
        url,
        () => {
          this.dirty = true
          ok()
        },
        undefined,
        () => {
          fail(Error('Texture decode failed'))
        },
      )
    })
  }
  shade(mode) {
    this.mode = mode
    this.coat.layer.visible = mode === 'material'
    for (let n of this.model.doc.nodes)
      if (n.kind === 'mesh') {
        let o = this.model.objects[n.id]
        o.material = mode === 'solid' ? this.clay : mode === 'wire' ? this.wire : (this.model.colored?.get(n.id) ?? this.model.mats[n.mat])
      }
    this.dirty = true
  }
  through(id) {
    const camera = this.model.objects[id]
    if (!camera?.isCamera) throw Error('Select a camera')
    const n = this.model.doc.nodes.find(n=>n.id===id)
    const eye = camera.getWorldPosition(new T.Vector3())
    const gaze = camera.getWorldDirection(new T.Vector3())
    const distance = n.aim ? V(n.aim).distanceTo(eye) : Math.max(this.size*.02,eye.distanceTo(this.center))
    this.controls.target.copy(eye).addScaledVector(gaze,distance)
    this.camera.position.copy(eye)
    this.camera.fov = camera.fov
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.dirty = true
  }
  fit(id, dir) {
    // Look down at the XY sketch so holes and plate thickness are both visible.
    const doc = this.model.doc
    dir ??= doc.cadSource || doc.nodes.some(n => n.cad && (!id || n.id === id))
      ? [0.64, 0.92, 1] : [0.59, 0.213, 1]
    const b = new T.Box3().setFromObject(this.model.objects[id] || this.model.root),
      c = b.getCenter(new T.Vector3()),
      v = b.getSize(new T.Vector3())
    if (b.isEmpty()) {
      v.set(2, 3, 2)
      c.y = 1
    }
    const span = Math.max(v.y, Math.max(v.x, v.z) / Math.min(1, this.camera.aspect), 0.001),
      d = (span / (2 * Math.tan((this.camera.fov * Math.PI) / 360))) * (id ? 1.52 : 1.26)
    this.controls.target.copy(c)
    this.camera.position.copy(c).addScaledVector(V(dir).normalize(), d)
    this.camera.near = d / 1500
    this.camera.far = d * 300
    this.camera.updateProjectionMatrix()
    this.controls.minDistance = span * 0.02
    this.controls.maxDistance = span * 80
    this.controls.update()
    this.dirty = true
  }
  select(id, mode) {
    let o = this.model.objects[id]
    this.gizmo.detach()
    this.outline.visible = false
    if (o && mode !== 'select') {
      this.gizmo.attach(o)
      this.gizmo.setMode(mode)
    } else if (o?.isMesh) {
      this.outline.setFromObject(o)
      this.outline.visible = true
    }
    this.dirty = true
  }
  draw() {
    if (!this.model || !this.dirty) return
    this.model.root.updateMatrixWorld(true)
    this.camera.updateMatrixWorld()
    this.displayPass?.(this.frame || 0)
    if (this.outline.visible) {
      if (this.outline.object?.isSkinnedMesh) this.outline.object.computeBoundingBox()
      this.outline.update()
    }
    this.coat.sync()
    this.shadow.draw(this.renderer, this.model.root, this.center, this.size, this.floor)
    // Keep helpers, snapshots, contact shadows and other shading modes independent
    // of the mirror pass. Scrubbing and playback use the same clip clock.
    try {
      if (this.mode === 'material') this.water?.update(this.seconds ?? 0)
      this.renderer.render(this.scene, this.camera)
    } finally {
      this.water?.detach()
    }
    this.dirty = false
  }
  async render({
    width = 1440,
    height = 1080,
    samples = 0,
    photo = 0,
    softness = .26,
    fStop = 0,
    focusDistance = 0,
    transparent = false,
    camera,
    registered,
    lightMatch,
    weights,
    dir,
    progress,
    stop,
    lookAt,
    position,
    zoom = 1,
    projection = 'perspective',
    shading = 'studio',
    bands = 4,
    denoise = true,
    balanced = true,
    tileSize = 1536,
  } = {}) {
    checkPhoto({ photo, samples, fStop, focusDistance, softness })
    if (photo && Math.max(width,height) > 4096) throw Error('Use Photo up to 4096 pixels per side')
    if (photo && shading !== 'studio') throw Error('Photo requires studio shading')
    await Promise.all(this.pending)
    let r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
    let scene = new T.Scene(),
      cam = (registered || this.model.objects[camera] || this.camera).clone(),
      pt, coat, floorMesh,
      group = snapshot(this.model.root, weights)
    const materials = new Map()
    try {
      if (!['orthographic', 'perspective'].includes(projection))
        throw Error('Choose perspective or orthographic')
      if (samples && shading !== 'studio') throw Error('Choose raster for flat or banded shading')
      stylize(group, shading, bands, materials)
      if (shading === 'studio') {
        coat = coatLayer(group,this.model.doc.nodes,!(photo || samples))
        coat.sync()
        scene.add(coat.layer)
      }
      const tiled = !samples && !photo && Math.max(width, height) > tileSize
      r.setSize(tiled ? 1 : width, tiled ? 1 : height)
      r.toneMapping = this.renderer.toneMapping
      r.toneMappingExposure = this.renderer.toneMappingExposure
      if (camera && this.model.objects[camera])
        this.model.objects[camera].matrixWorld.decompose(cam.position, cam.quaternion, cam.scale)
      else if (dir || position) {
        const target = lookAt ? V(lookAt) : this.center
        cam.position.copy(
          position
            ? V(position)
            : target
                .clone()
                .addScaledVector(V(dir).normalize(), this.size * 2.38 * Math.max(1, height / width)),
        )
        cam.lookAt(target)
      } else if (!registered && width / height < this.camera.aspect)
        cam.position
          .sub(this.controls.target)
          .multiplyScalar(Math.max(1, height / width))
          .add(this.controls.target)
      cam.aspect = width / height
      if (projection === 'orthographic') {
        const target = lookAt ? V(lookAt) : dir || position || camera ? this.center : this.controls.target
        const h = Math.max(0.00001, cam.position.distanceTo(target) * Math.tan((cam.fov * Math.PI) / 360)),
          w = h * cam.aspect
        const ortho = new T.OrthographicCamera(-w, w, h, -h, cam.near, cam.far)
        ortho.position.copy(cam.position)
        ortho.quaternion.copy(cam.quaternion)
        cam = ortho
      }
      cam.zoom = zoom
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      const shot = camera && this.model.doc.nodes.find(n=>n.id === camera)
      const target = lookAt || shot?.aim
      if (photo || samples) cam = lens(cam, target ? V(target) :
        (camera || dir || position ? this.center : this.controls.target), fStop, focusDistance)
      this.displayPass?.(this.frame || 0, cam)
      scene.environment = this.scene.environment
      scene.environmentIntensity = this.themeName === 'Daylight' ? .54 : .72
      if (!transparent) scene.background = new T.Color(presets[this.themeName][1])
      scene.add(group)
      const key = this.lights[1].clone()
      for (const l of this.lights) if (l.visible) scene.add(l === this.lights[1] ? key : l.clone())
      shadowKey(r, key, this.center, this.size,
        !samples && key.visible && (photo > 0 || this.themeName === 'Daylight'),
        photo && width >= 1920 ? 4096 : 2048)
      if (lightMatch?.contrast > .02) {
        const blended=V(lightMatch.direction).normalize()
        const a=key.position.clone().sub(this.center)
        key.position.copy(a.clone().normalize().lerp(blended,Math.min(.64,lightMatch.contrast)).normalize().multiplyScalar(a.length()).add(this.center))
        r.toneMappingExposure*=Math.max(.72,Math.min(1.23,lightMatch.gain**.55))
      }
      if (key.visible) scene.add(key.target)
      this.model.root.traverseVisible((o) => {
        if (o.isLight) {
          let l = o.clone()
          o.getWorldPosition(l.position)
          scene.add(l)
        }
      })
      if (!transparent) {
        if (samples || photo) {
          // Sweep a seamless floor toward the back of the shot, leaving the lighting rig open.
          const vertices = [],
            faces = [],
            profile = [
              [18, 0],
              [-3, 0],
            ]
          for (let i = 1; i <= 28; i++) {
            let t = ((i / 28) * Math.PI) / 2
            profile.push([-3 - 3 * Math.sin(t), 3 - 3 * Math.cos(t)])
          }
          profile.push([-6, 14])
          for (let [i, [z, y]] of profile.entries()) {
            vertices.push(-26, y, z, 26, y, z)
            if (i) {
              let t = i * 2
              faces.push(t - 2, t - 1, t, t - 1, t + 1, t)
            }
          }
          const sweep = new T.BufferGeometry()
          sweep.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
          sweep.setIndex(faces)
          sweep.computeVertexNormals()
          const ground = new T.Mesh(
            sweep,
            new T.MeshStandardMaterial({
              color: new T.Color(presets[this.themeName][0]).multiplyScalar(0.49),
              roughness: 0.86,
            }),
          )
          ground.position.copy(this.center)
          ground.position.y = this.floor - 0.0001
          ground.rotation.y = Math.atan2(cam.position.x - this.center.x, cam.position.z - this.center.z)
          ground.scale.setScalar(this.size)
          floorMesh = ground
          ground.receiveShadow = true
          if (cam.position.y >= this.floor) {
            scene.add(ground)
            if (photo) {
              const sh = contact()
              sh.draw(r, this.model.root, this.center, this.size, this.floor)
              scene.add(sh.shadow)
            }
          }
        } else {
          const sh = contact()
          sh.draw(r, this.model.root, this.center, this.size, this.floor)
          scene.add(sh.shadow)
        }
      }
      if (photo) return await photograph(r,scene,cam,key,
        {width,height,photo,softness,progress,balanced,stop})
      if (samples) {
        if (!r.extensions.has('EXT_color_buffer_float'))
          throw Error('Path tracing needs floating-point WebGL targets')
        // Work around black clearcoat lobes on ANGLE Metal by collapsing the
        // coat into the base GGX lobe for the path-tracing pass only.
        for (let o of group.children)
          if (o.material.clearcoat) {
            const m = (o.material = o.material.clone())
            m.roughness = T.MathUtils.lerp(m.roughness, m.clearcoatRoughness, 0.52 * m.clearcoat)
            m.ior += 0.16 * m.clearcoat
            m.clearcoat = 0
          }
        prepareTraceColors(scene)
        pt = new WebGLPathTracer(r)
        pt.renderDelay = 0
        pt.fadeDuration = 0
        pt.minSamples = 1
        pt.bounces = 5
        pt.filterGlossyFactor = 0.45
        pt.textureSize.setScalar(textureEdge(scene, r.capabilities.maxTextureSize))
        pt.setScene(scene, cam)
        pt.tiles.set(Math.ceil(width / 1000), Math.ceil(height / 1000))
        let start = performance.now()
        while (pt.samples < samples) {
          if (stop?.()) throw Error('Render cancelled')
          const before = pt.samples,
            started = performance.now()
          pt.renderSample()
          if (pt.samples > before) await pace(r.getContext(), started, balanced, stop)
          if (performance.now() - start > 100 || pt.samples >= samples) {
            progress?.(r.domElement, pt.samples)
            await new Promise((y) => setTimeout(y, 8))
            start = performance.now()
          } else if (pt.isCompiling) await new Promise((y) => setTimeout(y, 12))
        }
        if (denoise) {
          const den = new FullScreenQuad(
            new T.ShaderMaterial({
              uniforms: {
                beauty: { value: pt.target.texture },
                sigma: { value: Math.max(0.045, Math.min(0.32, 1.1 / Math.sqrt(samples))) },
              },
              vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
              fragmentShader: `uniform sampler2D beauty; uniform float sigma; varying vec2 vUv;
      vec3 encode(vec3 x){return sqrt(x/(vec3(1.)+x));}
      void main(){
       vec2 px=1./vec2(textureSize(beauty,0));
       vec4 c=texture2D(beauty,vUv);vec3 cc=encode(c.rgb);float wt=.00001;vec3 avg=vec3(0.);
       for(int j=-3;j<=3;j++)for(int i=-3;i<=3;i++){
        vec2 d=vec2(float(i),float(j));vec4 q=texture2D(beauty,vUv+px*d);vec3 qc=encode(q.rgb),delta=cc-qc;
        float w=exp(-dot(d,d)*.108-dot(delta,delta)/(.01+sigma*sigma)-abs(q.a-c.a)*8.);
        wt+=w;avg+=w*qc;
       }
       vec3 e=avg/wt;gl_FragColor=vec4(e*e/max(vec3(.0001),vec3(1.)-e*e),c.a);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
      }`,
            }),
          )
          den.render(r)
          den.material.dispose()
          den.dispose()
        }
      } else if (tiled)
        return await rasterTiles(r, scene, cam, { width, height, tileSize, balanced, progress, stop })
      else r.render(scene, cam)
      return r.domElement.toDataURL('image/png')
    } finally {
      this.displayPass?.(this.frame || 0, this.camera)
      for (const mat of materials.values()) mat.dispose()
      pt?.dispose()
      coat?.dispose()
      floorMesh?.geometry.dispose()
      floorMesh?.material.dispose()
      for (const l of scene.children) if (l.isLight) l.dispose()
      group.children.forEach((o) => o.geometry.dispose())
      r.dispose()
      r.forceContextLoss()
    }
  }
}
