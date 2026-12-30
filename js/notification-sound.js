/* Original short interface cues synthesized with Web Audio. No external
   samples, music, microphone permissions or network calls. */
(function(root){
 'use strict';
 const KEY='ritm.notification-sound.v1';
 // Tuned, quiet transient envelopes. All offsets are seconds; frequencies
 // and timbres are intentionally generic UI sound effects, not melodies.
 const cues={
  success:[{at:0,f:590,end:650,d:.14,g:.048},{at:.105,f:880,end:910,d:.19,g:.038}],
  neutral:[{at:0,f:740,end:650,d:.14,g:.035}],
  message:[{at:0,f:530,end:470,d:.095,g:.025}],
  announcement:[{at:0,f:520,end:585,d:.14,g:.049},{at:.135,f:690,end:760,d:.18,g:.048},{at:.32,f:930,end:880,d:.20,g:.035}],
  warning:[{at:0,f:360,end:330,d:.13,g:.045},{at:.17,f:360,end:330,d:.17,g:.043}],
  error:[{at:0,f:300,end:245,d:.18,g:.050},{at:.12,f:220,end:170,d:.21,g:.036}]
 };
 function typeOf(detail){return detail?.type==='chat.announcement'?'announcement':['chat.message','meeting.message'].includes(detail?.type)?'message':Object.hasOwn(cues,detail?.tone)?detail.tone:'neutral'}
 function schedule(ctx,destination,kind,at=ctx.currentTime){
  const cue=cues[kind]||cues.neutral,oscillators=[];
  for(const p of cue){
   const t=at+p.at,osc=ctx.createOscillator(),gain=ctx.createGain(),overtone=ctx.createOscillator(),soft=ctx.createGain();
   osc.type='sine';osc.frequency.setValueAtTime(p.f,t);osc.frequency.exponentialRampToValueAtTime(p.end,t+p.d);
   overtone.type='sine';overtone.frequency.setValueAtTime(p.f*2.013,t);overtone.frequency.exponentialRampToValueAtTime(p.end*2.013,t+p.d);
   gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(p.g,t+.012);gain.gain.exponentialRampToValueAtTime(.0001,t+p.d);
   soft.gain.setValueAtTime(.16,t);osc.connect(gain);overtone.connect(soft);soft.connect(gain);gain.connect(destination);
   osc.start(t);osc.stop(t+p.d+.015);overtone.start(t);overtone.stop(t+p.d+.015);
   osc.onended=()=>{try{osc.disconnect();overtone.disconnect();soft.disconnect();gain.disconnect()}catch{}};
   oscillators.push(osc,overtone);
  }return oscillators;
 }
 if(typeof module==='object'&&module.exports){module.exports={cues,typeOf,schedule};return}
 let on=true;try{on=root.localStorage.getItem(KEY)!=='off'}catch{}
 let ctx=null,master=null,last=0,active=[];
 function enabled(){return on}
 function stop(){for(const o of active)try{o.stop()}catch{}active=[]}
 async function unlock(){
  if(!on)return false;
  try{
   if(!ctx){const Audio=root.AudioContext||root.webkitAudioContext;if(!Audio)return false;ctx=new Audio();master=ctx.createGain();master.gain.value=.85;master.connect(ctx.destination)}
   if(ctx.state==='suspended')await ctx.resume();
   return ctx.state==='running';
  }catch{return false}
 }
 function play(detail){
  if(!on||document.hidden||!ctx||ctx.state!=='running')return false;
  const now=performance.now();if(now-last<230)return false;last=now;
  stop();active=schedule(ctx,master,typeOf(detail),ctx.currentTime+.008);return true;
 }
 function set(value,{preview=false}={}){
  on=!!value;try{root.localStorage.setItem(KEY,on?'on':'off')}catch{}
  if(!on)stop();else if(preview)unlock().then(ok=>{if(ok){last=0;play({tone:'success'})}});
  document.dispatchEvent(new CustomEvent('ritm:sound',{detail:{enabled:on}}));return on;
 }
 // Browser autoplay rules: never try to play before a user's first gesture.
 const gesture=()=>{if(on)unlock()};
 document.addEventListener('pointerdown',gesture,{passive:true,capture:true});document.addEventListener('keydown',gesture,{capture:true});
 root.addEventListener('storage',e=>{if(e.key===KEY){on=e.newValue!=='off';if(!on)stop();document.dispatchEvent(new CustomEvent('ritm:sound',{detail:{enabled:on}}))}});
 root.RitmSound={enabled,set,play,stop,unlock};
})(typeof window==='undefined'?globalThis:window);
