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
