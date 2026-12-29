import * as T from 'three';
import data from './hook-flip.clip.js';
export const flipClip=T.AnimationClip.parse(data);
export const HOOK_START=.65,HOOK_END=2.87;
export const FLIP_SECONDS=1.18;
export const HOOK_SECONDS=1.48;
export const CARD_PULL_AT=.61,CARD_SETTLED_AT=.94;
const keys=[[0,HOOK_START],[.07,.78],[.34,1.41],[.57,1.69],[CARD_PULL_AT,1.76],[CARD_SETTLED_AT,2.24],[1.00,2.33],[1.25,2.64],[HOOK_SECONDS,HOOK_END]];
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>x*x*(3-2*x);
// Monotone cubic interpolation preserves the contact beats and avoids
// abrupt speed changes at the boundaries of the authored gesture.
const slopes=keys.slice(1).map(([t,y],i)=>(y-keys[i][1])/(t-keys[i][0]));
const tangent=keys.map((_,i)=>i&&i<slopes.length?2/(1/slopes[i-1]+1/slopes[i]):0);
export function quickHookTime(t){
 if(t<=0)return HOOK_START;
 for(let i=1;i<keys.length;i++){const [a,x]=keys[i-1],[b,y]=keys[i];if(t<=b){
   const u=(t-a)/(b-a);
   return x+(y-x)*smooth(u)+(b-a)*u*(1-u)*((1-u)*tangent[i-1]-u*tangent[i])
  }}
 return HOOK_END
}
// Rotate around the belly/hips, rather than around the shoes. The torso stays
// on the same lateral/depth anchor; a parabolic jump lifts the pivot and
// the authored bent-knee pose tucks during the fastest part of the rotation.
const axis=new T.Vector3(1,0,0);
export function flipTransform(actor,base,scale,u){
 u=clamp(u);
 const flight=clamp((u-.29)/(.88-.29));
 const angle=-2*Math.PI*smooth(flight),lift=.29*4*flight*(1-flight);
 const q=new T.Quaternion().setFromAxisAngle(axis,angle);
 const pivot=new T.Vector3(0,scale*.43,0);
 actor.quaternion.copy(q);
 actor.position.copy(base).add(pivot).sub(pivot.clone().applyQuaternion(q));
 actor.position.y+=scale*lift;
 if(u>=1){actor.position.copy(base);actor.rotation.set(0,0,0)}
 return {flight,lift,angle};
}
