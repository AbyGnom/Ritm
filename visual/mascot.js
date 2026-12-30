import * as T from 'three';
import {createLocomotion,WALK_DURATION,cameraShift} from './locomotion.js';
import {chairRoot,standAnchor,PREP_SECONDS,RETURN_SECONDS,PLACE_END,RETURN_SEATED} from './lounge-motion.js';
import {flipClip,flipTransform,HOOK_START,HOOK_END} from './hook-flip.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const assets=window.RitmMascotAssets;
const sprites=assets?.sprites||{};
// The same rig, poses and durations supply both WebGL and offline Canvas2D.
const durations={Idle:3.2,Walk:WALK_DURATION,Sit:3.2,SitDown:.9,StandUp:.9,SitWave:1.8,SitBelly:2.2,Lean:3.2,LeanIn:.65,LeanOut:.65,LeanWave:1.8,Wave:1.6,Jump:1.1,LookAround:3,Sway:3.2,ScratchHead:2.1,RubBelly:2.2,Celebrate:2.2};
// Frame zero duplicates the first contact. Align both renderers and IK
// with the 32 moving intervals without changing the shared source asset.
function strideClip(clip){
 const walk=clip.clone();
 for(const track of walk.tracks)track.shift(-1/30);
 walk.duration=WALK_DURATION;
 return walk
}
const oneShot=new Set(['Wave','Jump','LookAround','ScratchHead','RubBelly','SitDown','StandUp','SitWave','SitBelly','LeanIn','LeanOut','LeanWave','Celebrate']);
const idleCycle=['LookAround','RubBelly','Sway','ScratchHead','Idle'];
const smooth=x=>x*x*(3-2*x),lerp=(a,b,t)=>a+(b-a)*t,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const atlas={};
for(const [name,info] of Object.entries(sprites)){const image=new Image();image.addEventListener('load',()=>document.dispatchEvent(new Event('ritm:mascot-asset')));image.src=info.src;atlas[name]={...info,image}}
let assetPromise,modelScript;
function loadScript(path){return new Promise((resolve,reject)=>{
 const script=document.createElement('script');script.src=new URL(path,document.baseURI).href;
 script.onload=resolve;script.onerror=()=>reject(new Error('Mascot asset unavailable: '+path));document.head.append(script)
})}
function loadModelScript(){
 if(window.RitmMascotGLB)return Promise.resolve();
 if(!modelScript)modelScript=(async()=>{
  await loadScript('js/mascot.model.js');
  if(window.RitmMascotGLB)return;
  const parts=window.RitmMascotParts;
  if(!Array.isArray(parts)||!parts.length)throw Error('Missing mascot model');
  await Promise.all(parts.map(name=>loadScript('js/'+name)));
  if(!parts.every((_,i)=>typeof window.RitmMascotChunks?.[i]==='string'))throw Error('Incomplete mascot model');
  window.RitmMascotGLB=window.RitmMascotChunks.join('');
  delete window.RitmMascotChunks;
 })().catch(error=>{modelScript=null;throw error});
 return modelScript
}
export function loadAsset(){
 if(!assetPromise)assetPromise=loadModelScript().then(()=>new Promise((resolve,reject)=>{
  const bytes=atob(window.RitmMascotGLB);const buf=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)buf[i]=bytes.charCodeAt(i);
  new GLTFLoader().parse(buf.buffer,'',resolve,reject)
 })).catch(error=>{assetPromise=null;throw error});
 return assetPromise
}
import {clone} from 'three/addons/utils/SkeletonUtils.js';
export function createMascot(scene,camera,story,kind,lookup,centers,dxs,dzs,options={}){
 const actor=new T.Group();scene.add(actor);
 const locomotion=createLocomotion();
 const shadowCanvas=document.createElement('canvas');shadowCanvas.width=128;shadowCanvas.height=128;
 const sc=shadowCanvas.getContext('2d'),g=sc.createRadialGradient(64,64,3,64,64,63);
 g.addColorStop(0,'rgba(0,0,0,.78)');g.addColorStop(.38,'rgba(0,0,0,.46)');g.addColorStop(1,'rgba(0,0,0,0)');
 sc.fillStyle=g;sc.fillRect(0,0,128,128);
 const shadowTex=new T.CanvasTexture(shadowCanvas),shadowMat=new T.SpriteMaterial({map:shadowTex,transparent:true,opacity:.85,depthWrite:false,toneMapped:false});
 const shadow=new T.Sprite(shadowMat);scene.add(shadow);shadow.visible=false;
 let model,mixer,actions={},weights={},joints=null,foreground=false,transition=null,dead=false,failed=false,ready=false,usingGPU=kind.startsWith('webgl'),current='Idle',prev='Idle',elapsed=0,prevElapsed=0,fade=1,now=0,lastInput=0,chapter=0,cycle=0,extraUntil=0,extra='',pending='',settled=0,clicks=0,rect=null,scale=2.64,first=true,lastOn=true,walkDir=1,prevDir=1,lastRate=1,prevRate=1,wasWalking=false,route=null,x=0,supportY=-1.417,supportZ=0,poseKind='stand',phase='station',lastProgress=0;
 const floor=new T.Vector3();let hookSession=null;
 const seatActions=new Set(['Sit','SitWave','SitBelly']);
 const leanActions=new Set(['Lean','LeanWave']);
 const typeFor=i=>options.kind||(i===0||i===2?'seat':i===1?'lean':'stand');
 const poseFor=i=>options.pose||(i===0||i===2?'Sit':i===1?'Lean':'Idle');
 let mobileLane=false;
 const origin=p=>13.8*p+cameraShift(p,mobileLane);
 function station(i,s){if(options.station)return options.station(s);
  if(i===1){
   const j=lookup(13.78),o=j*3,crest=centers[o],top=centers[o+1]+.183;
   // The R wrist is at x=-.301 and the palm at x=-.353, y=.625 in model units.
   return {x:crest+.353*s-origin(i),y:top-.625*s,z:centers[o+2]-.023*s,kind:'lean',crest}
  }
  const stationX=[-3.60,0,30.70,43.18][i],j=lookup(stationX),o=j*3;
  return {x:centers[o]-origin(i),y:centers[o+1]+.183,z:centers[o+2]+.025,kind:typeFor(i)}
 }
 if(usingGPU){story.dataset.mascotRenderer='loading-rig';loadAsset().then(result=>{
  if(dead)return;model=clone(result.scene);actor.add(model);model.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.material=o.material.clone();o.material.envMapIntensity=.18;o.material.roughness=Math.max(.92,o.material.roughness);if("specularIntensity" in o.material)o.material.specularIntensity=.32;o.material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_end>","#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.73; reflectedLight.indirectDiffuse *= 0.65; reflectedLight.directSpecular *= 0.42; reflectedLight.indirectSpecular *= 0.38; reflectedLight.directDiffuse *= mix(0.78,1.04,smoothstep(-0.65,0.65,normal.y));")};o.material.customProgramCacheKey=()=> "ritm-mascot-soft-light-v094"}});
  mixer=new T.AnimationMixer(model);for(const clip of result.animations)actions[clip.name]=mixer.clipAction(clip.name==='Walk'?strideClip(clip):clip);actions[flipClip.name]=mixer.clipAction(flipClip);
  const bones={};model.traverse(o=>{if(o.isBone)bones[o.name.replace(/[^a-zA-Z]/g,'')]=o});
  joints=['L','R'].map(s=>[bones['thigh'+s],bones['shin'+s],bones['foot'+s]]);
  options.decorate?.(model,actor);ready=true;playGPU(current,elapsed,0);story.dataset.mascotRenderer='webgl-rig';story.dataset.mascotBones='54';story.dispatchEvent(new Event('ritm:mascot-ready'));
 }).catch(e=>{failed=true;story.dataset.mascotRenderer='load-error';console.warn('Mascot GLB could not be loaded',e);story.dispatchEvent(new Event('ritm:mascot-ready'))});}
 else story.dataset.mascotRenderer='blender-frame-atlas';
 function playGPU(name,time=0,blend=.22){
  if(!mixer)return;const next=actions[name];if(!next)return;
  const from={...weights};next.reset();next.enabled=true;next.setEffectiveTimeScale(1);
  next.setLoop(oneShot.has(name)?T.LoopOnce:T.LoopRepeat,oneShot.has(name)?1:Infinity);next.clampWhenFinished=oneShot.has(name);
  next.time=oneShot.has(name)?Math.min(next.getClip().duration,time):time%next.getClip().duration;
  next.setEffectiveWeight(blend?from[name]||0:1);next.play();
  if(blend)transition={from,name,elapsed:0,duration:blend};
  else{for(const n of Object.keys(actions))if(n!==name)actions[n].stop();weights={[name]:1};transition=null}
 }
 function advanceGPU(dt,on){
  if(!mixer)return;
  if(transition){
   transition.elapsed+=dt;const t=smooth(clamp(transition.elapsed/transition.duration,0,1));
   const keys=new Set([...Object.keys(transition.from),transition.name]);weights={};
   for(const name of keys){const val=lerp(transition.from[name]||0,name===transition.name?1:0,t);actions[name]?.setEffectiveWeight(val);weights[name]=val}
   if(t>=1){for(const name of keys)if(name!==transition.name)actions[name]?.stop();weights={[transition.name]:1};transition=null}
  }
  actions.Walk?.setEffectiveTimeScale(lastRate);
  if(on)mixer.update(dt);else{if(transition)playGPU(current,0,0);if(actions[current])actions[current].time=0;mixer.update(0)}
 }
 function play(name,immediate=false){
  if(current===name){if(immediate){elapsed=0;fade=1;playGPU(name,0,0)}return}
  prev=current;prevElapsed=elapsed;prevDir=walkDir;prevRate=lastRate;current=name;elapsed=0;fade=immediate?1:0;playGPU(name,0,immediate?0:.22);
 }
 function startGesture(name){extra=name;extraUntil=now+durations[name]+.08;play(name)}
 function targetChapter(target,from){
  const n=Math.round(target);if(Math.abs(target-from)<.08)return from;
  return clamp(n===from?(target>from?from+1:from-1):n,0,3)
 }
 function makeRoute(to,fromX,fromY,fromZ){
  const dest=station(to,scale),count=clamp(Math.round(Math.abs(dest.x-fromX)/.55),3,7);
  return {to,fromX,fromY,fromZ,endX:dest.x,endY:dest.y,endZ:dest.z,count}
 }
 function param(r,lane){const delta=r.endX-r.fromX;return Math.abs(delta)<.01?1:clamp((lane-r.fromX)/delta,0,1)}
 // The support is now entirely virtual: a shallow continuous rise, plus a
 // soft contact shadow. No floating slabs or footrest are drawn.
 function routeFloor(r,t){return lerp(r.fromY,r.endY,smooth(t))+.15*Math.sin(Math.PI*t)**2}
 function routeDepth(r,t){return lerp(r.fromZ,r.endZ,smooth(t))+Math.min(1.08,Math.abs(r.endX-r.fromX)*.38)*Math.sin(Math.PI*t)**2}
 function aimBone(bone,from,to){
  if(from.lengthSq()<1e-8||to.lengthSq()<1e-8)return;
  const delta=new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
  const world=bone.getWorldQuaternion(new T.Quaternion());
  const parent=bone.parent?.getWorldQuaternion(new T.Quaternion())||new T.Quaternion();
  bone.quaternion.copy(parent.invert().multiply(delta.multiply(world)));
  bone.updateMatrixWorld(true)
 }
 function plantFeet(progress){
  if(!joints||!route||current!=='Walk'||!actions.Walk||fade<.20)return;
  actor.updateMatrixWorld(true);
  const phase=(actions.Walk.time/WALK_DURATION)%1,base=origin(progress);
  let maxCorrection=0;
  for(let n=0;n<joints.length;n++){
   const [upper,lower,ankle]=joints[n];if(!upper||!lower||!ankle)continue;
   const hip=upper.getWorldPosition(new T.Vector3()),knee=lower.getWorldPosition(new T.Vector3()),foot=ankle.getWorldPosition(new T.Vector3());
   const rot=ankle.getWorldQuaternion(new T.Quaternion());
   const l1=hip.distanceTo(knee),l2=knee.distanceTo(foot);if(l1<.01||l2<.01)continue;
   const local=(phase+n*.5)%1,stance=local<.5;
   // Ease corrections at toe-off/landing and keep the swing clear of a higher virtual ground.
   const weight=stance?Math.sin(Math.PI*local*2)**.5:.38*Math.sin(Math.PI*(local-.5)*2);
   const ft=param(route,foot.x-base),desired=routeFloor(route,ft);
   const rawDelta=desired-supportY;
   const delta=clamp(stance?rawDelta:Math.max(0,rawDelta),-.15,.15)*weight*smooth(fade);
   if(Math.abs(delta)<.002)continue;
   const goal=foot.clone();goal.y+=delta;
   const axis=goal.clone().sub(hip),d=clamp(axis.length(),Math.abs(l1-l2)+.002,l1+l2-.003);axis.normalize();goal.copy(hip).addScaledVector(axis,d);
   const u=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-u*u));
   let pole=knee.clone().sub(hip);pole.addScaledVector(axis,-pole.dot(axis));
   if(pole.lengthSq()<1e-8)continue;pole.normalize();
   const newKnee=hip.clone().addScaledVector(axis,u).addScaledVector(pole,height);
   aimBone(upper,knee.clone().sub(hip),newKnee.clone().sub(hip));
   const k2=lower.getWorldPosition(new T.Vector3()),f2=ankle.getWorldPosition(new T.Vector3());
   aimBone(lower,f2.sub(k2),goal.clone().sub(k2));
   ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rot));
   ankle.updateMatrixWorld(true);maxCorrection=Math.max(maxCorrection,Math.abs(delta))
  }
  story.dataset.mascotFootCorrection=maxCorrection.toFixed(3)
 }
 function depart(dest){
  route=makeRoute(dest,x,supportY,supportZ);extra='';extraUntil=0;lastInput=now;settled=0;
  if(poseKind==='seat'){phase='depart';play('StandUp')}
  else if(poseKind==='lean'){phase='depart';play('LeanOut')}
  else{phase='travel';poseKind='stand';play('Idle')}
 }
 function finishAt(i,initial=false){
  chapter=i;phase='station';poseKind=typeFor(i);route=null;extra='';extraUntil=0;settled=0;lastInput=now;cycle=0;
  if(initial)play(poseFor(i),true);
  else if(poseKind==='seat'){phase='arrive';play('SitDown')}
  else if(poseKind==='lean'){phase='arrive';play('LeanIn')}
  else{phase='station';startGesture('Celebrate')}
 }
 function update(progress,target,dt,on,mobile){
  if(hookSession)return;
  dt=clamp(dt,0,.1);now+=dt;
  const halfH=Math.tan(camera.fov*Math.PI/360)*camera.position.z,halfW=halfH*camera.aspect;
  scale=options.scale?options.scale(halfH,halfW):Math.min(mobile?2.30:2.72,halfH*1.04,halfW*.80);
  const compact=!!mobile&&!options.station;
  const resized=compact!==mobileLane;
  mobileLane=compact;
  const near=clamp(Math.round(progress),0,3),at=station(near,scale),onStation=Math.abs(target-near)<.08&&Math.abs(target-progress)<.015;
  if(first||resized){locomotion.tick(progress,halfW,scale,0,false,at.x);first=false;chapter=near;x=at.x;supportY=at.y;supportZ=at.z;finishAt(near,true)}
  if(!on){
   chapter=near;poseKind=at.kind;phase='station';route=null;extra='';pending='';extraUntil=0;settled=0;
   if(lastOn||current!==poseFor(near))play(poseFor(near),true);
   elapsed=0;fade=1;
   const m=locomotion.tick(progress,halfW,scale,dt,false,at.x);x=m.x;supportY=at.y;supportZ=at.z;actor.rotation.set(0,0,0);
  }else{
   const dest=targetChapter(target,chapter);
   if(phase==='station'&&dest!==chapter)depart(dest);
   else if(phase==='arrive'&&elapsed>=durations[current]-.018){phase='station';play(poseFor(chapter));lastInput=now;if(dest!==chapter)depart(dest)}
   if(phase==='depart'&&elapsed>=durations[current]-.018){phase='travel';poseKind='stand'}
   if(route&&phase==='travel'&&dest!==route.to&&dest!==chapter){
    route=makeRoute(dest,x,supportY,supportZ);settled=0
   }else if(route&&phase==='travel'&&dest===chapter&&route.to!==chapter&&Math.abs(target-chapter)<.08){
    route=makeRoute(chapter,x,supportY,supportZ);settled=0
   }
   const hold=phase==='depart',goal=route?(hold?route.fromX:route.endX):station(chapter,scale).x;
   const m=locomotion.tick(progress,halfW,scale,dt,true,goal);x=m.x;if(m.walking)lastRate=m.rate;
   if(route){
    const t=param(route,x);
    supportY=hold?route.fromY:routeFloor(route,t);supportZ=hold?route.fromZ:routeDepth(route,t);
    if(phase==='travel'){
     if(m.walking){walkDir=m.direction;play('Walk');settled=0;lastInput=now}
     else{play('Idle');settled+=dt;if(settled>.14&&onStation&&near===route.to){const a=station(near,scale);x=a.x;supportY=a.y;supportZ=a.z;finishAt(near)}}
    }
   }else{
    const a=station(chapter,scale);supportY=a.y;supportZ=a.z;
    if(phase==='station'){
     settled+=dt;
     if(pending&&settled>.10){const n=options.gestures?.[(clicks-1)%options.gestures.length]??(poseKind==='seat'?(clicks%2?'SitWave':'SitBelly'):poseKind==='lean'?'LeanWave':clicks%2?'Wave':'Jump');pending='';startGesture(n);lastInput=now}
     else if(extra&&now>=extraUntil){extra='';play(poseFor(chapter));lastInput=now}
     else if(!extra&&now-lastInput>4.5){
      const pool=options.pool||(poseKind==='seat'?['SitBelly','SitWave','Sit']:poseKind==='lean'?['LeanWave','Lean']:idleCycle);
      const n=pool[cycle++%pool.length];if(n===poseFor(chapter))lastInput=now;else startGesture(n)
     }
    }
   }
   actor.rotation.y=m.yaw;
   elapsed+=dt*(current==='Walk'?m.rate:1);prevElapsed+=dt*(prev==='Walk'?prevRate:1);fade=Math.min(1,fade+dt/.22);
  }
  // An authored Sit clip lowers the pelvis; the additional 4.5 cm/model
  // correction places the underside of the shorts on the actual metal top.
  let seat=seatActions.has(current)?1:current==='SitDown'?smooth(clamp(elapsed/durations.SitDown,0,1)):current==='StandUp'?1-smooth(clamp(elapsed/durations.StandUp,0,1)):0;
  if(fade<1&&(seatActions.has(prev)||prev==='StandUp'||prev==='SitDown')){
   const old=seatActions.has(prev)?1:prev==='SitDown'?smooth(clamp(prevElapsed/durations.SitDown,0,1)):1-smooth(clamp(prevElapsed/durations.StandUp,0,1));
   seat=lerp(old,seat,smooth(fade))
  }
  lastOn=on;advanceGPU(dt,on);
  const actorBase=on?progress:near;actor.scale.setScalar(scale);actor.position.set(origin(actorBase)+x,supportY-.045*scale*seat,supportZ);
  if(usingGPU&&ready){plantFeet(progress);options.restTransform?.(actor,scale);options.poseProps?.(model,actor,current,elapsed,false)}
  floor.set(actor.position.x,supportY,supportZ);
  const jump=current==='Jump'?Math.sin(clamp((elapsed/durations.Jump-.24)/.52,0,1)*Math.PI):0;
  shadow.position.copy(floor);shadow.position.y-=scale*.018;shadow.position.z+=scale*.055;
  shadow.scale.set(scale*.65*(1-.18*jump),scale*.080*(1-.12*jump),1);shadowMat.opacity=(seat>.7?.58:.90)*(1-.38*jump);
  actor.visible=usingGPU&&ready&&!failed&&!document.documentElement?.dataset.hookNotice;shadow.visible=actor.visible&&!options.hookChair;
  // While on the foreground walking route, the actor receives its own depth
  // pass: the pulse cannot cut across his torso or shoes. His mesh still
  // depth-tests against itself, so no backfaces show through.
  foreground=!!route&&actor.visible;
  if(model)model.traverse(o=>{if(o.isMesh)o.layers.set(foreground?1:0)});
  story.dataset.mascotDepth=foreground?'foreground-pass':'contact-scene';
  shadow.layers.set(foreground?1:0);lastProgress=progress;
  story.dataset.mascotState=current;story.dataset.mascotChapter=String(chapter+1);story.dataset.mascotTime=elapsed.toFixed(2);story.dataset.mascotClicks=String(clicks);
  story.dataset.mascotLane=x.toFixed(3);story.dataset.mascotYaw=actor.rotation.y.toFixed(3);story.dataset.mascotFloor=route?'virtual-ground':poseKind;story.dataset.mascotPhase=phase;story.dataset.mascotSupport=supportY.toFixed(3);
  story.dataset.mascotContact=(!route&&chapter===1&&(current==='Lean'||current==='LeanIn'||current==='LeanWave'))?'lean':'none';
 }
 const v=new T.Vector3(),v2=new T.Vector3(),fp=new T.Vector3();
 function box(w,h){
  v.set(actor.position.x,actor.position.y+scale*1.21,actor.position.z).project(camera);
  v2.set(actor.position.x,actor.position.y-scale*.29,actor.position.z).project(camera);fp.copy(floor).project(camera);
  const height=(v.y-v2.y)*h*.5,width=height*(220/270),x=(v2.x*.5+.5)*w-width*.5,y=(-v.y*.5+.5)*h;
  rect={x,y,width,height,footX:(fp.x*.5+.5)*w,footY:(-fp.y*.5+.5)*h};
  story.dataset.mascotBox=[x,y,width,height].map(n=>n.toFixed(1)).join(',');
  story.dataset.mascotFoot=[rect.footX,rect.footY].map(n=>n.toFixed(1)).join(',');
  return rect
 }
 function drawFrame(ctx,name,time,r,opacity,dir){
  const a=atlas[name];if(!a||!a.image.complete||!a.image.naturalWidth)return;
  const amount=oneShot.has(name)?Math.min(1,time/durations[name]):(time%durations[name])/durations[name];
  const f=oneShot.has(name)?Math.min(a.count-1,Math.floor(amount*(a.count-1)+.5)):Math.floor(amount*a.count)%a.count;
  ctx.save();ctx.globalAlpha=opacity;if(name==='Walk'&&dir<0){ctx.translate(r.x*2+r.width,0);ctx.scale(-1,1)}
  ctx.drawImage(a.image,(f%4)*220,Math.floor(f/4)*270,220,270,r.x,r.y,r.width,r.height);ctx.restore()
 }
 function renderCPU(ctx,w,h){
  if(document.documentElement?.dataset.hookNotice)return;
  const r=box(w,h);if(r.x+r.width<0||r.x>w||r.y+r.height<0||r.y>h)return;
  const jump=current==='Jump'?Math.sin(clamp((elapsed/durations.Jump-.24)/.52,0,1)*Math.PI):0;
  ctx.save();ctx.globalAlpha=(seatActions.has(current)?.60:.89)*(1-.38*jump);ctx.drawImage(shadowCanvas,r.footX-r.width*.26*(1-.18*jump),r.footY-r.height*.033,r.width*.52*(1-.18*jump),r.height*.066);ctx.restore();
  if(fade<1)drawFrame(ctx,prev,prevElapsed,r,1-fade,prevDir);drawFrame(ctx,current,elapsed,r,fade,walkDir)
 }
 function click(on){
  if(hookSession||!on)return false;clicks++;lastInput=now;
  pending='greet';return true
 }
 function hit(x,y){return !!rect&&x>rect.x+rect.width*.12&&x<rect.x+rect.width*.88&&y>rect.y+rect.height*.07&&y<rect.y+rect.height*.94}
 // A notification uses the actual existing character, not a second character
 // moved to the center of the page. A private sampling rig leaves the locomotion
 // mixer and its current clip/time untouched, including a half-finished walk.
 function beginHook(){
  if(hookSession||dead||!usingGPU||!ready||!actor.visible||!actions.HookNotice)return null;
  const live=[],reference=clone(model),sampled=new Map();
  model.traverse(o=>{if(o.isBone)live.push(o)});reference.traverse(o=>{if(o.isBone)sampled.set(o.name,o)});
  if(live.some(b=>!sampled.has(b.name)))return null;
  const sampleMixer=new T.AnimationMixer(reference),sampleActions=new Map();
  const snapshot=()=>live.map(b=>({p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}));
  const initial=snapshot(),initialPosition=actor.position.clone(),initialRotation=actor.quaternion.clone(),initialYaw=actor.rotation.y,initialForeground=foreground,initialShadowVisible=shadow.visible,initialShadow=shadowMat.opacity,initialShadowScale=shadow.scale.clone(),initialShadowPosition=shadow.position.clone();const chair=!!options.hookChair,ground=chair?standAnchor(scale):initialPosition.clone().setY(supportY);
  const initialKind=poseKind==='seat'&&(seatActions.has(current)||current==='SitDown'||current==='StandUp')?'seat':poseKind==='lean'?'lean':'stand';
  const upName=initialKind==='seat'?'StandUp':initialKind==='lean'?'LeanOut':null;
  const downName=initialKind==='seat'?'SitDown':initialKind==='lean'?'LeanIn':null;
  const prep=chair?PREP_SECONDS:upName?Math.max(.76,actions[upName].getClip().duration):.38;
  const recover=chair?RETURN_SECONDS:downName?Math.max(.76,actions[downName].getClip().duration):.38;
  let activeSample=null;
  function sample(name,time){
   let a=sampleActions.get(name);if(!a){a=sampleMixer.clipAction(actions[name].getClip());a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;sampleActions.set(name,a)}
   if(activeSample!==a){activeSample?.stop();a.reset().play();a.paused=true;activeSample=a}
   a.time=clamp(time,0,Math.max(0,a.getClip().duration-.0001));sampleMixer.update(0);
   return live.map(b=>{const r=sampled.get(b.name);return {p:r.position.clone(),q:r.quaternion.clone(),s:r.scale.clone()}})
  }
  const start=sample('HookNotice',HOOK_START),hookEnd=sample('HookNotice',HOOK_END),end=sample(flipClip.name,flipClip.duration);
  const blend=(a,b,u)=>a.map((v,i)=>({p:v.p.clone().lerp(b[i].p,u),q:v.q.clone().slerp(b[i].q,u),s:v.s.clone().lerp(b[i].s,u)}));
  const apply=p=>{for(let i=0;i<live.length;i++){live[i].position.copy(p[i].p);live[i].quaternion.copy(p[i].q);live[i].scale.copy(p[i].s)}};
  let closed=false,chairPlacedPose=null;
  const hand=model.getObjectByName('handR'),middle=model.getObjectByName('middle1R'),index=model.getObjectByName('index1R');
  if(!hand||!middle)return null;
  const session={prep,recover,kind:chair?'chair':initialKind,
   sample(stage,t,u){
    if(closed||dead)return false;u=clamp(u,0,1);let pose,standing;
    if(stage==='prepare'){
     if(chair){if(u<PLACE_END)pose=initial;else{const a=clamp((u-PLACE_END)/(1-PLACE_END),0,1);pose=sample('StandUp',a*actions.StandUp.getClip().duration);pose=blend(chairPlacedPose||initial,pose,smooth(clamp(a/.24,0,1)));pose=blend(pose,start,smooth(clamp((a-.83)/.17,0,1)))}}
     else if(upName){pose=sample(upName,u*actions[upName].getClip().duration);pose=blend(initial,pose,smooth(clamp(u/.24,0,1)));pose=blend(pose,start,smooth(clamp((u-.78)/.22,0,1)))}
     else pose=blend(initial,start,smooth(u));
     standing=smooth(u);
    }else if(stage==='return'){
     if(chair){if(u>=RETURN_SEATED)pose=initial;else{const a=clamp(u/RETURN_SEATED,0,1);pose=sample('SitDown',a*actions.SitDown.getClip().duration);pose=blend(hookEnd,pose,smooth(clamp(a/.20,0,1)));pose=blend(pose,initial,smooth(clamp((a-.82)/.18,0,1)))}}
     else if(downName){pose=sample(downName,u*actions[downName].getClip().duration);pose=blend(end,pose,smooth(clamp(u/.22,0,1)));pose=blend(pose,initial,smooth(clamp((u-.76)/.24,0,1)))}
     else pose=blend(end,initial,smooth(u));
     standing=1-smooth(u);
    }else if(stage==='flip'){
     pose=sample(flipClip.name,u*flipClip.duration);pose=blend(hookEnd,pose,smooth(clamp(u/.13,0,1)));standing=1;
    }else{pose=sample('HookNotice',t);standing=1}
    apply(pose);actor.position.copy(initialPosition);actor.position.y=lerp(initialPosition.y,supportY,standing);actor.rotation.set(0,lerp(initialYaw,0,standing),0);
    let leap=0;
    if(chair){const frame=chairRoot(initialPosition,scale,stage,u);actor.position.copy(frame.position);actor.rotation.set(frame.tilt,frame.yaw,frame.roll,'YXZ');story.dataset.mascotChairProgress=u.toFixed(3);story.dataset.mascotChairPhase=stage==='prepare'?(u<PLACE_END?'placing':'standing-up'):stage==='return'?(u<RETURN_SEATED?'sitting-down':'picking-up'):'hook';shadow.position.copy(ground);shadow.position.z+=.04*scale;shadowMat.opacity=.82}
    if(stage==='flip'){const f=flipTransform(actor,initialPosition.clone().setY(supportY),scale,u);leap=f.lift/.29}
    shadow.scale.copy(initialShadowScale).multiplyScalar(1-.22*leap);
    options.poseProps?.(model,actor,'HookNotice',t,true,stage,u);if(chair&&stage==='prepare'&&u<PLACE_END&&u>.30)chairPlacedPose=snapshot();actor.visible=true;shadow.visible=!chair;foreground=initialForeground||standing>.06;
    model.traverse(o=>{if(o.isMesh)o.layers.set(foreground?1:0)});shadow.layers.set(foreground?1:0);shadowMat.opacity=lerp(initialShadow,.85,standing)*(1-.46*leap);
    actor.updateMatrixWorld(true);
    story.dataset.mascotState='HookNotice';story.dataset.mascotHookPhase=stage;story.dataset.mascotHookWorldX=initialPosition.x.toFixed(5);
    story.dataset.mascotHookWorldZ=initialPosition.z.toFixed(5);
    return true
   },
   palmWorld(){actor.updateMatrixWorld(true);const a=hand.getWorldPosition(new T.Vector3()),b=middle.getWorldPosition(new T.Vector3());if(index)b.lerp(index.getWorldPosition(new T.Vector3()),.30);return a.lerp(b,.72)},
   anchorWorld(){return chair?ground.clone():initialPosition.clone().setY(supportY)},
   bodyScale(){return scale},
   valid(){return !closed&&!dead&&usingGPU&&ready&&hookSession===session},
   end(){if(closed)return;closed=true;sampleMixer.stopAllAction();apply(initial);actor.position.copy(initialPosition);actor.quaternion.copy(initialRotation);foreground=initialForeground;story.dataset.mascotState=current;shadow.visible=initialShadowVisible;shadowMat.opacity=initialShadow;shadow.scale.copy(initialShadowScale);shadow.position.copy(initialShadowPosition);model.traverse(o=>{if(o.isMesh)o.layers.set(foreground?1:0)});shadow.layers.set(foreground?1:0);actor.updateMatrixWorld(true);hookSession=null;options.poseProps?.(model,actor,current,elapsed,false);delete story.dataset.mascotChairPhase;delete story.dataset.mascotChairProgress;delete story.dataset.mascotHookPhase;delete story.dataset.mascotHookWorldX;delete story.dataset.mascotHookWorldZ;lastInput=now}
  };
  hookSession=session;return session;
 }
 return {beginHook,update,box,renderCPU,click,hit,isForeground(){return foreground},position:actor.position,contextLost(){hookSession?.end();usingGPU=false;actor.visible=shadow.visible=false;story.dataset.mascotRenderer='blender-frame-atlas'},destroy(){hookSession?.end();dead=true;scene.remove(actor,shadow);shadowTex.dispose();shadowMat.dispose();mixer?.stopAllAction();model?.traverse(o=>{if(o.isMesh)o.material.dispose()})}}
}
