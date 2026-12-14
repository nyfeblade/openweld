import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
// One linear HDR surface carries color and hardware depth. The final pass
// uses the thin-lens circle of confusion in sensor units and preserves
// foreground edges while filtering the background. Color conversion is last.
export function createLens(w, h, { samples = 2 } = {}) {
  const target = new T.WebGLRenderTarget(w, h, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType),
    samples,
  })
  // The early exposure is resolved into a single-sample, linear HDR buffer.
  // The current exposure supplies depth. No data is reused across frames.
  let early
  const copy = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms: { source: { value: target.texture } },
      depthWrite: false,
      depthTest: false,
      vertexShader: 'varying vec2 tex; void main(){ tex=uv;gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader:
        'varying vec2 tex;uniform sampler2D source;void main(){gl_FragColor=texture2D(source,tex);}',
    }),
  )
  const params = {
    scattering: { value: 1 },
    first: { value: target.texture },
    amount: { value: 0 },
    mmScale: { value: 0 },
    beauty: { value: target.texture },
    zbuf: { value: target.depthTexture },
    px: { value: new T.Vector2(1 / w, 1 / h) },
    nearFar: { value: new T.Vector2() },
    focus: { value: 1 },
    power: { value: 0 },
    tick: { value: 0 },
    grain: { value: 0 },
    fade: { value: 1 },
  }
  const quad = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms: params,
      depthWrite: false,
      depthTest: false,
      vertexShader: 'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
   varying vec2 tex;
   uniform sampler2D beauty,zbuf,first;uniform float amount;
   uniform float scattering,mmScale,focus,power,tick,grain,fade;
   uniform vec2 nearFar,px;
   vec4 exposure(vec2 p){
    vec4 now=texture2D(beauty,p);
    if(amount==0.)return now;
    return mix(now,texture2D(first,p),amount);
   }
   float hash(vec2 p){vec3 a=fract(p.xyx*.1013);a+=dot(a,a.yzx+31.32);return fract((a.x+a.y)*a.z);}
   float distanceAt(vec2 uv){
    float z=texture2D(zbuf,uv).x;
    return (nearFar.x*nearFar.y)/(nearFar.y-z*(nearFar.y-nearFar.x));
   }
   void main(){
    vec2 uv=tex;
    float depth=distanceAt(uv);
    float radius=min(.008/px.y,abs(1.-focus/depth)*power);
    vec4 sample0=exposure(uv);
    vec3 col=sample0.rgb;
    // A zero-alpha marker in the linear pass identifies skin. Scatter within
    // tissue in metric units and reject samples from other depth layers.
    if(sample0.a<.45&&mmScale>0.&&scattering>0.){
     vec3 flux=col,weight=vec3(1.);
     float pixelsPerMM=mmScale/depth;
     vec2 dir=vec2(0.,1.);
     for(int i=0;i<18;i++){
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
      float dist=(.198+.149*float(i))*(.5+.5*scattering);
      vec2 tc=uv+px*dir*(pixelsPerMM*dist);
      vec4 other=exposure(tc);
      float depthMm=1000.*(distanceAt(tc)-depth);
      vec3 w=(1.-other.a)*exp(-dist*dist*vec3(.35,1.64,3.31)-.071*depthMm*depthMm);
      flux+=w*other.rgb;weight+=w;
     }
     // Preserve pore glints while distributing longer-wavelength
     // energy further into neighbouring tissue.
     vec3 mean=flux/weight;
     float peak=max(max(col.g-mean.g,col.r-mean.r),col.b-mean.b);
     col=mix(col,mean,vec3(.468,.328,.221)*(.73+.27*scattering)*(1.-.64*smoothstep(.026,.129,peak))*min(1.,scattering));
    }
    float seed=hash(gl_FragCoord.xy);
    if(radius>.46){
     float rw=1.;
     vec2 dir=vec2(sin(seed*6.283),cos(seed*6.283));
     for(int i=0;i<20;i++){
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
      vec2 q=uv+px*dir*(sqrt((float(i)+.37)*.05)*radius);
      float z=distanceAt(q);
      float w=smoothstep(.91,1.,z/depth);
      if(depth<focus)w=1.;
      col+=exposure(q).rgb*w;
      rw+=w;
     }
     col/=rw;
    }
    vec2 q=(tex-.5)*vec2(1.,.88);
    col*=1.-.78*dot(q,q);
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 rgb=gl_FragColor.rgb;
    float y=dot(rgb,vec3(.213,.715,.072));
    rgb=mix(vec3(y),rgb,.94);
    rgb=rgb*vec3(1.018,1.,.982)+vec3(.002,.009,.016)*(1.-y);
    rgb+=grain*(hash(gl_FragCoord.xy+tick*13.61)-.5)*(.59+sqrt(y));
    gl_FragColor=vec4(mix(vec3(.009,.015,.021),rgb,fade),1.);
   }`,
    }),
  )
  return {
    beginExposure(renderer, scene, camera) {
      early ??= new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false })
      const prev = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        renderer.setRenderTarget(early)
        copy.render(renderer)
      } finally {
        renderer.setRenderTarget(prev)
      }
    },
    shoot(
      renderer,
      scene,
      camera,
      {
        blend = 0,
        focusDistance = 1,
        fStop = 5.6,
        sensorHeight = 0.024,
        time = 0,
        grain = 0.008,
        fade = 1,
        scattering = 1,
      } = {},
    ) {
      if (!(camera.isPerspectiveCamera && focusDistance > 0 && fStop > 0 && sensorHeight > 0))
        throw Error('Use a perspective camera and positive optical distances')
      if (blend < 0 || blend > 1 || (blend && !early)) throw Error('Invalid shutter blend')
      params.scattering.value = scattering
      params.amount.value = blend
      params.first.value = early?.texture || target.texture
      const lens = sensorHeight / (2 * Math.tan((camera.getEffectiveFOV() * Math.PI) / 360))
      const blur = (lens * lens) / (fStop * Math.max(focusDistance - lens, 0.001))
      params.nearFar.value.set(camera.near, camera.far)
      params.mmScale.value = (0.001 * h * lens) / sensorHeight
      params.focus.value = focusDistance
      params.power.value = (blur * h) / (2 * sensorHeight)
      params.tick.value = time
      params.grain.value = grain
      params.fade.value = fade
      const prev = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        renderer.setRenderTarget(prev)
        quad.render(renderer)
      } finally {
        renderer.setRenderTarget(prev)
      }
    },
    dispose() {
      copy.material.dispose()
      copy.dispose()
      early?.dispose()
      quad.material.dispose()
      quad.dispose()
      target.dispose()
    },
  }
}
