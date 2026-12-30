import {bindReach} from './reach.js';
import {makeVignette} from './vignettes.js';
import {createPostOffice} from './post-office.js';
import * as T from 'three';
import {createMascot} from './mascot.js';
import {createCampfire,sipAmount,CAMP_CUP} from './campfire.js';
import {CHAIR_X,CHAIR_SUPPORT,CHAIR_Z,CHAIR_YAW,TABLE_X,TABLE_Z,TABLE_TOP,PLACE_END,RETURN_SEATED,tableTargets,setDownProgress,pickupProgress,armClearance} from './lounge-motion.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import palmBytes from './palm.glb';
let palmAsset;
function loadPalm(){
 return palmAsset||=(new Promise((resolve,reject)=>new GLTFLoader().parse(palmBytes.buffer.slice(palmBytes.byteOffset,palmBytes.byteOffset+palmBytes.byteLength),'',resolve,reject)));
}

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mat=(color,roughness=.85)=>new T.MeshStandardMaterial({color,roughness});
function rod(a,b,r,material,parent,r2=r){
 const d=b.clone().sub(a),m=new T.Mesh(new T.CylinderGeometry(r2,r,d.length(),10),material);
 m.position.copy(a).lerp(b,.5);m.quaternion.setFromUnitVectors(v(0,1,0),d.normalize());parent.add(m);return m
}
function sphere(radius,material,parent,x,y,z,sx=1,sy=1,sz=1){
 const mesh=new T.Mesh(new T.SphereGeometry(radius,20,12),material);mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);parent.add(mesh);return mesh
}
function lounge(parent,scale){
 const g=new T.Group();parent.add(g);g.scale.setScalar(scale);
 const teak=mat(0x9b7048,.8),frame=mat(0x34433a,.48),cushion=mat(0x80916a,.98),trim=mat(0xd0bd92),tableMat=mat(0xb58a60,.72),stone=mat(0x5c6e59,.85);
 function softBox(w,h,d,r,material,x,y,z,rx=0){
  const mesh=new T.Mesh(new RoundedBoxGeometry(w,h,d,4,r),material);mesh.position.set(x,y,z);mesh.rotation.x=rx;g.add(mesh);return mesh
 }
 // A low contemporary teak lounge chair, upholstered in muted sage.
 const cx=CHAIR_X;
 for(const sign of [-1,1]){
  const x=cx+sign*.31;
  rod(v(x,-.64,.25),v(x,-.44,.15),.026,frame,g);
  rod(v(x,-.64,-.25),v(x,-.45,-.20),.026,frame,g);
  rod(v(x,-.49,-.23),v(x,-.49,.23),.023,frame,g);
  rod(v(x,-.47,-.20),v(x,-.08,-.34),.023,frame,g);
  rod(v(x,-.24,-.26),v(x,-.24,.21),.023,teak,g);
  rod(v(x,-.49,.18),v(x,-.24,.18),.019,frame,g);
  softBox(.075,.037,.48,.015,teak,x,-.225,-.025);
 }
 softBox(.575,.044,.51,.020,teak,cx,-.565,.015);
 softBox(.57,.065,.48,.031,cushion,cx,-.530,.03);
 softBox(.52,.54,.085,.035,teak,cx,-.24,-.154,-.24);
 softBox(.48,.50,.075,.035,cushion,cx,-.23,-.102,-.24);
 // Fine upholstery piping, warm edge detail.
 for(const side of [-1,1])rod(v(cx+side*.263,-.501,-.17),v(cx+side*.263,-.501,.21),.006,trim,g);
 // Rotate the complete chair around the seat anchor; both hands face the nearby table.
 const chair=new T.Group();chair.position.set(CHAIR_X,0,CHAIR_Z);for(const part of [...g.children]){part.position.sub(chair.position);chair.add(part)}chair.rotation.y=CHAIR_YAW;g.add(chair);
 // Low round bistro table, large enough for both props but not a second UI.
 const top=new T.Mesh(new T.CylinderGeometry(.20,.20,.043,40),tableMat);top.position.set(TABLE_X,TABLE_TOP-.0215,TABLE_Z);g.add(top);
 const rim=new T.Mesh(new T.TorusGeometry(.195,.007,8,48),teak);rim.rotation.x=Math.PI/2;rim.position.set(TABLE_X,TABLE_TOP-.012,TABLE_Z);g.add(rim);
 rod(v(TABLE_X,-.625,TABLE_Z),v(TABLE_X,TABLE_TOP-.04,TABLE_Z),.033,frame,g,.024);
 const base=new T.Mesh(new T.CylinderGeometry(.105,.115,.037,32),frame);base.position.set(TABLE_X,-.63,TABLE_Z);g.add(base);
 // The sole palm is on the right, behind both the chair and table.
 const fallback=new T.Group();g.add(fallback);rod(v(.83,-.65,-.17),v(.78,.68,-.17),.058,teak,fallback,.035);
 loadPalm().then(({scene})=>{
  if(!g.parent||g.userData.disposed)return;
  const tree=scene.clone(true),size=1.77;tree.position.set(.65,-.65,-.30);
  tree.scale.setScalar(size);tree.rotation.y=.20;
  tree.traverse(o=>{if(o.isMesh){o.geometry=o.geometry.clone();o.material=o.material.clone();o.material.roughness=.94;o.material.envMapIntensity=.2}});
  fallback.visible=false;g.add(tree);g.dispatchEvent({type:'palm-ready'})
 }).catch(()=>{});
 return g
}

function makeProps(model,actor,camp=false){
 const phone=new T.Group(),coconut=new T.Group();actor.parent.add(phone,coconut);
 const caseMat=mat(0x263e31,.42),glass=mat(0x243b3d,.22),cameraMat=mat(0x121a18,.28);
 const box=(w,h,d,m,parent,x=0,y=0,z=0)=>{const a=new T.Mesh(new T.BoxGeometry(w,h,d,.0+1,1,1),m);a.position.set(x,y,z);parent.add(a);return a};
 box(.071,.125,.014,caseMat,phone);box(.063,.116,.002,glass,phone,0,0,-.008);
 box(.028,.031,.004,caseMat,phone,-.017,.041,.009);
 sphere(.008,cameraMat,phone,-.022,.047,.013,1,1,.26);
 sphere(.008,cameraMat,phone,-.010,.034,.013,1,1,.26);
 sphere(.004,mat(0xdac99b),phone,-.009,.049,.013,1,1,.2);
 if(camp){
  const enamel=mat(0x51736b,.34),rim=mat(0xe4ddbb,.42),drink=mat(0x6a3b20,.9);
  const mug=new T.Mesh(new T.CylinderGeometry(.055,.047,.093,24,1,true),enamel);mug.position.y=.0;coconut.add(mug);
  const bottom=new T.Mesh(new T.CylinderGeometry(.048,.048,.009,24),enamel);bottom.position.y=-.044;coconut.add(bottom);
  const mouth=new T.Mesh(new T.TorusGeometry(.053,.003,8,28),rim);mouth.rotation.x=Math.PI/2;mouth.position.y=.047;coconut.add(mouth);
  const liquid=new T.Mesh(new T.CircleGeometry(.051,24),drink);liquid.rotation.x=-Math.PI/2;liquid.position.y=.039;coconut.add(liquid);
  const handle=new T.Mesh(new T.TorusGeometry(.028,.006,8,24),enamel);handle.position.set(-.065,.001,0);coconut.add(handle);

  phone.visible=false;return {phone,coconut}
 }
 const husk=mat(0x89613d),shell=mat(0x55391f),cream=mat(0xf6e8c1),straw=mat(0xefb15d),umbrella=mat(0xe58448),umbrella2=mat(0xf5c686);
 sphere(.056,husk,coconut,0,0,0,1,.95,1);
 for(let i=0;i<10;i++){let a=i*Math.PI/5;rod(v(Math.cos(a)*.045,-.025,Math.sin(a)*.045),v(Math.cos(a)*.034,.036,Math.sin(a)*.034),.0025,shell,coconut)}
 sphere(.043,cream,coconut,0,.040,0,1,.13,1);sphere(.032,shell,coconut,0,.041,0,1,.11,1);
 rod(v(-.016,.043,0),v(-.026,.117,.012),.0032,straw,coconut);rod(v(-.026,.117,.012),v(-.043,.135,.013),.0032,straw,coconut);
 rod(v(.015,.043,-.004),v(.028,.137,-.006),.0022,ropeColor(),coconut);
 for(let i=0;i<8;i++){const a=i*Math.PI/4,b=a+Math.PI/4;
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute([.028,.137,-.006,.028+.045*Math.cos(a),.118,-.006+.045*Math.sin(a),.028+.045*Math.cos(b),.118,-.006+.045*Math.sin(b)],3));geo.computeVertexNormals();const m=new T.Mesh(geo,i%2?umbrella:umbrella2);m.material.side=T.DoubleSide;coconut.add(m)}
 function ropeColor(){return mat(0xe2c293)}
 return {phone,coconut}
}
function solveLimb(model,actor,upperName,lowerName,endName,target,poleLocal=null,avoidTorso=false){
 const upper=model.getObjectByName(upperName),lower=model.getObjectByName(lowerName),hand=model.getObjectByName(endName);
 if(!upper||!lower||!hand)return hand;
 const from=upper.getWorldPosition(v()),mid=lower.getWorldPosition(v()),end=hand.getWorldPosition(v());
 const dest=actor.localToWorld(target.clone()),l1=from.distanceTo(mid),l2=mid.distanceTo(end);
 const dir=dest.clone().sub(from),d=T.MathUtils.clamp(dir.length(),Math.abs(l1-l2)+.004,l1+l2-.004);dir.normalize();
 let bend=poleLocal?poleLocal.clone().applyQuaternion(actor.quaternion):mid.clone().sub(from);bend.addScaledVector(dir,-bend.dot(dir));if(bend.lengthSq()<1e-8)bend=v(0,-1,1);bend.normalize();
 const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a));const goal=from.clone().addScaledVector(dir,d),base=from.clone().addScaledVector(dir,a);let elbow=base.clone().addScaledVector(bend,h);
 if(avoidTorso){const localGoal=actor.worldToLocal(goal.clone());const score=p=>armClearance(actor.worldToLocal(p.clone()),localGoal);let best=score(elbow);if(best<.008){const tangent=dir.clone().cross(bend).normalize();let bestAngle=0;function candidate(angle){return base.clone().addScaledVector(bend,h*Math.cos(angle)).addScaledVector(tangent,h*Math.sin(angle))}for(let i=1;i<=18;i++){const angle=i*Math.PI/36;for(const sign of [-1,1]){const p=candidate(sign*angle),s=score(p);if(s>best){best=s;bestAngle=sign*angle;elbow=p}}if(best>=.008)break}if(best>=.008&&bestAngle){let lo=0,hi=Math.abs(bestAngle),sign=Math.sign(bestAngle);for(let i=0;i<8;i++){const mid=(lo+hi)/2;if(score(candidate(sign*mid))>=.008)hi=mid;else lo=mid}elbow=candidate(sign*hi)}}}
 function aim(bone,from,to){const q=new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q.multiply(bone.getWorldQuaternion(new T.Quaternion()))));bone.updateMatrixWorld(true)}
 aim(upper,mid.clone().sub(from),elbow.clone().sub(from));
 const mb=lower.getWorldPosition(v()),eb=hand.getWorldPosition(v());aim(lower,eb.sub(mb),from.clone().addScaledVector(dir,d).sub(mb));return hand
}
function solveArm(model,actor,side,target,pole=null,avoidTorso=false){return solveLimb(model,actor,'upper_arm'+side,'forearm'+side,'hand'+side,target,pole,avoidTorso)}
function restLeg(model,actor,side,target){const foot=model.getObjectByName('foot'+side);if(!foot)return;const rot=foot.getWorldQuaternion(new T.Quaternion());solveLimb(model,actor,'thigh'+side,'shin'+side,'foot'+side,target,v(0,0,1));foot.quaternion.copy(foot.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rot));foot.updateMatrixWorld(true)}
export function createWorkspaceMascot(){
 const el=document.querySelector('[data-workspace-boss]');if(!el)return null;
 let host=el,button=el.querySelector('button'),canvas=button.querySelector('canvas'),mode=el.dataset.workspaceBoss,dead=false,visible=true,raf=0,stamp=0,hookDriving=false,props=null,w=1,h=1;
 const camera=new T.PerspectiveCamera(42,1,.1,80);camera.position.set(0,0,6);camera.lookAt(0,0,0);camera.layers.enable(1);
 const scene=new T.Scene();
 const hemi=new T.HemisphereLight(0xffeed9,0x535846,1.35);scene.add(hemi);const key=new T.DirectionalLight(0xffe6cc,2.4);key.position.set(-4,4,8);scene.add(key);const front=new T.DirectionalLight(0xffefd9,.65);front.position.set(0,0,9);scene.add(front);const fill=new T.DirectionalLight(0xd6e9ff,1.35);fill.position.set(5,2,4);scene.add(fill);
 let renderer=null,ctx=null;
 try{if(new URLSearchParams(location.search).get('render')!=='cpu'){renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;renderer.setPixelRatio(Math.min(1.3,devicePixelRatio||1))}}catch{}
 if(!renderer){const replacement=canvas.cloneNode();canvas.replaceWith(replacement);canvas=replacement;ctx=canvas.getContext('2d')}
 let furniture=null,campScene=null,sceneClock=0,campClock=0,propStart=null,headRest=null,campLip=null,bleed=0,bleedX=0;
 const mail=mode==='post-office'&&renderer?createPostOffice(scene):null;
 const vignette=renderer?makeVignette(scene,mode):null;
 const tabletop=mail||vignette;
 let tabletopYaw=0,reachRig=null;
 if(tabletop){
  furniture=tabletop.group;
  camera.position.y=.95;camera.lookAt(0,0,0);
 }
 function updateTabletop(dt){
  if(vignette)tabletopYaw=vignette.update(sceneClock,enabled());
  if(!mail)return;
  const privacy=document.activeElement?.matches('#server-auth-form input[type=password],#external-code,#email-reset-password-form input[type=password]');
  tabletopYaw=mail.update(sceneClock,dt,enabled(),privacy);
  host.dataset.mailPose=privacy?'private':'welcome';
 }
 const room=mode==='campfire-room',camp=(mode==='campfire'||room)&&!!renderer,rest=(mode==='lounge'||camp)&&!!renderer,scaleFor=(hh,hw)=>tabletop?Math.min(hh*1.31,hw*1.12,3.3):Math.min(hh*(camp?1.12:rest?1.00:1.30),hw*(room?.49:camp?.70:rest?.65:1.55),camp?2.45:2.72);
 if(camp){camera.position.y=room?.85:-.28;camera.lookAt(0,-.28,0)}
 const options={hookChair:rest,kind:rest?'seat':'stand',pose:rest?'Sit':'Idle',scale:scaleFor,
  beforeMixer(){reachRig?.restore()},
  get pool(){
   if(vignette)return ['Idle'];
   if(rest)return ['Sit'];
   switch(document.body.dataset.view){
    case 'account':case 'guest':return ['Wave','Sway','LookAround'];
    case 'receipt':return ['Celebrate','Wave','Sway'];
    case 'create':case 'notifications':return ['LookAround','ScratchHead','Sway'];
    default:return ['RubBelly','Sway','ScratchHead']
   }
  },
  station:s=>rest?{kind:'seat',x:CHAIR_X*s,y:CHAIR_SUPPORT*s,z:CHAIR_Z*s}:{kind:'stand',x:vignette?-.224*s:mail?-.258*s:0,y:-.50*s,z:0},
  restTransform(actor){if(tabletop)actor.rotation.set(0,tabletopYaw,0,'YXZ');else if(rest)actor.rotation.set(0,CHAIR_YAW,0,'YXZ')},
  decorate(model,actor){if(vignette)reachRig=bindReach(model);if(rest){props=makeProps(model,actor,camp)}},
  poseProps(model,actor,state,t,hook,phase='',u=0){
   if(reachRig){
    if(!hook&&!hookDriving){
     reachRig.pose(vignette.reach);
     const state=vignette.reach.weight===1?'contact':vignette.reach.weight?'reach':'idle';
     if(host.dataset.handPose!==state)host.dataset.handPose=state;
    }
    return;
   }
   if(!props)return;
   const {phone,coconut}=props,scale=actor.scale.x;
   phone.visible=!camp;coconut.visible=true;phone.scale.setScalar(scale);coconut.scale.setScalar(scale);
   const targets=tableTargets(scale),pset=targets.phone,cset=camp?CAMP_CUP.clone().multiplyScalar(scale):targets.cup;
   const floorPhone=new T.Quaternion().setFromEuler(new T.Euler(Math.PI/2,0,.14));
   const floorCup=new T.Quaternion();
   const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
   actor.updateMatrixWorld(true);
   const adjust=(bone,from,to)=>{
    if(!bone||from.lengthSq()<1e-8||to.lengthSq()<1e-8)return;
    const delta=new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
    const world=delta.multiply(bone.getWorldQuaternion(new T.Quaternion()));
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(world));bone.updateMatrixWorld(true)
   };
   const bone=(n)=>model.getObjectByName(n);
   function orientHand(side,hand,long,normal,curl=true,gripAngles=[.26,.48]){
    const middle=bone('middle1'+side),index=bone('index1'+side),little=bone('little1'+side);
    if(!hand||!middle||!index||!little)return null;
    const wrist=hand.getWorldPosition(v());long.normalize();normal.addScaledVector(long,-normal.dot(long)).normalize();
    adjust(hand,middle.getWorldPosition(v()).sub(wrist),long.clone());
    const across=index.getWorldPosition(v()).sub(little.getWorldPosition(v()));
    let palm=long.clone().cross(across).normalize();if(palm.dot(normal)<0)palm.negate();
    const twist=Math.atan2(long.dot(palm.clone().cross(normal)),palm.dot(normal));
    const q=new T.Quaternion().setFromAxisAngle(long,twist);
    hand.quaternion.copy(hand.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q.multiply(hand.getWorldQuaternion(new T.Quaternion()))));hand.updateMatrixWorld(true);
    // Curl the individual phalanges toward the object instead of leaving
    // an open, flat hand with the phone floating above it.
    if(curl)for(const f of ['index','middle','ring','little'])for(let i=1;i<=2;i++){
     const a=bone(f+i+side),b=bone(f+(i+1)+side);if(!a||!b)continue;
     const dir=b.getWorldPosition(v()).sub(a.getWorldPosition(v())).normalize();
     const angle=gripAngles[i-1];
     const target=dir.clone().multiplyScalar(Math.cos(angle)).addScaledVector(normal,Math.sin(angle));adjust(a,dir,target)
    }
    const mid=middle.getWorldPosition(v());return wrist.lerp(mid,.77)
   }
   function held(){
    if(camp){
     const amount=state==='Sit'?sipAmount(campClock):0,bodyQ=actor.quaternion.clone(),head=bone('head'),rightAxis=v(1,0,0).applyQuaternion(bodyQ);
     // Head-local lip anchor sampled from the actual skinned facial surface.
     if(head){campLip ||= head.worldToLocal(actor.localToWorld(v(0,.514,.212)));const nod=new T.Quaternion().setFromAxisAngle(rightAxis,.065*amount);head.quaternion.copy(head.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(nod.multiply(head.getWorldQuaternion(new T.Quaternion()))));head.updateMatrixWorld(true);host.dataset.mascotHeadQuat=head.quaternion.toArray().map(n=>n.toFixed(7)).join(',')}
     const lip=head?head.localToWorld(campLip.clone()):actor.localToWorld(v(0,.514,.212));
     const tilt=-.50*amount,q=bodyQ.clone().multiply(new T.Quaternion().setFromAxisAngle(v(1,0,0),tilt)),sipQ=bodyQ.clone().multiply(new T.Quaternion().setFromAxisAngle(v(1,0,0),-.50));
     const rim=v(0,.047,-.053),grip=v(-.103,.026,-.043);
     const sipCenter=lip.clone().sub(rim.clone().multiplyScalar(scale).applyQuaternion(sipQ));
     const center=actor.localToWorld(v(-.207,.235,.215)).lerp(sipCenter,amount);center.z+=.025*scale*Math.sin(Math.PI*amount);
     const offset=grip.clone().multiplyScalar(scale).applyQuaternion(q),target=actor.worldToLocal(center.clone().add(offset));
     const right=solveArm(model,actor,'R',target,v(-1,-.28,.65),true),left=solveArm(model,actor,'L',v(.145,.147,.142),v(1,-.35,.8),true);
     orientHand('L',left,v(0,-.38,1).applyQuaternion(bodyQ),v(0,-1,-.15).applyQuaternion(bodyQ),false);
     actor.updateMatrixWorld(true);
     orientHand('R',right,v(0,-.63,.78).applyQuaternion(q),v(1,0,0).applyQuaternion(q),true,[.55,.76]);
     const wrist=right?.getWorldPosition(v())||actor.localToWorld(target.clone()),cup=wrist.clone().sub(offset);
     // Fold the thumb over the handle, with bounded local rotations.
     const thumb=bone('thumb1R'),thumb2=bone('thumb2R'),thumb3=bone('thumb3R');const thumbGoal=cup.clone().add(v(-.067,.029,.006).multiplyScalar(scale).applyQuaternion(q));
     for(const [a,b] of [[thumb,thumb2],[thumb2,thumb3]])if(a&&b){const from=b.getWorldPosition(v()).sub(a.getWorldPosition(v())).normalize(),to=thumbGoal.clone().sub(a.getWorldPosition(v())).normalize();const angle=from.angleTo(to),mix=Math.min(1,.68/Math.max(.001,angle));adjust(a,from,from.clone().lerp(to,mix))}
     host.dataset.campSip=amount.toFixed(3);host.dataset.campWristError=(wrist.distanceTo(center.clone().add(offset))/scale).toFixed(5);host.dataset.campLipError=(cup.clone().add(rim.clone().multiplyScalar(scale).applyQuaternion(q)).distanceTo(lip)/scale).toFixed(5);
     const elbow=bone('forearmR');if(elbow&&right){host.dataset.campArmClearance=armClearance(actor.worldToLocal(elbow.getWorldPosition(v())),actor.worldToLocal(wrist.clone())).toFixed(5)}
     return {p:v(),pq:new T.Quaternion(),c:cup,cq:q}
    }
    const shift=enabled()?.009*Math.sin(sceneClock*1.3):0;
    const left=solveArm(model,actor,'L',v(.19,.31+shift,.20)),right=solveArm(model,actor,'R',v(-.21,.235-shift,.17));
    actor.updateMatrixWorld(true);
    const forward=v(0,0,1).applyQuaternion(actor.quaternion),bodyUp=v(0,1,0).applyQuaternion(actor.quaternion);
    const head=bone('head')?.getWorldPosition(v())||actor.localToWorld(v(0,.46,.07));
    const wrist=left?.getWorldPosition(v())||actor.localToWorld(v(.19,.31,.20));
    const n=head.clone().sub(wrist).normalize();
    const long=bodyUp.clone().addScaledVector(n,-bodyUp.dot(n)).normalize();
    const palm=orientHand('L',left,long.clone(),n.clone())||wrist;
    const p=palm.clone().addScaledVector(n,.013*scale).addScaledVector(long,.020*scale);
    const pz=n.clone().negate(),px=long.clone().cross(pz).normalize();
    const pq=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(px,long,pz));
    const worldUp=v(0,1,0),cupLong=forward.clone().addScaledVector(worldUp,-forward.dot(worldUp)).normalize();
    const cw=right?.getWorldPosition(v())||actor.localToWorld(v(-.21,.235,.17));
    const cp=orientHand('R',right,cupLong,worldUp.clone())||cw;
    return {p,pq,c:cp.addScaledVector(worldUp,.040*scale).addScaledVector(forward,.01*scale),cq:new T.Quaternion()};
   }
   if(!hook){
    propStart=null;
    const head=bone('head');if(head){headRest ||= head.quaternion.clone();head.quaternion.copy(headRest);head.updateMatrixWorld(true)}const h=held();if(head&&!camp){const forward=v(0,0,1).applyQuaternion(actor.quaternion),up=v(0,1,0).applyQuaternion(actor.quaternion);const eye=head.getWorldPosition(v()).addScaledVector(up,.13*scale).addScaledVector(forward,.09*scale);const glance=state==='SitWave'?Math.sin(Math.PI*Math.min(1,t/1.8))**2:0;
    const gaze=h.p.clone().sub(eye).normalize().lerp(v(0,.08,1).normalize(),.64+.32*glance+(enabled()?.025*Math.sin(sceneClock*1.6):0)).normalize();const delta=new T.Quaternion().setFromUnitVectors(forward,gaze),world=delta.multiply(head.getWorldQuaternion(new T.Quaternion()));head.quaternion.copy(head.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(world));head.updateMatrixWorld(true);host.dataset.mascotHeadQuat=head.quaternion.toArray().map(n=>n.toFixed(7)).join(',')}phone.position.copy(h.p);coconut.position.copy(h.c);phone.quaternion.copy(h.pq);coconut.quaternion.copy(h.cq);
   }else{
    if(!propStart){
     host.dataset.leftArmMin='1';host.dataset.rightArmMin='1';const record=(obj,side)=>{const hand=bone('hand'+side),wrist=hand.getWorldPosition(v());return {p:obj.position.clone(),q:obj.quaternion.clone(),offset:obj.position.clone().sub(wrist),handQ:hand.getWorldQuaternion(new T.Quaternion())}};
     propStart={phone:camp?null:record(phone,'L'),cup:record(coconut,'R')};
    }
    function onTable(obj,p,q){obj.position.copy(p);obj.quaternion.copy(q)}
    function moveGrip(obj,side,stored,target,targetQ,a){
     const desired=stored.p.clone().lerp(target,a);const arc=Math.sin(Math.PI*a);desired.y+=.04*scale*arc;const forward=v(0,0,1).applyQuaternion(actor.quaternion);desired.addScaledVector(forward,scale*(side==='R'?.085:.035)*arc);
     const orientation=stored.q.clone().slerp(targetQ,a),delta=orientation.clone().multiply(stored.q.clone().invert()),offset=stored.offset.clone().applyQuaternion(delta);
     const wristTarget=desired.clone().sub(offset),localWrist=actor.worldToLocal(wristTarget.clone());
     // A wrist that approaches the belly must go around its front. The IK
     // elbow is then chosen on the same collision-free two-bone circle.
     const wristClear=armClearance(localWrist,localWrist);if(wristClear<.010){localWrist.z+=.010-wristClear;desired.copy(actor.localToWorld(localWrist.clone()).add(offset))}
     const hand=solveArm(model,actor,side,localWrist,v(side==='R'?-1:1,-.35,.8),true);
     if(!hand){onTable(obj,desired,orientation);return}
     const q=delta.multiply(stored.handQ.clone());hand.quaternion.copy(hand.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q));hand.updateMatrixWorld(true);
     const reached=hand.getWorldPosition(v()).add(offset);obj.position.copy(reached);obj.quaternion.copy(orientation);
     host.dataset[(side==='L'?'phone':'cup')+'ReachError']=(reached.distanceTo(desired)/scale).toFixed(4);const elbow=bone('forearm'+side);if(elbow){const clear=armClearance(actor.worldToLocal(elbow.getWorldPosition(v())),actor.worldToLocal(hand.getWorldPosition(v())));host.dataset[(side==='L'?'left':'right')+'ArmClearance']=clear.toFixed(5);const key=(side==='L'?'left':'right')+'ArmMin';if(clear<Number(host.dataset[key]||1)){host.dataset[key]=clear.toFixed(5);host.dataset[key+'Pose']=JSON.stringify({u,elbow:actor.worldToLocal(elbow.getWorldPosition(v())).toArray(),wrist:actor.worldToLocal(hand.getWorldPosition(v())).toArray()})}}
    }
    if(phase==='prepare'&&u<PLACE_END){
     const a=setDownProgress(u,'phone'),b=setDownProgress(u,'cup');
     if(!camp)moveGrip(phone,'L',propStart.phone,pset,floorPhone,a);moveGrip(coconut,'R',propStart.cup,cset,floorCup,b);
     host.dataset.loungePropPhase='placing';
    }else if(phase==='return'&&u>=RETURN_SEATED){
     const a=1-pickupProgress(u,'phone'),b=1-pickupProgress(u,'cup');
     if(!camp)moveGrip(phone,'L',propStart.phone,pset,floorPhone,a);moveGrip(coconut,'R',propStart.cup,cset,floorCup,b);
     host.dataset.loungePropPhase='picking-up';
    }else{
     if(phase==='return'&&u>RETURN_SEATED-.18){const a=ease((u-(RETURN_SEATED-.18))/.18);if(!camp)moveGrip(phone,'L',propStart.phone,pset,floorPhone,a);moveGrip(coconut,'R',propStart.cup,cset,floorCup,a)}onTable(phone,pset,floorPhone);onTable(coconut,cset,floorCup);host.dataset.loungePropPhase='on-table'
    }
   }
  }
 };

 const owner=host;
 const mascot=createMascot(scene,camera,owner,renderer?'webgl-workspace':'software',()=>0,new Float32Array(3),new Float32Array(1),new Float32Array(1),options);
 function enabled(){return window.RitmMotion?.enabled()!==false&&document.documentElement.dataset.uiMotion!=='reduced'}
 function draw(){if(renderer){campScene?.update(sceneClock,enabled());if(room&&campScene)host.dataset.avatarLoaded=String(campScene.occupants.filter(o=>o?.avatar?.ready).length);if(campScene?.pudge?.ready){host.dataset.pudgeSit=campScene.pudge.seatProgress.toFixed(3);host.dataset.pudgeHeadQuat=campScene.pudge.headQuat.map(n=>n.toFixed(7)).join(',')}renderer.render(scene,camera)}else if(ctx){ctx.clearRect(0,0,w,h);mascot.renderCPU(ctx,w,h)}mascot.box(w+2*bleedX,h+bleed)}
 function request(){if(!dead&&!hookDriving&&visible&&!document.hidden&&!raf)raf=requestAnimationFrame(tick)}
 function fit(){
  w=Math.max(1,button.clientWidth);h=Math.max(1,button.clientHeight);bleed=renderer?Math.min(96,Math.round(h*.38)):0;const r=button.getBoundingClientRect();bleedX=renderer&&rest?Math.max(0,Math.min(32,r.left-3,innerWidth-r.right-3)):0;canvas.style.left=-bleedX+'px';canvas.style.top=-bleed+'px';canvas.style.width=(w+2*bleedX)+'px';canvas.style.height=(h+bleed)+'px';camera.setViewOffset(w,h,-bleedX,-bleed,w+2*bleedX,h+bleed);camera.updateMatrixWorld(true);
  if(renderer)renderer.setSize(w+2*bleedX,h+bleed,false);else{canvas.width=w;canvas.height=h}
  if(camp&&!furniture){campScene=createCampfire(scene,()=>{if(!dead){host.dataset.pudgeReady=campScene?.pudge?.ready?'true':'false';draw();request()}},room);furniture=campScene.group;host.dataset.campReady='true';if(room){try{campScene.setOccupants(JSON.parse(host.dataset.avatarSeats||'[]'))}catch{}}}
  if(rest&&renderer&&!furniture){furniture=lounge(scene,1);furniture.addEventListener('palm-ready',()=>{if(!dead){host.dataset.palmReady='true';draw();request()}})}
  if(furniture){const hh=Math.tan(camera.fov*Math.PI/360)*camera.position.z;furniture.scale.setScalar(scaleFor(hh,hh*camera.aspect))}
  stamp=0;updateTabletop(0);mascot.update(0,0,0,enabled(),w<220);draw();positionInvites();request()
 }
 function tick(now){raf=0;if(dead||!visible||document.hidden||hookDriving)return;host.dataset.workspaceFrames=String((Number(host.dataset.workspaceFrames)||0)+1);const dt=stamp?Math.min(.08,(now-stamp)/1000):0;stamp=now;if(enabled()){sceneClock+=dt;if(camp)campClock+=dt}updateTabletop(dt);mascot.update(0,0,dt,enabled(),w<220);draw();if(enabled())request()}
 function greet(){if(hookDriving)return;if(vignette){if(enabled()){vignette.trigger(sceneClock);request()}return}if(mail&&enabled())mail.send(sceneClock);if(camp){if(enabled()&&!hookDriving&&sipAmount(campClock)<.01){campClock=Math.floor(campClock/8)*8+1.6;request()}return}if(mascot.click(enabled()))request()}
 function motion(){stamp=0;if(camp&&!enabled())campClock=0;request()}
 function ready(){fit()}
 function positionInvites(){
  if(!room)return;const controls=host.querySelectorAll('[data-camp-seat]');
  if(!renderer||!campScene){host.dataset.campCpu='true';return}
  delete host.dataset.campCpu;
  const r=host.getBoundingClientRect();campScene.group.updateMatrixWorld(true);
  for(const control of controls){const a=campScene.seats[Number(control.dataset.campSeat)]?.anchor;if(!a)continue;const point=a.clone();if(control.classList.contains('camp-member-label'))point.y=.25;const p=screen(campScene.group.localToWorld(point));control.style.left=Math.max(22,Math.min(r.width-22,p.x-r.left))+'px';control.style.top=Math.max(24,Math.min(r.height-24,p.y-r.top))+'px'}
 }
 function screen(p){const q=p.clone().project(camera),r=canvas.getBoundingClientRect();return {x:r.left+(q.x+1)*r.width*.5,y:r.top+(1-q.y)*r.height*.5}}
 const ro=new ResizeObserver(fit);ro.observe(button);
 const io=new IntersectionObserver(es=>{visible=es[0].isIntersecting;stamp=0;if(visible)request();else{cancelAnimationFrame(raf);raf=0}},{threshold:.05});io.observe(button);
 if(mail){document.addEventListener('focusin',request);document.addEventListener('focusout',request)}
 button.addEventListener('click',greet);owner.addEventListener('ritm:mascot-ready',ready);if(!renderer)document.addEventListener('ritm:mascot-asset',ready);document.addEventListener('ritm:motion',motion);document.addEventListener('visibilitychange',motion);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();mascot.contextLost();cancelAnimationFrame(raf);raf=0;host.dataset.mascotRenderer='context-lost'});
 function beginHook(){
  if(!renderer||dead||!visible||hookDriving)return null;const token=mascot.beginHook();if(!token)return null;
  function metrics(){const a=token.anchorWorld(),p=screen(a),top=screen(a.clone().add(v(0,token.bodyScale(),0)));return {x:p.x,feet:p.y,bodySize:Math.abs(p.y-top.y)}}
  const initial=metrics(),r=canvas.getBoundingClientRect();
  if(initial.x<15||initial.x>innerWidth-15||initial.feet<60||initial.feet>innerHeight-8||initial.bodySize<55){token.end();return null}
  hookDriving=true;cancelAnimationFrame(raf);raf=0;const top=r.top,left=r.left;let hookStamp=performance.now();
  return {prep:token.prep,recover:token.recover,kind:token.kind,metrics,sample(phase,t,u){
   const b=canvas.getBoundingClientRect();if(dead||!token.valid()||Math.abs(b.top-top)>25||Math.abs(b.left-left)>25)return null;
   // Keep the fire and companions moving while the main mixer is paused.
   const now=performance.now();
   if(enabled()&&!vignette)sceneClock+=Math.min(.08,(now-hookStamp)/1000);
   hookStamp=now;
   token.sample(phase,t,u);draw();return screen(token.palmWorld())
  },end(){token.end();hookDriving=false;stamp=0;request()}}
 }
 fit();
 return {theme:request,beginHook,rebind(){
  const target=document.querySelector('[data-workspace-boss]');if(!target||target.dataset.workspaceBoss!==mode||target.dataset.companyId!==owner.dataset.companyId)return false;
  if(target===host)return true;if(room){owner.dataset.avatarSeats=target.dataset.avatarSeats||'[]';try{campScene?.setOccupants(JSON.parse(owner.dataset.avatarSeats))}catch{}const next=target.querySelector('.camp-seat-controls'),old=owner.querySelector('.camp-seat-controls');if(next&&old)old.replaceWith(next);else if(next)owner.append(next);else old?.remove();const pages=target.querySelector('.camp-avatar-pages'),oldPages=owner.querySelector('.camp-avatar-pages');if(pages&&oldPages)oldPages.replaceWith(pages);else if(pages)owner.append(pages);else oldPages?.remove()}target.replaceWith(owner);host=owner;if(!hookDriving)fit();return true
 },destroy(){dead=true;if(mail){document.removeEventListener('focusin',request);document.removeEventListener('focusout',request)}cancelAnimationFrame(raf);ro.disconnect();io.disconnect();button.removeEventListener('click',greet);owner.removeEventListener('ritm:mascot-ready',ready);document.removeEventListener('ritm:mascot-asset',ready);document.removeEventListener('ritm:motion',motion);document.removeEventListener('visibilitychange',motion);if(furniture)furniture.userData.disposed=true;campScene?.destroy();mascot.destroy();scene.traverse(o=>{if(o.isMesh){o.geometry?.dispose();o.material?.dispose()}if(o.isSprite){o.material?.map?.dispose();o.material?.dispose()}});renderer?.dispose()}}
}
