import { Reflector } from 'three/addons/objects/Reflector.js'
import { Color, MeshBasicMaterial } from 'three'

// The reflector uses the mesh's local XY plane. Displace the reflected lookup in
// world space, so ripples don't slide with the camera or require a cached movie.
export function reflection(model, w, h, grade, helpers = []) {
  const surfaces = model.doc.nodes.filter((n) => n.kind === 'mesh' && model.doc.materials[n.mat].water)
  if (!surfaces.length) return
  if (surfaces.length > 1 || surfaces[0].geo.type !== 'plane')
    throw Error('Use one plane for the water surface')
  const n = surfaces[0],
    obj = model.objects[n.id],
    mat = model.doc.materials[n.mat]
  const shader = {
    name: 'Water',
    uniforms: {
      ...Reflector.ReflectorShader.uniforms,
      time: { value: 0 },
      waves: { value: mat.ripple ?? 1 },
      sky: { value: new Color(grade?.horizon ?? '#ce9c84') },
    },
    vertexShader: `
   uniform mat4 textureMatrix;
   varying vec4 coord; varying vec3 world;
   void main(){
     coord=textureMatrix*vec4(position,1.);
     world=(modelMatrix*vec4(position,1.)).xyz;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: `
   varying vec4 coord; varying vec3 world;
   uniform sampler2D tDiffuse;
   uniform vec3 color,sky;
   uniform float time,waves;
   float random(vec2 p){
     vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
     a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
   }
   float noise(vec2 p){
     vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
     return mix(mix(random(i),random(i+vec2(1.,0.)),f.x),
                mix(random(i+vec2(0.,1.)),random(i+vec2(1.)),f.x),f.y)-.5;
   }
   void main(){
     vec3 ray=normalize(cameraPosition-world);
     float near=abs(ray.y);
     vec2 p=world.xz*vec2(2.7,13.);
     float a=noise(p+vec2(time*.66,time*.89))+.62*noise(p*2.7-vec2(.71,1.1)*time)+.3*noise(p*6.+time);
     vec2 uv=coord.xy/coord.w+vec2(.004,.09)*a*(.19+near)*waves;
     vec4 reflected=texture2D(tDiffuse,uv);
     vec3 light=reflected.rgb+sky*max(0.,1.-reflected.a);
     float fresnel=.3+.64*pow(1.-near,4.);
     gl_FragColor=vec4(mix(color*max(.2,.58+a*.35*waves),light,fresnel),1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,
  }
  const plane = new Reflector(obj.geometry, {
    shader,
    color: mat.color,
    textureWidth: Math.min(w, 1920),
    textureHeight: Math.min(h, 1080),
    multisample: 0,
  })
  // Only the authored plane should be selectable or included in exported meshes.
  // Swap its material locally so copies sharing the finish keep rendering.
  const hidden = new MeshBasicMaterial({ visible: false })
  let original
  plane.raycast = () => {}
  if (helpers.length) {
    const reflect = plane.onBeforeRender
    plane.onBeforeRender = function (...args) {
      const visible = helpers.map((o) => o.visible)
      try {
        for (const helper of helpers) helper.visible = false
        reflect.apply(this, args)
      } finally {
        helpers.forEach((o, i) => (o.visible = visible[i]))
      }
    }
  }
  function detach() {
    if (!plane.parent) return
    obj.remove(plane)
    obj.material = original
  }
  return {
    update(t) {
      if (!plane.parent) {
        original = obj.material
        obj.material = hidden
        obj.add(plane)
      }
      plane.material.uniforms.time.value = t
    },
    resize(width, height) {
      plane.getRenderTarget().setSize(Math.min(width, 1920), Math.min(height, 1080))
    },
    detach,
    dispose() {
      detach()
      hidden.dispose()
      plane.dispose()
    },
  }
}
