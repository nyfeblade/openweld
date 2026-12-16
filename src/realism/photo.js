import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { PhysicalCamera } from 'three-gpu-pathtracer'
import { pace } from '../pacing.js'

// The path tracer packs all vertex colors into a shared RGBA buffer. Mixed
// RGB and RGBA strides corrupt the next vertex when it merges the geometry.
// Expand on the disposable render copy only.
export function prepareTraceColors(scene) {
  scene.traverseVisible((o) => {
    const color = o.isMesh && o.geometry.getAttribute('color')
    if (color?.itemSize !== 3) return
    const rgba = new T.BufferAttribute(new Float32Array(color.count * 4), 4)
    for (let i = 0; i < color.count; i++)
      rgba.setXYZW(i, color.getX(i), color.getY(i), color.getZ(i), 1)
    o.geometry.setAttribute('color', rgba)
  })
}

// The path tracer stores all maps as equal-sized RGBA8 array layers.
// Bound the array footprint independently of the output resolution.
export function textureEdge(root, limit = 4096) {
  const maps = new Set()
  let edge = 512
  root.traverseVisible((o) => {
    if (!o.isMesh) return
    for (const mat of [o.material].flat())
      for (const t of Object.values(mat)) {
        if (!t?.isTexture) continue
        maps.add(t)
        edge = Math.max(edge, t.image?.width || 0, t.image?.height || 0)
      }
  })
  const budget = Math.floor(Math.sqrt((256 * 1024 ** 2) / (4 * Math.max(1, maps.size))))
  return Math.min(limit, 4096, edge, Math.floor(budget / 64) * 64)
}

export function checkPhoto({ photo = 0, samples = 0, fStop = 0, focusDistance = 0, softness = 0.26 } = {}) {
  if (!Number.isInteger(photo) || photo < 0 || photo > 256 || (photo && samples))
    throw Error('Use 1–256 photo samples or a separate path trace')
  if (
    ![fStop, focusDistance, softness].every(Number.isFinite) ||
    focusDistance < 0 ||
    (fStop !== 0 && (fStop < 0.5 || fStop > 128)) ||
    softness < 0 ||
    softness > 1
  )
    throw Error('Check f-stop, focus distance and shadow softness')
}

export function lens(camera, target, fStop, distance) {
  if (!fStop || !camera.isPerspectiveCamera) return camera
  const physical = new PhysicalCamera().copy(camera)
  physical.focusDistance = distance || Math.max(camera.near, camera.position.distanceTo(target))
  // A 35 mm film gate and world coordinates in metres.
  physical.fStop = fStop / camera.zoom
  physical.apertureBlades = 0
  physical.apertureRotation = 0
  physical.anamorphicRatio = 1
  return physical
}

export function shadowKey(renderer, key, center, size, enabled, resolution = 2048) {
  renderer.shadowMap.enabled = enabled
  renderer.shadowMap.type = T.PCFSoftShadowMap
  key.castShadow = enabled
  if (!enabled) return
  const radius = Math.max(0.001, size) * 0.91
  key.shadow.mapSize.setScalar(Math.min(resolution, renderer.capabilities.maxTextureSize))
  Object.assign(key.shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
    near: 0.05 * radius,
    far: 6 * radius,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.000085
  key.shadow.normalBias = 0.00087 * radius
  key.target.position.copy(center)
  key.position
    .set(0.53, 0.97, 0.71)
    .normalize()
    .multiplyScalar(radius * 3)
    .add(center)
  key.target.updateMatrixWorld()
}

function halton(n, base) {
  let x = 0
  for (let w = 1 / base; n > 0; w /= base) {
    x += (n % base) * w
    n = Math.floor(n / base)
  }
  return x
}

export function sampleCamera(camera, sub, i, width, height) {
  // Parallel thin-lens rays with an off-axis frustum. A point in the focus
  // plane lands on the same pixel for every lens sample, modulo subpixel AA.
  sub.position.copy(camera.position)
  sub.projectionMatrix.copy(camera.projectionMatrix)
  const e = sub.projectionMatrix.elements
  const j = camera.isPerspectiveCamera ? 8 : 12
  e[j] += ((halton(i, 2) - 0.5) * 2) / width
  e[j + 1] += ((halton(i, 3) - 0.5) * 2) / height
  if (camera.bokehSize) {
    const theta = 2 * Math.PI * halton(i, 5)
    const radius = Math.sqrt(halton(i, 7)) * camera.bokehSize * 0.0005
    const x = radius * Math.cos(theta),
      y = radius * Math.sin(theta)
    sub.translateX(x)
    sub.translateY(y)
    e[8] -= (x * e[0]) / camera.focusDistance
    e[9] -= (y * e[5]) / camera.focusDistance
  }
  sub.projectionMatrixInverse.copy(sub.projectionMatrix).invert()
  sub.updateMatrixWorld()
}

function quad(texture, fragment, blending = false) {
  return new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms: { image: { value: texture }, weight: { value: 1 } },
      transparent: blending,
      depthTest: false,
      depthWrite: false,
      blending: blending ? T.CustomBlending : T.NoBlending,
      blendEquation: T.AddEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        'uniform sampler2D image; uniform float weight; varying vec2 vUv; void main(){\n' + fragment + '\n}',
    }),
  )
}

// Accumulate linear HDR radiance, including coverage, before tone mapping.
// Vary the key independently of the aperture and pixel filter.
export async function photograph(
  r,
  scene,
  cam,
  key,
  { width, height, photo, softness, progress, balanced, stop },
) {
  if (!r.extensions.has('EXT_color_buffer_float')) throw Error('Photo needs floating-point WebGL targets')
  const sub = cam.clone()
  const sample = new T.WebGLRenderTarget(width, height, { type: T.HalfFloatType })
  const sum = new T.WebGLRenderTarget(width, height, { type: T.HalfFloatType, depthBuffer: false })
  const add = quad(sample.texture, 'gl_FragColor=texture2D(image,vUv);', true)
  const show = quad(
    sum.texture,
    `
    vec4 s = texture2D(image,vUv)*weight;
    gl_FragColor=vec4(s.rgb/max(s.a,.00001),clamp(s.a,0.,1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  `,
  )
  const origin = key.position.clone()
  const aim = origin.clone().sub(key.target.position)
  const x = new T.Vector3(0, 1, 0).cross(aim).normalize()
  const y = aim.clone().cross(x).normalize()
  const spread = softness * aim.length()
  let last = -Infinity
  try {
    r.setRenderTarget(sum)
    r.setClearColor(0, 0)
    r.clear()
    for (let i = 1; i <= photo; i++) {
      if (stop?.()) throw Error('Render cancelled')
      const start = performance.now()
      const angle = i * 2.39996323
      const radius = Math.sqrt(halton(i, 11)) * spread
      key.position
        .copy(origin)
        .addScaledVector(x, radius * Math.cos(angle))
        .addScaledVector(y, radius * Math.sin(angle))
      sampleCamera(cam, sub, i, width, height)
      r.setRenderTarget(sample)
      r.render(scene, sub)
      r.setRenderTarget(sum)
      r.autoClear = false
      add.render(r)
      r.autoClear = true
      if (start - last > 160 || i === photo) {
        show.material.uniforms.weight.value = 1 / i
        r.setRenderTarget(null)
        show.render(r)
        progress?.(r.domElement, i)
        last = start
      }
      await pace(r.getContext(), start, balanced, stop)
    }
    return r.domElement.toDataURL('image/png')
  } finally {
    r.autoClear = true
    r.setRenderTarget(null)
    key.position.copy(origin)
    for (const pass of [add, show]) {
      pass.material.dispose()
      pass.dispose()
    }
    sample.dispose()
    sum.dispose()
  }
}
