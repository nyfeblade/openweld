import * as T from 'three'
import { geometry, transform, sample } from '../src/engine.js'
import { resonance } from './resonance.js'

const vertexShader = `
varying vec3 p, n, local, face;
void main(){
  vec4 pos=modelViewMatrix*instanceMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*pos;
  local=position;
  face=normal;
  p=pos.xyz;
  n=normalMatrix*mat3(instanceMatrix)*normal;
}
`
const fragmentShader = `
varying vec3 p,n,local,face;
uniform vec3 profile;
uniform float energy;
float gaussian(float x){ return exp(-x*x); }
float soft(float x){return 1.-smoothstep(.18,1.,abs(x));}
float rnd(vec2 p) {return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  vec3 V=normalize(-p);
  vec3 N=normalize(n);
  vec3 R=reflect(-V,N);
  vec3 k=p+vec3(0.,0.,9.5);
  vec3 d=normalize(R+k*.16);
  float f=pow(1.-max(0.,dot(N,V)),3.);
  float edge=1.-abs(normalize(face).y);
  vec2 s=abs(local.xz/profile.xy);
  float bound=pow(pow(s.x,profile.z)+pow(s.y,profile.z),1./profile.z);
  float rim=pow(min(1.,bound),18.);
  float occlusion=.042+.958*pow(min(1.,bound),6.);
  // Sweeping softboxes with hard strip reflections along the polished edges.
  float top=soft((d.y-.67)*4.)*(1.-smoothstep(-.45,.75,d.x));
  float sky=.6*gaussian((d.y-.72)*3.6);
  float line=soft((d.y+.27*d.x-.52)*23.)*smoothstep(-.4,.6,d.z);
  float fill=gaussian((d.x+.75)*7.)*(1.-smoothstep(-.18,.35,d.z));
  float side=gaussian((d.x-.75)*5.)*smoothstep(-.65,.1,d.y);
  float floorLight=soft((d.y+.67)*7.)*smoothstep(-.4,.8,d.x);
  float blade=gaussian((d.x+.2*d.y-.08)*28.)*(1.-smoothstep(-.48,.44,d.z));
  vec3 steel=vec3(.84,.925,1.);
  vec3 fog=vec3(.16,.28,.53);
  vec3 blue=vec3(.01,.096,1.);
  vec3 c=vec3(.002,.003,.006)+fog*(.011+.45*sky);
  c+=steel*(top*2.4+line*3.+fill*1.25+blade*4.);
  c+=vec3(.125,.53,1.)*floorLight*2.;
  c+=blue*(side*1.95+gaussian((d.y+.22)*12.)*.7);
  c+=steel*(2.9*soft((d.x+.91)*24.)*gaussian(d.y*3.));
  float grid = 0.5+0.5*cos(70.*(1.-bound)+.9*N.z);
  c*=.08+.94*edge+.52*f;
  c*=mix(.5+grid*.5,1.,edge);
  c*=occlusion;
  float key=smoothstep(-.35,1.9,-k.x*.45+k.y*.92);
  float accent=gaussian((k.x*.78+.62*k.y-.8)*1.16);
  float bottom=gaussian((k.x*.24+k.y+1.75)*1.9);
  vec3 reflected=steel*key*.63+blue*accent*.68+vec3(.045,.25,.8)*bottom*.85;
  c*=.12+.88*key+accent*.73+bottom;
  c+=rim*reflected*(.047+edge*.45+.24*f);
  float streak = gaussian((k.x*.81-k.y*.48+.72)*3.);
  c+=vec3(.065,.57,1.)*streak*rim*(.26+f*1.6);
  c+=vec3(.21,.12,1.)*gaussian((d.x-.4)*8.)*rim*(.65-key*.5);
  c+=pow(bound,48.)*mix(steel*.04,reflected*.56,key+bottom)*(.1+edge*.3+f);
  c+=blue*accent*occlusion*(.36+grid*.21)*(1.-edge);
  c+=vec3(.008,.09,.45)*energy*(.008+rim*.75)*smoothstep(-1.,1.,k.y-k.x);
  c+=vec3(.12,.42,1.)*rim*gaussian((k.y-.06*k.x+1.32)*2.9)*(.27+edge+f);
  c*=.13+.94*smoothstep(-1.65,1.15,k.z);
  c=1.-exp(-c*1.12);
  c=pow(max(c,vec3(0.)), vec3(.565));
  gl_FragColor=vec4(c+(rnd(gl_FragCoord.xy)-.5)*.019,1.);
}
`

export function composition(canvas, test = false) {
  const doc = resonance()
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: test })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(39.4, 1, 0.1, 30)
  camera.position.set(0, 0, 9.5)
  const g = doc.nodes[1].geo
  const profile = new T.Vector3(g.rings[3][1], g.rings[3][2], g.power)
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { profile: { value: profile }, energy: { value: 0 } },
  })
  const mesh = new T.InstancedMesh(geometry(g), mat, doc.nodes.length - 1)
  const part = new T.Object3D()
  for (let i = 1; i < doc.nodes.length; i++) {
    const node = doc.nodes[i]
    transform(part, { ...node, s: [1, 1, 1] })
    part.updateMatrix()
    mesh.setMatrixAt(i - 1, part.matrix)
  }
  mesh.rotation.set(...doc.nodes[0].r.map(T.MathUtils.degToRad))
  scene.add(mesh)
  function size(x, y) {
    r.setSize(x, y, false)
    camera.aspect = x / y
    camera.updateProjectionMatrix()
  }
  const clip = doc.clips[0]
  const draw = (t = 0, yaw = 0, pitch = 0, energy = 0) => {
    const { r: angle } = sample(doc.nodes[0], clip, t * clip.end)
    mesh.rotation.set(...angle.map(T.MathUtils.degToRad))
    scene.rotation.set(pitch, yaw, 0, 'YXZ')
    mat.uniforms.energy.value = energy
    r.render(scene, camera)
  }
  return { r, scene, mesh, camera, size, draw }
}
