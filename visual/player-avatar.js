
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
const ids=new Set(['01','02','03','04']),cache=new Map();
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
export function validAvatar(id){return ids.has(id)}
function asset(id){
 if(!validAvatar(id))return Promise.reject(Error('Unknown avatar'));
 if(!cache.has(id))cache.set(id,new GLTFLoader().loadAsync(new URL('assets/avatars/'+id+'.glb?v=7-repaired',document.baseURI).href).catch(e=>{cache.delete(id);throw e}));
 return cache.get(id)
}
export function createPlayerAvatar(parent,id,{seat=null,onReady=()=>{},yaw=0}={}){
 const root=new T.Group();root.scale.setScalar(seat ? .96 : 1);parent.add(root);
 let model=null,bones={},dead=false,start=null,ready=false,footBase=0,progress=0;
 const set=(n,x=0,y=0,z=0)=>bones[n]?.rotation.set(x,y,z);
 function feetY(){root.updateMatrixWorld(true);const a=bones.FootR?.getWorldPosition(new T.Vector3()),b=bones.FootL?.getWorldPosition(new T.Vector3());if(!a||!b)return 0;return Math.min(root.worldToLocal(a).y,root.worldToLocal(b).y)}
 asset(id).then(g=>{
  if(dead)return;model=clone(g.scene);root.add(model);model.traverse(o=>{if(o.isBone)bones[o.name]=o;if(o.isMesh){o.geometry=o.geometry.clone();o.material=o.material.clone();o.frustumCulled=false; // Preserve authored PBR materials and skin pigmentation.
   }});
  root.updateMatrixWorld(true);footBase=feetY();ready=true;onReady(true)
 }).catch(()=>{if(!dead)onReady(false)});
 function update(now,motion=true,viewYaw=yaw){
  if(!model)return;
  // Use the owning scene's clock, which pauses when out of view.
  start??=now;
  if(!motion&&seat)start=now-1.30;
  const elapsed=Math.max(0,now-start),t=motion?elapsed:0,idle=seat?Math.max(0,t-1.25):t;
  const sit=seat?(motion?smooth(elapsed/1.30):1):0;progress=sit;
  const breathe=motion?Math.sin(idle*1.5):0,settle=Math.sin(Math.PI*sit);
  root.rotation.set(0,seat?T.MathUtils.clamp(seat.yaw||0,-1.05,1.05):viewYaw,0,'YXZ');
  set('Pelvis',.025*settle);set('Spine',.085*settle+.012*breathe);set('Chest',-.03*settle+.008*breathe);
  set('Head',.025*Math.sin(idle*.82),.085*Math.sin(idle*.56),.018*Math.sin(idle*.91));
  set('UpperArmR',-.24*sit+.015*breathe,0,.24*sit);set('ForearmR',-.61*sit,0,.04*sit);set('HandR',.12*sit,0,-.025*sit);
  set('UpperArmL',-.22*sit-.015*breathe,0,-.24*sit);set('ForearmL',-.59*sit,0,-.04*sit);set('HandL',.12*sit,0,.025*sit);
  set('ThighR',-1.37*sit,0,.025*sit);set('ShinR',1.37*sit);set('FootR',0,0,-.025*sit);
  set('ThighL',-1.37*sit,0,-.025*sit);set('ShinL',1.37*sit);set('FootL',0,0,.025*sit);
  if(seat){
   const f=feetY(),scale=root.scale.x,forward=.15*(1-sit)+.035,s=Math.sin(root.rotation.y),c=Math.cos(root.rotation.y);
   root.position.set(seat.x+forward*s,-.70-(f-footBase)*scale,seat.z+forward*c)
  }else root.position.set(0,0,0);
  root.updateMatrixWorld(true)
 }
 return {id,root,update,get ready(){return ready},get progress(){return progress},destroy(){dead=true;model?.traverse(o=>{if(o.isMesh){o.geometry?.dispose();o.material?.dispose()}});root.removeFromParent()}}
}
export function createWardrobePreview(){
 const panel=document.querySelector('[data-avatar-wardrobe]');if(!panel)return null;
 const canvas=panel.querySelector('[data-avatar-canvas]'),fallback=panel.querySelector('[data-avatar-fallback]');let avatar=null,dead=false,visible=true,frame=0,angle=0,drag=null,renderer;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.1,15);camera.position.set(0,.52,2.27);camera.lookAt(0,.51,0);
 scene.add(new T.HemisphereLight(0xfff3e7,0xd3c5b3,2.1));
 const light=new T.DirectionalLight(0xffecd4,1.35);light.position.set(-3,4,5);scene.add(light);
 const fill=new T.DirectionalLight(0xdce9ff,.92);fill.position.set(3,2,4);scene.add(fill);const bounce=new T.DirectionalLight(0xffeee1,.80);bounce.position.set(0,-1.7,3.8);scene.add(bounce);
 try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;renderer.setPixelRatio(Math.min(1.5,devicePixelRatio||1))}catch{return null}
 const enabled=()=>window.RitmMotion?.enabled()??!matchMedia('(prefers-reduced-motion: reduce)').matches;
 let clock=0,stamp=null;
 const render=now=>{frame=0;if(dead||!visible||document.hidden)return;
  if(enabled()&&stamp!==null)clock+=Math.min(.08,(now-stamp)/1000);
  stamp=now;
  avatar?.update(clock,enabled(),angle+(enabled()&&!drag ? .012*Math.sin(clock/2.2) : 0));
  renderer.render(scene,camera);panel.dataset.avatarDrawCalls=String(renderer.info.render.calls);panel.dataset.avatarTriangles=String(renderer.info.render.triangles);if(avatar?.ready&&!panel.dataset.avatarDebug){let rows=[];avatar.root.traverse(o=>{if(o.isMesh){const a=o.getVertexPosition(0,new T.Vector3()).applyMatrix4(o.matrixWorld),projected=a.clone().project(camera);rows.push({name:o.name,visible:o.visible,position:o.position.toArray(),vertex:a.toArray(),project:projected.toArray(),indices:o.geometry.index?.count})}});panel.dataset.avatarDebug=JSON.stringify(rows)}if(enabled()&&visible)frame=requestAnimationFrame(render)};
 // Render once even when motion is disabled, if model selection/drag changes.
 const request=()=>{if(!frame&&!dead)frame=requestAnimationFrame(render)};
 const fit=()=>{const r=canvas.getBoundingClientRect();camera.aspect=Math.max(.2,r.width/r.height);camera.updateProjectionMatrix();renderer.setSize(Math.max(1,r.width),Math.max(1,r.height),false);request()};
 function select(id){
  if(!validAvatar(id)||avatar?.id===id)return;avatar?.destroy();delete panel.dataset.avatarDebug;panel.dataset.avatarAngle='0';angle=0;fallback.src='assets/avatars/'+id+'.webp?v=7-repaired';fallback.hidden=false;canvas.style.visibility='hidden';panel.dataset.avatarRenderer='loading';
  avatar=createPlayerAvatar(scene,id,{onReady:ok=>{if(dead||avatar?.id!==id)return;fallback.hidden=ok;canvas.style.visibility=ok?'visible':'hidden';panel.dataset.avatarRenderer=ok?'webgl-rig':'fallback';request()}});
 }
 const pointerDown=e=>{drag={x:e.clientX,angle,active:true};canvas.setPointerCapture?.(e.pointerId)};
 const pointerMove=e=>{if(!drag)return;angle=drag.angle+(e.clientX-drag.x)*.014;panel.dataset.avatarAngle=String(angle);request()};
 const pointerUp=()=>{drag=null};
 const change=e=>select(e.detail?.avatarId);
 const observe=new ResizeObserver(fit);observe.observe(canvas);const view=new IntersectionObserver(es=>{visible=es[0].isIntersecting;stamp=null;if(visible)request();else{cancelAnimationFrame(frame);frame=0}});view.observe(panel);
 canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);
 const resume=()=>{stamp=null;request()};
 document.addEventListener('ritm:avatar-select',change);document.addEventListener('ritm:motion',resume);document.addEventListener('visibilitychange',resume);
 select(panel.dataset.previewAvatar||'01');fit();
 return {destroy(){dead=true;cancelAnimationFrame(frame);observe.disconnect();view.disconnect();document.removeEventListener('ritm:avatar-select',change);document.removeEventListener('ritm:motion',resume);document.removeEventListener('visibilitychange',resume);canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerUp);canvas.removeEventListener('pointercancel',pointerUp);avatar?.destroy();renderer.dispose()}}
}
