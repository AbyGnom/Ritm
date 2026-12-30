import assert from 'node:assert/strict';
import {Scene} from 'three';
import {makeVignette} from '../visual/vignettes.js';

const snapshot=scene=>{
 scene.updateMatrixWorld(true);
 const state=[];
 scene.traverse(o=>state.push(...o.matrixWorld.elements,Number(o.visible)));
 return state;
};
for(const name of ['alarm','portrait','arcade','ballot','trail','prize']){
 const scene=new Scene(),v=makeVignette(scene,name);
 assert.equal(scene.children.length,1);
 v.update(0,false);
 const still=snapshot(scene);
 for(let i=0;i<600;i++){
  const t=i/60;
  if(i===90||i===96)v.trigger(t);
  assert(Number.isFinite(v.update(t,true)));
  const pose=snapshot(scene);
  assert(pose.every(Number.isFinite),name);
  if(i===120)assert.notDeepEqual(pose,still);
 }
 v.update(10,false);
 assert.deepEqual(snapshot(scene),still,name+' should return to a stable reduced-motion pose');
}
for(const name of ['post-office','lounge','campfire','campfire-room']){
 const scene=new Scene();
 assert.equal(makeVignette(scene,name),null);
 assert.equal(scene.children.length,0);
}
console.log('PASS six interactive scenes, 3600 frames, reduced motion and existing scene isolation');
import {bindReach} from '../visual/reach.js';
import * as T from 'three';
import fs from 'node:fs';
import vm from 'node:vm';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const ctx={window:{}};
vm.runInNewContext(fs.readFileSync('js/mascot.model.js','utf8'),ctx);
for(const name of ctx.window.RitmMascotParts||[])vm.runInNewContext(fs.readFileSync('js/'+name,'utf8'),ctx);
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:4096,height:4096,close(){}});
const data=Buffer.from(ctx.window.RitmMascotGLB||ctx.window.RitmMascotChunks.join(''),'base64');
const {scene:model,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'');
const mixer=new T.AnimationMixer(model);
mixer.clipAction(animations.find(a=>a.name==='Idle')).play();
const rig=bindReach(model),actor=new T.Group();
actor.add(model);
const tip=model.getObjectByName('middle1L');
const at=o=>o.getWorldPosition(new T.Vector3());
for(const kind of ['portrait','prize','alarm','arcade','trail','ballot']){
 const scene=new Scene(),v=makeVignette(scene,kind);
 scene.add(actor);
 let max=0,frames=0,previous,step=0;
 for(let i=0;i<960;i++){
  if(i===240||i===250||i===482)v.trigger(i/60);
  const t=i/60,s=i<240?1.7:3;
  rig.restore();mixer.update(1/60);
  actor.rotation.y=v.update(t,true);
  actor.position.set(-.224*s,-.5*s,0);
  v.group.scale.setScalar(s);actor.scale.setScalar(s);
  rig.pose(v.reach);
  const localTip=at(tip).divideScalar(s);
  if(previous)step=Math.max(step,previous.distanceTo(localTip));
  previous=localTip;
  if(v.reach.weight===1){
   frames++;max=Math.max(max,at(tip).distanceTo(at(v.reach.anchor))/s);
  }
  assert(snapshot(scene).every(Number.isFinite));
 }
 console.log('PASS',kind,frames,'contact frames, max error',max.toFixed(5),'max step',step.toFixed(4));
 assert(step<.04,kind+' hand jumped by '+step);
 assert(frames>0);assert(max<.003,kind+' missed grip by '+max);
}
