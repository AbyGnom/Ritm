import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as T from 'three';
const ctx={window:{}};vm.runInNewContext(fs.readFileSync('js/mascot.model.js','utf8'),ctx);
if(ctx.window.RitmMascotParts){for(const name of ctx.window.RitmMascotParts)vm.runInNewContext(fs.readFileSync('js/'+name,'utf8'),ctx);ctx.window.RitmMascotGLB=ctx.window.RitmMascotChunks.join('')}
globalThis.window={RitmMascotGLB:ctx.window.RitmMascotGLB,RitmMascotAssets:{sprites:{}}};
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:4096,height:4096,close(){}});
globalThis.document={createElement(type){
 assert.equal(type,'canvas');
 return {width:128,height:128,getContext(){return {createRadialGradient(){return {addColorStop(){}}},fillRect(){}}}};
},dispatchEvent(){}};
const {createMascot}=await import('../visual/mascot.js');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,3.3,.1,95);
camera.position.set(0,-.50,9.73);camera.lookAt(0,-1.22,0);camera.updateMatrixWorld(true);
const raw=fs.readFileSync('visual/blender-mesh.bin'),d=JSON.parse(fs.readFileSync('visual/blender-mesh.json','utf8'));
const c=new Float32Array(raw.buffer,raw.byteOffset+d.centers.offset,d.centers.count),dx=new Float32Array(d.rings),dz=new Float32Array(d.rings);
const lookup=x=>Math.max(0,Math.min(d.rings-1,Math.round((x-d.start)/(d.end-d.start)*(d.rings-1))));
const story=new EventTarget();story.dataset={};
const actor=createMascot(scene,camera,story,'webgl-blender-mesh',lookup,c,dx,dz);
let ready=false;
story.addEventListener('ritm:mascot-ready',()=>ready=true);
for(let i=0;i<100&&!ready;i++)await new Promise(r=>setTimeout(r,25));
assert.equal(story.dataset.mascotRenderer,'webgl-rig');
assert.equal(story.dataset.mascotBones,'54');
const body=scene.children[0],shadow=scene.children[1];
const mesh=body.getObjectByProperty('isSkinnedMesh',true);assert(mesh?.skeleton?.bones.length===54);
assert.equal(mesh.skeleton.bones.filter(b=>/^(index|middle|ring|little|thumb)[123][LR]$/.test(b.name)).length,30);
assert.equal(mesh.skeleton.bones.filter(b=>/^twist(Mid|End)[LR]$/.test(b.name)).length,4);
let states=new Set(),phases=new Set(),frames=0;
const fps=60,run=(p,n)=>{for(let i=0;i<n;i++){
 camera.position.x=p*13.8;camera.lookAt(p*13.8,-1.22,0);camera.updateMatrixWorld(true);
 actor.update(p,p,1/fps,true,false);scene.updateMatrixWorld(true);actor.box(1320,452);
 assert(body.position.toArray().every(Number.isFinite));
 for(const bone of mesh.skeleton.bones)assert(bone.matrixWorld.elements.every(Number.isFinite));
 states.add(story.dataset.mascotState);phases.add(story.dataset.mascotPhase);frames++;
 if(story.dataset.mascotDepth==='foreground-pass')assert(mesh.layers.isEnabled(1)&&!mesh.layers.isEnabled(0));else assert(mesh.layers.isEnabled(0));
 assert(body.visible&&shadow.visible);
}};
function slide(from,to){for(let i=0;i<65;i++)run(from+(to-from)*i/65,1);run(to,420)}
function state(...names){assert(names.includes(story.dataset.mascotState),JSON.stringify(story.dataset))}
function verifyHook(){
 const initial=body.position.clone(),oldYaw=body.rotation.y;
 const original=mesh.skeleton.bones.map(b=>b.quaternion.clone());
 const perf=actor.beginHook();assert(perf&&perf.valid());
 for(const [phase,t,u] of [['prepare',0,0],['prepare',0,.5],['prepare',0,1],['gesture',.25,0],['gesture',.47,0],['gesture',1.8,0],['gesture',3.84,0],['return',3.85,.5],['return',3.85,1]]){
  assert(perf.sample(phase,t,u));assert.equal(body.position.x,initial.x);assert.equal(body.position.z,initial.z);assert(perf.palmWorld().toArray().every(Number.isFinite));
 }
 for(let j=0;j<=24;j++){
  const u=j/24;assert(perf.sample('flip',2.87,u));assert.equal(body.position.x,initial.x);
  assert(body.position.toArray().every(Number.isFinite));assert(body.quaternion.toArray().every(Number.isFinite));
  assert.equal(perf.anchorWorld().x,initial.x);assert.equal(perf.anchorWorld().z,initial.z);
 }
 perf.end();assert(!perf.valid());assert(body.position.distanceTo(initial)<1e-8);assert(Math.abs(body.rotation.y-oldYaw)<1e-8);
 mesh.skeleton.bones.forEach((b,i)=>assert(Math.abs(Math.abs(b.quaternion.dot(original[i]))-1)<1e-5));
}

run(0,20);state('Sit');verifyHook();
const firstBody=body.position.clone();
actor.click(true);run(0,30);state('SitWave');
slide(0,1);state('Lean','LeanWave');verifyHook();assert.equal(story.dataset.mascotContact,'lean');assert.equal(scene.children.length,2);
console.log('Lean bone',mesh.skeleton.bones.filter(b=>/hand/i.test(b.name)).map(b=>[b.name,b.getWorldPosition(new T.Vector3()).toArray()]));
actor.click(true);run(1,30);state('LeanWave');
slide(1,2);state('Sit','SitWave','SitBelly');verifyHook();
actor.click(true);run(2,30);state('SitWave','SitBelly');
slide(2,3);state('Idle','Celebrate','LookAround','RubBelly');verifyHook();
slide(3,0);state('Sit','SitBelly','SitWave');
assert(Math.abs(body.position.x-firstBody.x)<.015);
// Rapid reversing navigation, then a confirmed stop, cannot strand the actor in an unfinished transition.
for(let i=0;i<400;i++)run(1.5+1.5*Math.sin(i*.05),1);
run(2,600);state('Sit','SitBelly','SitWave');assert.equal(story.dataset.mascotChapter,'3');
// Click during a transfer is queued, then mapped to the destination's pose.
for(let i=0;i<60;i++)run(2-i/60,1);actor.click(true);run(1,370);
assert(['Lean','LeanWave'].includes(story.dataset.mascotState));
actor.update(0,0,1/fps,false,false);state('Sit');assert.equal(story.dataset.mascotPhase,'station');
for(const n of ['Sit','SitWave','StandUp','Walk','LeanIn','Lean','LeanOut','SitDown','Celebrate'])assert(states.has(n),n);
assert(phases.has('travel')&&phases.has('depart')&&phases.has('arrive'));
// Interrupt a stride, restore the exact bone pose, then finish the route.
run(1,90);state('Walk');verifyHook();run(1,420);state('Lean','LeanWave');
const {cameraShift}=await import('../visual/locomotion.js');
actor.update(0,0,1/fps,false,true);
const lane=body.position.x-cameraShift(0,true);
for(let i=0;i<25;i++){
 const p=i/24;
 actor.update(p,1,1/fps,true,true);
 assert(Math.abs(body.position.x-13.8*p-cameraShift(p,true)-lane)<1e-5,'mobile stand-up stays in frame');
}
actor.destroy();assert.equal(scene.children.length,0);
console.log('PASS',frames,'frames: real GLB/54-bone mixer, four contact stations, authored transitions, reactions, rapid reversal, static mode (no GPU pixels)');
