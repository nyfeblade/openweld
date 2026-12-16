import * as T from 'three'
import { diffusion, optics } from './cinema.js'

// Static tabletop photography. Looking up from the base records the actual
// footprint of the object. Blur high points more than near-contact detail.
function studioFloor(renderer, scene, model) {
  const bounds = new T.Box3().setFromObject(model.root, true)
  if (bounds.isEmpty()) return
  const center = bounds.getCenter(new T.Vector3())
  const span = bounds.getSize(new T.Vector3())
  const size = Math.max(span.x, span.y, span.z, 0.01)
  const camera = new T.OrthographicCamera(-size, size, size, -size, 0, size)
  camera.up.set(0, 0, 1)
  camera.position.set(center.x, bounds.min.y - size * 0.002, center.z)
  camera.lookAt(center.x, camera.position.y + size, center.z)
  const map = new T.WebGLRenderTarget(512, 512, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide })
  const original = renderer.getRenderTarget()
  const previous = scene.overrideMaterial
  scene.overrideMaterial = depth
  renderer.setRenderTarget(map)
  renderer.render(scene, camera)
  renderer.setRenderTarget(original)
  scene.overrideMaterial = previous
  depth.dispose()
  const surface = new T.Mesh(
    new T.PlaneGeometry(size * 6, size * 6),
    new T.ShaderMaterial({
      uniforms: { stamp: { value: map.texture } },
      vertexShader: `varying vec2 p;
      void main(){p=(uv-.5)*vec2(6.,-6.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;
      uniform sampler2D stamp;
      float shade(float level, vec2 offset,float falloff){
        vec2 st=.5+.5*(p-offset);
        float h=textureLod(stamp,st,level).r;
        return pow(h,falloff);
      }
      void main(){
        float contact=.32*shade(1.,vec2(0.),28.)+.37*shade(3.,vec2(.003,-.001),12.)+
          .33*shade(4.5,vec2(.011,-.01),5.)+.48*shade(5.7,vec2(.05,-.027),2.);
        vec2 q=p+vec2(.35,.05);
        float streak=exp(-7.*pow(abs(q.y-.27*q.x),2.)-1.45*q.x*q.x);
        vec3 c=vec3(.028,.028,.03)+vec3(.126,.104,.077)*streak;
        c*=1.-min(.985,contact);
        float fade=1.-smoothstep(.66,2.15,length(p));
        gl_FragColor=vec4(c*fade,fade);
      }`,
    }),
  )
  surface.rotation.x = -Math.PI / 2
  surface.position.copy(camera.position)
  scene.add(surface)
  return {
    dispose() {
      scene.remove(surface)
      surface.geometry.dispose()
      surface.material.dispose()
      map.dispose()
    },
  }
}

// An HDR circular light stage. Broad silks make gradients on polished surfaces,
// while narrower strip lights give machined edges a legible outline.
export function stageLight(renderer, scene, model, grade) {
  const W = 1024,
    H = 512,
    a = new Float32Array(W * H * 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4,
        u = x / W,
        v = y / H
      const panel = (X, Y, A, B, tilt = 0) => {
        const p = (u - X + tilt * (v - Y)) / A,
          q = (v - Y) / B
        if (Math.abs(p) > 1.3 || Math.abs(q) > 1.3) return 0
        return Math.exp(-(p ** 10 + q ** 10))
      }
      const white = panel(0.55, 0.74, 0.14, 0.085, -0.19) * 4 + panel(0.855, 0.4, 0.012, 0.18, 0.05) * 7
      const cold =
        panel(0.13, 0.57, 0.043, 0.26, 0.13) * 5.8 +
        panel(0.62, 0.39, 0.072, 0.047, -0.11) * 2.1 +
        panel(0.218, 0.63, 0.007, 0.18) * 12
      const warm =
        panel(0.368, 0.51, 0.044, 0.196, -0.09) * 7.3 + panel(0.786, 0.695, 0.128, 0.039, 0.32) * 5.2
      const base = 0.044 + 0.25 * v + 0.32 * Math.exp(-(((v - 0.38) / 0.072) ** 2))
      a.set(
        [
          base * 0.81 + white + cold * 0.54 + warm,
          base * 0.97 + white + cold * 0.81 + warm * 0.814,
          base + white + cold + warm * 0.565,
          1,
        ],
        i,
      )
    }
  const tex = new T.DataTexture(a, W, H, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  const gen = new T.PMREMGenerator(renderer)
  const hdr = gen.fromEquirectangular(tex)
  scene.environment = hdr.texture
  scene.environmentIntensity = grade?.ambient ?? 0.9
  gen.dispose()
  tex.dispose()
  const key = new T.DirectionalLight(0xffead3, grade?.key ?? 1.79),
    edge = new T.DirectionalLight(0x9dddfd, grade?.edge ?? 1.34)
  const cinema = grade?.cinema
  if (cinema) {
    key.color.set(grade.keyTint ?? '#ffdaa3')
    edge.color.set(grade.rimTint ?? '#8ae0ff')
    key.shadow.radius = 3
  }
  scene.add(key, edge, key.target, edge.target)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  key.castShadow = key.intensity > 0 && grade?.shadows !== false
  key.shadow.mapSize.set(2048, 2048)
  const floor = grade?.tabletop ? studioFloor(renderer, scene, model) : null
  const special = model.doc.product?.profile === 'meridian'
  model.root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material.transparent && !o.material.transmission
      o.receiveShadow = true
    }
  })
  if (special && model.mats.Glaze) {
    const glass = model.mats.Glaze
    glass.depthWrite = false
    glass.roughness = 0.065
    glass.opacity = 0.033
    if (model.mats.Dial) {
      model.mats.Dial.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec2 p=vMapUv-0.5;
        float a=atan(p.y,p.x);
        float f=0.77+.29*cos(a*2.-1.2)+.08*sin(a*112.)+.07*cos(a*351.);
        diffuseColor.rgb*= f * (1.13-.83*smoothstep(.21,.5,length(p)));
        `,
        )
      }
    }
  }
  return {
    update(t, center, size) {
      if (cinema) t = 0
      scene.environmentRotation.y = 0.9 + 2.56 * t
      scene.environmentRotation.x = 0.32 * Math.cos(t * 6.28)
      key.position
        .set(
          cinema ? Math.sin(((grade.azimuth ?? -55) * Math.PI) / 180) : -0.66 + 0.56 * Math.sin(t * 8),
          cinema ? 0.72 : 0.88,
          cinema ? Math.cos(((grade.azimuth ?? -55) * Math.PI) / 180) : 1.31,
        )
        .multiplyScalar(size * 2)
        .add(center)
      edge.position
        .set(cinema ? 0.86 : 1.6, cinema ? 0.97 : -0.15, cinema ? -1.36 : -0.86)
        .multiplyScalar(size)
        .add(center)
      for (const l of [key, edge]) l.target.position.copy(center)
      const r = size * 0.7,
        c = key.shadow.camera
      Object.assign(c, { near: 0.025 * size, far: size * 8, left: -r, right: r, top: r, bottom: -r })
      c.updateProjectionMatrix()
      key.shadow.bias = -0.000092
      key.shadow.normalBias = 0.00051 * size
    },
    dispose() {
      floor?.dispose()
      hdr.dispose()
      key.shadow.dispose()
    },
  }
}

// Depth-guided lens blur with restrained highlight diffusion, grain and vignette.
export function lens(r, w, h, grade) {
  const target = new T.WebGLRenderTarget(w, h, {
    type: T.HalfFloatType,
    samples: 4,
    generateMipmaps: !!grade?.cinema,
    minFilter: grade?.cinema ? T.LinearMipmapLinearFilter : T.LinearFilter,
    depthTexture: new T.DepthTexture(w, h),
  })
  const cinema = grade?.cinema
  const halos = cinema ? diffusion(r, target) : null
  const flat = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const shader = new T.ShaderMaterial({
    defines: { CINEMA: cinema ? 1 : 0, TAPS: cinema ? 36 : 18 },
    uniforms: {
      ...halos?.uniforms,
      projections: { value: new T.Vector2() },
      occlusion: { value: grade?.contact ?? 0.94 },
      contrast: { value: grade?.contrast ?? 1.1 },
      saturation: { value: grade?.saturation ?? 1.06 },
      temperature: { value: grade?.temperature ?? 0 },
      grainLevel: { value: grade?.grain ?? 0.012 },
      vignette: { value: grade?.vignette ?? 0.55 },
      latitude: { value: grade?.split ?? 0.48 },
      fringe: { value: grade?.streaks ?? 0.45 },
      image: { value: target.texture },
      depth: { value: target.depthTexture },
      pixel: { value: new T.Vector2(1 / w, 1 / h) },
      bounds: { value: new T.Vector2() },
      focus: { value: 1 },
      amount: { value: 1 },
      phase: { value: 0 },
      shafts: { value: grade?.shafts ?? 0 },
      caustics: { value: grade?.caustics ?? 0 },
      toWorld: { value: new T.Matrix4() },
      glow: { value: grade?.bloom ?? 1 },
      custom: { value: !!grade },
      zenith: { value: new T.Color(grade?.zenith) },
      horizon: { value: new T.Color(grade?.horizon) },
      nadir: { value: new T.Color(grade?.nadir) },
      light: { value: 1 },
    },
    depthWrite: false,
    depthTest: false,
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
   varying vec2 v; uniform sampler2D image,depth;uniform vec2 pixel,bounds;
   uniform float focus,amount,phase,glow,light,shafts,caustics;
   uniform mat4 toWorld;
   uniform bool custom;uniform vec3 zenith,horizon,nadir;
   float dist(vec2 p){
     float q=texture2D(depth,p).r;
     return bounds.x*bounds.y/(bounds.y-q*(bounds.y-bounds.x));
   }
   #if CINEMA
   ${optics}
   #endif
   vec3 sampleLight(vec2 uv){
     vec4 t=texture2D(image,uv);
     return min(t.rgb,vec3(14.));
   }
   float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
   void main(){
     vec2 uv=v;
     vec2 q=(uv-.5)*vec2(pixel.y/pixel.x,1.);
     float d=dist(uv),grain=hash(gl_FragCoord.xy+floor(phase*180.));
     float a=hash(gl_FragCoord.xy)*6.283;
     #if CINEMA
       a+=fract(phase*4381.61)*6.283;
     #endif
     mat2 m=mat2(-.737369,.67549,-.67549,-.737369);
     vec2 dir=vec2(cos(a),sin(a));
     float alpha=clamp(texture2D(image,uv).a,0.,1.);
     float rad=min(CINEMA==1?.019:.011,amount*abs(1.-focus/d)) * mix(.28,1.,alpha);
     vec3 col=sampleLight(uv),bloom=vec3(0.);
     float n=1.;
     for(int i=0;i<TAPS;i++){
       if(CINEMA==1 && rad<=pixel.y*.58)break;
       dir=m*dir;
       float t=(float(i)+.5)/float(TAPS);
       vec2 offset=dir*vec2(pixel.x/pixel.y,1.);
       if(rad>pixel.y*.58){
         vec2 p=uv+offset*sqrt(t)*rad;
         float weight=dist(p)<d*.982?.10:1.;
         #if CINEMA
           // Keep in-focus edges clean against defocused foregrounds and backgrounds.
           float nd=dist(p);
           float blurSample=amount*abs(1.-focus/nd);
           weight=nd<d*.965?mix(.015,1.,smoothstep(rad*.16,rad*.74,blurSample)):1.;
         #endif
         #if CINEMA
         // Prefilter each disc sample over its footprint. Leave the depth
         // test at native resolution so fine in-focus edges survive the pull.
         float lod=max(0.,log2(rad/(pixel.y*5.)));
         vec4 sampleCol=textureLod(image,p,lod);
         #else
         vec4 sampleCol=texture2D(image,p);
         #endif
         col+=min(sampleCol.rgb,vec3(12.))*weight;
         alpha+=min(sampleCol.a,1.)*weight;
         n+=weight;
       }
       #if !CINEMA
       bloom+=max(vec3(0.),sampleLight(uv+offset*(.001+t*t*.021))-1.8);
       #endif
     }
     alpha/=n;
     float grad=exp(-2.5*pow(length((q-vec2(-.23,.23))*vec2(.85,1.06)),2.));
     float rim=exp(-52.*pow(q.y+q.x*.36-.18+.14*sin(phase*4.),2.));
     vec3 bg=vec3(.0017,.0036,.0056)+grad*vec3(.011,.037,.036)+vec3(.002,.007,.006)*rim;
     bg+=vec3(.023,.014,.006)*exp(-5.*pow(length(q-vec2(.58,-.45)),2.));
     if(custom)bg=mix(horizon,q.y<0.?nadir:zenith,pow(abs(2.*q.y),.78));
     vec3 c=col/n+bg*(1.-alpha)+glow*bloom*.0033;
     #if CINEMA
       float soften=max(smoothstep(.0006,.006,rad),smoothstep(.15,1.5,max(c.r,max(c.g,c.b))));
       if(soften<1.)c*=mix(contact(d,a),1.,soften);
     #endif
     if(shafts>0. || caustics>0.){
       // Project the caustic field into world coordinates to prevent swimming during camera moves.
       float z=texture2D(depth,uv).r;
       vec4 pt=toWorld*vec4(uv*2.-1.,z*2.-1.,1.);
       vec3 pos=pt.xyz/pt.w;
       float t=phase*57.;
       vec2 st=pos.xz*1.25+pos.y*vec2(.38,.07);
       st+=.35*vec2(sin(st.y*2.+t),cos(st.x*2.1-t*.8));
       float line=abs(sin(st.x*2.4+sin(st.y*1.2+t))+sin(st.y*2.9+cos(st.x-t)));
       float net=pow(1.-smoothstep(.0,.45,line),2.);
       c+=caustics*vec3(.05,.85,1.)*net*(.035+min(c,vec3(.25)))*exp(-.048*d)*step(z,.99995);
       // Integrate narrow bands of scattered skylight up to the first surface.
       float base=(q.x+.32)/(1.42-q.y)+.017*sin(t*.4);
       float ray=.5+.5*sin(base*54.+.3*sin(base*122.+t*.31));
       float lobe=.28+.72*pow(.5+.5*sin(base*18.-t*.11),3.);
       float tex=.5+.25*sin(241.*base+t*.7)+.25*sin(453.*base-t*.4);
       float power=lobe*(.19+.47*ray+.34*tex)*exp(-2.2*base*base);
       c+=shafts*vec3(.019,.28,.36)*power*pow(uv.y,1.45)*(1.-exp(-d*.11));
     }
     #if CINEMA
       c=finishFilm(c,uv,q);
     #else
       c*=light*(1.-.36*dot(q,q));
     #endif
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
     #if CINEMA
     gl_FragColor.rgb+=vec3((grain-.5)*grainLevel);
     #else
     gl_FragColor.rgb+=vec3((grain-.5)*.013);
     #endif
   }`,
  })
  const plane = new T.PlaneGeometry(2, 2)
  flat.add(new T.Mesh(plane, shader))
  return {
    render(scene, camera, focus, amount, phase, light = 1) {
      const u = shader.uniforms
      u.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
      u.focus.value = focus
      u.amount.value = amount
      u.phase.value = phase
      u.light.value = light
      u.bounds.value.set(camera.near, camera.far)
      u.projections.value.set(
        1 / camera.projectionMatrix.elements[0],
        1 / camera.projectionMatrix.elements[5],
      )
      r.setRenderTarget(target)
      r.render(scene, camera)
      halos?.draw()
      r.setRenderTarget(null)
      r.render(flat, cam)
    },
    dispose() {
      halos?.dispose()
      target.dispose()
      shader.dispose()
      plane.dispose()
    },
  }
}
