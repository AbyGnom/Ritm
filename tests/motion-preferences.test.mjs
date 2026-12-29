import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const media=Object.assign(new EventTarget(),{matches:true});
const document=new EventTarget();
let runs=0,cancels=0;
const row={
 querySelector(){},closest(){},
 animate(){
  runs++;
  return {finished:new Promise(()=>{}),cancel(){cancels++}}
 }
};
document.documentElement={dataset:{}};
document.body={dataset:{view:'meetings'}};
document.getElementById=()=>({querySelectorAll:()=>[row]});
const window={matchMedia:()=>media,addEventListener(){}};
const location={hash:'#meetings'};
vm.runInNewContext(fs.readFileSync('js/motion.js','utf8'),{document,window,Event,location});
const render=()=>document.dispatchEvent(new Event('ritm:render'));
const change=matches=>{media.matches=matches;media.dispatchEvent(new Event('change'))};
const motion=window.RitmMotion;
assert.equal(motion.enabled(),false);
render();assert.equal(runs,0);
change(false);assert(motion.enabled());
location.hash='#results/1';render();render();
assert.equal(runs,1,'background refresh must not replay entrances');
change(true);assert.equal(cancels,1);
motion.set('on');assert(motion.enabled());
motion.set('off');change(false);assert(!motion.enabled());
assert.equal(document.documentElement.dataset.motion,'off');
console.log('PASS reduced motion, explicit override, cancellation and stable route refresh');
