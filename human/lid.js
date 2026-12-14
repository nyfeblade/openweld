// Use the same asymmetric palpebral fissure on the mesh and the shadow.
// Inner corner is slightly lower, outer corner slides toward the temple.
export function aperture(x) {
  const u = Math.max(0, Math.min(1, (Math.abs(x) - 80) / 133)),
    s = Math.sign(x),
    k = 4 * u * (1 - u)
  const base = 585.4 - 11.4 * u + s * 0.93 + 1.38 * Math.sin(u * 6.28)
  const arch = base - (33.3 + 0.72 * s) * k ** 0.97 * (1 + 0.064 * (u - 0.5))
  const floor = base + (16.6 - 0.49 * s) * k ** 0.95 * (1 + 0.55 * (u - 0.5))
  return [arch, floor, base + (12.5 + 3.8 * (u - 0.5)) * k, k]
}
export const lidShader = `
uniform vec3 lidSamples[34];
uniform float fittedLids;
vec4 margins(float x){
 float u=clamp((abs(x)-80.)/133.,0.,1.),s=sign(x),k=4.*u*(1.-u);
 float baseline=585.4-11.4*u+s*.93+1.38*sin(u*6.28);
 float arch=baseline-(33.3+.72*s)*pow(k,.97)*(1.+.064*(u-.5));
 float floorY=baseline+(16.6-.49*s)*pow(k,.95)*(1.+.55*(u-.5));
 float b=x>0.?blink.x:blink.y,orb=(x>0.?orbital.x:orbital.y)*(1.-b);
 float shut=baseline+(12.5+3.8*(u-.5))*k;
 float arc=4.*b*(1.-b);
 float hi=mix(arch,shut+.7*k,b)+(tight*5.2+down*15.+orb*2.6+arc*(3.9*(.56-u)-.68))*k;
 float lo=mix(floorY,shut-.7*k,b)+(-tight*7.4+down*5.-orb*5.9+arc*(-1.38-.72*(u-.5)))*k;
 if(fittedLids>.5){
   int i=min(15,int(floor(u*16.)))+(x>0.?0:17);
   vec3 a=lidSamples[i],b=lidSamples[i+1];
   float t=clamp((abs(x)-a.x)/max(b.x-a.x,.01),0.,1.);
   vec2 y=mix(a.yz,b.yz,t);
   hi=y.x;lo=y.y;
 }
 return vec4(hi,lo,k,u);
}
`
