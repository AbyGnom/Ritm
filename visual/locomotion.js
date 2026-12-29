// Pure controller shared by WebGL and fallback, independent of the scrolling ECG.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const points=[-.84,.48,-.42,.78];
export const WALK_STRIDE=.28;
export const WALK_DURATION=32/30;
const offsets=[-1.6,.65,1.8,.75];
export function cameraShift(progress,mobile){
 if(!mobile)return 0;
 const p=clamp(progress,0,3),i=Math.floor(p);
 return lerp(offsets[i],offsets[Math.min(i+1,3)],ease(p-i))
}
export function laneGoal(progress,halfWidth){
 const p=clamp(progress,0,3),i=Math.floor(p),j=Math.min(i+1,3);
 const span=Math.min(2.35,halfWidth*.58);
 return lerp(points[i],points[j],ease(p-i))*span
}
export function createLocomotion(){
 let x=0,vel=0,yaw=0,direction=1,walking=false,initialized=false,still=0,spanPrev=0;
 return {
  tick(progress,halfWidth,scale,dt,on,explicitGoal){
   const goal=Number.isFinite(explicitGoal)?explicitGoal:laneGoal(progress,halfWidth);
   dt=clamp(dt,0,.1);
   const span=Number.isFinite(explicitGoal)?1:Math.min(2.35,halfWidth*.58);
   if(!initialized||!on){x=goal;vel=0;direction=1;yaw=0;walking=false;still=0;initialized=true;spanPrev=span}
   else{
    // Match position smoothly after orientation/resizing, not after a pulse peak.
    if(spanPrev>0&&Math.abs(span-spanPrev)>.008){x*=span/spanPrev;vel*=span/spanPrev}
    spanPrev=span;
    const err=goal-x,distance=Math.abs(err);
    if(distance>.012){walking=true;still=0}
    else if(walking&&(still+=dt)>.09)walking=false;
    const turn=distance>.012?Math.sign(err):0;
    yaw=lerp(yaw,turn*1.2,1-Math.exp(-dt/(turn?.125:.16)));
    if(Math.abs(yaw)>.015)direction=Math.sign(yaw);
    // Brake to a pivot before pushing off in the opposite direction.
    const limit=scale*Math.min(.43,1.9*WALK_STRIDE/WALK_DURATION*Math.abs(Math.sin(yaw)));
    const desired=clamp(err*5,-limit,limit);
    vel=clamp(lerp(vel,desired,1-Math.exp(-dt/.08)),-limit,limit);
    if(vel*yaw<0||!walking)vel=0;
    if(dt&&Math.abs(vel*dt)>=distance){vel=err/dt;x=goal}
    else x+=vel*dt;
   }
   const stride=scale*WALK_STRIDE*Math.abs(Math.sin(yaw));
   const rate=walking?(stride?Math.min(1.9,Math.abs(vel)*WALK_DURATION/stride):0):1;
   return {x,goal,velocity:vel,walking,direction,yaw,rate}
  }
 }
}
