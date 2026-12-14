import * as T from 'three'
import { build, pose, dispose } from '../engine.js'
import { compile } from '../studio/plan.js'

// Reusable camera pass for any scene. Lighting stays out of the editable mesh.
export async function stage(doc, opts = {}) {
  const { width = 1600, height = 1000, fps = 30, stage: name = 'abyss', zoom = 1 } = opts
  const clip = opts.clip ? doc.clips.find((c) => c.name === opts.clip) : doc.clips[0]
  if (!clip || !['abyss', 'portrait'].includes(name))
    throw Error('Choose a clip and the abyss or portrait stage')
  const seconds = opts.seconds ?? clip.end / clip.fps,
    deep = name === 'abyss'
  if (
    ![width, height].every((x) => Number.isInteger(x) && x >= 64 && x <= 4096) ||
    !Number.isInteger(fps) ||
    fps < 1 ||
    fps > 60 ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    seconds > 60 ||
    !Number.isFinite(zoom) ||
    zoom <= 0 ||
    zoom > 10
  )
    throw Error('Invalid stage dimensions or duration')
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(width, height)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = deep ? 1.025 : 1.16
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(31, width / height, 0.01, 300)
  const loader = new T.TextureLoader(),
    tasks = []
  const model = build(doc, (url) => {
    let tex
    tasks.push(
      new Promise((ok, no) => {
        tex = loader.load(url, ok, undefined, no)
      }),
    )
    return tex
  })
  await Promise.all(tasks)
  scene.add(model.root)
  const box = new T.Box3().setFromObject(model.root, true)
  if (box.isEmpty()) throw Error('Add geometry to the scene first')
  const center = box.getCenter(new T.Vector3()),
    dims = box.getSize(new T.Vector3()),
    span = Math.max(...dims.toArray()),
    scale = span / 2.56
  const distance =
    Math.max(
      dims.y + 0.17 * span,
      (dims.x + 0.17 * span) / cam.aspect,
      (dims.z + 0.18 * span) / cam.aspect,
      0.5 * span,
    ) /
    (2 * Math.tan((cam.fov * Math.PI) / 360))
  cam.near = 0.015 * scale
  cam.far = 60 * scale
  cam.zoom = zoom
  cam.updateProjectionMatrix()
  const light = (color, power, x, y, z, shadow = false) => {
    const lamp = new T.DirectionalLight(color, power)
    lamp.position.set(x, y, z).multiplyScalar(scale).add(center)
    lamp.target.position.copy(center)
    scene.add(lamp, lamp.target)
    if (shadow) {
      lamp.castShadow = true
      const w = span * 0.72
      Object.assign(lamp.shadow.camera, {
        left: -w,
        right: w,
        top: w,
        bottom: -w,
        near: 0.1 * scale,
        far: 16 * scale,
      })
      lamp.shadow.camera.updateProjectionMatrix()
      lamp.shadow.mapSize.set(2048, 2048)
      lamp.shadow.bias = -0.00007
      lamp.shadow.normalBias = 0.002 * scale
    }
  }
  light(deep ? 0x8ddbf4 : 0xffe7c4, deep ? 2.08 : 3.32, -2.8, 4.81, 2.6, true)
  light(deep ? 0x4fbeff : 0xe2eeff, deep ? 4.88 : 3.15, 1.73, 2.5, -3.31, true)
  light(deep ? 0xf7b595 : 0xf6e8de, deep ? 1.07 : 0.91, -4.1, 0.36, 2.36)
  scene.add(new T.HemisphereLight(deep ? 0xb6c9e4 : 0xffffff, deep ? 0x3c3849 : 0x777782, deep ? 0.73 : 1.16))
  const bg = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { deep: { value: deep ? 1 : 0 } },
      depthWrite: false,
      depthTest: false,
      vertexShader: 'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 p;uniform float deep;
   void main(){
    vec2 q=(p-.5)*vec2(1.12,1.);
    float fade=exp(-3.8*dot(q,q));
    float cloud=exp(-4.*length(q-vec2(.22,.51)));
    float noise=fract(sin(dot(gl_FragCoord.xy,vec2(12.92,41.563)))*46578.1);
    vec3 sea=vec3(.004,.013,.025)+vec3(.012,.064,.089)*fade+vec3(.03,.23,.32)*cloud;
    vec3 room=vec3(.076,.083,.109)+vec3(.15,.165,.172)*fade;
    gl_FragColor=vec4(mix(room,sea,deep)+(noise-.5)*.011,1.);
   }`,
    }),
  )
  bg.frustumCulled = false
  bg.renderOrder = -50
  scene.add(bg)
  let dust
  if (deep) {
    scene.fog = new T.FogExp2(0x062432, 0.092 / scale)
    let seed = 49
    const rand = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const cloud = new T.BufferGeometry(),
      verts = [],
      sizes = []
    for (let i = 0; i < 2600; i++) {
      verts.push((rand() - 0.5) * 10, (rand() - 0.5) * 7, (rand() - 0.5) * 12)
      sizes.push(0.4 + rand() ** 3 * 1.46)
    }
    cloud.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    cloud.setAttribute('size', new T.Float32BufferAttribute(sizes, 1))
    dust = new T.Points(
      cloud,
      new T.ShaderMaterial({
        depthWrite: false,
        transparent: true,
        blending: T.AdditiveBlending,
        uniforms: { ratio: { value: height / 900 }, scale: { value: scale } },
        vertexShader: `attribute float size;uniform float ratio,scale;varying float alpha;
   void main(){vec4 eye=modelViewMatrix*vec4(position,1.);float d=-eye.z/scale;
    gl_Position=projectionMatrix*eye;gl_PointSize=clamp(size*ratio*6./d,.6,ratio*13.);
    alpha=(.22+.09*size)*smoothstep(.4,2.,d)*(1.-smoothstep(4.,9.,d));}`,
        fragmentShader: `varying float alpha;void main(){float a=max(0.,1.-length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(.48,.78,.86,alpha*a*a);}`,
      }),
    )
    dust.scale.setScalar(scale)
    scene.add(dust)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d'),
      halo = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (const [k, v] of [
      [0, 1],
      [0.1, 0.58],
      [0.21, 0.29],
      [0.42, 0.11],
      [0.7, 0.027],
      [1, 0],
    ])
      halo.addColorStop(k, 'rgba(255,255,255,' + v + ')')
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, 256, 256)
    const map = new T.CanvasTexture(canvas)
    for (const obj of Object.values(model.objects)) {
      if (!obj.isPointLight) continue
      const glow = new T.Sprite(
        new T.SpriteMaterial({
          map,
          color: obj.color,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: T.AdditiveBlending,
          opacity: 0.68,
        }),
      )
      glow.scale.setScalar(0.78 * scale)
      glow.renderOrder = 10
      obj.add(glow)
      glow.onBeforeRender = () => {
        const v = obj
          .getWorldPosition(new T.Vector3())
          .sub(cam.position)
          .applyQuaternion(cam.quaternion.clone().invert())
        glow.material.opacity = 0.67 * T.MathUtils.smoothstep(v.z + distance, 0, scale * 0.62)
      }
    }
  }
  const sound = opts.sound ?? 'off'
  if (!['off', 'studio'].includes(sound)) throw Error('Use off or studio for stage audio')
  const options = {
    width,
    height,
    fps,
    frames: Math.max(2, Math.round(seconds * fps)),
    sound,
    ...(sound === 'studio' ? { plan: compile(doc, { clip: clip.name, seconds }) } : {}),
  }
  function draw(t, orbit = {}) {
    const angle = t * Math.PI * 2
    const yaw = orbit.yaw ?? -0.69 - 0.405 * Math.sin(angle),
      pitch = orbit.pitch ?? 0.048 + 0.092 * Math.sin(angle - 0.34)
    const radius = distance * (orbit.radius ?? 0.996 + 0.025 * Math.cos(angle))
    const look = center.clone().add(new T.Vector3(-0.08 * scale, 0, 0))
    if (!deep) look.copy(center)
    cam.position.setFromSphericalCoords(radius, Math.PI / 2 - pitch, yaw).add(look)
    cam.lookAt(look)
    if (dust)
      dust.position
        .copy(center)
        .addScaledVector(
          new T.Vector3(0.22 * Math.cos(angle), 0.12 * Math.sin(angle), 0.12 * Math.sin(angle)),
          scale,
        )
    pose(model, clip, t * clip.end)
    renderer.render(scene, cam)
    return renderer.domElement
  }
  return {
    options,
    model,
    draw,
    close() {
      dispose(model)
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
