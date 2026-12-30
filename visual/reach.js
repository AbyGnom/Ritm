import {Vector3,Quaternion,MathUtils} from 'three';
const v=(...args)=>new Vector3(...args);
const world=bone=>bone.getWorldPosition(v());
function rotateWorld(bone,rotation){
 const parent=bone.parent.getWorldQuaternion(new Quaternion());
 bone.quaternion.premultiply(parent.clone().invert().multiply(rotation).multiply(parent));
 bone.updateMatrixWorld(true);
}
function aim(bone,tip,dir){
 const axis=world(tip).sub(world(bone)).normalize();
 rotateWorld(bone,new Quaternion().setFromUnitVectors(axis,dir.clone().normalize()));
}

// Apply after the glTF mixer. Restore the mixer pose first on the next frame,
// including unkeyed finger joints (Three may skip identical track values).
export function bindReach(model){
 const joints={};
 model.traverse(o=>{if(o.isBone)joints[o.name]=o});
 const {spine,head,upper_armL:upper,forearmL:lower,handL:hand,middle1L:knuckle}=joints;
 const fingers=['index','middle','ring','little'].map(f=>[1,2,3].map(i=>joints[f+i+'L']));
 const changed=[spine,head,upper,lower,hand,joints.upper_armR,...fingers.flatMap(f=>f.slice(0,2))];
 const saved=changed.map(()=>new Quaternion());
 let active=false;
 function restore(){
  if(!active)return;
  changed.forEach((b,i)=>b.quaternion.copy(saved[i]));
  active=false;
 }
 function pose({anchor,weight,grip,kind}){
  if(!weight)return;
  active=true;
  changed.forEach((b,i)=>saved[i].copy(b.quaternion));
  model.updateWorldMatrix(true,true);
  const target=world(anchor);
  const initialHand=hand.getWorldQuaternion(new Quaternion());
  const push=kind==='alarm'||kind==='portrait';
  const low=kind==='arcade'||kind==='prize';
  rotateWorld(spine,new Quaternion().setFromAxisAngle(v(.26,0,-1).normalize(),low?.21:.16));
  rotateWorld(head,new Quaternion().setFromAxisAngle(v(0,1,0),.63));
  rotateWorld(head,new Quaternion().setFromAxisAngle(v(1,0,0),low?.29:.12));
  rotateWorld(joints.upper_armR,new Quaternion().setFromAxisAngle(v(0,0,1),-.38));

  // Contact point is the base of the middle finger, not the wrist.
  const forward=kind==='arcade'?v(1,-.54,.59):v(1,push?-.34:kind==='ballot'?.14:low?-.2:0,kind==='trail'?-.54:.08);
  forward.normalize();
  if(weight<1){
   spine.quaternion.slerp(saved[0],1-weight);
   spine.updateMatrixWorld(true);
  }
  const wrist=world(hand);
  const end=target.clone().addScaledVector(forward,-wrist.distanceTo(world(knuckle)));
  // Interpolate the wrist in space so a folded elbow never switches quaternion
  // hemispheres mid-reach. Clear the side of the prop on the way in and out.
  wrist.lerp(end,weight);
  wrist.z+=.28*world(upper).distanceTo(world(lower))*Math.sin(Math.PI*weight);
  const shoulder=world(upper),elbow=world(lower);
  const a=shoulder.distanceTo(elbow),b=elbow.distanceTo(world(hand));
  const axis=wrist.sub(shoulder);
  const d=MathUtils.clamp(axis.length(),Math.abs(a-b)+1e-5,a+b-1e-5);
  axis.normalize();
  const along=(a*a-b*b+d*d)/(2*d);
  const restPole=elbow.clone().sub(shoulder);
  restPole.addScaledVector(axis,-restPole.dot(axis)).normalize();
  const pole=restPole.lerp(v(.4,-1,-.65),MathUtils.smoothstep(weight,0,.085));
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  const bend=axis.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  aim(upper,lower,bend);
  aim(lower,hand,shoulder.addScaledVector(axis,d).sub(world(lower)));
  aim(hand,knuckle,forward);
  // Roll the palm over a button, or around the front of a handle.
  const across=world(joints.index1L).sub(world(joints.little1L));
  const edge=push?v(0,0,1):v(0,-1,0);
  const normal=vec=>vec.addScaledVector(forward,-vec.dot(forward)).normalize();
  normal(across);normal(edge);
  const twist=Math.atan2(forward.dot(across.clone().cross(edge)),across.dot(edge));
  rotateWorld(hand,new Quaternion().setFromAxisAngle(forward,twist));
  const finalHand=hand.getWorldQuaternion(new Quaternion());
  const curl=push?v(0,-1,0):v(0,0,-1);
  for(const [first,second,third] of fingers){
   const amount=grip*(push?.28:kind==='trail'?.1:kind==='ballot'?.48:1);
   aim(first,second,forward.clone().lerp(curl,.65*amount));
   aim(second,third,forward.clone().lerp(curl,amount).addScaledVector(forward,-.52*amount));
  }
  if(weight<1)changed.forEach((bone,i)=>{
   if(bone!==hand&&bone!==spine&&bone!==lower&&bone!==upper)bone.quaternion.slerp(saved[i],1-weight);
  });
  // Blend wrist orientation in world space, independently of elbow swivel.
  if(weight<1)hand.quaternion.copy(lower.getWorldQuaternion(new Quaternion()).invert().multiply(initialHand.slerp(finalHand,weight)));
  model.updateMatrixWorld(true);
 }
 return {pose,restore};
}
