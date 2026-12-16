import * as T from 'three'

// Radiance is reduced before tone mapping. Wide highlights stay smooth even when
// the camera is moving or the lamp is smaller than a pixel on the coarse levels.
export function diffusion(renderer, source) {
  const plane = new T.PlaneGeometry(2, 2)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const layers = []
  let input = source
  for (let level = 0; level < 5; level++) {
    const target = new T.WebGLRenderTarget(Math.ceil(input.width / 2), Math.ceil(input.height / 2), {
      type: T.HalfFloatType,
      depthBuffer: false,
    })
    const shader = new T.ShaderMaterial({
      uniforms: {
        image: { value: input.texture },
        stepUV: { value: new T.Vector2(1 / input.width, 1 / input.height) },
      },
      defines: { FIRST: level === 0 ? 1 : 0 },
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
      uniform sampler2D image;
      uniform vec2 stepUV;
      varying vec2 v;
      vec3 tap(float x,float y){
        vec3 c=texture2D(image,v+vec2(x,y)*stepUV).rgb;
        #if FIRST
          float l=max(max(c.r,c.g),c.b);
          c=clamp(c,0.,9.)*smoothstep(.44,2.25,l);
        #endif
        return c;
      }
      void main(){
        vec3 c=tap(0.,0.)*.125;
        c+=(tap(-2.,-2.)+tap(-2.,2.)+tap(2.,-2.)+tap(2.,2.))*.03125;
        c+=(tap(2.,0.)+tap(-2.,0.)+tap(0.,2.)+tap(0.,-2.))*.0625;
        c+=(tap(1.,1.)+tap(-1.,1.)+tap(1.,-1.)+tap(-1.,-1.))*.125;
        gl_FragColor=vec4(c,1.);
      }`,
    })
    layers.push({ target, quad: new T.Mesh(plane, shader) })
    input = target
  }
  return {
    uniforms: Object.fromEntries([1, 3, 4].map((i, j) => ['halo' + j, { value: layers[i].target.texture }])),
    draw() {
      for (const l of layers) {
        renderer.setRenderTarget(l.target)
        renderer.render(l.quad, camera)
      }
    },
    dispose() {
      for (const l of layers) {
        l.target.dispose()
        l.quad.material.dispose()
      }
      plane.dispose()
    },
  }
}

export const optics = `
uniform sampler2D halo0,halo1,halo2;
uniform float occlusion,contrast,saturation,temperature,grainLevel,vignette,latitude,fringe;
uniform vec2 projections;
vec3 spherePoint(vec2 p,float d){
  return vec3((p*2.-1.)*projections,-1.)*d;
}
// The lower discontinuity on each axis supplies the view-space tangent.
// Only neighbours in front of the tangent plane contribute to occlusion.
vec3 edge(vec3 c, vec2 delta){
  vec3 a=spherePoint(v+delta,dist(v+delta))-c;
  vec3 b=c-spherePoint(v-delta,dist(v-delta));
  return abs(a.z)<abs(b.z)?a:b;
}
float contact(float d,float seed){
  if(occlusion==0. || d>bounds.y*.98)return 1.;
  vec3 c=spherePoint(v,d);
  vec3 n=cross(edge(c,vec2(pixel.x,0.)),edge(c,vec2(0.,pixel.y)));
  n/=max(1e-16,length(n));
  float r=.13*d*projections.y;
  vec2 axis=vec2(cos(seed),sin(seed));
  float sum=0.;
  for(int i=0;i<16;i++){
    axis=mat2(-.737369,.67549,-.67549,-.737369)*axis;
    float t=(float(i)+1.)/16.;
    vec2 q=v+axis*(.003+.061*t*t)*vec2(pixel.x/pixel.y,1.);
    vec3 delta=spherePoint(q,dist(q))-c;
    float len=length(delta);
    float horizon=max(0.,dot(delta,n)/max(len,1e-9)-.071);
    sum+=horizon*(1.-smoothstep(.03,1.36,len/r));
  }
  return exp(-occlusion*.244*sum);
}
vec3 finishFilm(vec3 c,vec2 uv,vec2 q){
  vec3 nearGlow=texture2D(halo0,uv).rgb;
  vec3 wide=texture2D(halo1,uv).rgb;
  vec3 farGlow=texture2D(halo2,uv).rgb;
  vec3 shine=nearGlow*.56+wide*.31+farGlow*.18;
  if(fringe>0.){
    vec2 stride=vec2(.012,0.);
    vec3 streak=vec3(0.);
    for(int i=1;i<10;i++){
      float r=float(i);
      vec2 off=stride*r;
      streak+=(texture2D(halo1,uv+off).rgb+texture2D(halo1,uv-off).rgb)/(r+1.);
    }
    shine+=streak*.11*fringe*vec3(.79,.92,1.14);
  }
  c+=glow*.016*shine;
  c*=light*exp(-vignette*dot(q,q)*.87);
  float l=dot(c,vec3(.2126,.7152,.0722));
  vec3 tint=mix(vec3(.55,1.01,1.53),vec3(1.33,1.,.59),smoothstep(.016,.45,l));
  c*=mix(vec3(1.),tint,latitude)*vec3(exp(temperature*.32),1.,exp(-temperature*.38));
  c=max(vec3(0.),mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,saturation));
  // Pivot contrast in log space and compress very bright chroma gently.
  c=.16*pow(c/.16,vec3(contrast));
  return mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.22*smoothstep(1.6,5.,l));
}`

// A shutter can cross an animation key but never a shot boundary.
export function shutterTimes(keys, time, seconds, fps, angle, samples) {
  if (!angle || samples === 1) return [time]
  let a = 0,
    b = seconds
  for (const k of keys || []) {
    if (!k.cut) continue
    if (k.time <= time) a = k.time
    else {
      b = k.time
      break
    }
  }
  const span = angle / (360 * fps)
  const lo = Math.max(a, time - span * 0.5),
    hi = Math.min(b, time + span * 0.5)
  return Array.from({ length: samples }, (_, i) => lo + ((i + 0.5) * (hi - lo)) / samples)
}
