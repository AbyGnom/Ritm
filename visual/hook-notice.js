import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import hookBytes from './hook.glb';
import linkBytes from './link.glb';
import {loadAsset} from './mascot.js';
import {flipClip,flipTransform,quickHookTime,HOOK_START,HOOK_END,HOOK_SECONDS,FLIP_SECONDS,CARD_PULL_AT,CARD_SETTLED_AT} from './hook-flip.js';

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
const span=(t,a,b)=>clamp((t-a)/(b-a));
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const Z=vec(0,0,1),Y=vec(0,1,0);
const duration=HOOK_END;
const timing={draw:.78,cast:1.41,catch:1.69,pull:1.76,settle:2.24,release:2.33,recover:2.64,stow:2.87};
const special=new Set(['meeting.created','vote.received','meeting.confirmed','vote.saved','hook.preview']);
let assetsPromise,assets=null,failed=false,stage=null,stageTimer=0;
function releaseLater(){clearTimeout(stageTimer);stageTimer=setTimeout(()=>{if(stage&&!document.documentElement.dataset.hookNotice){stage.dispose();stage=null}},30000)}
function parse(bytes){return new Promise((ok,no)=>new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'',ok,no))}
export function preload(){
 if(!assetsPromise)assetsPromise=Promise.all([loadAsset(),parse(hookBytes),parse(linkBytes)]).then(([boss,hook,link])=>{
  const clip=boss.animations.find(c=>c.name==='HookNotice');
  if(!clip)throw Error('Missing notification gesture');
  assets={boss,hook,link,clip};return assets;
 }).catch(e=>{failed=true;console.warn('Hook notice assets unavailable',e);return null});
 return assetsPromise;
}
export function makeStage(liveOnly=false){
 const canvas=document.createElement('canvas');canvas.className='hook-notice-canvas';canvas.setAttribute('aria-hidden','true');
 const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance',premultipliedAlpha:true});
 if(!context)throw Error('WebGL2 unavailable');
 const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true,powerPreference:'high-performance'});
 renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;renderer.setPixelRatio(Math.min(1.25,window.devicePixelRatio||1));
 const scene=new T.Scene(),camera=new T.OrthographicCamera(0,1,0,-1,.1,2200);camera.position.z=1100;
 const pixels=new Float32Array(128*64*4);
 for(let y=0;y<64;y++)for(let x=0;x<128;x++){
  const u=x/128,v=y/64,i=(y*128+x)*4;
  const panel=(cx,cy,dx,dy)=>Math.exp(-Math.pow((u-cx)/dx,4)-Math.pow((v-cy)/dy,4));
  const a=.12+panel(.18,.48,.06,.36)*4.2+panel(.73,.48,.035,.43)*5+panel(.50,.25,.13,.20)*1.8;
  pixels[i]=a;pixels[i+1]=a*.96;pixels[i+2]=a*.88;pixels[i+3]=1;
 }
 const source=new T.DataTexture(pixels,128,64,T.RGBAFormat,T.FloatType);source.mapping=T.EquirectangularReflectionMapping;source.needsUpdate=true;
 const pmrem=new T.PMREMGenerator(renderer),env=pmrem.fromEquirectangular(source);source.dispose();pmrem.dispose();scene.environment=env.texture;
 const key=new T.DirectionalLight(0xffe6cc,2.1);key.position.set(-5,7,9);scene.add(key);
 const fill=new T.DirectionalLight(0xe4eeff,.75);fill.position.set(6,2,5);scene.add(fill);
 scene.add(new T.HemisphereLight(0xe6e5d7,0x535046,1.05));
 const actor=new T.Group(),model=liveOnly?null:clone(assets.boss.scene);if(model)actor.add(model);actor.visible=!liveOnly;scene.add(actor);
 model?.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.material=o.material.clone();o.material.envMapIntensity=.2;o.material.roughness=Math.max(.92,o.material.roughness);if('specularIntensity'in o.material)o.material.specularIntensity=.32;o.material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.73; reflectedLight.indirectDiffuse *= 0.65; reflectedLight.directSpecular *= 0.42; reflectedLight.indirectSpecular *= 0.38;')};o.material.customProgramCacheKey=()=> 'ritm-notice-soft-boss'}});
 const mixer=model?new T.AnimationMixer(model):null,action=mixer?.clipAction(assets.clip),flipAction=mixer?.clipAction(flipClip);for(const a of [action,flipAction].filter(Boolean)){a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true}
 const hand=model?.getObjectByName('handR'),knuckle=model?.getObjectByName('middle1R'),index=model?.getObjectByName('index1R');
 if(!liveOnly&&(!hand||!knuckle))throw Error('Missing grip bones');
 const hook=assets.hook.scene.clone(true);scene.add(hook);hook.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.envMapIntensity=.65;o.material.roughness=Math.max(.58,o.material.roughness)}});
 const link=assets.link.scene.getObjectByProperty('isMesh',true);
 const linkMaterial=link.material.clone();linkMaterial.envMapIntensity=1.1;
 const chain=new T.InstancedMesh(link.geometry,linkMaterial,180);chain.instanceMatrix.setUsage(T.DynamicDrawUsage);chain.frustumCulled=false;chain.count=0;scene.add(chain);
 const shadowImg=document.createElement('canvas');shadowImg.width=128;shadowImg.height=64;const ctx=shadowImg.getContext('2d'),g=ctx.createRadialGradient(64,32,1,64,32,62);g.addColorStop(0,'rgba(10,12,8,.45)');g.addColorStop(.4,'rgba(10,12,8,.27)');g.addColorStop(1,'rgba(10,12,8,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,64);
 const shadowTex=new T.CanvasTexture(shadowImg),shadow=new T.Sprite(new T.SpriteMaterial({map:shadowTex,transparent:true,depthWrite:false,opacity:.9,toneMapped:false}));scene.add(shadow);
 let lost=false;canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
 function resize(w,h,layout,rect){
  const left=Math.max(0,Math.floor(Math.min(rect.left-35,layout.x-layout.bodySize*.80)));
  const right=Math.min(w,Math.ceil(Math.max(rect.right+90,layout.x+layout.bodySize*.80)));
  const bottom=Math.min(h,Math.ceil(Math.max(layout.feet+30,rect.bottom+90)));
  const ww=right-left;renderer.setSize(ww,bottom,false);canvas.style.left=left+'px';canvas.style.top='0';canvas.style.width=ww+'px';canvas.style.height=bottom+'px';canvas.style.right='auto';canvas.style.bottom='auto';
  camera.left=left;camera.right=right;camera.bottom=-bottom;camera.updateProjectionMatrix()
 }
 function dispose(){mixer?.stopAllAction();model?.traverse(o=>{if(o.isMesh)o.material.dispose()});hook.traverse(o=>{if(o.isMesh)o.material.dispose()});linkMaterial.dispose();chain.dispose();shadow.material.dispose();shadowTex.dispose();env.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove()}
 return {canvas,scene,camera,renderer,actor,model,mixer,action,flipAction,hand,knuckle,index,hook,chain,shadow,resize,dispose,get lost(){return lost}};
}
const tempObj=new T.Object3D();
const palm=vec(),socket=vec(),tip=vec(-.704,-.515,-.065),grip=vec(-.155,0,0);
function handPoint(s){const a=s.hand.getWorldPosition(vec()),b=s.knuckle.getWorldPosition(vec());const c=s.index?.getWorldPosition(vec())||b;return a.lerp(b.clone().lerp(c,.30),.72)}
function chainAlong(chain,a,b,size,slack,t,held=false){
 const length=a.distanceTo(b);if(length<3){chain.count=0;return;}
 const dir=b.clone().sub(a);const bend=(held?Math.max(size*1.35,Math.min(22,length*.16)):Math.min(22,length*.16))*slack;
 const curve=new T.QuadraticBezierCurve3(a.clone(),a.clone().lerp(b,.5).add(vec(Math.sin(t*7)*bend*.2,-bend,bend*.22)),b.clone());
 curve.arcLengthDivisions=80;const actual=curve.getLength(),n=Math.min(180,Math.max(1,Math.ceil(actual/(size*.73))));
 chain.count=n;
 for(let i=0;i<n;i++){
  const u=(i+.5)/n,p=curve.getPointAt(u),tangent=curve.getTangentAt(u).normalize();
  tempObj.position.copy(p);tempObj.quaternion.setFromUnitVectors(Y,tangent);
  tempObj.quaternion.multiply(new T.Quaternion().setFromAxisAngle(Y,(i%2)*Math.PI/2+.18*Math.sin(t*5+i*.20)));
  tempObj.scale.setScalar(size);tempObj.updateMatrix();chain.setMatrixAt(i,tempObj.matrix);
 }
 chain.instanceMatrix.needsUpdate=true;
}
export function poseAt(s,t,w,h,rect,homeRig=null){
 const mobile=w<680,home=document.body.dataset.view==='home';
 const actual=homeRig?.metrics();const bodySize=actual?actual.bodySize:Math.min(mobile?142:190,h*.35,Math.max(105,h-rect.bottom-26));
 const x=actual?actual.x:mobile?clamp(rect.right-58,bodySize*.36,w-bodySize*.36):clamp(rect.right+bodySize*.57,bodySize*.36,w-bodySize*.36);
 const feet=actual?actual.feet:Math.min(h-15,rect.bottom+bodySize+10);
 const anchorX=actual?clamp(x-bodySize*.42,rect.left+22,rect.right-22):rect.right-(mobile?Math.min(150,rect.width*.42):55);
 const mirror=!!actual&&anchorX>x-bodySize*.17;
 return {bodySize,x,feet,w,h,mobile,home,anchorX,mirror,live:!!actual};
}
function markCrack(element,layout,rect){
 if(element.dataset.hookCracked)return;
 element.style.setProperty('--crack-x',((layout.anchorX-rect.left)/Math.max(1,rect.width)*100).toFixed(3)+'%');
 element.dataset.hookCracked='true';
}
export function timeline(s,t,layout,rect,element,livePalm=null,phaseName='gesture',realTime=0,phaseU=0){
 const {bodySize,x,feet,w,mobile,home,anchorX,mirror,live}=layout;
 const {actor,action,flipAction,mixer,model,hook,chain,shadow}=s;
 const fadeIn=ease(realTime/.14),fadeOut=phaseName==='flip'?1-ease(span(phaseU,.91,1)):1;
 s.canvas.style.opacity=String(live?1:Math.min(fadeIn,fadeOut));
 actor.visible=shadow.visible=!live;
 if(live){
  if(!livePalm)throw Error('Live actor is unavailable');
  palm.set(livePalm.x,-livePalm.y,24);
 }else{
  const ground=vec(x+16*(1-fadeIn),-feet,0);
  actor.position.copy(ground);actor.scale.setScalar(bodySize);actor.rotation.set(0,mobile?.10:.08,0);
  const isFlip=phaseName==='flip',weight=isFlip?ease(span(phaseU,0,.13)):0;
  action.time=clamp(t,0,action.getClip().duration-.001);action.setEffectiveWeight(1-weight);
  flipAction.time=Math.min(flipClip.duration-.001,phaseU*flipClip.duration);flipAction.setEffectiveWeight(weight);mixer.update(0);
  let leap=0;if(isFlip){const f=flipTransform(actor,ground,bodySize,phaseU);leap=f.lift/.29}
  actor.updateMatrixWorld(true);
  shadow.position.set(ground.x,ground.y+2,-12);shadow.scale.set(bodySize*.61*(1-.22*leap),bodySize*.105*(1-.22*leap),1);shadow.material.opacity=.9*(1-.46*leap);
  palm.copy(handPoint(s))
 }
 const reveal=ease(span(t,.84,1.10))*(1-ease(span(t,2.65,timing.stow)));
 const size=bodySize*.46*reveal,side=mirror?-1:1;
 // Follow the compositor's actual card edge, including slow frames.
 const cardOffset=element.getBoundingClientRect().bottom-rect.bottom;
 const attach=vec(anchorX,-(rect.bottom+cardOffset)+2,42);
 // The glass fractures only on physical contact, precisely at the same
 // anchor as the tip of the hook. Fallback notifications stay intact.
 if(phaseName==='gesture'&&t>=timing.catch)markCrack(element,layout,rect);

 const angleHeld=t<1.17?mix(Math.PI,2*Math.PI-1.15,ease(span(t,.94,1.17))):mix(-1.15,-Math.PI/2,ease(span(t,1.17,timing.cast)));
 const rotation=angle=>{const q=new T.Quaternion().setFromAxisAngle(Z,mirror?-angle:angle);if(mirror)q.multiply(new T.Quaternion().setFromAxisAngle(Y,Math.PI));return q};
 const holdQ=rotation(t>=timing.recover?mix(-Math.PI/2,-Math.PI,ease(span(t,timing.recover,timing.stow))):angleHeld);
 const hookQ=rotation(-Math.PI/2);
 const held=palm.clone().sub(grip.clone().multiplyScalar(size).applyQuaternion(holdQ));held.z+=3;
 const caught=attach.clone().sub(tip.clone().multiplyScalar(size).applyQuaternion(hookQ));
 hook.visible=phaseName==='gesture'&&reveal>.001;
 let propPos=held,propQ=holdQ,slack=0;
 if(t<timing.cast){propPos.z+=mix(-38,0,ease(span(t,.93,1.17)))}
 else if(t<timing.catch){
  const u=ease(span(t,timing.cast,timing.catch));propPos=held.clone().lerp(caught,u).add(vec(-side*Math.sin(Math.PI*u)*20,Math.sin(Math.PI*u)*25,8*Math.sin(Math.PI*u)));propQ=holdQ.clone().slerp(hookQ,u);slack=mix(.85,.06,u);
 }else if(t<timing.release){
  propPos=caught;propQ=hookQ;slack=.06;
 }else if(t<timing.recover){
  const u=ease(span(t,timing.release,timing.recover));propPos=caught.clone().lerp(held,u).add(vec(side*Math.sin(Math.PI*u)*16,-Math.sin(Math.PI*u)*24,0));propQ=hookQ.clone().slerp(holdQ,u);slack=mix(.06,.85,u);
 }else{
  propPos=held;propPos.z+=mix(0,-38,ease(span(t,timing.recover,timing.stow)));
 }
 hook.scale.setScalar(size);hook.quaternion.copy(propQ);hook.position.copy(propPos);
 socket.copy(propPos);
 if(hook.visible&&reveal>.35){const heldNow=t<timing.cast||t>=timing.recover;chainAlong(chain,socket,palm,Math.max(8,bodySize*.065),heldNow?.85:slack,t,heldNow)}else chain.count=0;
 s.canvas.dataset.origin=live?'scene-actor':'overlay-actor';s.canvas.dataset.realTime=realTime.toFixed(3);s.canvas.dataset.phase=phaseName!=='gesture'?phaseName:t<timing.cast?'draw':t<timing.catch?'cast':t<timing.release?'pull':t<timing.recover?'release':'stow';
 s.canvas.dataset.time=t.toFixed(3);
 s.canvas.dataset.links=String(chain.count);
 s.canvas.dataset.cardOffset=cardOffset.toFixed(2);
 s.canvas.dataset.grip=palm.toArray().map(n=>n.toFixed(1)).join(',');
 s.canvas.dataset.socket=socket.toArray().map(n=>n.toFixed(1)).join(',');
 if(live&&!hook.visible&&!chain.count){s.canvas.style.visibility='hidden'}else{s.canvas.style.visibility='';s.renderer.render(s.scene,s.camera)}
}
async function entrance({element,detail,getRect,playDefault,signal,onSettled}){
 const preview=detail.type==='hook.preview';
 function diagnosis(message){
  if(!preview)return;const m=element.querySelector('.notice-meta');if(m)m.textContent=message;element.dataset.hookMode='fallback';
 }
 function fallback(message){diagnosis(message);element.style.visibility='';return playDefault()}
 if(detail.tone==='error')return playDefault();
 if(failed)return fallback('3D не запустилась: WebGL2 или модель недоступны.');
 if(window.innerHeight<400)return fallback('Мало места для 3D-сцены. Увеличьте высоту окна.');
 if(document.hidden)return fallback('Вкладка скрыта. Повторите тест на активной вкладке.');
 let rect=getRect();element.style.visibility='hidden';
 if(!assets){
  await Promise.race([preload(),new Promise(r=>setTimeout(r,preview?12000:450))]);
  if(signal.aborted){element.style.visibility='';return}if(!assets)return fallback('3D-модель ещё не загрузилась. Нажмите «Хук» снова.')
 }
 if(signal.aborted){element.style.visibility='';return}
 clearTimeout(stageTimer);
 try{
  if(stage?.lost){stage.dispose();stage=null}
  stage ||= makeStage(true);
 }catch(e){failed=true;return fallback('Не удалось создать WebGL2-сцену. Проверьте аппаратное ускорение.')}
 const w=window.innerWidth,h=window.innerHeight;
 let homeRig=null;
 // Wait for the destination scene after a mutation and route change.
 const waitUntil=performance.now()+(preview?2400:650);
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 while(!signal.aborted&&performance.now()<waitUntil){
  if(!document.documentElement.dataset.routeTransition)homeRig=window.RitmVisual?.beginHook();
  if(homeRig)break;
  await new Promise(r=>setTimeout(r,35));
 }
 if(signal.aborted||window.RitmMotion?.enabled()===false){homeRig?.end();releaseLater();element.style.visibility='';return}
 // The meeting may be scrolled below the hero, or have no visible
 // character on a narrow guest screen. Use the overlay rig in that case.
 if(!homeRig&&detail.type==='meeting.message'){
  if(!stage.model){
   stage.dispose();stage=null;
   try{stage=makeStage(false)}catch{return fallback('Не удалось показать Босса.')}
  }
 }else if(!homeRig){releaseLater();return fallback('Босс ещё не готов или вне экрана. Повторите тест.')}
 const s=stage;
 try{
 rect=getRect();const layout=poseAt(s,0,w,h,rect,homeRig);
 if(layout.bodySize<(homeRig?55:105)||h<rect.bottom+125){homeRig?.end();releaseLater();return fallback('Мало места для 3D-сцены. Увеличьте высоту окна.')}
 const chair=homeRig?.kind==='chair',prep=homeRig?Math.min(homeRig.prep,chair?1.15:.58):0,recover=homeRig?Math.min(homeRig.recover,chair?.95:.58):0,flipDuration=chair?0:FLIP_SECONDS,total=prep+HOOK_SECONDS+flipDuration+recover;
 s.resize(w,h,layout,rect);if(s.action){s.action.reset().play();s.action.paused=true;s.action.setEffectiveWeight(1);s.flipAction.reset().play();s.flipAction.paused=true;s.flipAction.setEffectiveWeight(0)}
 element.style.transform='translate3d(0,'+(-(rect.bottom+21))+'px,0)';element.style.visibility='';
 document.body.append(s.canvas);element.dataset.hookMode='webgl';document.documentElement.dataset.hookNotice='active';window.RitmVisual?.theme();s.canvas.style.opacity='0';
 let raf=0,ended=false,started=0,cardAnimation=null,flipStarted=0,flipElapsed=0,returnStarted=0,returnElapsed=0,last=0;
 await new Promise(resolve=>{
  function finish(){
   if(ended)return;ended=true;cancelAnimationFrame(raf);signal.removeEventListener('abort',finish);
   document.removeEventListener('ritm:motion',mode);window.removeEventListener('resize',finish);document.removeEventListener('visibilitychange',hidden);document.removeEventListener('ritm:render',finish);
   cardAnimation?.cancel();element.style.transform='';element.style.visibility='';s.canvas.remove();s.action?.stop();s.flipAction?.stop();homeRig?.end();delete document.documentElement.dataset.hookNotice;window.RitmVisual?.theme();releaseLater();
   resolve();
  }
  function mode(){if(window.RitmMotion?.enabled()===false)finish()}
  function hidden(){if(document.hidden)finish()}
  function tick(now){
   if(signal.aborted||s.lost){if(s.lost)diagnosis('3D-сцена прервалась: потерян WebGL2-контекст.');finish();return}
   try{
   if(!started){
    started=now;last=now;
    // The card itself is compositor-driven. Even if a 3D frame is slow,
    // the notification is readable on schedule instead of waiting for a flip.
    const delay=prep+CARD_PULL_AT,settle=prep+CARD_SETTLED_AT,offset=-(rect.bottom+21);
    cardAnimation=element.animate([
     {transform:'translate3d(0,'+offset+'px,0)',offset:0},
     {transform:'translate3d(0,'+offset+'px,0)',offset:delay/settle,easing:'cubic-bezier(.42,0,.58,1)'},
     {transform:'translate3d(0,4px,0)',offset:(settle-.055)/settle,easing:'ease-out'},
     {transform:'translate3d(0,0,0)',offset:1}
    ],{duration:settle*1000,fill:'both'});
    cardAnimation.finished.then(()=>{if(!signal.aborted){markCrack(element,layout,rect);onSettled?.()}}).catch(()=>{});
   }
   const wall=(cardAnimation.playState==='finished'?now-started:(cardAnimation.currentTime??0))/1000,flipStart=prep+HOOK_SECONDS;
   let real,phaseName,u,t;
   if(wall<flipStart){real=wall;t=quickHookTime(clamp(real-prep,0,HOOK_SECONDS));phaseName=real<prep?'prepare':'gesture';u=phaseName==='prepare'?real/prep:0}
   else{
    // After the card has landed, give the trick enough rendered poses to
    // be legible even on a slower GPU. This no longer delays the notice.
    if(!flipStarted){flipStarted=now;flipElapsed=0;last=now}
    if(flipElapsed<flipDuration){
     flipElapsed=Math.min(flipDuration,flipElapsed+Math.min(.10,(now-last)/1000));
     real=flipStart+flipElapsed;phaseName='flip';u=flipElapsed/flipDuration;t=HOOK_END;
    }else{
     if(!returnStarted){returnStarted=now;returnElapsed=0;last=now}
     returnElapsed=Math.min(recover,returnElapsed+Math.min(.12,(now-last)/1000));
     real=flipStart+flipDuration+returnElapsed;phaseName=recover?'return':'flip';u=recover?returnElapsed/recover:1;t=HOOK_END;
    }
   }
   last=now;s.canvas.dataset.wallTime=wall.toFixed(3);

   const livePalm=homeRig?.sample(phaseName,t,u);if(homeRig&&!livePalm){finish();return}timeline(s,t,layout,rect,element,livePalm,phaseName,real,u);
   if(real>=total||now-started>12000){finish();return}
   }catch(e){console.warn('Hook animation interrupted',e);diagnosis('3D-сцена прервалась. Повторите тест.');finish();return}
   raf=requestAnimationFrame(tick);
  }
  signal.addEventListener('abort',finish,{once:true});window.addEventListener('resize',finish,{once:true});document.addEventListener('ritm:motion',mode);document.addEventListener('visibilitychange',hidden);
  raf=requestAnimationFrame(tick);
 });
 }catch(error){
  s.canvas.remove();homeRig?.end();releaseLater();delete document.documentElement.dataset.hookNotice;
  element.style.transform='';console.warn('Hook setup failed',error);
  return fallback('Не удалось запустить хук.')
 }
}
export function setupHookNotices(){
 if(!window.RitmNotifications||new URLSearchParams(location.search).get('render')==='cpu')return;
 window.RitmNotifications.setEntrance(entrance);
 // Preload the same mesh shared with the home scene, not another full model.
 if(window.RitmMotion?.enabled()!==false){
  const prepare=()=>preload().then(result=>{
   if(result&&!stage&&!failed&&window.RitmMotion?.enabled()!==false&&!document.hidden){
    try{stage=makeStage(true);stage.renderer.setSize(2,2,false);stage.renderer.compile(stage.scene,stage.camera);releaseLater()}catch(e){stage?.dispose();stage=null;failed=true}
   }
  });
  if(window.requestIdleCallback)requestIdleCallback(prepare,{timeout:1500});else setTimeout(prepare,250)
 }
}
