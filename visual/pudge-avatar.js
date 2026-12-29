
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
let promise;
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
function load(){
 return promise||=(new GLTFLoader().loadAsync(new URL('assets/pudge-rig.glb?v=3',document.baseURI).href)).catch(e=>{promise=null;throw e})
}
// The supplied single-mesh model was projected from the provided reference,
// reduced, and rebound to 16 joints. No remote asset or texture is needed.
export function createPudgeAvatar(parent,onReady){
 const root=new T.Group();root.scale.setScalar(1.09);parent.add(root);let model,bones={},start=null,dead=false,seatProgress=0;
 const pose=(t,motion)=>{
  if(!model)return;
  start??=t;
  if(!motion)start=t-1.15;
  const progress=motion?smooth((t-start)/1.15):1;seatProgress=progress;
  const idle=motion?Math.max(0,t-start-1.15):0,breath=Math.sin(idle*1.6),settle=Math.sin(Math.PI*progress);
  root.rotation.set(0,-.70,0);root.position.set(.80,-.69-.077*progress,.35-.145*progress);
  // Each leg follows its own stance. The source mesh has asymmetrical feet.
  bones.ThighR.rotation.set(-1.16*progress,0,.03*progress);
  bones.ShinR.rotation.set(1.16*progress,0,0);
  bones.FootR.rotation.set(0,0,-.03*progress);
  bones.ThighL.rotation.set(-.88*progress,0,-.025*progress);
  bones.ShinL.rotation.set(.88*progress,0,0);
  bones.FootL.rotation.set(0,0,.025*progress);
  // Hip sits back first, spine leans forward to balance, then returns upright.
  bones.Pelvis.rotation.x=.025*settle;
  bones.Spine.rotation.x=.11*settle+.012*breath;
  bones.Chest.rotation.x=-.04*settle+.010*breath;
  bones.Head.rotation.set(-.025+.035*Math.sin(idle*.85),-.09-.075*Math.sin(idle*.52),.018*Math.sin(idle*.63));
  // Hands keep their attached fantasy props; rotate the upper arms slightly
  // inward, without swinging the weapons through the torso.
  bones.UpperArmR.rotation.set(-.055*progress+.018*breath,0,.28*progress);
  bones.ForearmR.rotation.set(-.075*progress,0,.025*progress);
  bones.HandR.rotation.set(.02*progress,0,0);
  bones.UpperArmL.rotation.set(-.045*progress-.015*breath,0,-.22*progress);
  bones.ForearmL.rotation.set(-.07*progress,0,-.025*progress);
  bones.HandL.rotation.set(.025*progress,0,0);
  root.updateMatrixWorld(true)
 };
 load().then(g=>{
  if(dead)return;model=clone(g.scene);root.add(model);model.traverse(o=>{if(o.isMesh){o.geometry=o.geometry.clone();o.material=o.material.clone();o.material.roughness=.91;o.material.side=T.DoubleSide;o.material.envMapIntensity=.18;o.frustumCulled=false}if(o.isBone)bones[o.name]=o});onReady?.()
 }).catch(()=>{root.userData.failed=true;onReady?.()});
 return {root,update(t,motion){pose(t,motion)},destroy(){dead=true;model?.traverse(o=>{if(o.isMesh){o.geometry?.dispose();o.material?.dispose()}});root.removeFromParent()},get ready(){return !!model},get seatProgress(){return seatProgress},get headQuat(){return bones.Head?.quaternion.toArray()||[0,0,0,1]}}
}
