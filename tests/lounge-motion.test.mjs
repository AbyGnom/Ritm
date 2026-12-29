import {quickHookTime,HOOK_SECONDS,HOOK_START,HOOK_END,CARD_PULL_AT,CARD_SETTLED_AT} from '../visual/hook-flip.js';
import assert from 'node:assert/strict';
import * as T from 'three';
import {CHAIR_X,CHAIR_SUPPORT,CHAIR_Z,TABLE_X,TABLE_Z,TABLE_TOP,GROUND_Y,PREP_SECONDS,RETURN_SECONDS,PLACE_END,RETURN_SEATED,chairRoot,standAnchor,tableTargets,setDownProgress,pickupProgress} from '../visual/lounge-motion.js';
for(const scale of [1.4,2.1,2.72]){
 const seated=new T.Vector3(CHAIR_X,CHAIR_SUPPORT-.045,CHAIR_Z).multiplyScalar(scale),ground=standAnchor(scale);
 assert.equal(ground.y,GROUND_Y*scale);
 assert(chairRoot(seated,scale,'prepare',0).position.distanceTo(seated)<1e-8);
 assert(chairRoot(seated,scale,'prepare',1).position.distanceTo(ground)<1e-8);
 assert(chairRoot(seated,scale,'return',0).position.distanceTo(ground)<1e-8);
 assert(chairRoot(seated,scale,'return',1).position.distanceTo(seated)<1e-8);
 for(const [phase,boundary] of [['prepare',PLACE_END],['return',RETURN_SEATED]]){
  const before=chairRoot(seated,scale,phase,boundary-1e-5),after=chairRoot(seated,scale,phase,boundary+1e-5);
  assert(before.position.distanceTo(after.position)<.001);assert(Math.abs(before.tilt-after.tilt)<.001);assert(Math.abs(before.roll-after.roll)<.001);
  for(let i=0;i<=120;i++){const f=chairRoot(seated,scale,phase,i/120);assert(f.position.toArray().every(Number.isFinite));assert(Math.abs(f.position.x-seated.x)<.11*scale);assert.equal(f.roll,0)}
 }
 const {phone,cup}=tableTargets(scale),center=new T.Vector3(TABLE_X,0,TABLE_Z).multiplyScalar(scale);
 for(const p of [phone,cup])assert(new T.Vector2(p.x-center.x,p.z-center.z).length()<.20*scale);
 assert(Math.abs(phone.y-(TABLE_TOP+.007)*scale)<1e-8);
 assert(Math.abs(cup.y-(TABLE_TOP+.058)*scale)<1e-8);
 assert(setDownProgress(0,'phone')===0&&setDownProgress(PLACE_END,'phone')===1&&setDownProgress(PLACE_END,'cup')===1);
 assert(pickupProgress(RETURN_SEATED,'cup')===0&&pickupProgress(1,'cup')===1&&pickupProgress(1,'phone')===1)
}
assert(PREP_SECONDS<1.2&&RETURN_SECONDS<1);
console.log('PASS chair: stable seat, smooth lean and planted standing anchor, both items on tabletop, no discontinuity between phases');

for(const [time,pose] of [[0,HOOK_START],[.34,1.41],[.57,1.69],[CARD_PULL_AT,1.76],[CARD_SETTLED_AT,2.24],[HOOK_SECONDS,HOOK_END]]){
 assert(Math.abs(quickHookTime(time)-pose)<1e-6);
}
for(let i=1;i<=1480;i++)assert(quickHookTime(i/1000)>=quickHookTime((i-1)/1000));
