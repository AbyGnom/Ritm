import * as T from 'three';
export const GROUND_Y=-.65;
export const CHAIR_X=-.55;
export const CHAIR_SUPPORT=-.455;
export const CHAIR_Z=.18;
// A three-quarter lounge chair faces the side table, so neither arm
// needs to reach across the belly. Body pitch is forward only, never roll.
export const CHAIR_YAW=.58;
const sin=Math.sin(CHAIR_YAW),cos=Math.cos(CHAIR_YAW);
export function chairPoint(x,y,z,scale=1){return new T.Vector3(CHAIR_X+x*cos+z*sin,y,CHAIR_Z-x*sin+z*cos).multiplyScalar(scale)}
const table=chairPoint(.055,-.27,.36);
export const TABLE_X=table.x,TABLE_Z=table.z,TABLE_TOP=table.y;
export const PREP_SECONDS=1.13,RETURN_SECONDS=.94;
export const PLACE_END=.43,RETURN_SEATED=.62;
const clamp=t=>Math.max(0,Math.min(1,t));
export const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
export function standAnchor(scale){return new T.Vector3(CHAIR_X,GROUND_Y,CHAIR_Z+.205).multiplyScalar(scale)}
export function chairRoot(initialPosition,scale,phase,u){
 u=clamp(u);const ground=standAnchor(scale);
 const leaned=initialPosition.clone().add(new T.Vector3(sin*.050*scale,0,cos*.050*scale));let p,tilt,yaw;
 if(phase==='prepare'){
  if(u<PLACE_END){const t=ease(u/PLACE_END);p=initialPosition.clone().lerp(leaned,t);tilt=.14*t;yaw=CHAIR_YAW}
  else{const a=ease((u-PLACE_END)/(1-PLACE_END));p=leaned.clone().lerp(ground,a);tilt=.14*(1-a);yaw=CHAIR_YAW*(1-a)}
 }else if(phase==='return'){
  if(u<RETURN_SEATED){const a=ease(u/RETURN_SEATED);p=ground.clone().lerp(leaned,a);tilt=.14*a;yaw=CHAIR_YAW*a}
  else{const a=ease((u-RETURN_SEATED)/(1-RETURN_SEATED));p=leaned.clone().lerp(initialPosition,a);tilt=.14*(1-a);yaw=CHAIR_YAW}
 }else{p=ground;tilt=0;yaw=0}
 return {position:p,tilt,yaw,roll:0}
}
export function tableTargets(scale){
 return {phone:chairPoint(.145,TABLE_TOP+.007,.28,scale),cup:chairPoint(-.075,TABLE_TOP+.058,.31,scale)}
}
export function setDownProgress(u,side){const p=u/PLACE_END,offset=side==='phone'?0:.13;return ease((p-offset)/(.94-offset))}
export function pickupProgress(u,side){const p=(u-RETURN_SEATED)/(1-RETURN_SEATED),offset=side==='cup'?0:.12;return ease((p-offset)/(.94-offset))}
// Conservative torso surface measured from the supplied skinned mesh in Sit.
// Forearm center lines require another .025 model units of clearance.
const TORSO_FRONT=[
 [.09,.15,.15,.15,.17,.16,.15,.14,.09],
 [.08,.16,.18,.20,.20,.20,.18,.15,.08],
 [.07,.16,.18,.20,.20,.20,.18,.15,.06],
 [.03,.14,.17,.19,.20,.19,.17,.14,.03],
 [.07,.12,.16,.17,.17,.17,.16,.12,.07],
 [.08,.11,.15,.15,.14,.16,.15,.11,.08],
 [.00,.09,.15,.15,.13,.15,.15,.09,.00]
];
function frontAt(x,y){
 if(Math.abs(x)>.205||y<.10||y>.40)return null;
 const gx=clamp((x+.20)/.40)*8,gy=clamp((y-.10)/.30)*6;
 const ix=Math.floor(gx),iy=Math.floor(gy),ax=gx-ix,ay=gy-iy;
 const r=TORSO_FRONT[iy],s=TORSO_FRONT[Math.min(6,iy+1)],j=Math.min(8,ix+1);
 return (r[ix]*(1-ax)+r[j]*ax)*(1-ay)+(s[ix]*(1-ax)+s[j]*ax)*ay
}
export function armClearance(elbow,wrist){
 let min=1;
 for(let i=0;i<=12;i++){const p=elbow.clone().lerp(wrist,i/12),front=frontAt(p.x,p.y);if(front!==null)min=Math.min(min,p.z-front-.025)}
 return min
}
