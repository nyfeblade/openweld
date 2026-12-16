import * as T from 'three'
import { build, dispose, staticMeshes } from '../engine.js'
import { matchedCamera, withPortraitPose } from './portrait.js'
import { coatLayer } from './fur.js'

// Approximate two softbox reflections from a spherical tear film. The
// optical centre stays in head space when orbiting the matched camera.
function wetSurface(mesh, camera, display, brightness) {
  const attr = mesh.geometry.attributes.position
  const at = (x, y) => new T.Vector3().fromBufferAttribute(attr, y * 61 + x).applyMatrix4(mesh.matrixWorld)
  const middle = at(30, 16)
  const size = at(30, 32).distanceTo(at(30, 0))
  const axis = camera.position.clone().sub(middle).normalize()
  const origin = middle.clone().addScaledVector(axis, -0.0135)
  const strength = T.MathUtils.smoothstep(size, 0.009, 0.016) * brightness
  mesh.material = mesh.material.clone()
  mesh.material.specularIntensity = 0.14
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.wetCentre = { value: origin.clone().applyMatrix4(display.matrixWorldInverse) }
    shader.uniforms.wetStrength = { value: strength }
    shader.fragmentShader =
      'uniform vec3 wetCentre;uniform float wetStrength;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 opticalN=normalize(-vViewPosition-wetCentre);
      vec3 ray=reflect(-normalize(vViewPosition),opticalN);
      vec2 uv=ray.xy;
      float pane=exp(-pow(length((uv-vec2(.43,.42))*vec2(7.5,10.5)),3.));
      float second=exp(-pow(length((uv-vec2(.63,.38))*vec2(14.,16.)),2.));
      float haze=exp(-pow(length((uv-vec2(-.24,.42))*vec2(1.36,2.5)),2.));
      outgoingLight+=vec3(.88,.94,1.)*wetStrength*(pane*1.08+second*.73+.029*haze);
      #include <opaque_fragment>
    `,
      )
  }
  mesh.material.customProgramCacheKey = () => 'tear-film-v1'
}
// The rendering path takes only geometry, camera and weights. It never
// binds a reference image to a material, canvas or scene background.
export function renderPortrait(document3d, index, { yaw = 0, clay = false, scale = 1.65 } = {}) {
  const model = build(document3d)
  const spec = document3d.portrait,
    v = spec.views[index]
  const c = v.seed.slice()
  c[0] += yaw
  const cam = matchedCamera(spec, v, c)
  const scene = new T.Scene()
  const output = document.createElement('canvas')
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  let coat, group
  const matte = new T.MeshStandardMaterial({ color: 0xb8aba0, roughness: 0.88, side: T.DoubleSide })
  try {
    group = withPortraitPose(model.root, v.pose, () => staticMeshes(model.root))
    scene.add(group)
    renderer.setClearColor(0, 0)
    if (clay)
      group.traverse((o) => {
        if (o.isMesh) {
          o.visible = !o.name.startsWith('Cornea') && !o.name.startsWith('Whiskers')
          o.material = matte
        }
      })
    else {
      const opticalCamera = matchedCamera(spec, v, v.seed)
      group.traverse((o) => {
        if (o.name.startsWith('Cornea'))
          wetSurface(o, opticalCamera, cam, o.name.endsWith('_L') === c[0] > 0 ? 0.07 : 1.18)
      })
      coat = coatLayer(group, document3d.nodes, false)
      coat.sync()
      scene.add(coat.layer)
    }
    const side = new T.Vector3(-0.52, 0.83, 1).applyQuaternion(cam.quaternion)
    const key = new T.DirectionalLight(0xfff6ee, clay ? 2.75 : 1.17)
    key.position.copy(side)
    const fill = new T.DirectionalLight(0xfff7f2, 0.68)
    fill.position.set(0.44, 0.46, 0.92).applyQuaternion(cam.quaternion)
    const rim = new T.DirectionalLight(0xe9edff, 0.96)
    rim.position.set(0.42, 0.68, -0.64).applyQuaternion(cam.quaternion)
    const level = document3d.reconstruction.coverage.levels
    const ref = v.check
      ? 1
      : level[spec.views.slice(0, index).filter((x) => !x.check).length] /
        (level.reduce((a, b) => a + b) / level.length)
    const exposure = Math.max(0.74, Math.min(1.34, ref ** 1.4))
    const sky = new T.HemisphereLight(0xfffaf6, 0xf3e7df, clay ? 1.2 : 2.24)
    scene.add(sky, key, fill, rim)
    if (!clay) for (const l of scene.children) if (l.isLight) l.intensity *= exposure
    const factor = Math.min(scale, 2400 / Math.max(v.width, v.height))
    renderer.setSize(Math.round(v.width * factor), Math.round(v.height * factor), false)
    renderer.render(scene, cam)
    output.width = v.width
    output.height = v.height
    const ctx = output.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(renderer.domElement, 0, 0, output.width, output.height)
    return output
  } finally {
    group?.traverse((o) => {
      o.geometry?.dispose()
      if (o.material?.customProgramCacheKey?.() === 'tear-film-v1') o.material.dispose()
    })
    coat?.dispose()
    dispose(model)
    matte.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
