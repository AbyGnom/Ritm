/*
 * One continuous Blender mesh from left to right. Geometry is the exact
 * original mesh exported by model/build_blender.py (not a picture or video).
 */
import * as T from 'three';
import {animate} from 'motion/mini';
import data from './blender-mesh.json';
import raw from './blender-mesh.bin';
import {createMascot} from './mascot.js';
import {createWorkspaceMascot} from './workspace-mascot.js';
import {createWardrobePreview} from './player-avatar.js';
import {setupHookNotices} from './hook-notice.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
const R=data.rings, CH=data.chapter;
const bytes=(d)=>new Float32Array(raw.buffer,raw.byteOffset+d.offset,d.count);
const centers=bytes(data.centers);
const camera=new T.PerspectiveCamera(42,1,.1,95);
const temp=new T.Vector3(), lightDirection=new T.Vector3();
const metalColor=new T.Color(0xe4e5e0),copperColor=new T.Color(0xc15b27);
const studioColor=new T.Color(0xffd4a9);
function studio(renderer){
 // A procedural HDR photo-studio: narrow high-contrast strips / broad softboxes.
 const w=256,h=128,pixels=new Float32Array(w*h*4);
 function bump(x,y,cx,cy,wx,wy){let dx=Math.abs(x-cx);dx=Math.min(dx,1-dx);return Math.exp(-Math.pow(dx/wx,6)-Math.pow((y-cy)/wy,6))}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/w,v=y/h,i=(y*w+x)*4;
  const key=bump(u,v,.16,.51,.047,.39)*5.5;
  const strip=bump(u,v,.67,.48,.023,.40)*7;
  const fill=bump(u,v,.43,.27,.12,.17)*1.6;
  const warm=bump(u,v,.84,.68,.054,.21)*2.3;
  const bg=.065+.19*Math.pow(Math.sin(v*Math.PI),2);
  pixels[i]=bg+key+strip*.81+fill+warm;
  pixels[i+1]=bg+key*.94+strip*.91+fill*.96+warm*.74;
  pixels[i+2]=bg+key*.85+strip+fill*.87+warm*.54;
  pixels[i+3]=1;
 }
 const source=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.FloatType);
 source.mapping=T.EquirectangularReflectionMapping;source.needsUpdate=true;
 const pmrem=new T.PMREMGenerator(renderer),env=pmrem.fromEquirectangular(source);source.dispose();pmrem.dispose();return env;
}
function makeMesh(info,index,ringTexture){
 const rest=bytes(info.positions),norm=bytes(info.normals),sides=info.sides;
 const positions=new Float32Array(rest),normals=new Float32Array(norm),colors=new Float32Array(positions.length).fill(1);
 const tris=new Uint32Array((R-1)*sides*6);
 let k=0;
 for(let i=0;i<R-1;i++)for(let j=0;j<sides;j++){
  const a=i*sides+j,b=(i+1)*sides+j,c=(i+1)*sides+(j+1)%sides,d=i*sides+(j+1)%sides;
  tris[k++]=a;tris[k++]=b;tris[k++]=c;tris[k++]=a;tris[k++]=c;tris[k++]=d;
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
 g.setAttribute('normal',new T.BufferAttribute(normals,3));
 g.setAttribute('color',new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
 g.setIndex(new T.BufferAttribute(tris,1));
 // The mesh is an unchanged series of rings. Upload a single compact RGB
 // displacement/energy texel per ring instead of rewriting 108k vertices
 // and their colors every frame, especially when the hook also renders.
 const ringUV=new Float32Array(positions.length/3);
 for(let i=0;i<R;i++)ringUV.fill((i+.5)/R,i*sides,(i+1)*sides);
 g.setAttribute('aRing',new T.BufferAttribute(ringUV,1));
 const m=new T.MeshPhysicalMaterial({
  color:index?0xc98b5b:0xd6ddd9,metalness:index?.94:.98,roughness:index?.25:.205,
  envMapIntensity:1.05,clearcoat:.10,clearcoatRoughness:.21,vertexColors:true,
  side:T.FrontSide
 });
 m.onBeforeCompile=shader=>{
  shader.uniforms.uRingState={value:ringTexture};
  shader.vertexShader='uniform sampler2D uRingState; attribute float aRing; '+(index?'varying float vPulse;':'')+'\n'+shader.vertexShader
   .replace('#include <color_vertex>','#include <color_vertex>\nvec3 ringState = texture2D(uRingState, vec2(aRing, 0.5)).rgb;\nvColor.rgb *= vec3(1.0) + ringState.b * '+(index?'vec3(0.24, 0.06, -0.12)':'vec3(0.075, 0.025, -0.025)')+';')
   .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.yz += ringState.rg;'+(index?'\nvPulse = ringState.b;':''));
  if(index)shader.fragmentShader='varying float vPulse;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0,0.31,0.045)*pow(clamp(vPulse,0.0,1.3),2.0)*2.1;');
 };
 m.customProgramCacheKey=()=>index?'pulse-ring-copper-v3':'pulse-ring-silver-v3';
 const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;
 return {mesh,rest,normals,sides,positions,index};
}
function rendererGL(canvas,scene){
 let renderer=null,env=null;
 try{
  renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
  env=studio(renderer);scene.environment=env.texture;
  const key=new T.DirectionalLight(0xfff3dd,1.7);key.position.set(-5,5,8);scene.add(key);
  const fill=new T.DirectionalLight(0xd8efff,1.2);fill.position.set(6,-2,7);scene.add(fill);
  scene.add(new T.HemisphereLight(0xe9efe9,0x44443e,.65));
  scene.traverse(o=>{if(o.isLight)o.layers.enable(1)});
  return {kind:'webgl-blender-mesh',resize(w,h,dpr){renderer.setPixelRatio(Math.min(1.8,dpr));renderer.setSize(w,h,false)},render(parts,energy,dark,foreground){
   camera.layers.set(0);renderer.autoClear=true;renderer.render(scene,camera);
   if(foreground){
    // Separate foreground depth pass. Keep the hero's own depth buffer and
    // lighting; only the underlying ECG is excluded from occlusion.
    renderer.autoClear=false;renderer.clearDepth();camera.layers.set(1);
    renderer.render(scene,camera);camera.layers.set(0);renderer.autoClear=true
   }
  },dispose(){env.dispose();renderer.dispose()}};
 }catch(e){try{renderer?.dispose()}catch{}return null}
}
// CPU renderer uses the same Blender vertices, normals, and perspective camera.
// It paints only the visible subset of surface quads, with procedural studio reflections.
function rendererCPU(canvas){
 const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)throw Error('Canvas unavailable');
 const vp=new T.Matrix4(),v=new T.Vector3();
 let w,h,ratio;
 function resize(width,height,dpr){w=width;h=height;ratio=Math.min(1.45,dpr);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0)}
 function render(parts,impulses,dark){
  ctx.clearRect(0,0,w,h);camera.updateMatrixWorld(true);vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const plane=camera.position.x,extent=camera.position.z*.43*camera.aspect+2.3;
  const first=clamp(Math.floor((plane-extent-data.start)/(data.end-data.start)*(R-1)),0,R-2);
  const last=clamp(Math.ceil((plane+extent-data.start)/(data.end-data.start)*(R-1)),first+1,R-1);
  const quads=[];
  for(const part of parts){
   const {sides,positions,normals,index}=part,base=first*sides,count=(last-first+1)*sides,projected=new Float32Array(count*3);
   for(let i=0;i<count;i++){v.fromArray(positions,(base+i)*3).applyMatrix4(vp);projected[i*3]=(v.x*.5+.5)*w;projected[i*3+1]=(-v.y*.5+.5)*h;projected[i*3+2]=v.z}
   for(let i=first;i<last;){
    // Use full resolution on the curved peaks and skip a ring only on an
    // almost straight segment. Both renderers keep the approved silhouette.
    const n0=i*3,n1=(i+1)*3,n2=Math.min(i+2,last)*3;
    const straight=i+2<=last&&Math.abs(centers[n2+1]-2*centers[n1+1]+centers[n0+1])<.0015
       &&Math.abs(centers[n2+2]-2*centers[n1+2]+centers[n0+2])<.001;
    const next=Math.min(i+(straight?2:1),last),a0=(i-first)*sides,b0=(next-first)*sides,pulse=impulses[i],pulse2=impulses[next];
    let rowPulse=(pulse+pulse2)*.5;
    for(let j=0;j<sides;j++){
     const a=(a0+j)*3,b=(b0+j)*3,c=(b0+(j+1)%sides)*3,d=(a0+(j+1)%sides)*3;
     const ax=projected[a],ay=projected[a+1],bx=projected[b],by=projected[b+1],cx=projected[c],cy=projected[c+1],dx=projected[d],dy=projected[d+1];
     if(Math.max(ax,bx,cx,dx)<-4||Math.min(ax,bx,cx,dx)>w+4||Math.max(ay,by,cy,dy)<-4||Math.min(ay,by,cy,dy)>h+4)continue;
     if((bx-ax)*(cy-ay)-(by-ay)*(cx-ax)>=0)continue;
     const s=base*3;v.set((normals[a+s]+normals[b+s]+normals[c+s]+normals[d+s])*.25,(normals[a+s+1]+normals[b+s+1]+normals[c+s+1]+normals[d+s+1])*.25,(normals[a+s+2]+normals[b+s+2]+normals[c+s+2]+normals[d+s+2])*.25).normalize();
     // Approximate the reflected view vector, then sample a virtual silver studio.
     const rx=2*v.z*v.x,ry=2*v.z*v.y,rz=2*v.z*v.z-1;
     const light=Math.exp(-Math.pow((rx+.44)/.19,2))*Math.exp(-Math.pow((ry-.05)/.90,4));
     const strip=Math.exp(-Math.pow((rx-.58)/.13,2))*Math.exp(-Math.pow((ry+.08)/1.0,4));
     const broad=Math.exp(-Math.pow((rx+.02)/.48,2)-Math.pow((ry-.75)/.50,2));
     const sky=.46+.25*Math.max(0,rz)+.14*Math.max(0,ry);
     const reflect=clamp(sky*.82+light*.82+strip*.92+broad*.52-.23*Math.exp(-Math.pow((rx-.19)/.17,2)),.10,1.36);
     const warm=Math.min(1,rowPulse*.74), warmth=light*.07;
     const baseCol=index?[190,112,65]:[208,215,211];
     const rgb=baseCol.map((val,channel)=>clamp(Math.round(val*reflect*(dark?1.06:1)+(channel===0?37:channel===1?10:-12)*warm+Math.pow(Math.max(0,reflect-.55),2)*62+(channel===0?10:0)*warmth),0,255));
     if(index){const e=clamp(rowPulse,0,1)**1.55;rgb[0]=Math.round(lerp(rgb[0],255,e));rgb[1]=Math.round(lerp(rgb[1],198,e));rgb[2]=Math.round(lerp(rgb[2],88,e))}
     quads.push({z:(projected[a+2]+projected[b+2]+projected[c+2]+projected[d+2])*.25,ax,ay,bx,by,cx,cy,dx,dy,color:'rgb('+rgb.join(',')+')'});
    }
    i=next;
   }
  }
  quads.sort((a,b)=>b.z-a.z);
  ctx.lineWidth=.65;ctx.lineJoin='round';
  for(const q of quads){
   ctx.beginPath();ctx.moveTo(q.ax,q.ay);ctx.lineTo(q.bx,q.by);ctx.lineTo(q.cx,q.cy);ctx.lineTo(q.dx,q.dy);ctx.closePath();
   ctx.fillStyle=q.color;ctx.fill();ctx.strokeStyle=q.color;ctx.stroke()
  }
 }
 return {kind:'software-blender-mesh',resize,render,ctx,dispose(){}};
}
let active;
function setup(){
 if(active?.rebind?.())return;active?.destroy();active=null;
 const story=document.getElementById('pulse-story');if(!story){active=createWorkspaceMascot();return;}
 let canvas=story.querySelector('.pulse-canvas'),stage=story.querySelector('.pulse-stage');
 const chapters=[...story.querySelectorAll('.pulse-chapter')],contents=chapters.map(e=>e.querySelector('.chapter-content'));
 const index=story.querySelector('[data-pulse-number]');
 const railNav=document.querySelector('.pulse-rail'),rail=[...railNav.querySelectorAll('[data-pulse-go]')];
 const sends=[...story.querySelectorAll('[data-pulse-send]')], track=story.querySelector('.pulse-chapters');
 const scene=new T.Scene(),group=new T.Group();scene.add(group);
 const ringState=new Float32Array(R*4);
 const ringTexture=new T.DataTexture(ringState,R,1,T.RGBAFormat,T.FloatType);
 ringTexture.minFilter=ringTexture.magFilter=T.NearestFilter;ringTexture.generateMipmaps=false;ringTexture.needsUpdate=true;
 const meshes=data.meshes.map((m,i)=>makeMesh(m,i,ringTexture));for(const p of meshes)group.add(p.mesh);
 story.dataset.meshVertices=meshes.reduce((n,m)=>n+m.positions.length/3,0);
 let driver=null;
 const forceCPU=new URLSearchParams(location.search).get('render')==='cpu';
 if(!forceCPU)try{const probe=document.createElement('canvas'),gl=probe.getContext('webgl2');if(gl){gl.getExtension('WEBGL_lose_context')?.loseContext();driver=rendererGL(canvas,scene)}}catch{}
 if(!driver){const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;driver=rendererCPU(canvas)}
 story.dataset.renderer=driver.kind;
 const backup=document.createElement('canvas');backup.className='mascot-backup';backup.setAttribute('aria-hidden','true');canvas.after(backup);
 const backupCtx=backup.getContext('2d');let ratio=1;
 let w=1,h=1,target=0,current=0,lastStamp=0,lastDraw=0,clock=0,raf=0,dead=false,visible=true,frameCount=0,clickCount=0,lastTheme='',dirty=true;
 let mouseX=0,mouseY=0,goalX=0,goalY=0,hoverIndex=-1,hoverTarget=-1,hoverStrength=0;
 const pulses=[],energy=new Float32Array(R),projected=new Float32Array(R*2);
 const dxs=new Float32Array(R),dzs=new Float32Array(R);
 const mascot=createMascot(scene,camera,story,driver.kind,lookupAt,centers,dxs,dzs);
 let scrollEnergy=0,previousProgress=0,canvasTop=0,contactHold=0,hookDriving=false;
 function isMotion(){return window.RitmMotion?.enabled()!==false}
 function fit(){
  measure();w=stage.clientWidth;const sh=stage.clientHeight;if(!w||!sh)return;
  // Make the scene its own measured area below the tallest chapter text.
  // Never hide the waveform behind the navigation or a mobile mask.
  const base=stage.getBoundingClientRect().top;
  const maxBottom=Math.max(...contents.map(el=>el.getBoundingClientRect().bottom-base));
  const minScene=w<650?Math.min(245,sh*.51):Math.min(300,sh*.52);
  canvasTop=Math.round(clamp(maxBottom-(w>=650?46:10),sh*.25,Math.max(0,sh-minScene)));
  canvas.style.top=canvasTop+'px';canvas.style.bottom='auto';canvas.style.height=(sh-canvasTop)+'px';
  h=sh-canvasTop;ratio=Math.min(1.7,devicePixelRatio||1);backup.style.top=canvasTop+'px';backup.style.height=h+'px';backup.width=Math.round(w*ratio);backup.height=Math.round(h*ratio);backupCtx?.setTransform(ratio,0,0,ratio,0,0);story.dataset.canvasTop=String(canvasTop);story.dataset.canvasHeight=String(h);
  camera.aspect=w/h;camera.updateProjectionMatrix();driver.resize(w,h,Math.min(2,devicePixelRatio||1));dirty=true;request();
 }
 function request(){if(!raf&&!dead&&!document.hidden&&!hookDriving)raf=requestAnimationFrame(frame)}
 function railClearance(){
  const bottom=window.innerWidth<=650?(document.querySelector('.mobile-nav')?.offsetHeight||60):0;
  const vv=window.visualViewport,layoutH=document.documentElement.clientHeight||window.innerHeight;
  const actualH=Math.min(window.innerHeight,layoutH,vv?.height||layoutH),gap=Math.max(0,layoutH-actualH-(vv?.offsetTop||0));
  const footer=document.querySelector('body[data-view=home] .footer')?.getBoundingClientRect();
  const overlap=footer?Math.max(0,actualH-bottom-footer.top):0;
  railNav.style.bottom=(bottom+gap+12+overlap)+'px';
 }
 function measure(){
  const header=document.querySelector('.topbar')?.offsetHeight||80;
  const bottom=window.innerWidth<=650?(document.querySelector('.mobile-nav')?.offsetHeight||60):0;
  const vv=window.visualViewport;
  const layoutH=document.documentElement.clientHeight||window.innerHeight;
  const actualH=Math.min(window.innerHeight,layoutH,vv?.height||layoutH);
  const gap=Math.max(0,layoutH-actualH-(vv?.offsetTop||0));
  railClearance();
  const height=Math.max(1,Math.floor(actualH-header-bottom));
  const size=height+'px';
  if(story.style.getPropertyValue('--scene-height')!==size)story.style.setProperty('--scene-height',size);
  stage.style.top=header+'px';
  story.dataset.viewportHeight=String(Math.round(actualH));
  return header;
 }
 function compute(){
  const header=parseFloat(stage.style.top)||measure();
  const travel=story.offsetHeight-stage.offsetHeight;
  const n=header-story.getBoundingClientRect().top;
  target=clamp(n/Math.max(1,travel)*3,0,3);
 }
 function lookupAt(d){return clamp(Math.round((d-data.start)/(data.end-data.start)*(R-1)),0,R-1)}
 function view(){
  const aspect=w/h,mobile=w<650,dist=current*CH;
  // The actual full-length Blender sculpture travels under the horizontal text.
  // Camera direction and chapter position are driven by the same progress value.
  const z=mobile?9.35:Math.max(7.55,Math.min(9.62,15.65/(Math.tan(21*Math.PI/180)*aspect)));
  const vertical=mobile?-1.12:-1.22;
  // Mobile camera gives the actor room instead of cropping the first pose.
  const offsets=[-1.6,.65,1.8,.75],j=Math.floor(current),k=Math.min(3,j+1);
  const a=current-j;const shift=mobile?lerp(offsets[j],offsets[k],a*a*(3-2*a)):0;
  camera.position.set(dist+shift+mouseX*.22,vertical+.72+mouseY*.14,z);
  camera.lookAt(dist+shift,vertical,0);
  camera.rotation.z=mouseX*.006;
  camera.updateMatrixWorld(true)
 }
 function updateTrack(){
  track.style.transform='translate3d('+(-current*w)+'px,0,0)';
  const step=Math.round(current);
  for(let i=0;i<chapters.length;i++){
   rail[i]?.setAttribute('aria-current',String(i===step));
   // Never allow an invisible chapter to receive a pointer event.
   chapters[i].style.visibility=Math.abs(i-current)<1.02?'visible':'hidden';
  }
 }
 function jump(step,smooth=true){
  measure();const travel=story.offsetHeight-stage.offsetHeight;
  const y=window.scrollY+story.getBoundingClientRect().top-(parseFloat(stage.style.top)||80)+travel*step/3;
  window.scrollTo({top:y,behavior:smooth&&isMotion()?'smooth':'instant'});
  if(!smooth){target=current=step;updateTrack();invalidate()}
 }
 function jumpClick(e){jump(Number(e.currentTarget.dataset.pulseGo))}
 // Native scroll and keyboard navigation remain available alongside the four buttons.
 function keyNavigate(e){
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.target?.closest?.('input,textarea,select,button,a,[contenteditable=true]'))return;
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  const r=story.getBoundingClientRect();if(r.bottom<stage.clientHeight||r.top>innerHeight)return;
  e.preventDefault();compute();const step=e.key==='ArrowRight'?Math.floor(target+.002)+1:Math.ceil(target-.002)-1;
  jump(clamp(step,0,3));
 }
 function focusChapter(e){
  const c=e.target.closest('.pulse-chapter');if(!c)return;
  const step=Number(c.dataset.chapter);
  if(Math.abs(step-current)>.1)jump(step,false)
 }
 function horizontalWheel(e){
  if(e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return;
  const atStart=target<=.002&&e.deltaX<0,atEnd=target>=2.998&&e.deltaX>0;
  if(atStart||atEnd)return;
  e.preventDefault();window.scrollBy({top:e.deltaX*(e.deltaMode===1?16:e.deltaMode===2?h:1),behavior:'instant'})
 }
 function update3D(){
  const on=isMotion(),t=clock;
  const wantContact=Math.abs(current-1)<.065&&Math.abs(target-current)<.04;contactHold=lerp(contactHold,wantContact?1:0,.14);
  for(let i=0;i<R;i++){
   const off=i*3,d=centers[off];
   // An impulse travels through the copper inlay: not an inflated rubber tube.
   // Preserve the straight isoelectric portions of the approved Blender geometry.
   const wavePos=t*7.5+current*CH*.28;
   const wave=on?Math.pow(.5+.5*Math.cos((d-wavePos)*Math.PI*2/8.1),8):0;
   const beat=on?Math.pow(.5+.5*Math.cos((t*1.32-d*.083)*Math.PI*2),3):0;
   let strike=0;
   if(on)for(const p of pulses){
    const age=t-p.time;if(age>4.1)continue;
    const ringDist=d-p.d,ripple=Math.exp(-Math.pow((ringDist-age*8.6)/.60,2))*Math.exp(-age*.64);
    strike=Math.max(strike,ripple*1.38);
   }
   const hover=on&&hoverIndex>=0?Math.exp(-Math.pow((i-hoverIndex)/26,2))*hoverStrength:0;
   const altitude=centers[off+1]+1.6,peak=clamp((Math.abs(altitude)-.20)/2,0,1);
   dxs[i]=on?altitude*(beat*.30+wave*.15+strike*.22+scrollEnergy*.14-.08):0;
   dzs[i]=on?peak*(wave*.17+strike*.17+hover*.035):0;
   const contact=1-contactHold*Math.exp(-Math.pow((d-13.78)/.52,4));dxs[i]*=contact;dzs[i]*=contact;
   energy[i]=Math.min(1.8,wave*1.30+strike+hover*.24+beat*.12);
  }
  if(driver.kind.startsWith('webgl')){
   for(let i=0;i<R;i++){const o=i*4;ringState[o]=dxs[i];ringState[o+1]=dzs[i];ringState[o+2]=energy[i];ringState[o+3]=1}
   ringTexture.needsUpdate=true;
  }else{
   // Canvas fallback still projects the very same displaced Blender vertices.
   for(const {positions,rest,sides} of meshes){
    for(let i=0;i<R;i++)for(let j=0;j<sides;j++){
     const v=(i*sides+j)*3;positions[v]=rest[v];positions[v+1]=rest[v+1]+dxs[i];positions[v+2]=rest[v+2]+dzs[i];
    }
   }
  }
  for(let i=pulses.length-1;i>=0;i--)if(t-pulses[i].time>4.1)pulses.splice(i,1)
 }
 function projectCenters(){
  for(let i=0;i<R;i++){
   const o=i*3;temp.set(centers[o],centers[o+1]+dxs[i],centers[o+2]+dzs[i]).project(camera);
   projected[i*2]=(temp.x*.5+.5)*w;projected[i*2+1]=(-temp.y*.5+.5)*h;
  }
 }
 function hit(event){
  const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top;
  if(x<0||x>w||y<0||y>h)return -1;
  let best=-1,min=(w<670?37:36)**2;
  for(let i=0;i<R;i++){
   const dx=projected[i*2]-x,dy=projected[i*2+1]-y,d=dx*dx+dy*dy;
   if(d<min){min=d;best=i}
  }return best
 }
 function move(e){
  const r=canvas.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom){goalX=goalY=0;hoverTarget=-1;story.dataset.hover='off';return}
  goalX=clamp((e.clientX-r.left)/w*2-1,-1,1);goalY=clamp((e.clientY-r.top)/h*2-1,-1,1);
  hoverTarget=hit(e);const controls=e.target.closest('a,button,input,textarea,select');story.dataset.hover=(hoverTarget>=0||mascot.hit(e.clientX-r.left,e.clientY-r.top))&&!controls?'on':'off';request()
 }
 function trigger(index){
  if(!isMotion())return;
  const i=index>=0?index:lookupAt(current*CH);
  pulses.push({d:centers[i*3],time:clock});
  if(pulses.length>5)pulses.shift();
  story.dataset.pulseClicks=String(++clickCount);dirty=true;request();
  for(const send of sends){send.dataset.sent='true';clearTimeout(send._timeout);send._timeout=setTimeout(()=>{if(send.isConnected)delete send.dataset.sent},650)}
 }
 function greetMascot(){if(mascot.click(isMotion()))trigger(lookupAt(mascot.position.x))}
 function click(e){if(e.button!==0||e.target.closest('a,button,input,textarea,select'))return;
  const r=canvas.getBoundingClientRect();if(mascot.hit(e.clientX-r.left,e.clientY-r.top)){greetMascot();return}
  const i=hit(e);if(i>=0)trigger(i)}
 function keyboardSend(){trigger(-1)}
 function frame(stamp){
  raf=0;if(dead||!visible||document.hidden||hookDriving)return;
  const delta=lastStamp?Math.min(80,stamp-lastStamp):16;lastStamp=stamp;
  compute();const on=isMotion();if(on)clock+=delta/1000;
  current=on?lerp(current,target,1-Math.exp(-delta/88)):target;
  if(Math.abs(current-target)<.0008)current=target;
  scrollEnergy=lerp(scrollEnergy,Math.min(1,Math.abs(current-previousProgress)*45),.15);previousProgress=current;updateTrack();
  mouseX=on?lerp(mouseX,goalX,1-Math.exp(-delta/180)):0;mouseY=on?lerp(mouseY,goalY,1-Math.exp(-delta/180)):0;
  if(hoverTarget>=0)hoverIndex=hoverTarget;
  hoverStrength=on?lerp(hoverStrength,hoverTarget>=0?1:0,1-Math.exp(-delta/150)):0;
  const theme=document.documentElement.dataset.theme;
  const interval=driver.kind.startsWith('software')?31:12;
  if(dirty||stamp-lastDraw>interval){
   view();update3D();mascot.update(current,target,Math.min(.10,(lastDraw?stamp-lastDraw:16)/1000),on,w<650);driver.render(meshes,energy,theme==='dark',mascot.isForeground());
   if(driver.ctx)mascot.renderCPU(driver.ctx,w,h);else{
    mascot.box(w,h);
    if(backupCtx){backupCtx.clearRect(0,0,w,h);if(story.dataset.mascotRenderer!=='webgl-rig')mascot.renderCPU(backupCtx,w,h)}
   }projectCenters();
   story.dataset.pulseAmplitude=Math.max(...dxs).toFixed(3);
   story.dataset.progress=current.toFixed(3);story.dataset.worldX=camera.position.x.toFixed(3);
   story.dataset.tick=String(++frameCount);story.dataset.elapsed=clock.toFixed(2);story.dataset.waveD=(clock*7.5+current*CH*.28).toFixed(2);
   const step=Math.round(current);index.textContent='0'+(step+1);story.dataset.chapter=step;
   lastDraw=stamp;lastTheme=theme;dirty=false
  }
  if(on||Math.abs(current-target)>.0008)request()
 }
 function invalidate(){dirty=true;request()}
 story.addEventListener('ritm:mascot-ready',invalidate);document.addEventListener('ritm:mascot-asset',invalidate);
 function scroll(){railClearance();invalidate()}
 function visibility(){lastStamp=0;invalidate()}
 function modeChange(){pulses.length=0;if(!isMotion()){compute();jump(Math.round(target),false)}for(const send of sends)send.disabled=!isMotion();invalidate()}
 const resize=new ResizeObserver(fit);resize.observe(stage);
 const inview=new IntersectionObserver(e=>{visible=e[0].isIntersecting;lastStamp=0;if(visible)invalidate()},{rootMargin:'100px'});inview.observe(story);
 window.addEventListener('scroll',scroll,{passive:true});window.addEventListener('pointermove',move,{passive:true});window.addEventListener('pointerdown',click,{passive:true});document.addEventListener('visibilitychange',visibility);document.addEventListener('ritm:motion',modeChange);
 for(const send of sends){send.disabled=!isMotion();send.addEventListener('click',keyboardSend)}
 for(const go of rail)go.addEventListener('click',jumpClick);window.addEventListener('keydown',keyNavigate);window.addEventListener('resize',fit,{passive:true});window.visualViewport?.addEventListener('resize',fit,{passive:true});track.addEventListener('focusin',focusChapter);story.addEventListener('wheel',horizontalWheel,{passive:false});
 function contextLost(e){e.preventDefault();if(dead||driver.kind.startsWith('software'))return;const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;driver.dispose();driver=rendererCPU(canvas);backupCtx?.clearRect(0,0,w,h);mascot.contextLost();story.dataset.renderer=driver.kind;fit()}
 canvas.addEventListener('webglcontextlost',contextLost);
 if(isMotion())try{animate(contents[0],{opacity:[.4,1],transform:['translateX(12px)','translateX(0px)']},{duration:.8,ease:'easeOut'})}catch{}
 // The hook controls the same scene during its performance. Draw the body
 // and project the actual palm in the same frame so the chain cannot lag.
 function beginHook(){
  if(dead||!visible||hookDriving)return null;const token=mascot.beginHook();if(!token)return null;
  const screen=p=>{camera.updateMatrixWorld(true);const q=p.clone().project(camera),r=canvas.getBoundingClientRect();return {x:r.left+(q.x+1)*r.width*.5,y:r.top+(1-q.y)*r.height*.5}};
  function metrics(){const a=token.anchorWorld(),p=screen(a),top=screen(a.clone().add(new T.Vector3(0,token.bodyScale(),0)));return {x:p.x,feet:p.y,bodySize:Math.abs(p.y-top.y)}}
  const initial=metrics();if(initial.x<15||initial.x>innerWidth-15||initial.feet<40||initial.feet>innerHeight+30){token.end();return null}
  hookDriving=true;cancelAnimationFrame(raf);raf=0;let previous=lastStamp||performance.now();const initialScroll=window.scrollY;
  return {prep:token.prep,recover:token.recover,kind:token.kind,metrics,
   sample(stageName,t,u){
    if(!token.valid()||dead||Math.abs(window.scrollY-initialScroll)>24)return null;
    const time=performance.now(),dt=clamp((time-previous)/1000,0,.08);previous=time;
    if(isMotion())clock+=dt;
    // One coherent clock and geometry update per displayed pose. Do not
    // step the wave at 12.5 Hz while the Boss renders at a higher rate.
    view();update3D();token.sample(stageName,t,u);
    driver.render(meshes,energy,document.documentElement.dataset.theme==='dark',mascot.isForeground());mascot.box(w,h);projectCenters();
    story.dataset.tick=String(++frameCount);story.dataset.elapsed=clock.toFixed(2);story.dataset.waveD=(clock*7.5+current*CH*.28).toFixed(2);
    story.dataset.pulseAmplitude=Math.max(...dxs).toFixed(3);
    return screen(token.palmWorld())
   },
   end(){token.end();hookDriving=false;lastStamp=previous;lastDraw=previous;invalidate()}
  }
 }
 active={theme:invalidate,beginHook,destroy(){
  dead=true;cancelAnimationFrame(raf);resize.disconnect();inview.disconnect();window.removeEventListener('scroll',scroll);window.removeEventListener('pointermove',move);window.removeEventListener('pointerdown',click);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('ritm:motion',modeChange);
  for(const send of sends){send.removeEventListener('click',keyboardSend);clearTimeout(send._timeout)}for(const go of rail)go.removeEventListener('click',jumpClick);window.removeEventListener('keydown',keyNavigate);window.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('resize',fit);track.removeEventListener('focusin',focusChapter);story.removeEventListener('wheel',horizontalWheel);canvas.removeEventListener('webglcontextlost',contextLost);
  story.removeEventListener('ritm:mascot-ready',invalidate);document.removeEventListener('ritm:mascot-asset',invalidate);backup.remove();mascot.destroy();ringTexture.dispose();for(const p of meshes){p.mesh.geometry.dispose();p.mesh.material.dispose()}driver.dispose();
 }};
 fit();document.fonts?.ready.then(()=>{if(!dead)fit()})
}
let wardrobe=null;function setupWardrobe(){wardrobe?.destroy();wardrobe=createWardrobePreview()}
document.addEventListener('ritm:render',setup);document.addEventListener('ritm:render',setupWardrobe);setupWardrobe();window.RitmVisual={theme(){active?.theme()},beginHook(){return active?.beginHook()},replay(){window.scrollTo({top:0,behavior:'smooth'})}};setup();

setupHookNotices();
