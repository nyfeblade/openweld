import {stage} from '../../src/realism/stage.js'
import {runQuality} from '../../src/realism/quality.js'
import {blank} from '../../src/engine.js'
const $=id=>document.getElementById(id)
async function start(){
 const {doc}=runQuality(blank(),{action:'build',subject:'Make an anglerfish'})
 const film=await stage(doc,{width:1600,height:1000})
 const main=document.querySelector('main'),canvas=film.draw(0)
 main.append(canvas);$('msg').remove()
 new ResizeObserver(()=>{
  canvas.style.width=Math.min(main.clientWidth,main.clientHeight*1.6)+'px'
  canvas.style.height='auto'
 }).observe(main)
 let t=0,last=performance.now(),dirty=true,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
 let orbit={},drag
 const refresh=()=>{dirty=true;$('play').textContent=playing?'Pause':'Play'}
 refresh()
 $('play').onclick=()=>{playing=!playing;refresh()}
 $('reset').onclick=()=>{orbit={};refresh()}
 $('seek').oninput=e=>{playing=false;t=Number(e.target.value)/240;refresh()}
 $('save').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:'application/json'}))
  a.download='Midnight.openweld.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),8000)
 }
 canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  drag=[e.clientX,e.clientY,orbit.yaw??(-.69-.405*Math.sin(t*Math.PI*2)),orbit.pitch??(.048+.092*Math.sin(t*Math.PI*2-.34))]
 }
 canvas.onlostpointercapture=()=>drag=null
 canvas.onpointermove=e=>{
  if(!drag)return
  orbit.yaw=drag[2]-(e.clientX-drag[0])*.007
  orbit.pitch=Math.min(1.5,Math.max(-1.5,drag[3]+(e.clientY-drag[1])*.007))
  refresh()
 }
 canvas.onwheel=e=>{e.preventDefault();orbit.radius=Math.min(2.8,Math.max(.43,(orbit.radius||1)*Math.exp(e.deltaY*.001)));refresh()}
 function draw(now){
   if(now-last>=1000/30-1&&(dirty||playing)){
     if(playing)t=(t+Math.min(.12,(now-last)/1000)/8)%1
     film.draw(t,orbit);dirty=false;last=now
     $('seek').value=Math.round(t*240);$('time').textContent=(8*t).toFixed(2)+' / 8 s'
   }
   requestAnimationFrame(draw)
 }
 requestAnimationFrame(draw)
}
start().catch(error=>{document.querySelector('main').textContent=error.message})
