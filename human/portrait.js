import { complexion, skinUniforms, poreNormals, opticalSkin } from '../src/liveSkin.js'
import { fibreDensity } from '../src/occlusion.js'
import { lidShader } from './lid.js'
import * as T from 'three'
// Shading uses camera-space positions reconstructed in the joint's local frame.
// Keep the outer eye's tear line in the head frame as the iris rotates behind it.
export function portrait(model, camera, film = false) {
  const m = model.mats,
    O = model.objects
  const lip = new T.Vector3()
  const uniforms = {
    fittedLids: { value: 0 },
    lidSamples: { value: new Float32Array(102) },
    lipProfile: { value: new Float32Array(34) },
    orbital: { value: new T.Vector2() },
    opening: { value: 0.5 },
    eyeL: { value: new T.Matrix4() },
    eyeR: { value: new T.Matrix4() },
    toHead: { value: new T.Matrix4() },
    blink: { value: new T.Vector2() },
    brows: { value: new T.Vector3() },
    smile: { value: new T.Vector2() },
    tight: { value: 0 },
    down: { value: 0 },
    aperture: { value: 0.4 },
    lightTravel: { value: 0 },
  }
  const updateSkin = complexion(model, uniforms)
  const locks = model.doc.nodes
    .filter((n) => n.parent === 'Gather' && n.geo?.type === 'groom')
    .map((n) => n.geo)
  if (locks.length && m.Umber) {
    const grid = new T.Data3DTexture(fibreDensity(locks), 64, 64, 64)
    grid.format = T.RedFormat
    grid.minFilter = grid.magFilter = T.LinearFilter
    grid.needsUpdate = true
    uniforms.densityGrid = { value: grid }
    m.Umber.addEventListener('dispose', () => grid.dispose())
  }
  const common = `
 uniform float lipProfile[34];
 uniform mat4 toHead,eyeL,eyeR;
 varying vec3 restP; varying float along; varying float pigment;
 float hash2(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float tissue(vec2 p){
  vec2 b=floor(p),w=fract(p);w=w*w*(3.-2.*w);
  return mix(mix(hash2(b),hash2(b+vec2(1.,0)),w.x),mix(hash2(b+vec2(0,1)),hash2(b+1.),w.x),w.y);
 }
 uniform vec2 blink,smile,orbital;
  uniform vec3 brows;
 uniform float opening,tight,down,aperture,lightTravel;
 ${lidShader}
 float sg(float x) {return exp(-x*x);}
 float band(float q,float w,float k){return 1.-smoothstep(w-k,w+k,abs(q));}
 vec3 headPosition(){return (toHead*vec4(-vViewPosition,1.)).xyz/.000209;}
 `
  function alter(material, tag, code) {
    if (!material) return
    material.customProgramCacheKey = () => tag + (film ? 'film' : 'native')
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      if (tag === 'lock' && uniforms.densityGrid)
        shader.fragmentShader =
          '#define GATHER_VOLUME\nuniform highp sampler3D densityGrid;\n' + shader.fragmentShader
      shader.vertexShader =
        'varying float along; varying float pigment; varying vec3 restP;\n' +
        shader.vertexShader.replace(
          'void main() {',
          'void main() {\n pigment=uv.y; along=uv.x; restP = position;',
        )
      if (updateSkin && tag === 'complexion') {
        shader.vertexShader =
          'attribute vec3 posedNormal;\n' +
          shader.vertexShader.replace('#include <morphnormal_vertex>', 'objectNormal = posedNormal;')
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\n' + poreNormals,
        )
      }
      if (film && tag === 'complexion')
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          '#include <opaque_fragment>\n gl_FragColor.a=0.;',
        )
      if (tag === 'complexion')
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
    #include <map_fragment>
    vec3 xyz=restP/.000209;
    float thetaX=abs(xyz.x),chartY=750.-xyz.y;
    float side=max(smoothstep(203.,288.,thetaX)*(1.-smoothstep(164.,295.,xyz.z)),(1.-smoothstep(165.,245.,xyz.z))*smoothstep(834.,974.,chartY));
    side*=smoothstep(491.,641.,chartY)*(1.-smoothstep(308.,332.,thetaX)*smoothstep(293.,366.,xyz.z));
    // Cross-fade to a second, sagittal texture projection at grazing angles.
    float hemi=sign(xyz.x);
    vec2 uv2=vec2(639.+hemi*(163.+.29*(xyz.z-130.)),754.+.73*(chartY-761.));
    vec3 cheekColor=texture2D(map,vec2(uv2.x/1254.,1.-uv2.y/1254.)).rgb;
    cheekColor=mix(cheekColor,vec3(.448,.193,.103),.34);
    diffuseColor.rgb=mix(diffuseColor.rgb,cheekColor,side);
    // A second chart across the jaw prevents the front atlas from
    // collapsing to a single line at the turn of the mandible.
    float jawUV=smoothstep(857.,996.,chartY)*smoothstep(86.,184.,thetaX);
    jawUV=max(jawUV,smoothstep(969.,1050.,chartY)*smoothstep(35.,119.,thetaX));
    vec2 coord=vec2(640.+hemi*(128.+.37*(xyz.z-219.)-.10*(thetaX-188.)),741.+.85*(chartY-862.));
    vec3 jawAlbedo=texture2D(map,vec2(coord.x/1254.,1.-coord.y/1254.)).rgb;
    diffuseColor.rgb=mix(diffuseColor.rgb,jawAlbedo*vec3(.927,.937,.94),jawUV*.95);
   `,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', common + '\nvoid main() {')
        .replace(
          '#include <opaque_fragment>',
          code +
            '\n' +
            (updateSkin && tag === 'complexion' ? opticalSkin : '') +
            '\n#include <opaque_fragment>',
        )
      if (updateSkin && tag === 'complexion')
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', skinUniforms + '\nvoid main() {')
    }
    material.needsUpdate = true
  }
  alter(
    m.Vermilion,
    'inner',
    `
   float depth=smoothstep(357.,430.,restP.z/.000209);
   outgoingLight=vec3(.095,.019,.018)*(.38+.59*depth)+min(outgoingLight,vec3(.1,.027,.02))*.171;
 `,
  )
  alter(
    m.Gingiva,
    'gum',
    `
   outgoingLight=.12*min(outgoingLight,vec3(.14,.035,.024))+vec3(.028,.009,.009);
 `,
  )
  alter(
    m.Lower_enamel,
    'lower',
    `
   vec3 p=restP/.000209;
   outgoingLight=vec3(.034,.018,.016)+vec3(.063,.044,.031)*sg(p.x/53.)*smoothstep(.3,.9,opening)*smoothstep(.44,1.,pigment);
 `,
  )
  alter(
    m.Enamel,
    'teeth',
    `
   vec3 p=restP/.000209;
   float h=750.-p.y,a=abs(p.x),q=(along-.5)*2.083;
   float lateral=smoothstep(37.,59.,a);
   float side=1.-.827*smoothstep(17.,96.,a);
   float slot=smoothstep(.038,.64,opening);
   // Project the sampled, articulated upper lip onto the incisal plane.
   float lipEdge=902.;
   for(int i=0;i<16;i++){
    float x0=lipProfile[2*i],x1=lipProfile[2*i+2];
    if(p.x>=x0&&p.x<=x1){
     float t=(p.x-x0)/max(.0001,x1-x0);
     lipEdge=mix(lipProfile[2*i+1],lipProfile[2*i+3],t);
    }
   }
   float spread=smoothstep(-5.,19.,h-lipEdge);
   float penumbra=.33+.69*smoothstep(-2.,12.,h-lipEdge+.046*p.x);
   
   float bevel=abs(dot(normal,normalize(vViewPosition)));
   float face=.47+.53*smoothstep(.07,.86,bevel);
   float shade=(.11+.89*slot)*(.59+.36*spread)*side*penumbra;
   float edge=smoothstep(.86+.02*sin(q*9.),1.,pigment);
   float mammelon=.48+.29*cos(q*8.+.4*sin(p.x*.17))+.22*cos(q*16.+.51);
   float grooves=tissue(vec2(p.x*.85,h*.047));
   vec3 dentin=mix(vec3(.316,.267,.21),vec3(.343,.294,.244),spread)*(.951-.049*lateral);
   vec3 enamel=mix(dentin,vec3(.264,.259,.237)*(.87+.21*mammelon),edge*.89);
   vec3 color=enamel*shade*face*(.93+.052*grooves+.041*mammelon);
   vec3 R=reflect(-normalize(vViewPosition),normal);
   float gleam=sg((R.y-.14)*4.)*(sg((R.x+.36)*6.)+.42*sg((R.x+.07)*14.));
   color+=vec3(.133,.114,.089)*gleam*shade;
   color*=1.-.16*smoothstep(.84,.99,abs(q));
   float bounce=.82+.12*sin(p.x*.057+.7)+.051*tissue(vec2(p.x*.33,h*.16));
   vec3 reflection=vec3(.09,.071,.052)*sg((R.y-.05)*7.)*sg((R.x+.14)*2.7)*shade;
   outgoingLight=vec3(.024,.012,.009)+color*bounce+reflection;
 `,
  )
  alter(
    m.LashRoot,
    'border',
    `
    float u=along;
    float blinkSide=restP.x>0.?blink.x:blink.y;
    outgoingLight=mix(vec3(.029,.010,.006),vec3(.088,.037,.023),(.25+.65*blinkSide)*(.63+.37*tissue(restP.xy*1890.)));
 `,
  )
  alter(
    m.Waterline,
    'tear',
    `
  vec3 spec=reflect(-normalize(vViewPosition),normal);
  vec3 hp=headPosition();
  float a=abs(hp.x),u=clamp((a-80.)/133.,0.,1.);
  float k=4.*u*(1.-u),low=750.-hp.y;
  float dist=margins(hp.x).y-low;
  float lake=1.-smoothstep(86.,95.,a);
  float sparkle=sg((spec.y-.24)*9.)*sg((spec.x+.26)*3.6)+.22*sg((spec.x-.52)*8.);
  float moisture=.32+.49*tissue(vec2(u*78.,low*.46))+.29*cos(u*22.);
  vec3 rim=vec3(.151,.066,.047)*(.83+.3*moisture);
  outgoingLight=mix(rim,vec3(.164,.053,.037),lake)*(.61+.3*k)+.24*min(outgoingLight,vec3(.23,.11,.082));
  outgoingLight+=vec3(.53,.46,.39)*(sparkle*.52+.1*sg((dist-1.5)*1.27))*moisture;
  outgoingLight+=vec3(.36,.28,.23)*sg((u-.079)*59.)*sg((dist-1.7)*.71);
 `,
  )
  if (m.Iris?.map)
    alter(
      m.Iris,
      'iris',
      `
   vec3 p=headPosition();
   vec4 lim=margins(p.x);
   float top=lim.x,bottom=lim.y,k=lim.z,u=lim.w;
   float b=p.x<0.?blink.y:blink.x;
   float y=750.-p.y;
   float shade=(.24+.76*smoothstep(0.,32.,y-top))*(.68+.32*smoothstep(-1.,6.,bottom-y))*(.46+.54*smoothstep(.04,.63,k));
   // Refract the incident ray toward the iris plane in the rotating globe frame.
   mat4 invEye=p.x>0.?eyeL:eyeR;
   vec3 P=(invEye*vec4(-vViewPosition,1.)).xyz/.000209;
   vec3 V=normalize(vViewPosition),N=normalize(normal);
   vec3 R=reflect(-V,N);
   vec3 direction=normalize(mat3(invEye)*refract(-V,N,1./1.376));
   float depthToDisc=max(0.,P.z-77.)/max(.16,-direction.z);
   vec2 disk=(P.xy+direction.xy*depthToDisc+vec2(0.,4.64))/29.55;
   float radius=length(disk)*.937,a=atan(disk.y,disk.x);
   float bnd=aperture+.051+.004*sin(19.*a);
   float ray=.84+.18*sin(59.*a+sin(18.*radius))+.145*cos(98.*a+sin(18.*radius+33.*a))+.145*cos(177.*a+42.*radius)+.08*sin(264.*a-12.*radius);
   float crypt=tissue(vec2(47.*a+3.*sin(radius*12.),radius*8.));\n   vec3 iris=mix(vec3(.123,.058,.021),vec3(.087,.057,.027),smoothstep(.43,.82,radius));
   iris*=(.59+.84*crypt)*mix(ray,1.,.21)*(.77+.24*sin(27.*radius+sin(a*19.)))*(1.-.9*smoothstep(.82,1.,radius))*(.88-disk.y*.51);
   iris=mix(vec3(.003,.0019,.0015),iris,smoothstep(bnd-.018,bnd+.018,radius));
   float red=(1.-smoothstep(.1,.6,k))+.59*sg((y-bottom)/4.2);
   vec3 sclera=mix(vec3(.244,.196,.174),vec3(.221,.096,.078),min(1.,red*.8));
   sclera*=.94+.056*cos(11.*disk.x+sin(disk.y*4.))+.03*sin(19.*disk.y+cos(9.*disk.x));
   float veins=sg((sin(disk.x*2.7+disk.y*26.+sin(disk.x*6.+disk.y*5.)))*14.)*smoothstep(1.07,1.84,radius);
   sclera.gb*=vec2(1.-.165*veins);
   vec3 albedo=mix(iris,sclera,smoothstep(.922,1.114,radius));
   outgoingLight=albedo*(.72+.28*smoothstep(0.,8.,bottom-y))*shade*(.69+.26*N.z)*vec3(1.,.985,1.02);
   float glint=sg((R.x+.236-.08*lightTravel)*6.)*sg((R.y-.242)*9.);
   glint*=1.-.8*band(R.x+.224-.066*lightTravel,.013,.006);
   glint+=.32*band(R.x-.44,.059,.02)*band(R.y-.096,.168,.028);
   glint+=2.1*sg((R.x+.35-.07*lightTravel)*57.)*sg((R.y-.205)*41.);
   glint+=.71*sg((R.x-.408)*72.)*sg((R.y-.149)*52.);
   vec2 reflected=R.xy*vec2(13.,18.);
   float drops=tissue(reflected*4.16);
   glint*=.62+.61*drops;
   glint+=.31*sg((R.x+.04)*22.)*sg((R.y-.31)*32.);
   glint*=.88+.12*tissue(R.xy*16.);
   float veil=.81+.19*tissue(vec2(R.x*8.,R.y*2.3));
   float sky=.069*smoothstep(-.05,.32,R.y)*band(R.x,.78,.28);
   float diskLight=sg((R.x+.47-.08*lightTravel)*13.)*sg((R.y-.18)*17.);
   float softbox=sg((R.x+.19)*4.7)*sg((R.y-.12)*10.);
   float limbal=1.-.26*sg((radius-.97)/.105);
   outgoingLight*=limbal*(.93+.07*tissue(vec2(a*8.,radius*13.)));
   vec3 reflection=vec3(.89,.94,1.04)*(sky*veil*.80+glint*.30+.035*softbox)+vec3(1.,.74,.51)*diskLight*.58;
   outgoingLight+=reflection*smoothstep(-2.,5.,y-top)*smoothstep(.01,.46,k);
   float pane=sg((R.x+.277)*15.)*sg((R.y-.095)*18.)+.56*sg((R.x+.136)*29.)*sg((R.y-.103)*20.);
   outgoingLight+=vec3(.321,.292,.24)*pane*smoothstep(-2.,4.,y-top);
   float coast=sg((R.y-.012+.063*down)*16.)*band(R.x+.077,.55,.19);
   float flash=sg((R.y-.012+down*.15)*42.)*sg((R.x+.246)*34.);
   float arc=.42+.45*tissue(vec2(R.x*38.,R.y*56.));
   outgoingLight+=(vec3(.115,.151,.172)*coast*arc+vec3(.55,.59,.56)*flash)*smoothstep(-1.,4.,y-top)*smoothstep(.08,.57,k);
   float wet=sg((R.x+.11)*25.)*sg((R.y+.087)*37.)*smoothstep(.23,.69,k);
   outgoingLight+=vec3(.22,.159,.088)*wet*smoothstep(0.,5.,bottom-y);
   outgoingLight+=vec3(.066,.052,.042)*sg((y-bottom+1.45)/1.25)*(.5+.43*sin(u*45.));
   outgoingLight*=1.-.24*sg((y-top-1.3)*.23);
   outgoingLight+=vec3(.089,.036,.021)*sg((u-.086)*16.)*sg((y-bottom+3.)/6.);
 `,
    )
  if (m.Complexion?.map)
    alter(
      m.Complexion,
      'complexion',
      `
   vec3 ph=headPosition();
   float x=abs(ph.x),y=750.-ph.y;
   vec3 viewDir=normalize(vViewPosition);
   vec3 sun=normalize(vec3(-.54+.15*lightTravel,.51,.59));
   float front=clamp(dot(normal,viewDir),0.,1.);
   float wrap=1.-smoothstep(-.45,.32,dot(normal,sun));
   float scatter=sg((dot(normal,sun)+.14)*2.5);
   vec3 lighting=max(outgoingLight,vec3(0.));
   vec3 warm=diffuseColor.rgb*(vec3(.96,.965,.97)+vec3(.06,.021,.01)*wrap);
   // A broad diffuse lobe and a restrained warm terminator compensate
   // for thin tissue and retain pores in the secondary specular lobe.
   outgoingLight=lighting*.65+warm*(.195+.048*wrap)+scatter*vec3(.047,.014,.006)*sqrt(max(warm,vec3(0.)));
   float rim=pow(1.-front,3.);
   vec2 mm=restP.xy*1000.;
   float pores=tissue(mm*5.3),micro=tissue(mm*8.7+.53*pores);
   float regional=.24+.69*sg((x-131.)/162.)*sg((y-685.)/116.)+.53*sg((y-349.)/112.);
   float microSurface=(pores-.5)*.103+(micro-.5)*.071;
   outgoingLight*=1.+regional*microSurface*(1.-smoothstep(.39,1.1,length(fwidth(mm))));
   float fuzz=pow(1.-front,4.)*smoothstep(125.,272.,x)*sg((y-822.)/178.);
   outgoingLight+=vec3(.061,.041,.025)*fuzz*(.52+.92*pores);
   float shadowJaw=1.-smoothstep(61.,327.,ph.z);
   outgoingLight*=1.-.47*shadowJaw*smoothstep(775.,1031.,y);
   outgoingLight*=1.-.26*smoothstep(888.,1064.,y)*(1.-smoothstep(0.,.63,normal.y+.65));
   float ear=smoothstep(304.,360.,x)*sg((y-675.)/97.);
   outgoingLight+=rim*vec3(.049,.023,.015)+ear*vec3(.108,.019,.006);
   vec3 R=reflect(-viewDir,normal);
   float Tzone=sg(x/65.)*sg((y-688.)/123.)+.32*sg((y-362.)/87.);
   float lips=sg(x/98.)*sg((y-920.)/25.);
   float cheek=sg((x-183.)/89.)*sg((y-693.)/90.);
   float factor=.18+.52*Tzone+.89*lips+.4*cheek;
   float hl=sg((R.x+.43)*2.6)*sg((R.y-.48)*3.);
   outgoingLight+=factor*hl*vec3(.049,.042,.035)*(.66+.68*micro);


   float mask=smoothstep(197.,267.,x)*(1.-smoothstep(.01,.047,diffuseColor.r-diffuseColor.b))*(1.-smoothstep(210.,277.,ph.y));
   outgoingLight=mix(outgoingLight,vec3(.205,.09,.063),mask*.83);
   float temple=smoothstep(295.,312.,x)*smoothstep(203.,279.,ph.y)*(1.-smoothstep(100.,196.,ph.z));
   outgoingLight=mix(outgoingLight,vec3(.012,.007,.004),temple);
   float bridge=sg((y-772.+.22*(x-44.))/6.2)*sg((x-42.)/14.);
   outgoingLight*=1.-.43*bridge;
   float closed=(ph.x<0.?blink.y:blink.x);
   vec4 edge=margins(ph.x);
   float lidU=edge.w,arch=edge.z,strip=edge.x-y;
   float orbitalSkin=ph.x>0.?orbital.x:orbital.y;
   float creaseY=14.4+10.2*arch+7.5*(lidU-.5)+sign(ph.x)+closed*(26.+6.*arch)-orbitalSkin*2.;
   float gate=smoothstep(.006,.42,arch)*smoothstep(223.,280.,ph.z);
   float topSkin=gate*smoothstep(-.5,1.8,strip)*(1.-smoothstep(creaseY+6.,creaseY+21.,strip));
   vec2 lidUV=vec2((638.+ph.x-.6*sin(y*.31))/1254.,1.-(630.+.54*(strip-14.)/(1.+closed*.74)+6.*sin(lidU*3.))/1254.);
   vec3 basal=texture2D(map,lidUV).rgb;
   vec3 fresh=mix(basal,texture2D(map,lidUV+vec2(.0037,.0032)).rgb,.39)*vec3(.895,.748,.74);
   float uneven=tissue(vec2(ph.x*.074,y*.16));
   float fold=strip-creaseY-.93*uneven-.38*sin(ph.x*.21);
   float diffuse=.765-.21*(1.-arch)+.11*sg((strip-12.)/9.);
   float warmth=sg((strip-4.)/11.);
   float lidCrease=sg(fold/2.45)+.41*sg((fold-5.1)/2.);
   vec3 tarsal=fresh*diffuse*vec3(1.,1.-.17*warmth,1.-.087*warmth);
   tarsal*=.88+.22*uneven+.84*microSurface;
   tarsal+=vec3(.018,.014,.012)*sg((strip-11.)/4.)*(.64+.63*pores);
   outgoingLight=mix(outgoingLight,tarsal,topSkin*(.325+.628*closed*(1.4-.4*closed)));
   outgoingLight*=1.-topSkin*(.285*lidCrease*(1.-.85*closed)+.336*sg((strip-.9)/3.3)+.055*sg((strip-4.)/6.));
   float extraFold=sg((strip-creaseY-6.-2.*sin(lidU*8.))/1.4)*sg((lidU-.76)/.22);
   outgoingLight*=1.-.114*extraFold*gate*(1.-closed);
   float outer=sg((x-207.)/20.)*sg((y-561.)/20.)*closed*(1.36-.36*closed);
   float inner=sg((x-89.)/10.)*sg((y-573.)/12.)*closed;
   outgoingLight=mix(outgoingLight,fresh*(.59+.1*uneven),.91*outer+.57*inner);
   float shelf=y-edge.y;
   float marginLight=sg((shelf-3.)/1.5)*gate;
   outgoingLight+=vec3(.055,.037,.026)*marginLight*(.44+.71*uneven);
   float lowerLine=shelf-15.4-6.*arch+3.*orbitalSkin+1.24*sin(lidU*9.);
   outgoingLight*=1.-.121*sg(lowerLine/2.4)*gate*(.45+.79*orbitalSkin);
   // Pucker lines follow the material even while the lips slide.
   vec2 rp=restP.xy/.000209;
   float ay=750.-rp.y;
   float vermilion=sg(rp.x/89.)*sg((ay-912.)/28.);
   float ridges=tissue(vec2(rp.x*.51+.03*rp.y+.48*sin(rp.x*.2+rp.y*.034),rp.y*.071));
   outgoingLight*=1.+.28*(ridges-.5)*vermilion;
   outgoingLight+=vec3(.103,.066,.055)*vermilion*sg((ay-925.)/10.)*smoothstep(.19,.9,ridges)*sg((R.y-.48)*1.67);
   float effort=rp.x>0.?brows.x:brows.y;
   float strainY=ay-393.-.0009*rp.x*rp.x-1.9*sin(rp.x*.041);
   float lines=sg(strainY/2.6)+.42*sg((strainY-14.)/2.1);
   float frown=sg((abs(rp.x)-16.+.18*(ay-483.))/4.)*sg((ay-483.)/32.);
   outgoingLight*=1.-.23*effort*lines*sg((abs(rp.x)-78.)/105.)-.23*brows.z*frown;
   // Compare the two material area elements in head space. Use the
   // compression to warm compressed tissue and break up the shiny fold.
   vec3 rest=restP/.000209;
   float a0=length(cross(dFdx(rest),dFdy(rest)));
   float a1=length(cross(dFdx(ph),dFdy(ph)));
   float comp=clamp((a0-a1)/max(a0,.0001),-.3,.43);
   float pad=sg((abs(rp.x)-155.)/102.)*sg((ay-729.)/111.);
   float spill=sg((abs(rp.x)-171.)/91.)*sg((ay-662.)/51.);
   float flush=max(comp,0.)*pad;
   outgoingLight*=vec3(1.+.067*flush,1.-.041*flush,1.-.048*flush);
   float sideSmile=rp.x>0.?smile.x:smile.y;
   outgoingLight*=1.-spill*(.16*sideSmile+.19*max(comp,0.));
   outgoingLight=mix(outgoingLight,warm*(.583+.19*microSurface),.59*spill*sideSmile);
   float sub=ay-633.-.07*(148.-abs(rp.x))+.0018*pow(abs(abs(rp.x)-141.),2.);
   float cres=sg((abs(rp.x)-169.)/58.)*sg(sub/2.6);
   outgoingLight*=1.-.125*cres*sideSmile;
   float smileFold=sg((abs(rp.x)-132.-.29*(ay-901.))/9.)*sg((ay-905.)/26.);
   outgoingLight*=1.-sideSmile*.155*smileFold;
   float crease=abs(rp.x)-66.-(ay-772.)*.427;
   outgoingLight*=1.-sideSmile*(.21*sg(crease/8.4)*sg((ay-853.)/69.)+.14*sg((abs(rp.x)-119.)/17.)*sg((ay-904.)/17.));
   float foot=abs(rp.x)-209.;
   float fan=sg((ay-581.-foot*.25)/2.3)+.71*sg((ay-584.-foot*.48)/2.);
   outgoingLight*=1.-.17*sideSmile*fan*sg((foot-23.)/22.);
   outgoingLight=mix(outgoingLight,vec3(.013,.008,.006),smoothstep(500.,607.,ph.y)*(1.-smoothstep(151.,290.,ph.z)));
   outgoingLight*=1.-.28*sg((ay-904.)/4.6)*sg(x/119.);
 `,
    )
  for (const name of ['Baby_hair', 'Hair', 'Hair_Low', 'Hair_High', 'Chestnut', 'Roots']) {
    let mat = m[name]
    if (!mat) continue
    mat.roughness = 0.79
    mat.sheen = 0
    alter(
      mat,
      'fiber',
      `
   vec3 a=headPosition();
   float w=atan(a.x,-a.z);
   float hl=.6+.4*sin(19.*w+sin(.017*a.y));
   float fiber=sg((a.y-.17*a.z-555.+33.*sin(4.*w+lightTravel))/117.);
   vec3 v=normalize(vViewPosition);
   vec3 T=dFdx(vViewPosition)*dFdx(along)+dFdy(vViewPosition)*dFdy(along);
   T/=max(1e-14,length(T));
   vec3 H=normalize(v+normalize(vec3(-.48,.63,.46)));
   float axial=dot(T,H);
   float sheen=.013*sg((axial+.06)*5.)+.006*sg((axial-.19)*10.);
   outgoingLight=outgoingLight*.69+vec3(1.,.75,.55)*sheen*(.36+.64*hl);
   outgoingLight+=vec3(.018,.012,.009)*hl*fiber*abs(dot(normal,v));
  `,
    )
  }
  // Filament response along the direction of growth. A secondary,
  // warm, offset lobe picks up the softbox on the other side of a lock.
  for (const name of ['Sable', 'Umber', 'Auburn']) {
    alter(
      m[name],
      'lock',
      `
   vec3 v=normalize(vViewPosition);
   vec3 T=dFdx(vViewPosition)*dFdx(along)+dFdy(vViewPosition)*dFdy(along);
   T/=max(1e-13,length(T));
   float root=mix(.19,1.,smoothstep(.02,.225,along));
   vec3 hair=headPosition()*.209;
   float bundle=.52+.41*sin(hair.x*.483-hair.z*.34+1.7*sin(hair.y*.23+hair.x*.28)+2.4*tissue(hair.xy*.32));
   float phi=(pigment-.5)*.28+.11*bundle;
   float a=dot(T,normalize(v+vec3(-.72,.57,.41)));
   float b=dot(T,normalize(v+vec3(.72,.52,-.45)));
   float glint=sg((a+.13+phi)*7.4)+.61*sg((b-.08+phi)*8.7);
   float second=sg((a-.28+phi)*4.3);
   float rim=pow(1.-max(0.,dot(v,normal)),3.);
   float grazing=smoothstep(46.,72.,abs(hair.x))+.75*smoothstep(139.,170.,hair.y);
   float side=smoothstep(19.,70.,-hair.x);
   vec3 outline=vec3(.047,.023,.012)*grazing*side*root*(.31+.69*bundle)*(.56+.59*pigment);
   float silk=sg((hair.y-126.+hair.x*.21+sin(hair.x*.29)*1.2)/16.);
   vec3 bandLight=vec3(.012,.009,.007)*silk*(.25+.71*pigment)*bundle;
   
   vec3 hue=mix(vec3(1.,.78,.62),vec3(.83,.91,1.),.27+pigment*.3);
   outgoingLight=min(vec3(.094,.06,.044),outgoingLight)*(.37+.59*pigment)*root;
   float knot=smoothstep(85.,124.,-hair.z);
   float mist=sg((hair.x+33.)/45.)*smoothstep(41.,110.,hair.y);
   float comb=.5+.5*cos(pigment*36.+hair.y*.033);
   float streaks=pow(comb,4.)*(.12+.88*pigment);
   float escapeLight=sg((hair.x-27.)/33.)*sg((hair.y-109.)/45.)*smoothstep(89.,126.,-hair.z);
   outgoingLight+=vec3(.094,.047,.026)*escapeLight*streaks;
   vec3 streak=vec3(.063,.041,.029)*(.26+.86*comb)*(.48+.65*pigment)*(.56*glint+.47*second+.18*rim);
   float sideRim=sg((hair.y-140.+hair.x*.41+.23*hair.z)/11.);
   float sparkle=(.069+.94*pow(comb,5.))*(.45+.47*pigment)*(.23+.61*rim+glint);
   outgoingLight+=vec3(.157,.104,.073)*sparkle*(.79*sideRim+.353*mist+.28*knot);
   float shadow=sg((hair.y-103.)/24.)*sg(hair.x/29.)*sg((hair.z+106.)/19.);
   float lipLight=smoothstep(112.,146.,hair.y+hair.x*.46)*smoothstep(83.,129.,-hair.z);
   outgoingLight*=1.-shadow*.67;
   outgoingLight+=vec3(.131,.076,.039)*lipLight*pow(comb,3.)*(.43+glint);
   outgoingLight+=streak*(knot+.16*mist)+vec3(.072,.048,.029)*grazing*mist*comb*(.37+.45*rim);
   outgoingLight+=outline+bandLight+hue*root*(.018*glint+.009*second+.004*rim)*(.34+.94*pigment)*(.67+.44*bundle);
   #ifdef GATHER_VOLUME
    if(hair.z< -92. && restP.z>-.068){
     vec3 coord=restP/.128+.5;
     float thickness=texture(densityGrid,coord).r;
     float cover=texture(densityGrid,coord+vec3(-.023,.053,-.025)).r;
     float shade=texture(densityGrid,coord+vec3(-.043,.105,-.041)).r;
     float lightPath=exp(-.82*thickness-1.89*cover-1.27*shade);
     outgoingLight*=vec3(.155,.133,.129)+lightPath*1.13;
     outgoingLight+=vec3(.076,.038,.016)*lightPath*(.37+glint)*(.27+.68*comb)*smoothstep(-23.,34.,hair.y-106.);
    }
   #endif
  `,
    )
  }
  // The dense undercoat has its own swept flow in scalp coordinates.
  alter(
    m.Roots,
    'undercoat',
    `
   vec3 p=restP/.000209;
   float co=atan(p.x,p.z);
   float lane=co*207.+.134*p.y+1.64*sin(co*11.+p.y*.016);
   float a=tissue(vec2(lane,p.y*.014));
   float b=tissue(vec2(lane*3.2,p.y*.037));
   float grain=.31+.52*a+.38*b+.11*cos(lane*5.);
   outgoingLight=min(vec3(.044,.024,.018),outgoingLight*.51)*grain;
   outgoingLight+=vec3(.006,.003,.002)*a*a;
 `,
  )
  alter(
    m.Silk,
    'silk',
    `
   float coat=1.-abs(dot(normal,normalize(vViewPosition)));
   outgoingLight=outgoingLight*.85+diffuseColor.rgb*(.10+.47*pow(coat,2.1));
   outgoingLight+=vec3(.063,.10,.122)*pow(coat,4.);
 `,
  )
  alter(
    m.Epidermis,
    'throat',
    `
  vec3 ph=headPosition();
  float jaw=1.-smoothstep(-523.,-180.,ph.y);
  outgoingLight*=vec3(.75,.68,.60)+vec3(.13,.11,.10)*jaw;
 `,
  )
  alter(
    m.Pinna,
    'ear',
    `
  outgoingLight=outgoingLight*.71+diffuseColor.rgb*.14+vec3(.16,.033,.016)*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
 `,
  )
  for (const name of ['Shell', 'Rust', 'Ripstop', 'Strap', 'Collar', 'Graphite']) {
    alter(
      m[name],
      'cloth',
      `
   float edge=1.-max(0.,dot(normal,normalize(vViewPosition)));
   float fray=pow(edge,3.);
   outgoingLight+=fray*vec3(.033,.035,.038);
   outgoingLight=mix(outgoingLight,diffuseColor.rgb,.071);
  `,
    )
  }
  return (f, view = camera) => {
    updateSkin?.(f)
    if (O.Eye_L && O.Eye_R) {
      uniforms.eyeL.value.copy(O.Eye_L.matrixWorld).invert().multiply(view.matrixWorld)
      uniforms.eyeR.value.copy(O.Eye_R.matrixWorld).invert().multiply(view.matrixWorld)
    }
    uniforms.toHead.value.copy(O.Head.matrixWorld).invert().multiply(view.matrixWorld)
    if (O.Inner_upper?.isMesh && O.Inner_upper.geometry.attributes.position.count >= 101) {
      for (let i = 0; i < 17; i++) {
        O.Inner_upper.getVertexPosition(10 + i * 5, lip)
        uniforms.lipProfile.value[2 * i] = lip.x / 0.000209
        uniforms.lipProfile.value[2 * i + 1] = 750 - lip.y / 0.000209
      }
    }
    const lids = ['Lid_rim_L', 'Waterline_L', 'Lid_rim_R', 'Waterline_R'].map((id) => O[id])
    uniforms.fittedLids.value = lids.every(
      (o) => o?.geometry?.attributes?.position?.count >= 135 && o.getVertexPosition,
    )
      ? 1
      : 0
    if (uniforms.fittedLids.value)
      for (let s = 0; s < 2; s++)
        for (let i = 0; i < 17; i++) {
          const j = Math.round((i * 134) / 16),
            k = 3 * (s * 17 + i),
            data = uniforms.lidSamples.value
          lids[2 * s].getVertexPosition(j, lip)
          data[k] = Math.abs(lip.x) / 0.000209
          data[k + 1] = 750 - lip.y / 0.000209
          lids[2 * s + 1].getVertexPosition(j, lip)
          data[k + 2] = 750 - lip.y / 0.000209
        }
    const eye = O.Brow_and_lids.morphTargetInfluences
    let face = O.Midface?.morphTargetInfluences
    if (face) {
      uniforms.smile.value.set(face[4], face[5])
      uniforms.orbital.value.set(
        face[O.Midface.morphTargetDictionary.Orbital_L] || 0,
        face[O.Midface.morphTargetDictionary.Orbital_R] || 0,
      )
      const w = (key) => face[O.Midface.morphTargetDictionary[key]] || 0
      uniforms.opening.value = (w('Jaw') + 0.42 * w('Lip_lift') + 0.45 * w('Lower_drop')) * (1 - w('Seal'))
    }
    uniforms.blink.value.set(eye[0], eye[1])
    uniforms.brows.value.set(eye[4] || 0, eye[5] || 0, eye[6] || 0)
    uniforms.tight.value = eye[2]
    uniforms.down.value = eye[3]
    uniforms.lightTravel.value = Math.sin(f * 0.021 - 1.2)
    uniforms.aperture.value = 0.302 + 0.038 * Math.sin(0.021 * f + 1.14) + 0.014 * Math.sin(0.069 * f)
  }
}

export function prepareProfile(model, camera) {
  if (
    model.doc.performance?.shader === 'nova-daybreak' &&
    model.objects.Head &&
    model.objects.Brow_and_lids?.morphTargetInfluences?.length >= 4
  )
    return portrait(model, camera)
}
