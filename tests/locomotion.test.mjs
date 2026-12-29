import assert from 'node:assert/strict';
import {createLocomotion,laneGoal,WALK_DURATION,WALK_STRIDE} from '../visual/locomotion.js';
const c=createLocomotion(),dt=1/60,W=8.5,S=2.86;
let a=c.tick(0,W,S,dt,true);
assert.equal(a.x,laneGoal(0,W));assert.equal(a.walking,false);
let last=a.x,turns=0,sign=1,frames=0;
function sample(p){
 a=c.tick(p,W,S,dt,true);
 assert(Number.isFinite(a.x)&&Number.isFinite(a.velocity)&&Number.isFinite(a.yaw));
 assert(Math.abs(a.x-last)<=S*.43*dt+1e-6);
 if(a.walking&&a.direction!==sign){turns++;sign=a.direction}
 last=a.x;frames++;
}
for(let i=0;i<80;i++)sample(i/80);
for(let i=0;i<360;i++)sample(1);
assert(Math.abs(a.x-laneGoal(1,W))<.015);assert.equal(a.walking,false);assert.equal(turns,0);
for(let i=0;i<75;i++)sample(1+i/75);
for(let i=0;i<350;i++)sample(2);
assert(Math.abs(a.x-laneGoal(2,W))<.015);assert.equal(a.walking,false);assert.equal(turns,1);
for(let i=0;i<150;i++)sample(2+.001*Math.sin(i*.65));
assert.equal(a.walking,false);assert.equal(turns,1);
for(let i=0;i<75;i++)sample(2+i/75);
for(let i=0;i<350;i++)sample(3);
assert.equal(a.walking,false);assert.equal(turns,2);
assert(Math.abs(a.x-laneGoal(3,W))<.015);
// Rapid scroll reversals and direct jump remain bounded.
for(let i=0;i<600;i++)sample(1.5+1.5*Math.sin(i*.028));
for(let i=0;i<450;i++)sample(0);
assert.equal(a.walking,false);assert(Math.abs(a.x-laneGoal(0,W))<.015);
a=c.tick(3,2.4,2.1,dt,false);assert.equal(a.x,laneGoal(3,2.4));assert.equal(a.walking,false);assert.equal(a.yaw,0);
for(const fps of [15,30,60,120]){
 const walk=createLocomotion(),dt=1/fps;
 let prev=walk.tick(0,W,S,dt,true,-2);
 for(let i=0;i<fps*6;i++){
  const m=walk.tick(0,W,S,dt,true,i<fps?2:-2);
  assert(m.velocity*m.yaw>=0,'never walk backwards through a turn');
  if(m.walking){
   const projected=S*WALK_STRIDE/WALK_DURATION*Math.abs(Math.sin(m.yaw))*m.rate;
   assert(Math.abs(Math.abs(m.x-prev.x)-projected*dt)<1e-6);
   assert(m.rate<=1.9);
  }
  prev=m;
 }
 assert(!prev.walking&&Math.abs(prev.x+2)<.012);
}
console.log('PASS',frames,'locomotion frames: bounded speed, settled stops, no direction bounce from tiny scroll noise, rapid reversals, reduced motion');
