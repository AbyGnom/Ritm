// Pure controller shared by WebGL and fallback, independent of the scrolling ECG.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const points=[-.84,.48,-.42,.78];
export const WALK_STRIDE=.28;
export const WALK_DURATION=32/30;
export function laneGoal(progress,halfWidth){
 const p=clamp(progress,0,3),i=Math.floor(p),j=Math.min(i+1,3);
 const span=Math.min(2.35,halfWidth*.58);
 return lerp(points[i],points[j],ease(p-i))*span
}
export function createLocomotion(){
 let x=0,vel=0,yaw=0,direction=1,walking=false,initialized=false,still=0,turnDelay=0,spanPrev=0;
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
    const err=goal-x,maxV=scale*(Number.isFinite(explicitGoal)?.49:.43);
    const desired=clamp(err*4.4,-maxV,maxV);
    vel=lerp(vel,desired,1-Math.exp(-dt/.105));
    let delta=vel*dt;
    // Brake at the destination instead of bouncing to the other side.
    if(Math.sign(err)===Math.sign(delta)&&Math.abs(delta)>=Math.abs(err)){delta=err;vel=0}
    x+=delta;
    if(Math.abs(goal-x)<.012&&Math.abs(vel)<.055){x=goal;vel=0}
    if(Math.abs(vel)>.115||Math.abs(goal-x)>.075){walking=true;still=0}
    else if(walking){still+=dt;if(still>.14){walking=false;still=0}}
    if(Math.abs(vel)>.13){
     const dir=Math.sign(vel);
     if(dir!==direction){turnDelay+=dt;if(turnDelay>.09){direction=dir;turnDelay=0}}else turnDelay=0
    }else turnDelay=0;
    const desiredYaw=walking?direction*1.05:0;
    yaw=lerp(yaw,desiredYaw,1-Math.exp(-dt/(walking?.14:.18)));
   }
   const speed=Math.abs(vel);
   // Time advances from distance traveled. The stance stride was baked in Blender.
   const rate=walking?clamp(speed/(scale*WALK_STRIDE/WALK_DURATION*Math.max(.65,Math.abs(Math.sin(yaw)))),.12,1.9):1;
   return {x,goal,velocity:vel,walking,direction,yaw,rate}
  }
 }
}
