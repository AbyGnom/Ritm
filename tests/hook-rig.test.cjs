const fs=require('node:fs'),assert=require('node:assert/strict');
function load(f){
 const b=fs.readFileSync(f);assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);
 const n=b.readUInt32LE(12);return {j:JSON.parse(b.toString('utf8',20,20+n)),b:b.subarray(28+n)};
}
function floats(glb,i){
 const {j,b}=glb,a=j.accessors[i],v=j.bufferViews[a.bufferView];assert.equal(a.componentType,5126);
 const stride={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];const s=(v.byteOffset||0)+(a.byteOffset||0);const out=[];
 for(let n=0;n<a.count;n++)for(let k=0;k<stride;k++)out.push(b.readFloatLE(s+n*(v.byteStride||stride*4)+k*4));
 return out;
}
const boss=load('visual/mascot.glb');
const clip=boss.j.animations.find(a=>a.name==='HookNotice');assert(clip);
assert.equal(boss.j.animations.length,19);
assert.equal(clip.channels.length,162);
const bones=['head','spine','handR','handL','forearmR','middle1R','thumb1R'];
for(const name of bones){
 const match=clip.channels.find(c=>boss.j.nodes[c.target.node].name.replace(/[^a-zA-Z0-9]/g,'')===name&&c.target.path==='rotation');assert(match,name);
 const keys=floats(boss,clip.samplers[match.sampler].output);assert(keys.every(Number.isFinite));
 assert(keys.length>=4*50);
 assert(Math.max(...keys)-Math.min(...keys)>.08,name);
}
const time=floats(boss,clip.samplers[0].input);assert(time.at(-1)>3.7&&time.at(-1)<4);
for(const c of clip.channels){assert(floats(boss,clip.samplers[c.sampler].output).every(Number.isFinite))}
const hook=load('visual/hook.glb'),link=load('visual/link.glb');
assert.equal(hook.j.materials.length,2);
assert(hook.j.materials.some(m=>m.name.includes('leather')));
assert(hook.j.meshes[0].primitives.every(p=>p.attributes.COLOR_0!=null));
assert(link.j.materials[0].pbrMetallicRoughness.metallicFactor>.8);
assert(link.j.meshes[0].primitives[0].attributes.COLOR_0!=null);
console.log('PASS 19 clips, 162 HookNotice tracks, finite sampled transforms, bone and leather surfaces, genuine steel-link asset');
