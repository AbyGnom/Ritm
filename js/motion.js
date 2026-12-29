(function(){
 const root=document.documentElement,key='ritm.motion.v4';
 try{root.dataset.motion=localStorage.getItem(key)||'on'}catch{}
 function enabled(){return root.dataset.motion!=='off'}
 function set(v){root.dataset.motion=v==='off'?'off':'on';try{localStorage.setItem(key,root.dataset.motion)}catch{}document.dispatchEvent(new Event('ritm:motion'))}
 const current=new Set();
 function stop(){for(const animation of current)animation.cancel();current.clear()}
 function entrance(el,delay,distance=8){
  if(!el)return;
  const animation=el.animate([{opacity:.55,transform:'translateY('+distance+'px)'},{opacity:1,transform:'none'}],{duration:280,delay,easing:'cubic-bezier(.22,1,.36,1)',fill:'backwards'});
  current.add(animation);animation.finished.catch(()=>{}).finally(()=>current.delete(animation));
 }
 function turn(render){
  stop();render();const main=document.getElementById('main');
  if(!enabled()||!main||document.body.dataset.view==='home')return;
  const target=main.querySelector('.guest-wrap')||main;
  const intro=target.querySelector('.page-intro');
  if(intro){entrance(intro,0,6);const content=intro.nextElementSibling;entrance(content,38,10)}else{entrance(target,0,6)}
 }
 document.addEventListener('ritm:motion',()=>{if(!enabled())stop()});
 window.RitmMotion={enabled,set,turn,stop,reveal(el){if(enabled())entrance(el,0,4)}};
})();
