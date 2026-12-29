const assert=require('node:assert/strict');
const {cues,typeOf,schedule}=require('../js/notification-sound.js');
assert.equal(typeOf({type:'chat.announcement',tone:'neutral'}),'announcement');
assert.equal(typeOf({type:'chat.message',tone:'neutral'}),'message');
for(const t of ['success','neutral','warning','error'])assert.equal(typeOf({tone:t}),t);
const createParam=()=>({setValueAtTime(){},exponentialRampToValueAtTime(){}});
for(const [kind,cue] of Object.entries(cues)){
 const starts=[],stops=[];
 const ctx={currentTime:1,createOscillator(){return {frequency:createParam(),connect(){},disconnect(){},start(t){starts.push(t)},stop(t){stops.push(t)}}},createGain(){return {gain:createParam(),connect(){},disconnect(){}}}};
 const voices=schedule(ctx,{},kind,1);
 assert.equal(voices.length,cue.length*2);
 assert(starts.every(t=>t>=1));assert(stops.every(t=>t<1.6));
 assert(cue.every(p=>p.g<=.05&&p.f>=170&&p.f<1000&&p.d>.012));
}
console.log('PASS notification sound cues: distinct announcement, message, success, warning, error, bounded volume and duration');
