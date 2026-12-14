import * as T from 'three'
// Recompute normals from the actual combined pose. Summing independently
// normalized morph normals loses interaction terms under high strain.
export function liveNormals(geometry) {
  const position = geometry.attributes.position,
    source = position.array
  const posed = new T.BufferGeometry(),
    scratch = new T.BufferAttribute(source.slice(), 3)
  posed.setIndex(geometry.index)
  posed.setAttribute('position', scratch)
  posed.computeVertexNormals()
  const rest = posed.attributes.normal.array.slice(),
    offset = geometry.attributes.normal.array
  const output = posed.attributes.normal.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('posedNormal', output)
  const deltas = geometry.morphAttributes.position.map((a) => a.array)
  const last = deltas.map(() => NaN)
  return (weights) => {
    if (!weights.some((v, i) => v !== last[i])) return
    const p = scratch.array
    p.set(source)
    for (let i = 0; i < deltas.length; i++) {
      const w = (last[i] = weights[i] || 0)
      if (!w) continue
      const d = deltas[i]
      for (let j = 0; j < d.length; j++) p[j] += w * d[j]
    }
    posed.computeVertexNormals()
    for (let j = 0; j < rest.length; j++) output.array[j] += offset[j] - rest[j]
    posed.normalizeNormals()
    output.needsUpdate = true
  }
}
// Float-free map uploads are portable across WebGL2 implementations.
// Deferred decode also keeps the worker and the offline project compact.
export function complexion(model, uniforms) {
  const nodes = ['Brow_and_lids', 'Midface', 'Lower_lip_and_jaw'].map((id) => model.objects[id])
  let skin = model.doc.performance?.skin
  if (!skin || nodes.some((o) => !o?.geometry?.morphAttributes.position)) return null
  const { nx, ny } = skin
  if (nx !== 32 || ny !== 44) throw Error('Unsupported dermis chart')
  const pixels = new Uint8Array(nx * ny)
  const tex = new T.DataTexture(pixels, nx, ny, T.RedFormat)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  model.mats.Complexion.addEventListener('dispose', () => tex.dispose())
  Object.assign(uniforms, {
    bloodVolume: { value: tex },
    surfaceState: { value: new T.Vector4() },
    dermalState: { value: new T.Vector2() },
  })
  const updates = nodes.map((o) => liveNormals(o.geometry))
  let last = -1,
    frames = []
  return (f) => {
    const chart = model.doc.performance?.skin
    if (!chart) return
    if (chart !== skin) {
      skin = chart
      last = -1
      frames = []
    }
    const { maps, beats, settings: q } = skin
    f = Math.max(0, Math.min(f, maps.length - 1))
    if (last !== f) {
      const i = Math.floor(f),
        j = Math.min(maps.length - 1, i + 1),
        t = f - i
      const a = (frames[i] ??= atob(maps[i])),
        b = (frames[j] ??= atob(maps[j]))
      for (let k = 0; k < pixels.length; k++)
        pixels[k] = Math.round(a.charCodeAt(k) * (1 - t) + b.charCodeAt(k) * t)
      tex.needsUpdate = true
      last = f
      uniforms.surfaceState.value.set(q.texture, q.oil, q.circulation, q.scatter)
      uniforms.dermalState.value.set(q.pulse * (beats[i] * (1 - t) + beats[j] * t), f / skin.fps)
    }
    updates.forEach((apply, i) => apply(nodes[i].morphTargetInfluences))
    const upper = nodes[1].geometry.attributes.posedNormal,
      lower = nodes[2].geometry.attributes.posedNormal
    const a = new T.Vector3(),
      b = new T.Vector3()
    for (const [i, j] of model.doc.performance.jawSeam || []) {
      if (i >= upper.count || j >= lower.count) continue
      a.fromBufferAttribute(upper, i).add(b.fromBufferAttribute(lower, j)).normalize()
      upper.setXYZ(i, a.x, a.y, a.z)
      lower.setXYZ(j, a.x, a.y, a.z)
    }
  }
}
export const skinUniforms = `
 uniform sampler2D bloodVolume;
 uniform vec4 surfaceState;
 uniform vec2 dermalState;
 float pit(vec2 p){
   vec2 c=floor(p),q=fract(p)-.5;
   float n=hash2(c);
   q+=(vec2(n,hash2(c+.72))-.5)*.53;
   q.y+=q.x*.27;
   float r=dot(q,q*vec2(1.23,.8));
   return (.57+n*.69)*(exp(-74.*r)-.24*exp(-21.*r));
 }
`
export const poreNormals = `
 // Rest-space gland openings, fine ridges and irregular islands break
 // the surface. Filter their contribution above the pixel footprint.
 vec2 cell=restP.xy*1000.;
 vec3 objP=restP/.000209;
 float chart=750.-objP.y;
 float nose=sg((chart-692.)/118.)*sg(objP.x/66.);
 float malar=sg((chart-691.)/112.)*sg((abs(objP.x)-135.)/77.);
 float forehead=sg((chart-369.)/110.);
 float cuticle=sg((chart-906.)/45.)*sg(objP.x/129.);
 float attenuation=(1.-.7*cuticle)*smoothstep(120.,290.,objP.z);
 float detail=clamp(.32+.58*nose+.56*malar+.38*forehead,0.,1.);
 vec2 poresAt=cell*vec2(2.63,2.81)+.49*vec2(tissue(cell*1.24),tissue(cell*.78+4.));
 float pitMask=pit(poresAt)+.38*pit(mat2(.67,.74,-.74,.67)*poresAt*1.24);
 float relief=tissue(cell*vec2(5.36,7.7)+.36*tissue(cell*2.1))-.5;
 float fine=tissue(cell*vec2(1.85,2.66)+.71*tissue(cell*.41))-.5;
 float footprint=length(fwidth(cell));
 float score=1.-smoothstep(.085,.35,footprint);
 float h=(.017*fine+score*(.0083*relief-.024*pitMask))*surfaceState.x*attenuation*detail;
 vec3 Q=-vViewPosition*1000.,X=dFdx(Q),Y=dFdy(Q),A=cross(Y,normal),B=cross(normal,X);
 float determinantT=dot(X,A);
 vec3 tangentOffset=sign(determinantT)*(dFdx(h)*A+dFdy(h)*B)/max(abs(determinantT),.000001);
 normal=normalize(normal-tangentOffset*min(1.,.47/max(length(tangentOffset),.001)));
 roughnessFactor=clamp(roughnessFactor+.075*fine-.14*surfaceState.y*(nose+.45*forehead+.24*malar),.362,.96);
`
export const opticalSkin = `
 // The chart stores local volume response, not display RGB. Higher
 // absorption in green/blue shifts diffuse light toward a warmer hue.
 vec2 coords=vec2((restP.x+.072)/.144,(.12-restP.y)/.198);
 float supply=(texture2D(bloodVolume,coords).r*255.-128.)/127.;
 float flow=(.51+.36*pad+.27*nose+.19*forehead);
 float vessel=tissue(cell*.31+.52*tissue(cell*.71))-.5;
 float mottling=.66*vessel+.34*(tissue(cell*1.19)-.5);
 float tissueMask=smoothstep(119.,224.,ph.z)*(1.-.91*cuticle);
 float oxygen=(supply*surfaceState.z+.052*dermalState.x)*flow*(.91+.49*vessel);
 float blood=(oxygen+.164*mottling*surfaceState.x-.154*max(comp,0.))*tissueMask;
 outgoingLight*=exp(vec3(.092,-.205,-.192)*blood);
 outgoingLight*=1.+surfaceState.x*detail*attenuation*(.053*fine-.11*pitMask*score);
 // A narrow and a wider glint share one pore normal. Keep the oil
 // layer separate from the diffuse chromophore response.
 float sebum=.24+.61*nose+.36*forehead+.39*malar+.65*cuticle;
 float sparkle=sg((R.x+.51)*5.2)*sg((R.y-.39)*3.9)+.44*sg((R.x-.57)*8.3)*sg((R.y-.29)*5.2);
 float grazing=pow(1.-front,3.6);
 float oilLight=(.13+sebum)*surfaceState.y*max(.22,.84+.44*fine+.69*relief*score);
 outgoingLight+=vec3(.133,.115,.098)*oilLight*(sparkle+.18*hl)*smoothstep(-.13,.54,dot(normal,sun));
 outgoingLight+=vec3(.06,.031,.019)*grazing*surfaceState.w*(.48+.37*vessel);
 float foldLine=abs(rp.x)-65.-(ay-778.)*.413+.82*sin(ay*.092)+1.9*fine;
 float foldGate=sg((ay-833.)/65.)*smoothstep(.05,.78,sideSmile);
 outgoingLight*=1.-.087*sg(foldLine/3.)*foldGate;
 outgoingLight+=vec3(.017,.008,.005)*sg((foldLine-6.3)/4.)*foldGate;
 float creasing=(1.+.28*sin(rp.x*.55))*sg((foot-23.)/31.)*smoothstep(.13,.8,orbitalSkin);
 float furrow=ay-583.-foot*.336+.002*foot*foot+1.45*sin(foot*.15)+1.1*fine;
 outgoingLight*=1.-.147*creasing*(sg(furrow/1.28)+.51*sg((furrow-7.2)/1.4));
`
